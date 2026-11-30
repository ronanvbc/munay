#!/usr/bin/env bash
# Copia de seguridad completa de la base munay, verificada y comprimida. Se guardan 7 días.
#
#   sudo bash /opt/munay/actual/deploy/copia-seguridad.sh            (o: sudo systemctl start munay-copia)
#   sudo bash …/copia-seguridad.sh antes-de-actualizar               (etiqueta opcional en el nombre)
#
# La lanza munay-copia.timer cada noche. SQL Server Express no trae SQL Server Agent: por eso se
# programa con systemd. Las copias quedan en el mismo servidor: descarga de vez en cuando la última
# (o activa las instantáneas del panel de tu proveedor) para tener una copia fuera.

AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=deploy/comun.sh
source "$AQUI/comun.sh"
requiere_root

etiqueta=${1:-}
[[ -z $etiqueta || $etiqueta =~ ^[a-z0-9.-]{1,40}$ ]] || fallo 'Etiqueta: solo minúsculas, números, punto y guion.'
dias=${MUNAY_COPIAS_DIAS:-7}

mkdir -p "$MUNAY_COPIAS"
chown mssql:mssql "$MUNAY_COPIAS"
chmod 750 "$MUNAY_COPIAS"

# Espacio: hace falta al menos el doble de lo que ocupa la base (copia + compresión).
tam_mb=$(sql_sa -Q "SET NOCOUNT ON; SELECT CAST(SUM(size) * 8 / 1024 AS INT) FROM sys.master_files WHERE database_id = DB_ID(N'munay')" | tr -dc 0-9)
libre_mb=$(df -BM --output=avail "$MUNAY_COPIAS" | tail -1 | tr -dc 0-9)
((libre_mb > ${tam_mb:-0} * 2 + 200)) || fallo "No hay espacio para la copia: libres ${libre_mb} MB, la base ocupa ${tam_mb} MB."

marca=$(date +%Y%m%d-%H%M%S)
archivo="$MUNAY_COPIAS/munay-$marca${etiqueta:+-$etiqueta}.bak"

usuario=$(valor_de "$MUNAY_ETC/copia.env" MUNAY_BACKUP_USER)
clave=$(valor_de "$MUNAY_ETC/copia.env" MUNAY_BACKUP_PASSWORD)
# CHECKSUM: SQL Server comprueba cada página al copiarla; una página dañada hace fallar la copia.
sql_como "$usuario" "$clave" -Q "BACKUP DATABASE [munay] TO DISK = N'$archivo' WITH INIT, CHECKSUM, STATS = 100" >/dev/null
# Que el archivo se pueda leer de verdad (lo comprueba sa: el login de copias no puede).
sql_sa -Q "RESTORE VERIFYONLY FROM DISK = N'$archivo' WITH CHECKSUM" >/dev/null

zstd -q -T0 --rm "$archivo" -o "$archivo.zst"
chown mssql:mssql "$archivo.zst"
chmod 640 "$archivo.zst"
tam=$(du -h "$archivo.zst" | cut -f1)

borradas=$(find "$MUNAY_COPIAS" -maxdepth 1 -name 'munay-*.bak.zst' -mtime "+$dias" -print -delete | wc -l)
((borradas > 0)) && mensaje=" · $borradas copia(s) de más de $dias días borrada(s)" || mensaje=''
ok "Copia verificada: $archivo.zst ($tam)$mensaje"
