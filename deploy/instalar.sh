#!/usr/bin/env bash
# Instala munay en un servidor Ubuntu 24.04 LIMPIO:
#
#   tar -xzf munay-AAAAMMDD-HHMM.tar.gz
#   sudo bash munay-AAAAMMDD-HHMM/deploy/instalar.sh
#
# Deja funcionando: SQL Server 2025 Express (solo en 127.0.0.1), la base munay con tres logins de
# mínimo privilegio, Node 24, munay como servicio aislado, Caddy con HTTPS (certificado para la IP o
# el dominio), firewall, fail2ban, actualizaciones de seguridad automáticas y copia nocturna.
# Se puede repetir: lo que ya está hecho no se rehace y los secretos existentes se conservan.
#
# Opciones (variables de entorno, todas opcionales):
#   MUNAY_DIRECCION=203.0.113.10 | munay.midominio.com   (por defecto: la IP pública del servidor)
#   MUNAY_CORREO=tu@correo.com      avisos de Let's Encrypt si el certificado no se pudiera renovar
#   MUNAY_TLS=interno               certificado propio (solo pruebas: el navegador avisará)
#   MUNAY_SIN_ADMIN=1               no pedir el administrador ahora (luego: crear-admin, ver README)

AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
PAQUETE=$(dirname "$AQUI")
# shellcheck source=deploy/comun.sh
source "$AQUI/comun.sh"
requiere_root

MUNAY_VERSION=$(<"$PAQUETE/VERSION")
echo "Instalando munay $MUNAY_VERSION"

# ─── 1. Comprobaciones ─────────────────────────────────────────────────────────────────────
paso 'Comprobando el servidor'
# En un subshell: /etc/os-release define VERSION, ID… y no deben pisar variables de este script.
# shellcheck disable=SC1091
so_id=$(. /etc/os-release && echo "$ID")
# shellcheck disable=SC1091
so_version=$(. /etc/os-release && echo "$VERSION_ID")
# shellcheck disable=SC1091
so_nombre=$(. /etc/os-release && echo "$PRETTY_NAME")
[[ $so_id == ubuntu && $so_version == 24.04 ]] || fallo "Hace falta Ubuntu 24.04 (este es $so_nombre). SQL Server 2025 solo está soportado ahí."
[[ $(uname -m) == x86_64 ]] || fallo 'SQL Server para Linux necesita un procesador x86_64.'
ram_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
nucleos=$(nproc)
libre_gb=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
((ram_mb >= 1900)) || fallo "SQL Server necesita al menos 2 GB de RAM (hay ${ram_mb} MB)."
((nucleos >= 2)) || aviso "SQL Server pide al menos 2 núcleos (hay $nucleos): funcionará lento o no arrancará."
((libre_gb >= 10)) || fallo "Hacen falta al menos 10 GB libres en disco (hay ${libre_gb} GB)."
ok "Ubuntu 24.04 · ${ram_mb} MB de RAM · $nucleos núcleos · ${libre_gb} GB libres"

# Con poca RAM, un archivo de intercambio evita que el sistema mate procesos en un pico.
if ((ram_mb < 4000)) && ! swapon --show | grep -q .; then
  if fallocate -l 2G /swapfile 2>/dev/null && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile; then
    grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
    ok 'Intercambio de 2 GB creado (poca RAM)'
  else
    aviso 'No se pudo crear el archivo de intercambio; se sigue sin él.'
  fi
fi

# ─── 2. Dirección pública y certificado ────────────────────────────────────────────────────
mkdir -p "$MUNAY_ETC"
chmod 750 "$MUNAY_ETC"
if [[ -f $MUNAY_ETC/instalacion.env ]]; then
  : "${MUNAY_DIRECCION:=$(valor_de "$MUNAY_ETC/instalacion.env" MUNAY_DIRECCION)}"
  : "${MUNAY_CORREO:=$(valor_de "$MUNAY_ETC/instalacion.env" MUNAY_CORREO)}"
  : "${MUNAY_TLS:=$(valor_de "$MUNAY_ETC/instalacion.env" MUNAY_TLS)}"
