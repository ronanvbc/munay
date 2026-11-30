# Munay

[![Licencia: AGPL-3.0](https://img.shields.io/badge/licencia-AGPL--3.0-blue)](LICENSE)

Gestión de proyectos por grupos y estados, con historial completo. Aplicación web propia: React + TypeScript en el cliente y un servidor Node con SQL Server que aplica los permisos.

## Puesta en marcha (local)

Requiere Node.js 24 y un SQL Server accesible (por ejemplo SQL Server Express).

```bash
npm install
cp .env.example .env   # y rellena MUNAY_SQL_PASSWORD
npm run dev            # web en http://localhost:5173 y API en el puerto 5174
```

Al arrancar, Munay crea la base (`munay` por defecto) y sus tablas si no existen. La primera vez, la web pide crear la cuenta de **administrador**. Desde «Administración» se crean grupos y usuarios.

Para instancias con nombre (`EQUIPO\SQLEXPRESS`) el servicio **SQL Server Browser** debe estar iniciado y TCP/IP habilitado; si no, usa `equipo,puerto`.

Si vienes de la versión con SQLite, copia tus datos una vez (usuarios, contraseñas, proyectos e imágenes):

```bash
npm run import-sqlite  # lee data/munay.db; no escribe en una base que ya tenga usuarios
```

Otros comandos:

```bash
npm run build && npm run preview   # web y servidor compilados (como en producción) con tu configuración local
npm run typecheck                  # revisa los tipos de front, back y shared por separado
npm test                           # las pruebas de base de datos usan bases temporales munay_test_* y se omiten sin .env
npm run lint                       # Biome: errores probables, accesibilidad y formato (no cambia nada)
npm run format                     # Biome: aplica el formato a todo el código
npm run knip                       # Knip: archivos, exportaciones y dependencias que sobran
npm run check                      # todo lo anterior junto: tipos, lint, knip y pruebas (antes de entregar un cambio)
npm run reset-password -- ana    # restablece una contraseña olvidada (la pide sin mostrarla)
npm run crear-admin                # crea el primer administrador desde la terminal (si aún no hay usuarios)
npm run release                    # paquete para el servidor Linux (ver deploy/README.md)
```

Las contraseñas se guardan con scrypt, un hash de un solo sentido: no se pueden leer ni recuperar, solo restablecer.

Mantenimiento automático (al arrancar y cada 6 h): borra sesiones caducadas y notificaciones leídas de más de 90 días, y deja como máximo 500 por persona. Con `MUNAY_PURGE_ORPHAN_IMAGES=1` también borra imágenes y adjuntos que nada usa desde hace más de un día; nunca los de un proyecto o issue eliminados (borrado lógico), porque la base lo impide.

## Base de datos: esquema, vistas y procedimientos

El código **no contiene consultas SQL**: `server/data/repo.ts` solo invoca procedimientos almacenados. Todo el SQL vive en `db/`:

```
db/
├── migrations/      VERSIONADAS: tablas e índices. Se aplican una vez, en orden.
│   ├── V001__esquema_inicial.sql … V004__clave_de_grupo.sql
│   ├── V005__modelo_relacional.sql
│   ├── V006__fechas_de_proyecto.sql   (fecha de inicio y de fin, opcionales)
│   └── V007__miembros_de_proyecto.sql (quién ve cada proyecto)
└── programmable/    REPETIBLES: vistas y procedimientos (CREATE OR ALTER). Se reaplican al cambiar.
    ├── 10_vistas.sql          (incluye vw_projects, vw_issues, vw_history para seguimiento)
    ├── 20_usuarios.sql
    ├── 30_grupos.sql
    ├── 40_actividad.sql
    ├── 50_adjuntos.sql
    └── 60_espacio_trabajo.sql (usp_workspace_get / usp_workspace_save)
```

**Modelo relacional (V005).** Cada entidad tiene su tabla y sus claves foráneas (49 en total):

```
groups_ ─┬─ workflow_states ── projects ─┬─ issues ─┬─ issue_labels ── labels
         ├─ labels                       │          ├─ issue_images ── images
         ├─ templates ── template_labels │          └─ comments (opcional por issue)
         ├─ memberships ── users         ├─ activities ── activity_images
         ├─ images / attachments         ├─ sections ── section_images
         ├─ notifications                ├─ comments ─┬─ comment_mentions ── users
         └─ history ─────────────────────┘            └─ comment_reactions ── users
users ── creador / responsable / quién eliminó (projects, issues), autor (comments), actor (history, audit)
```

- Las tablas de un grupo usan clave `(group_id, id)` y claves foráneas compuestas: la base garantiza
  que una issue no lleve una etiqueta o una imagen de otro grupo.
- **Borrado lógico**: proyectos e issues eliminados quedan con `deleted_at` y `deleted_by`. El historial
  siempre apunta a filas reales y se sabe quién eliminó qué (`vw_projects`, `usp_project_deleted_list`).
- Sin borrados en cascada: eliminar un grupo lo hace `usp_group_delete`, de hijos a padres, en una transacción.
- `GEN-12` es único para siempre (`uq_issues_number`), aunque la issue se elimine.
- La aplicación trabaja con el espacio de trabajo del grupo en memoria; al guardar solo envía los
  proyectos que cambiaron.
- Para seguir el trabajo desde SSMS: `SELECT * FROM dbo.vw_issues WHERE group_key = 'GEN'`,
  `SELECT * FROM dbo.vw_projects WHERE deleted_at IS NOT NULL`, `SELECT * FROM dbo.vw_history`.

Lo aplicado queda registrado en `dbo.schema_migrations` (archivo, checksum, fecha y login). Cada archivo se ejecuta en una transacción y los lotes se separan con `GO`, como en SSMS.

```bash
npm run schema:status    # qué falta aplicar (no cambia nada)
npm run schema:update    # crea la base si no existe y aplica lo pendiente
```

`npm run dev` y `npm start` hacen lo mismo al arrancar (desactívalo con `MUNAY_AUTO_MIGRATE=0`). Por eso, en un servidor nuevo basta con configurar `.env.production` y ejecutar `npm start`: se crean la base, las tablas, las vistas y los procedimientos.

**Cómo hacer un cambio**
- Nueva columna, tabla o índice → archivo nuevo con el siguiente número (hoy sería `db/migrations/V008__descripcion.sql`). Nunca edites uno ya aplicado: `schema:update` lo detecta (por checksum) y se detiene.
- Cambiar o añadir un procedimiento o vista → edita o añade un archivo en `db/programmable/` y llámalo desde `repo.ts`.

**Datos.** El esquema viaja con el código; **los datos no**. Una base nueva empieza vacía y pide crear el administrador. Para llevar datos de un servidor a otro, haz un backup (`.bak`) y restáuralo en el destino, y después ejecuta `npm run schema:update`.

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
[`deploy/README.md`](deploy/README.md). En resumen:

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

## Calidad del código

- **Biome** (`biome.jsonc`) revisa el código (errores probables, React, accesibilidad) y lo formatea:
  2 espacios, comillas simples, líneas de hasta 160 caracteres y finales de línea LF, también en
  Windows. Cada regla desactivada tiene su motivo escrito en `biome.jsonc`; las excepciones puntuales
  van en el código con un comentario `biome-ignore` que explica por qué.
- **Knip** (`knip.json`) avisa de archivos, exportaciones y dependencias sin usar. Así «pocas
  dependencias» se comprueba en cada `npm run check`, no depende de la memoria de nadie.
- Las dos son herramientas de desarrollo: no se instalan en el servidor (`npm ci --omit=dev`).

## Dependencias y actualizaciones

Versiones actuales: Node **≥ 22.12** (recomendado 24), React 19, Vite 8 (compila en menos de un
segundo), Vitest 5 y TypeScript 5.9. En producción solo se instalan 4 dependencias directas
(`react`, `react-dom`, `lucide-react`, `mssql`).

`.npmrc` protege frente a paquetes maliciosos publicados en npm:
- `min-release-age=7`: solo se instalan versiones publicadas hace **7 días o más**. Los paquetes
  comprometidos se suelen detectar y retirar antes. Para un parche de seguridad urgente:
  `npm install <paquete>@<versión> --min-release-age=0`.
- `ignore-scripts=true`: ningún paquete ejecuta código al instalarse (la vía habitual de esos ataques).
- `engine-strict=true`: npm se niega a instalar si la versión de Node no es la que pide `package.json`.

`npm run audit` busca vulnerabilidades conocidas en las dependencias de producción y comprueba las
firmas del registro de npm. Conviene ejecutarlo antes de cada despliegue.

## Grupos y permisos

- Cada grupo tiene sus propios estados, etiquetas, proyectos, imágenes e historial.
- Un miembro solo ve los grupos a los que pertenece; para él, los demás no existen (el servidor responde «no encontrado»).
- Solo se puede asignar o mencionar a personas del mismo grupo, y solo se pueden adjuntar imágenes del propio grupo.
- **Proyectos privados a su equipo**: un proyecto solo lo ven su **lead** (el responsable; al crearlo es
  quien lo crea), sus **miembros**, quien lo creó y los administradores. Para el resto del grupo no
  existe: el servidor lo quita de lo que envía (también su historial) y responde 404 a cualquier acción
  sobre él. Lead y miembros solo los cambian el lead (o quien lo creó si no tiene lead) y los
  administradores; los miembros se eligen entre las personas del grupo. Al ceder el lead, el anterior
  queda como miembro. Las actividades e issues solo se asignan a quien ve el proyecto, y nadie recibe
  avisos de un proyecto que no ve. «Solicitar acceso» a un proyecto del propio grupo avisa a su lead y
  a los administradores. La regla está en `shared/projectAccess.ts`.
- Los administradores ven y gestionan todos los grupos, usuarios y la auditoría.
- **Autoría**: un proyecto solo lo puede eliminar quien lo creó (o un administrador). Para los demás el
  botón aparece desactivado con el motivo, y el servidor responde 403 si se intenta igualmente. Lo
  mismo con los comentarios.
- **Direcciones legibles**: `/grupo/GEN`, `/proyecto/portal-web-89fcbd25aea1` (con `/issues`, `/actividades` o `/historial` para abrir esa pestaña), `/issue/GEN-12/corregir-login`.
  Cada grupo tiene una clave corta (editable en Administración) y cada issue un número correlativo
  que no se reutiliza. Los enlaces antiguos con `#/…` se redirigen solos.
- **Sin acceso**: si abres una dirección de algo que no puedes ver, aparece «No tienes acceso» con
  el botón «Solicitar acceso», que avisa a los administradores en su Inbox. La pantalla no distingue
  «no existe» de «no tienes permiso» (un enlace no sirve para averiguar qué hay en otros grupos) y se
  abre sola en cuanto te dan acceso. Máximo 5 solicitudes cada 10 minutos por persona.
- Todo se comprueba en el servidor en cada petición; ocultar algo en la interfaz no es la única barrera.
- Las reglas viven en una sola tabla de capacidades (`shared/permissions.ts`) que usan el servidor para
  autorizar y la interfaz para ocultar lo que no corresponde: roles, alcance (workspace o grupo),
  «autor o administrador» para los comentarios y textos de rechazo ya redactados.

Seguridad: contraseñas con scrypt, sesión en cookie `HttpOnly` + `SameSite=Lax`, cabecera anti-CSRF obligatoria en escrituras, validación de cada acción y Content-Security-Policy. Además:

- **Intentos de acceso**: bloqueo de 1 minuto tras 5 fallos en una cuenta y de 15 minutos para una dirección que acumula 30 fallos (aunque pruebe usuarios distintos). Los bloqueos quedan en la auditoría.
- **Sin enumeración de usuarios**: un usuario inexistente tarda lo mismo en rechazarse que uno real.
- **Sesiones**: cambiar tu contraseña cierra tus demás sesiones; desactivar una cuenta o restablecer su contraseña corta también sus conexiones en vivo.
- **Imágenes verificadas**: el servidor comprueba la firma de los bytes; un archivo que no es la imagen que dice ser se rechaza (subida e importación).
- **Adjuntos**: solo extensiones de una lista (PDF, Word, Excel, PowerPoint, CSV, TXT, ZIP, correos…; nunca `.exe`, `.html`, `.svg` ni `.js`), 25 MB como máximo, un PDF debe empezar por `%PDF-`. Se descargan como archivo (`Content-Disposition: attachment`) y el PDF se abre aislado (`sandbox`).
- **Instalación inicial** a prueba de dos peticiones simultáneas; como máximo 8 conexiones en vivo por persona.
- Si cierras la pestaña con cambios aún sin enviar, el navegador te avisa.

## Funciones

- **Tablero y lista** por grupo, con arrastrar y soltar entre estados personalizables. Los cambios llegan en tiempo real a todos los que miran el grupo.
  El tablero también funciona en «Proyectos» y en las vistas con **varios grupos**: los estados que se
  llaman igual comparten columna (sin distinguir mayúsculas ni acentos) y un estado propio de un grupo
  aparece detrás del que lo precede en ese grupo (`src/features/projects/columns.ts`). Al arrastrar, el
  proyecto cambia de estado dentro de su grupo; las columnas que su grupo no tiene se atenúan. Cada
  tarjeta muestra grupo, avance (actividades hechas + issues cerrados), prioridad, responsable, issues,
  actividades, comentarios y última actualización. El diseño elegido (tablero o lista) se recuerda.
- **Proyecto**: descripción, actividades (responsable, fecha, notas), issues y **botones personalizados** (pestañas propias). Propiedades: estado, prioridad, responsable, etiquetas y **fechas de inicio y fin** (opcionales, también al crearlo; el fin no puede ser anterior al inicio, lo comprueban la interfaz, `shared/logic.ts` y la base). Debajo, cuántos días quedan o desde cuándo está vencido, y una barra de progreso (actividades hechas + issues cerrados). La tarjeta del tablero muestra la fecha de fin, en rojo si venció con trabajo pendiente.
- **La pestaña abierta va en la dirección** (`/proyecto/portal-web-…/issues`, `/actividades`, `/historial`): desde una issue, el enlace al proyecto vuelve a «Issues».
- **Issues con página propia**: título, descripción, propiedades (estado, prioridad, responsable, etiquetas), actividad y comentarios.
- **Crear con plantillas**: diálogos de «Nuevo issue» (`I`) y «Nuevo proyecto» (`C`) con título, descripción, todas las propiedades y selector de plantilla. Las plantillas de proyecto crean además actividades, issues y secciones. Cada grupo trae plantillas (reporte de bug, caso de prueba fallido, plan de pruebas QA…), se gestionan en «Plantillas» y cualquier issue o proyecto se puede «Guardar como plantilla».
- **Texto enriquecido** (Markdown): títulos, listas, casillas de tarea que se marcan con un clic, negrita, código y enlaces. El editor trabaja por bloques: escribes texto y las imágenes y archivos se ven como lo que son (sin código tipo `![img.png](img:…)` ni botón de «Vista previa»).
- **Imágenes**: se pegan, arrastran o adjuntan dentro del texto (descripciones, notas, secciones y comentarios). Un clic las abre en un visor a pantalla completa (flechas para pasar entre ellas, `Esc` para cerrar). Solo las ven los miembros del grupo.
- **Adjuntos**: botón «Adjuntar» (o pegar/arrastrar) en descripciones y notas. Cada archivo aparece como tarjeta con icono, `nombre.ext`, tipo y tamaño; el PDF se abre en otra pestaña y el resto se descarga. (La caja de comentarios aún solo admite imágenes.)
- **Comentarios** con @menciones y reacciones.
- **Inbox**: avisos cuando te asignan algo, te mencionan, comentan tu trabajo o lo mueven.
- **Mis tareas**: issues, actividades y proyectos asignados a ti en todos tus grupos.
- **Navegación**: barra lateral con Inbox, Mis tareas, *Espacio de trabajo* (Proyectos, Vistas, Miembros y, para administradores, Administración), tus vistas guardadas y cada grupo desplegable con sus Proyectos y Tareas. La página de un grupo tiene pestañas «Proyectos | Tareas» y el menú «Ajustes del grupo» (estados, etiquetas, plantillas, historial, importar/exportar). «Miembros» muestra rol, grupos, última vez y quién está en línea.
- **Issues numeradas** por grupo (`GEN-12`), visibles en listas, ruta de navegación y título de la pestaña. El panel de un proyecto muestra quién lo creó.
- **Título de la pestaña** según dónde estás, con los avisos sin leer: `Inbox (3) · Munay`, `GEN-12 Corregir login · Portal web · Munay`.
- **Filtros y vistas guardadas** (responsable, prioridad, etiqueta, texto; tablero o lista). Los filtros
  se describen en una tabla (`shared/filters.ts`) que produce la coincidencia, los chips de «filtro
  activo» y la normalización al guardar, así la vista guardada y la interfaz no pueden discrepar.
- **Tiempo real con secuencia**: cada evento lleva un número (`seq`) y un `id` de SSE; el cliente
  descarta el eco de sus propias escrituras y se pone al día al reconectar, en vez de recargar todo.
- **Sin conexión**: si una escritura falla por red o por un 5xx, la acción se conserva y se reintenta
  con espera creciente (también al volver la conexión). Un rechazo 4xx descarta solo esa acción y
  recupera el estado del servidor; se avisa en pantalla mientras la cola está detenida.
- **Paleta Ctrl+K** (o `/`), que busca también personas, y atajos: `I` nuevo issue, `C` nuevo proyecto, `G I` Inbox, `G M` Mis tareas, `G P` Proyectos, `G V` Vistas, `G E` Miembros, `?` ayuda.
- **Historial** por proyecto y por grupo con autor de cada cambio, búsqueda y CSV; **auditoría** de cuentas y grupos para administradores.
- **Importar / Exportar** JSON por grupo (incluye imágenes, comentarios e historial). Acepta archivos de la versión anterior.
- Tema oscuro y claro, con una transición en forma de ola que parte del botón pulsado.
- Los campos de contraseña tienen un ojo para ver lo que se escribe.

## Estructura

Un solo repositorio y, en producción, un solo proceso que sirve la API y la web. Por dentro, cada lado
está separado y las fronteras las vigilan el compilador y una prueba de arquitectura.

```
munay/
├─ src/        FRONT (React + Vite). Solo puede importar de shared/.
│  ├─ main.tsx        arranque
│  ├─ app/            une la aplicación: App.tsx (página según la dirección, atajos), barra lateral,
│  │                  paleta de comandos, título de la pestaña (title.ts) y tema (theme.ts)
│  ├─ features/       una carpeta por área, con sus páginas y piezas propias:
│  │  ├─ auth/        inicio de sesión, instalación, cuenta
│  │  ├─ inbox/       notificaciones
│  │  ├─ issues/      detalle de issue, «Mis tareas», crear issue, lista de issues de un proyecto
│  │  ├─ projects/    proyectos: lista, tablero, detalle, actividades, crear proyecto
│  │  ├─ groups/      página del grupo y su configuración (estados, etiquetas, historial,
│  │  │               importar/exportar), tareas del grupo
│  │  ├─ templates/   plantillas: panel, selector, «Guardar como plantilla»
│  │  ├─ views/       vistas guardadas
│  │  ├─ comments/    comentarios
│  │  ├─ members/  admin/  access/ («Sin acceso»)
│  ├─ components/     interfaz reutilizable sin pantalla propia (menús, selectores, modal,
│  │  │               cabecera de página…); content/ = texto enriquecido, imágenes, visor y adjuntos
│  ├─ lib/            sin interfaz: API, estado global (store.tsx), enrutador sin `#` (router.ts),
│  │                  formatos, Markdown, subida de archivos, preferencias
│  └─ styles/         CSS repartido por tema; index.css los importa EN ORDEN (la cascada depende de él)
├─ shared/     COMÚN a los dos lados: tipos, acciones como función pura `apply()`, validación,
│              permisos (permissions.ts), filtros, direcciones legibles (routes.ts), notificaciones,
│              importación/exportación. No usa nada del navegador ni de Node.
├─ server/     BACK (Node). Nunca importa de src/.
│  ├─ index.ts        arranque (puerto, entorno, revisión de producción)
│  ├─ app.ts          une las piezas (≈70 líneas): esquema, datos, módulos y servidor HTTP
│  ├─ config.ts       configuración por entorno (.env / .env.production)
│  ├─ http/           servidor HTTP sin lógica de negocio: rutas, CSRF, sesión → usuario, errores,
│  │                  archivos estáticos con CSP
│  ├─ modules/        la API por áreas; cada una declara sus rutas y recibe el contexto común
│  │  ├─ context.ts   reglas transversales: grupos visibles, miembros, auditoría, sesión
│  │  ├─ auth/        sesión, instalación inicial, inicio/cierre de sesión, perfil
│  │  ├─ groups/      datos iniciales, acciones sobre el grupo, Inbox, importación de archivos de Munay
│  │  ├─ files/       imágenes y adjuntos (tipos y límites en limits.ts)
│  │  ├─ access/      «Solicitar acceso»
│  │  ├─ events/      tiempo real (SSE) y presencia
│  │  ├─ admin/       usuarios, grupos y auditoría
│  │  └─ maintenance.ts
│  ├─ data/           acceso a datos: procedimientos (repo.ts), tablas ↔ espacio de trabajo
│  │                  (workspaceRows.ts) y motor de migraciones (schema.ts)
│  ├─ security/       contraseñas (scrypt), tokens, bloqueo de intentos, verificación de imágenes
│  └─ cli/            comandos: schema (status/update), reset-password, import-sqlite
├─ db/         todo el SQL: migraciones versionadas, vistas y procedimientos
├─ tests/      pruebas de arquitectura (reglas de dependencias entre carpetas, back y front)
├─ deploy/     instalación y actualización en Ubuntu 24.04: instalar.sh, actualizar.sh,
│              copia-seguridad.sh, restaurar.sh y plantillas (systemd, Caddy). Ver deploy/README.md
└─ scripts/    compilación del servidor (build-server.mjs), paquete para el servidor (release.mjs)
               y logins SQL de producción
```

**Reglas** (si se rompen, falla `npm run typecheck` o `npm test`):
- Cada lado tiene su configuración de TypeScript: `tsconfig.web.json` (navegador, sin Node),
  `tsconfig.server.json` (Node, sin navegador), `tsconfig.shared.json` (ni uno ni otro) y
  `tsconfig.web-tests.json` / `tsconfig.node.json` para pruebas del front y `vite.config.ts`.
  `tsc -b` las revisa todas.
- `tests/architecture.test.ts`: el front no importa del servidor ni de Node; `shared/` no depende de
  ningún lado; `server/http` no conoce los módulos; `server/data` no conoce HTTP ni módulos; solo
  `app.ts` une las rutas de los módulos.
- En el front las dependencias van en un solo sentido: `app/ → features/ → components/ → lib/ → shared/`.
  `lib/` y `components/` no conocen ningún área; un área solo usa otra si está declarada en
  `FEATURE_DEPS` (`tests/architecture.test.ts`), esa tabla no puede tener ciclos y ningún archivo del
  front puede formar un ciclo de imports. Hoy: `issues → comments, templates`;
  `projects → issues, comments, templates`; `views → projects`; `groups → projects, issues, templates`.
  Si dos áreas acaban necesitándose mutuamente, lo compartido baja a `components/` o `lib/`.
- Para añadir un área nueva a la API: carpeta en `server/modules/<area>/routes.ts` que exporte
  `<area>Routes(app)` y añadirla en `app.ts`. En el front: carpeta en `src/features/<area>/`, su
  página enlazada desde `app/App.tsx` y su entrada en `FEATURE_DEPS`.
- Estilos: cada archivo de `src/styles/` empieza con su sección; uno nuevo se añade a `index.css` en
  el lugar que le corresponde en la cascada (los de pantallas pequeñas van después de lo que ajustan).

**Compilación.** `npm run build` revisa los tipos, compila la web en `dist/` y el servidor en
`dist-server/` (JavaScript con esbuild; `mssql` queda como dependencia normal). En producción se
ejecuta con `node`, sin TypeScript ni herramientas de desarrollo.

## Pendientes

Ideas ofrecidas y aún no hechas (por orden de propuesta):

- Regla de autoría para eliminar issues (como ya existe para proyectos).
- Papelera: recuperar lo eliminado (el borrado ya es lógico, falta la interfaz).
- Adjuntos en los comentarios.
- Exportar también los adjuntos (hoy se exporta el contenido, no los archivos).
- Sprints (ciclos de trabajo con fecha de inicio y fin).
- Producción: primer despliegue real en el VPS (ver `deploy/README.md`) y, después, SSH solo con clave.
- **Antes del primer despliegue:** el servidor alojará también otras webs/APIs. Hoy `instalar.sh` y
  `actualizar.sh` reescriben `/etc/caddy/Caddyfile` entero (borrarían los otros sitios): pasar a
  `/etc/caddy/sitios/munay.caddy` + `import sitios/*` en el Caddyfile, sin tocar los demás archivos.
  Usar dominio (subdominios por servicio) en vez de solo IP.

## Licencia

Copyright (c) 2026 Ronald Rodriguez O.

Munay es software libre: puedes usarlo, estudiarlo, modificarlo y redistribuirlo bajo los términos
de la [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`).

En pocas palabras:

- Puedes usarlo gratis, también en tu empresa y en tu propio servidor.
- Si lo modificas y lo ofreces a otras personas **como servicio web**, debes publicar el código de
  tus cambios con la misma licencia y avisar a sus usuarios de dónde descargarlo.
- Se ofrece sin garantía (ver la licencia).

¿Necesitas usar Munay en condiciones distintas de la AGPL? Escribe al autor para una licencia
comercial. Cómo contribuir: [CONTRIBUTING.md](CONTRIBUTING.md) · Avisos de seguridad:
[SECURITY.md](SECURITY.md). ¿Usas Munay? Cuéntalo en *Discussions*.
