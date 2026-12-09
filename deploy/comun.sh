# shellcheck shell=bash
# Funciones comunes de los scripts de despliegue de munay. Se cargan con `source`.
# Todo lo que cambia el servidor está aquí o en instalar.sh / actualizar.sh: nada se hace a mano.

set -Eeuo pipefail
export DEBIAN_FRONTEND=noninteractive LC_ALL=C.UTF-8 NPM_CONFIG_UPDATE_NOTIFIER=false

readonly MUNAY_RAIZ=/opt/munay                # versiones instaladas y enlace «actual»
readonly MUNAY_ETC=/etc/munay                 # configuración y secretos (solo root / grupo munay)
# shellcheck disable=SC2034 # la usan los scripts que cargan este archivo
readonly MUNAY_COPIAS=/var/opt/mssql/backup   # copias de seguridad de la base
readonly MUNAY_PUERTO=5174                    # munay solo escucha en 127.0.0.1; Caddy publica 443
readonly SQLCMD=/opt/mssql-tools18/bin/sqlcmd

paso() { printf '\n\033[1;36m▶ %s\033[0m\n' "$*"; }
ok() { printf '  \033[32m✓\033[0m %s\n' "$*"; }
aviso() { printf '  \033[33m!\033[0m %s\n' "$*" >&2; }
fallo() {
  printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2
  exit 1
}
trap 'fallo "Falló la línea $LINENO de $(basename "${BASH_SOURCE[0]}"): $BASH_COMMAND"' ERR

requiere_root() { [[ $EUID -eq 0 ]] || fallo "Ejecútalo como root: sudo bash $0"; }

