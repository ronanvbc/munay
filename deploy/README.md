# Despliegue de munay en un servidor Linux

Guía para publicar munay en un VPS con **Ubuntu 24.04** (de cualquier proveedor) al que se
entra por **IP**, sin necesidad de dominio. Un solo script deja todo instalado y seguro, y para
actualizar basta con otro comando: la base de datos se pone al día sola (*schema update*).

## Qué queda instalado

| Pieza | Para qué | Detalle |
|---|---|---|
| SQL Server 2025 **Express** | La base de datos | Gratis también en producción. Escucha **solo en 127.0.0.1**: el puerto 1433 nunca queda expuesto. Memoria limitada a un tercio de la RAM (entre 2 y 3 GB). Intercalación `Modern_Spanish_CI_AS`, la habitual de un SQL Server en español: ordena y compara acentos y ñ igual |
| Logins de mínimo privilegio | Que un fallo en la app no dé acceso libre a los datos | `munay_app` solo ejecuta procedimientos · `munay_migrator` solo cambia el esquema · `munay_backup` solo hace copias. Contraseñas aleatorias de 32 caracteres generadas en el servidor |
| Node.js 24 (NodeSource) | Ejecutar munay | Solo las 6 dependencias de producción; el código se compila en tu equipo |
| Servicio `munay` (systemd) | Arranca con el servidor y se reinicia si falla | Usuario sin privilegios, sistema de archivos de solo lectura y memoria acotada (`systemd-analyze security munay`) |
| **Caddy** | HTTPS, HTTP/2 y HTTP/3 | Certificado de Let's Encrypt **para la IP** (dura 6 días y se renueva solo). Con HTTP/2 desaparece el límite de 6 conexiones que congelaba munay con muchas pestañas |
| Firewall `ufw` | Cerrar todo lo demás | Solo SSH, 80 y 443 |
| fail2ban | Frenar ataques de contraseña por SSH | 5 fallos en 10 minutos → 1 hora bloqueada |
| Actualizaciones automáticas | Parches de seguridad de Ubuntu | `unattended-upgrades` |
| Copia nocturna | No perder datos | 03:30 cada noche, verificada y comprimida; se guardan 7 días |

## Coste

