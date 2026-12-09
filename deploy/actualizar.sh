#!/usr/bin/env bash
# Actualiza munay a una versión nueva:
#
#   tar -xzf munay-AAAAMMDD-HHMM.tar.gz
#   sudo bash munay-AAAAMMDD-HHMM/deploy/actualizar.sh
#
# 1) copia de seguridad de la base, 2) instala la versión nueva junto a la actual, 3) cambia el
# enlace y reinicia: al arrancar, munay aplica solo las migraciones pendientes (el «schema update»).
# Si la versión nueva no arranca, vuelve sola a la anterior.

AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
PAQUETE=$(dirname "$AQUI")
# shellcheck source=deploy/comun.sh
source "$AQUI/comun.sh"
requiere_root

[[ -L $MUNAY_RAIZ/actual && -f $MUNAY_ETC/munay.env ]] || fallo 'munay no está instalado en este servidor: usa deploy/instalar.sh.'
MUNAY_VERSION=$(<"$PAQUETE/VERSION")
anterior=$(readlink -f "$MUNAY_RAIZ/actual")
[[ $anterior != "$MUNAY_RAIZ/versiones/$MUNAY_VERSION" ]] || fallo "La versión $MUNAY_VERSION ya es la que está en uso."
echo "Actualizando munay: $(basename "$anterior") → $MUNAY_VERSION"

paso 'Copia de seguridad antes de actualizar'
bash "$AQUI/copia-seguridad.sh" "antes-de-$MUNAY_VERSION"

paso "Instalando la versión $MUNAY_VERSION"
asegurar_llave_secreta
instalar_version "$PAQUETE" "$MUNAY_VERSION"
instalar_servicios "$AQUI/plantillas"
escribir_caddyfile "$AQUI/plantillas"
arrancar_servicio caddy

paso 'Cambiando a la versión nueva'
ln -sfn "$MUNAY_RAIZ/versiones/$MUNAY_VERSION" "$MUNAY_RAIZ/actual"
systemctl restart munay
if ! esperar_munay; then
  journalctl -u munay -n 40 --no-pager >&2
  aviso "La versión $MUNAY_VERSION no arrancó: vuelvo a $(basename "$anterior")."
  ln -sfn "$anterior" "$MUNAY_RAIZ/actual"
  systemctl restart munay
  esperar_munay && ok "munay sigue funcionando con $(basename "$anterior")."
  fallo "Actualización cancelada. Si la base ya recibió migraciones nuevas y algo falla, restaura la copia: sudo bash $AQUI/restaurar.sh $MUNAY_COPIAS/munay-…-antes-de-$MUNAY_VERSION.bak.zst"
fi
ok "munay $MUNAY_VERSION en marcha (migraciones pendientes aplicadas)"

# Se guardan las 3 versiones más recientes, para poder volver atrás a mano si hiciera falta.
paso 'Limpieza'
mapfile -t viejas < <(find "$MUNAY_RAIZ/versiones" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -rn | tail -n +4 | cut -d' ' -f2-)
for v in "${viejas[@]}"; do
  [[ $(readlink -f "$v") != "$(readlink -f "$MUNAY_RAIZ/actual")" ]] && rm -rf "$v"
done
ok "Versiones guardadas: $(find "$MUNAY_RAIZ/versiones" -mindepth 1 -maxdepth 1 -type d -printf '%f ')"