# Contraseña aleatoria de 32 caracteres con mayúsculas, minúsculas y dígitos (la política de SQL
# Server lo exige). Solo letras y números: no hay comillas que escapar en SQL ni en archivos .env.
contrasena() {
  local p
  while :; do
    p=$(openssl rand -base64 96 | tr -dc 'A-Za-z0-9')
    p=${p:0:32}
    if [[ ${#p} -eq 32 && $p =~ [A-Z] && $p =~ [a-z] && $p =~ [0-9] ]]; then
      printf '%s' "$p"
      return
    fi
  done
}

# sqlcmd con un login concreto. La contraseña va por variable de entorno, no en la línea de
# órdenes, para que no aparezca en `ps`. Uso: sql_como <usuario> <contraseña> [argumentos…]
sql_como() {
  local usuario=$1 clave=$2
  shift 2
  SQLCMDPASSWORD="$clave" "$SQLCMD" -S 127.0.0.1 -U "$usuario" -C -b -h -1 -W "$@"
}

# sqlcmd como administrador (sa). Solo lo usan los scripts de instalación, copia y restauración.
sql_sa() {
  local MSSQL_SA_PASSWORD
  MSSQL_SA_PASSWORD=$(sed -n 's/^MSSQL_SA_PASSWORD=//p' "$MUNAY_ETC/sa.env")
  sql_como sa "$MSSQL_SA_PASSWORD" "$@"
}

# Lee una variable de un archivo .env sin ejecutarlo.
valor_de() { sed -n "s/^$2=//p" "$1" | tail -n 1; }

# Llave con la que munay cifra los secretos que guarda en la base (la clave de API del agente de
# IA). Se crea una sola vez y no se cambia: con otra llave, las claves guardadas dejan de leerse
# (habría que volver a escribirlas en Administración). Las instalaciones anteriores la reciben al
# actualizar.
asegurar_llave_secreta() {
  local archivo=$MUNAY_ETC/munay.env
  [[ -n $(valor_de "$archivo" MUNAY_SECRET_KEY) ]] && return 0
  {
    echo '# Cifra los secretos guardados en la base (clave de API del agente). No la cambies ni la pierdas.'
    echo "MUNAY_SECRET_KEY=$(openssl rand -base64 32)"
  } >>"$archivo"
  ok 'Llave de cifrado de secretos creada (MUNAY_SECRET_KEY)'
}

esperar_sql() {
  for _ in $(seq 1 90); do
    if sql_sa -Q 'SET NOCOUNT ON; SELECT 1' >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  fallo 'SQL Server no responde. Revisa: journalctl -u mssql-server -n 50'
}

# Reinicia SQL Server sin quedarse colgado: si recibe la orden de parar mientras aún arranca, la
# ignora (y systemd esperaría hasta 30 minutos). Por eso primero se espera a que esté listo, y si
# aun así no para en 2 minutos, se detiene a la fuerza (se recupera solo al arrancar).
reiniciar_sql() {
  esperar_sql
  if ! timeout 120 systemctl stop mssql-server; then
    aviso 'SQL Server no se detuvo en 2 minutos: se detiene a la fuerza.'
    systemctl kill --signal=SIGKILL mssql-server || true
    sleep 2
  fi
  systemctl start mssql-server
  esperar_sql
}

# Arranca (o recarga) un servicio y comprueba que SIGUE en marcha unos segundos después: algunos
# fallos (un permiso, un puerto ocupado) solo aparecen al cargar la configuración.
arrancar_servicio() {
  local servicio=$1
  systemctl restart "$servicio"
  sleep 3
  if ! systemctl is-active --quiet "$servicio"; then
    journalctl -u "$servicio" -n 25 --no-pager -o cat >&2
    fallo "El servicio $servicio no se mantiene en marcha (arriba están sus mensajes)."
  fi
}

esperar_munay() {
  for _ in $(seq 1 45); do
    if curl -fsS --max-time 3 "http://127.0.0.1:$MUNAY_PUERTO/api/session" >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  return 1
}

# Copia el paquete en /opt/munay/versiones/<versión> e instala SOLO las dependencias de producción.
# El código queda propiedad de root: el usuario munay puede leerlo, no modificarlo.
instalar_version() {
  local paquete=$1 version=$2
  local destino="$MUNAY_RAIZ/versiones/$version"
  mkdir -p "$MUNAY_RAIZ/versiones"
  rm -rf "$destino.tmp"
  cp -a "$paquete" "$destino.tmp"
  # ignore-scripts y min-release-age vienen en .npmrc: ningún paquete ejecuta código al instalarse.
  (cd "$destino.tmp" && npm ci --omit=dev --no-audit --no-fund --loglevel=error </dev/null)
  rm -rf "$destino"
  mv "$destino.tmp" "$destino"
  chown -R root:munay "$destino"
  chmod -R u=rwX,g=rX,o= "$destino"
  ok "Versión $version en $destino"
}

# Servicios de systemd (munay y la copia nocturna) desde las plantillas del paquete.
instalar_servicios() {
  local plantillas=$1
  install -m 644 "$plantillas/munay.service" /etc/systemd/system/munay.service
  install -m 644 "$plantillas/munay-copia.service" /etc/systemd/system/munay-copia.service
  install -m 644 "$plantillas/munay-copia.timer" /etc/systemd/system/munay-copia.timer
  systemctl daemon-reload
}

# Caddyfile a partir de /etc/munay/instalacion.env (dirección, tipo de certificado y correo).
escribir_caddyfile() {
  local plantillas=$1 conf="$MUNAY_ETC/instalacion.env"
  local direccion tls correo bloque_tls bloque_correo=''
  direccion=$(valor_de "$conf" MUNAY_DIRECCION)
  tls=$(valor_de "$conf" MUNAY_TLS)
  correo=$(valor_de "$conf" MUNAY_CORREO)
  case $tls in
    ip) bloque_tls=$'\ttls {\n\t\tissuer acme {\n\t\t\tprofile shortlived\n\t\t}\n\t}' ;;
    dominio) bloque_tls='' ;;
    interno) bloque_tls=$'\ttls internal' ;;
    *) fallo "MUNAY_TLS desconocido: $tls" ;;
  esac
  [[ -n $correo ]] && bloque_correo="	email $correo"
  local salida
  salida=$(<"$plantillas/Caddyfile")
  salida=${salida//__DIRECCION__/$direccion}
  salida=${salida//__CORREO__/$bloque_correo}
  salida=${salida//__TLS__/$bloque_tls}
  printf '%s\n' "$salida" >/etc/caddy/Caddyfile.nuevo
  caddy fmt --overwrite /etc/caddy/Caddyfile.nuevo
  caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile.nuevo >/dev/null 2>&1 ||
    fallo "El Caddyfile generado no es válido: caddy validate --config /etc/caddy/Caddyfile.nuevo"
  mv /etc/caddy/Caddyfile.nuevo /etc/caddy/Caddyfile
}
