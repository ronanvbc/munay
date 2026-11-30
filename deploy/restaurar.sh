#!/usr/bin/env bash
# Restaura la base munay desde una copia (.bak o .bak.zst). Sirve para:
#   - volver a una copia de este servidor:   sudo bash restaurar.sh /var/opt/mssql/backup/munay-….bak.zst
#   - traer tus datos actuales de Windows:   haz un .bak en SSMS, súbelo (scp) y restáuralo igual.
#     Una copia de SQL Server 2022 se restaura sin problema en 2025 (al revés no).
#
# Antes de tocar nada hace una copia de la base actual. Después vuelve a enlazar los logins de
# munay (en una copia de otro equipo no existen o no coinciden) y arranca munay, que aplica las
# migraciones que le falten a esa copia.

AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=deploy/comun.sh
source "$AQUI/comun.sh"
requiere_root

origen=${1:-}
[[ -n $origen && -f $origen ]] || fallo 'Indica el archivo: sudo bash restaurar.sh /ruta/munay.bak(.zst)'
echo "Se va a SUSTITUIR la base munay por el contenido de: $origen"
if [[ -t 0 && ${MUNAY_SIN_CONFIRMAR:-} != 1 ]]; then
  read -r -p 'Escribe RESTAURAR para continuar: ' respuesta
  [[ $respuesta == RESTAURAR ]] || fallo 'Cancelado: no se ha tocado nada.'
fi

mkdir -p "$MUNAY_COPIAS"
chown mssql:mssql "$MUNAY_COPIAS"
temporal="$MUNAY_COPIAS/restaurar-$(date +%s).bak"
trap 'rm -f "$temporal"' EXIT
if [[ $origen == *.zst ]]; then zstd -q -d "$origen" -o "$temporal"; else cp "$origen" "$temporal"; fi
chown mssql:mssql "$temporal"

paso 'Comprobando la copia'
sql_sa -Q "RESTORE VERIFYONLY FROM DISK = N'$temporal'" >/dev/null
# Nombres lógicos de los archivos de datos (D) y de registro (L) dentro de la copia.
lista=$(sql_sa -s '|' -Q "SET NOCOUNT ON; RESTORE FILELISTONLY FROM DISK = N'$temporal'")
datos=$(awk -F'|' '$3 == "D" {print $1; exit}' <<<"$lista")
registro=$(awk -F'|' '$3 == "L" {print $1; exit}' <<<"$lista")
[[ -n $datos && -n $registro ]] || fallo 'No reconozco los archivos dentro de la copia.'
ok "Copia válida (datos: $datos · registro: $registro)"

existe=$(sql_sa -Q "SET NOCOUNT ON; SELECT CASE WHEN DB_ID(N'munay') IS NULL THEN 0 ELSE 1 END" | tr -dc 0-9)
if [[ $existe == 1 ]]; then
  paso 'Copia de la base actual (por si hay que deshacer)'
  bash "$AQUI/copia-seguridad.sh" antes-de-restaurar
fi

paso 'Restaurando'
systemctl stop munay 2>/dev/null || true
sql_sa -Q "
IF DB_ID(N'munay') IS NOT NULL ALTER DATABASE [munay] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
RESTORE DATABASE [munay] FROM DISK = N'$temporal' WITH REPLACE, RECOVERY,
  MOVE N'$datos' TO N'/var/opt/mssql/data/munay.mdf',
  MOVE N'$registro' TO N'/var/opt/mssql/data/munay_log.ldf';
ALTER DATABASE [munay] SET MULTI_USER;
ALTER DATABASE [munay] SET RECOVERY SIMPLE;
ALTER AUTHORIZATION ON DATABASE::[munay] TO [sa];" >/dev/null

# Logins de munay: en la copia los usuarios pueden faltar (copia de Windows) o estar huérfanos
# (copia de otro servidor). Se crean o se vuelven a enlazar con los logins de este servidor.
sql_sa -Q "
USE [munay];
DECLARE @u sysname;
DECLARE c CURSOR LOCAL FOR SELECT name FROM (VALUES (N'munay_app'), (N'munay_migrator'), (N'munay_backup')) v(name);
OPEN c; FETCH NEXT FROM c INTO @u;
WHILE @@FETCH_STATUS = 0 BEGIN
  IF USER_ID(@u) IS NULL EXEC(N'CREATE USER ' + @u + N' FOR LOGIN ' + @u);
  ELSE EXEC(N'ALTER USER ' + @u + N' WITH LOGIN = ' + @u);
  FETCH NEXT FROM c INTO @u;
END
GRANT EXECUTE ON SCHEMA::dbo TO munay_app;
ALTER ROLE db_ddladmin ADD MEMBER munay_migrator;
ALTER ROLE db_datareader ADD MEMBER munay_migrator;
ALTER ROLE db_datawriter ADD MEMBER munay_migrator;
ALTER ROLE db_backupoperator ADD MEMBER munay_backup;" >/dev/null
ok 'Base restaurada y logins de munay enlazados'

paso 'Arrancando munay'
systemctl start munay
esperar_munay || {
  journalctl -u munay -n 40 --no-pager >&2
  fallo 'munay no arrancó con la base restaurada (arriba están sus mensajes).'
}
ok 'munay en marcha con los datos restaurados (migraciones pendientes aplicadas)'