Solo el VPS. Todo lo demás es gratis (SQL Server Express, Node, Caddy y el certificado de Let's Encrypt).
Recomendado: **2 vCPU y 4–8 GB de RAM**. Con 1 vCPU SQL Server no
cumple su mínimo.

## Primera instalación (unos 30–45 minutos, casi todo esperando)

1. **En tu equipo**, genera el paquete:
   ```bash
   npm run release            # comprueba todo, compila y deja release/munay-AAAAMMDD-HHMM.tar.gz
   ```
2. **Súbelo** al servidor (la IP te la da el panel del proveedor):
   ```bash
   scp release/munay-AAAAMMDD-HHMM.tar.gz root@203.0.113.10:
   ```
3. **Entra por SSH e instala**:
   ```bash
   ssh root@203.0.113.10
   tar -xzf munay-AAAAMMDD-HHMM.tar.gz
   sudo bash munay-AAAAMMDD-HHMM/deploy/instalar.sh
   ```
   Al final te pide crear la **cuenta de administrador** (usuario, nombre y contraseña, que no se
   ve al escribirla). Se hace aquí y no en la web para que nadie pueda crearla antes que tú: los
   robots rastrean las IP nuevas en minutos.
4. Abre `https://203.0.113.10` y entra.

Opciones del instalador (variables delante del comando):

| Variable | Uso |
|---|---|
| `MUNAY_DIRECCION=munay.midominio.com` | Usar un dominio en vez de la IP (apunta antes su DNS a la IP del servidor) |
| `MUNAY_CORREO=tu@correo.com` | Let's Encrypt te avisa si un certificado no se pudiera renovar |
| `MUNAY_SIN_ADMIN=1` | No crear el administrador ahora (después: ver «Comandos útiles») |

El instalador se puede **repetir** sin riesgo: lo que ya está hecho no se rehace y conserva las
contraseñas que generó.

## Llevar tus datos actuales al servidor

1. En SSMS (Windows): botón derecho sobre la base `munay` → *Tareas* → *Copia de seguridad* →
   copia completa a un archivo `.bak`.
2. Súbelo: `scp munay.bak root@203.0.113.10:`
3. En el servidor: `sudo bash /opt/munay/actual/deploy/restaurar.sh /root/munay.bak`

Antes de sustituir nada hace una copia de la base del servidor. Una copia de SQL Server 2022 se
restaura sin problema en 2025 (al revés no). Las cuentas de usuario de munay vienen con los datos.

## Actualizar

```bash
npm run release                                         # en tu equipo
scp release/munay-NUEVA.tar.gz root@203.0.113.10:       # subir
ssh root@203.0.113.10
tar -xzf munay-NUEVA.tar.gz && sudo bash munay-NUEVA/deploy/actualizar.sh
```

1. Hace una copia de la base (`…-antes-de-NUEVA.bak.zst`).
2. Instala la versión nueva junto a la actual.
3. Cambia a ella y reinicia: al arrancar, munay aplica **solo las migraciones que faltan**.
4. Si la versión nueva no arranca, **vuelve sola a la anterior**.

Se guardan las 3 últimas versiones en `/opt/munay/versiones/`.

## Dónde está cada cosa

| Ruta | Contenido |
|---|---|
| `/opt/munay/actual` | Enlace a la versión en uso |
| `/etc/munay/munay.env` | Configuración de producción, contraseñas de la app y `MUNAY_SECRET_KEY`, la llave que cifra la clave de API del agente de IA (root y grupo munay) |
| `/etc/munay/sa.env`, `copia.env` | Contraseñas de `sa` y del login de copias (solo root) |
| `/var/opt/mssql/backup/` | Copias de seguridad |
| `/etc/caddy/Caddyfile` | Se genera desde `deploy/plantillas/Caddyfile`: no lo edites a mano |

**Nunca copies el contenido de `/etc/munay/` a un chat, un correo ni a git.**

`MUNAY_SECRET_KEY` la crea el instalador (o la primera actualización, en instalaciones anteriores) y
no debe cambiarse. Si la pierdes, nada se rompe: vuelve a escribir la clave de API del agente en
Administración → Agente de IA.

## Comandos útiles

```bash
journalctl -u munay -f                              # registros de munay en vivo
systemctl status munay caddy mssql-server           # estado de los servicios
sudo systemctl start munay-copia                    # copia de seguridad ahora
systemctl list-timers munay-copia                   # cuándo es la próxima copia
ls -lh /var/opt/mssql/backup/                       # copias guardadas

# Contraseña olvidada de un usuario de munay / crear el primer administrador más tarde:
cd /opt/munay/actual && sudo bash -c 'set -a; . /etc/munay/munay.env; runuser -u munay -- node dist-server/cli/reset-password.js ana'
cd /opt/munay/actual && sudo bash -c 'set -a; . /etc/munay/munay.env; runuser -u munay -- node dist-server/cli/crear-admin.js'
```

## Copias fuera del servidor

Las copias nocturnas se quedan en el mismo VPS: si el servidor se pierde, se pierden con él.
Activa las **instantáneas automáticas** del panel del proveedor o descarga de vez en cuando la última:

```bash
scp root@203.0.113.10:/var/opt/mssql/backup/munay-*.bak.zst .   # en tu equipo
```

## Recomendado después de instalar: SSH solo con clave

Si entras con contraseña, crea una clave en tu equipo (`ssh-keygen -t ed25519`), cópiala
(`ssh-copy-id root@203.0.113.10`), **comprueba que entras sin contraseña** y solo entonces
desactiva las contraseñas en `/etc/ssh/sshd_config.d/00-solo-clave.conf`:

```
PasswordAuthentication no
KbdInteractiveAuthentication no
```

y `sudo systemctl restart ssh`. El instalador no lo hace solo porque, sin una clave ya copiada,
te quedarías fuera del servidor.
