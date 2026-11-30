# Configuración y producción

## Configuración y secretos

La configuración se lee de variables de entorno o de un archivo por entorno. **Ningún archivo con credenciales se sube a git** (ver `.gitignore`).

| Entorno | Cuándo | Archivo | Plantilla (sí va a git) |
|---|---|---|---|
| Desarrollo | `npm run dev`, `preview`, `test`, `schema:*`, `import-sqlite`, `reset-password` | `.env` | `.env.example` |
| Producción | `npm start`, `NODE_ENV=production` o `MUNAY_ENV=production` | `.env.production` | `.env.production.example` |

Las variables definidas en el sistema tienen prioridad sobre los archivos, así que en un servidor se pueden inyectar sin dejar nada en disco. Producción **nunca** lee `.env`, y tu equipo nunca lee `.env.production`.

| Variable | Por defecto | Uso |
|---|---|---|
| `MUNAY_SQL_SERVER` | — | `equipo\instancia` o `equipo,puerto` |
| `MUNAY_SQL_DATABASE` | `munay` | Base de datos |
| `MUNAY_SQL_USER` / `MUNAY_SQL_PASSWORD` | `sa` / — | Login de la aplicación |
| `MUNAY_SQL_MIGRATOR_USER` / `..._PASSWORD` | el de la app | Login para cambios de esquema (opcional) |
| `MUNAY_AUTO_MIGRATE` | `1` | `0` = no aplicar el esquema al arrancar |
| `MUNAY_SQL_ENCRYPT` | `true` | Cifrado TLS con la base |
| `MUNAY_SQL_TRUST_CERT` | `false` | Aceptar certificado autofirmado (solo local) |
| `MUNAY_PORT` / `MUNAY_HOST` | `5174` / `127.0.0.1` | Dónde escucha Munay |
| `MUNAY_SECURE_COOKIES` | — | `1` detrás de HTTPS |
| `MUNAY_PURGE_ORPHAN_IMAGES` | — | `1` borra imágenes y adjuntos sin uso de más de un día (irreversible) |

## Producción

**Servidor Linux (Ubuntu 24.04 en un VPS):** todo está automatizado en
[`deploy/README.md`](../deploy/README.md). En resumen:

```bash
npm run release                                    # en tu equipo: comprueba, compila y empaqueta
scp release/munay-AAAAMMDD-HHMM.tar.gz root@IP:    # subir
tar -xzf munay-AAAAMMDD-HHMM.tar.gz && sudo bash munay-AAAAMMDD-HHMM/deploy/instalar.sh   # en el servidor
```

Para actualizar, lo mismo con `deploy/actualizar.sh`: hace una copia de la base, instala la versión
nueva, aplica solo las migraciones pendientes y, si algo falla, vuelve sola a la anterior.

**Otro servidor (Windows, IIS…), a mano:**

1. En el servidor SQL ejecuta `scripts/sql/crear-login-munay.sql` (sustituye las contraseñas antes y no guardes el archivo con ellas). Crea tres logins:
   - `munay_app`: **solo EXECUTE** sobre los procedimientos. No puede leer ni modificar tablas directamente, así que una vulnerabilidad en la app no da acceso libre a los datos.
   - `munay_migrator`: solo cambios de esquema dentro de la base `munay`.
   - `munay_backup`: solo copias de seguridad.
2. En el servidor de la app, copia `.env.production.example` como `.env.production` (o define las variables en el sistema) y rellénalo.
3. Publica Munay detrás de un proxy HTTPS en el mismo equipo, con `MUNAY_HOST=127.0.0.1` y
   `MUNAY_TRUST_PROXY=1` (la IP real del cliente sale de `X-Forwarded-For`; sin ella, el bloqueo de
   intentos de inicio de sesión trataría a todo el mundo como una sola dirección).
4. Compila e instala solo lo necesario para ejecutar:
   ```bash
   npm ci && npm run build      # dist/ (web) y dist-server/ (servidor en JavaScript)
   npm prune --omit=dev         # quita TypeScript, Vite, tsx… (no hacen falta para ejecutar)
   npm run audit                # antes de publicar: vulnerabilidades conocidas y firmas
   npm start                    # node dist-server/index.js --production
   ```
   Al arrancar aplica las migraciones pendientes con `munay_migrator`.
5. Crea el primer administrador desde la terminal (no desde la web, que quedaría abierta a cualquiera
   hasta que lo hicieras): `MUNAY_ENV=production node dist-server/cli/crear-admin.js`.
6. En cada actualización: sube el código, `npm run build` y vuelve a ejecutar `npm start`. Si arrancas
   con `MUNAY_AUTO_MIGRATE=0`, aplica el esquema con `MUNAY_ENV=production node dist-server/cli/schema.js update`.
7. Restablecer una contraseña en producción: `MUNAY_ENV=production node dist-server/cli/reset-password.js <usuario>`.

`npm start` revisa la configuración y **se niega a arrancar** si:
- el login es `sa` (u otra cuenta de administrador del servidor);
- la contraseña tiene menos de 16 caracteres;
- la conexión con la base no va cifrada.

Además avisa si el certificado del SQL Server no se verifica, si las cookies no son `Secure` o si escucha en `0.0.0.0` sin HTTPS.