fi
if [[ -z ${MUNAY_DIRECCION:-} ]]; then
  MUNAY_DIRECCION=$(curl -4 -fsS --max-time 8 https://api.ipify.org 2>/dev/null || true)
  [[ $MUNAY_DIRECCION =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] ||
    fallo 'No pude averiguar la IP pública. Indícala: sudo MUNAY_DIRECCION=203.0.113.10 bash deploy/instalar.sh'
fi
if [[ -z ${MUNAY_TLS:-} ]]; then
  if [[ $MUNAY_DIRECCION =~ ^[0-9.]+$ || $MUNAY_DIRECCION == *:* ]]; then MUNAY_TLS=ip; else MUNAY_TLS=dominio; fi
fi
cat >"$MUNAY_ETC/instalacion.env" <<EOF
# Datos de esta instalación (los reutiliza actualizar.sh). Sin secretos.
MUNAY_DIRECCION=$MUNAY_DIRECCION
MUNAY_TLS=$MUNAY_TLS
MUNAY_CORREO=${MUNAY_CORREO:-}
EOF
ok "munay se publicará en https://$MUNAY_DIRECCION (certificado: $MUNAY_TLS)"

# ─── 3. Paquetes del sistema ───────────────────────────────────────────────────────────────
paso 'Actualizando el sistema e instalando lo básico'
apt-get update -qq </dev/null
apt-get upgrade -y -qq </dev/null >/dev/null
apt-get install -y -qq curl ca-certificates gnupg openssl ufw fail2ban zstd unattended-upgrades debian-keyring debian-archive-keyring apt-transport-https </dev/null >/dev/null
ok 'Sistema al día'

# ─── 4. Repositorios oficiales (Microsoft, NodeSource, Caddy) ──────────────────────────────
paso 'Añadiendo los repositorios oficiales'
curl -fsSL https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor --yes -o /usr/share/keyrings/microsoft-prod.gpg
curl -fsSL https://packages.microsoft.com/config/ubuntu/24.04/mssql-server-2025.list -o /etc/apt/sources.list.d/mssql-server-2025.list
curl -fsSL https://packages.microsoft.com/config/ubuntu/24.04/prod.list -o /etc/apt/sources.list.d/mssql-prod.list
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/nodesource.gpg
echo 'deb [signed-by=/usr/share/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main' >/etc/apt/sources.list.d/nodesource.list
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt -o /etc/apt/sources.list.d/caddy-stable.list
apt-get update -qq </dev/null
ok 'Microsoft (SQL Server y sqlcmd), NodeSource (Node 24) y Caddy'

# ─── 5. SQL Server 2025 Express ────────────────────────────────────────────────────────────
paso 'SQL Server 2025 Express'
apt-get install -y -qq mssql-server </dev/null >/dev/null
ACCEPT_EULA=Y apt-get install -y -qq mssql-tools18 </dev/null >/dev/null
# Memoria: un tercio de la RAM (entre 2 y 3 GB). Express solo usa ~1,4 GB para datos de todos modos.
memoria=$((ram_mb / 3))
((memoria < 2048)) && memoria=2048
((memoria > 3072)) && memoria=3072
ajustes_sql() {
  /opt/mssql/bin/mssql-conf set memory.memorylimitmb "$memoria" >/dev/null
  # Solo escucha dentro del servidor: el puerto 1433 nunca queda expuesto, aunque fallara el firewall.
  /opt/mssql/bin/mssql-conf set network.ipaddress 127.0.0.1 >/dev/null
  /opt/mssql/bin/mssql-conf set telemetry.customerfeedback false >/dev/null || true
}
if [[ ! -f $MUNAY_ETC/sa.env ]]; then
  if [[ -f /var/opt/mssql/mssql.conf ]] && systemctl is-active --quiet mssql-server; then
    fallo "SQL Server ya estaba configurado a mano y no tengo su contraseña de sa. Crea $MUNAY_ETC/sa.env con MSSQL_SA_PASSWORD=… (chmod 600) y repite."
  fi
  (
    umask 077
    printf 'MSSQL_SA_PASSWORD=%s\n' "$(contrasena)" >"$MUNAY_ETC/sa.env"
  )
  # Los ajustes van ANTES de la configuración inicial, que arranca SQL Server: así no hace falta
  # reiniciarlo justo después (un reinicio durante el arranque se queda colgado).
  ajustes_sql
  # Intercalación del servidor igual que la de Windows en español: tempdb y las tablas temporales
  # de los procedimientos se comportan igual que en desarrollo (acentos, ñ, mayúsculas).
  MSSQL_SA_PASSWORD=$(valor_de "$MUNAY_ETC/sa.env" MSSQL_SA_PASSWORD) MSSQL_PID=Express ACCEPT_EULA=Y MSSQL_COLLATION=Modern_Spanish_CI_AS \
    /opt/mssql/bin/mssql-conf -n setup accept-eula >/dev/null
  ok 'Instalado como Express (gratuito, también en producción)'
else
  antes=$(md5sum </var/opt/mssql/mssql.conf)
  ajustes_sql
  [[ $(md5sum </var/opt/mssql/mssql.conf) == "$antes" ]] || reiniciar_sql
fi
esperar_sql
intercalacion=$(sql_sa -h -1 -W -Q "SET NOCOUNT ON; SELECT CAST(SERVERPROPERTY('Collation') AS nvarchar(128))" | tr -d '[:space:]')
[[ $intercalacion == Modern_Spanish_CI_AS ]] ||
  aviso "SQL Server usa la intercalación $intercalacion (se esperaba Modern_Spanish_CI_AS). munay funciona, pero la ordenación puede diferir de Windows."
ok "Escuchando solo en 127.0.0.1:1433 · memoria máxima ${memoria} MB"

# ─── 6. Base de datos y logins de mínimo privilegio ────────────────────────────────────────
paso 'Base de datos munay y sus logins'
if [[ ! -f $MUNAY_ETC/munay.env ]]; then
  clave_app=$(contrasena)
  clave_migrador=$(contrasena)
  clave_copia=$(contrasena)
  (
    umask 027
    cat >"$MUNAY_ETC/munay.env" <<EOF
# Configuración de producción de munay (la lee munay.service). Generado por instalar.sh.
MUNAY_ENV=production
NODE_ENV=production
MUNAY_SQL_SERVER=127.0.0.1
MUNAY_SQL_DATABASE=munay
# Solo puede EJECUTAR procedimientos almacenados
MUNAY_SQL_USER=munay_app
MUNAY_SQL_PASSWORD=$clave_app
# Solo cambios de esquema (migraciones al arrancar)
MUNAY_SQL_MIGRATOR_USER=munay_migrator
MUNAY_SQL_MIGRATOR_PASSWORD=$clave_migrador
# Cifrada; el certificado es el autofirmado de SQL Server, pero la conexión no sale del servidor
MUNAY_SQL_ENCRYPT=true
MUNAY_SQL_TRUST_CERT=true
MUNAY_HOST=127.0.0.1
MUNAY_PORT=$MUNAY_PUERTO
MUNAY_SECURE_COOKIES=1
MUNAY_TRUST_PROXY=1
EOF
  )
  (
    umask 077
    cat >"$MUNAY_ETC/copia.env" <<EOF
# Login que solo puede hacer copias de la base munay (lo usa copia-seguridad.sh)
MUNAY_BACKUP_USER=munay_backup
MUNAY_BACKUP_PASSWORD=$clave_copia
EOF
  )
fi
clave_app=$(valor_de "$MUNAY_ETC/munay.env" MUNAY_SQL_PASSWORD)
clave_migrador=$(valor_de "$MUNAY_ETC/munay.env" MUNAY_SQL_MIGRATOR_PASSWORD)
clave_copia=$(valor_de "$MUNAY_ETC/copia.env" MUNAY_BACKUP_PASSWORD)
# El script SQL con las contraseñas solo existe un instante, legible únicamente por root.
sql_temporal=$(mktemp "$MUNAY_ETC/logins.XXXXXX.sql")
trap 'rm -f "$sql_temporal"' EXIT
sed -e "s/<CONTRASEÑA_APP>/$clave_app/" -e "s/<CONTRASEÑA_MIGRATOR>/$clave_migrador/" -e "s/<CONTRASEÑA_BACKUP>/$clave_copia/" \
  "$PAQUETE/scripts/sql/crear-login-munay.sql" >"$sql_temporal"
cat >>"$sql_temporal" <<EOF
-- Si los logins ya existían, sus contraseñas se igualan a las de /etc/munay.
ALTER LOGIN munay_app WITH PASSWORD = N'$clave_app';
ALTER LOGIN munay_migrator WITH PASSWORD = N'$clave_migrador';
ALTER LOGIN munay_backup WITH PASSWORD = N'$clave_copia';
GO
-- Copias completas cada noche: el registro de transacciones no necesita guardarse (no crece sin límite).
ALTER DATABASE munay SET RECOVERY SIMPLE;
GO
EOF
sql_sa -i "$sql_temporal" >/dev/null
rm -f "$sql_temporal"
asegurar_llave_secreta
chgrp munay "$MUNAY_ETC/munay.env" 2>/dev/null || true
ok 'Base munay · munay_app (EXECUTE) · munay_migrator (esquema) · munay_backup (copias)'

# ─── 7. Node.js 24 y usuario del servicio ──────────────────────────────────────────────────
paso 'Node.js 24'
apt-get install -y -qq nodejs </dev/null >/dev/null
node_mayor=$(node -p 'process.versions.node.split(".")[0]')
((node_mayor >= 24)) || fallo "Se instaló Node $(node -v); hace falta el 24 de NodeSource."
ok "Node $(node -v) · npm $(npm -v)"
id munay >/dev/null 2>&1 || useradd --system --home-dir "$MUNAY_RAIZ" --no-create-home --shell /usr/sbin/nologin munay
chgrp munay "$MUNAY_ETC" "$MUNAY_ETC/munay.env"
chmod 640 "$MUNAY_ETC/munay.env"

# ─── 8. munay ──────────────────────────────────────────────────────────────────────────────
paso "munay $MUNAY_VERSION"
instalar_version "$PAQUETE" "$MUNAY_VERSION"
ln -sfn "$MUNAY_RAIZ/versiones/$MUNAY_VERSION" "$MUNAY_RAIZ/actual"
instalar_servicios "$AQUI/plantillas"
systemctl enable --quiet munay
systemctl restart munay
esperar_munay || {
  journalctl -u munay -n 40 --no-pager >&2
  fallo 'munay no arrancó (arriba están sus últimos mensajes).'
}
ok 'Servicio munay en marcha (esquema creado y migraciones aplicadas)'

# ─── 9. Caddy: HTTPS, HTTP/2 y HTTP/3 ──────────────────────────────────────────────────────
paso 'Caddy (HTTPS)'
apt-get install -y -qq caddy </dev/null >/dev/null
escribir_caddyfile "$AQUI/plantillas"
systemctl enable --quiet caddy
arrancar_servicio caddy
ok "Caddy $(caddy version | awk '{print $1}') · pedirá el certificado en el primer acceso"

# ─── 10. Firewall, fail2ban y actualizaciones automáticas ──────────────────────────────────
paso 'Seguridad del servidor'
puerto_ssh=$( (sshd -T 2>/dev/null || true) | awk '/^port / {print $2; exit}')
puerto_ssh=${puerto_ssh:-22}
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw limit "$puerto_ssh/tcp" >/dev/null # SSH primero: no te quedas fuera al activar el firewall
ufw allow 80/tcp >/dev/null            # Let's Encrypt valida por aquí y redirige a HTTPS
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null # HTTP/3
if ufw --force enable >/dev/null 2>&1; then
  ok "Firewall: solo SSH ($puerto_ssh), 80 y 443 · SQL Server no es accesible desde fuera"
else
  aviso 'No se pudo activar ufw (¿contenedor sin permisos?). Activa el firewall del panel de tu proveedor.'
fi
cat >/etc/fail2ban/jail.d/munay.local <<'EOF'
# Bloquea durante 1 hora las IP que fallan 5 veces el acceso por SSH en 10 minutos.
[DEFAULT]
bantime = 1h
findtime = 10m
maxretry = 5
banaction = ufw

[sshd]
enabled = true
backend = systemd
EOF
systemctl enable --quiet fail2ban
systemctl restart fail2ban || true
sleep 2
if systemctl is-active --quiet fail2ban; then ok 'fail2ban vigilando SSH'; else aviso 'fail2ban no arrancó: journalctl -u fail2ban'; fi
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
ok 'Parches de seguridad de Ubuntu automáticos (SQL Server, Node y Caddy se actualizan con apt upgrade)'

# ─── 11. Copias de seguridad ───────────────────────────────────────────────────────────────
paso 'Copia de seguridad nocturna'
systemctl enable --quiet --now munay-copia.timer
systemctl start munay-copia.service
ok "Primera copia hecha en $MUNAY_COPIAS · siguientes cada noche a las 03:30 (se guardan 7 días)"

# ─── 12. Administrador ─────────────────────────────────────────────────────────────────────
if [[ ${MUNAY_SIN_ADMIN:-} != 1 ]]; then
  paso 'Cuenta de administrador'
  (
    set -a
    # shellcheck source=/dev/null
    source "$MUNAY_ETC/munay.env"
    set +a
    cd "$MUNAY_RAIZ/actual"
    runuser -u munay -- node dist-server/cli/crear-admin.js
  )
fi

paso 'Listo'
cat <<EOF
  munay:        https://$MUNAY_DIRECCION
  Registros:    journalctl -u munay -f
  Secretos:     $MUNAY_ETC/ (solo root; nunca los copies a un chat ni a git)
  Copias:       $MUNAY_COPIAS
  Actualizar:   sube el nuevo paquete, descomprímelo y ejecuta sudo bash munay-…/deploy/actualizar.sh
EOF
