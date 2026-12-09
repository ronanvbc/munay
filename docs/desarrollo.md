# Desarrollo

Cómo poner Munay en marcha en tu equipo, los comandos del día a día, cómo está organizado el código y las reglas que lo mantienen ordenado.

## Puesta en marcha

Requiere Node.js 24 y un SQL Server accesible (por ejemplo SQL Server Express).

```bash
npm install
cp .env.example .env   # y rellena MUNAY_SQL_PASSWORD
npm run dev            # web en http://localhost:5173 y API en el puerto 5174
```

Al arrancar, Munay crea la base (`munay` por defecto) y sus tablas si no existen. La primera vez, la web pide crear la cuenta de **administrador**. Desde «Administración» se crean grupos y usuarios.

Para instancias con nombre (`EQUIPO\SQLEXPRESS`) el servicio **SQL Server Browser** debe estar iniciado y TCP/IP habilitado; si no, usa `equipo,puerto`.

Otros comandos:

```bash
npm run build && npm run preview   # web y servidor compilados (como en producción) con tu configuración local
npm run typecheck                  # revisa los tipos de front, back y shared por separado
npm test                           # las pruebas de base de datos usan bases temporales munay_test_* y se omiten sin .env
npm run lint                       # Biome: errores probables, accesibilidad y formato (no cambia nada)
npm run format                     # Biome: aplica el formato a todo el código
npm run knip                       # Knip: archivos, exportaciones y dependencias que sobran
npm run i18n                       # textos: ninguno escrito a mano en el código, ninguno sin traducir ni sin usar
npm run check                      # todo lo anterior junto: tipos, lint, knip, textos y pruebas (antes de entregar un cambio)
npm run reset-password -- ana    # restablece una contraseña olvidada (la pide sin mostrarla)
npm run crear-admin                # crea el primer administrador desde la terminal (si aún no hay usuarios)
npm run release                    # paquete para el servidor Linux (ver deploy/README.md)
```

Las contraseñas se guardan con scrypt, un hash de un solo sentido: no se pueden leer ni recuperar, solo restablecer.

Mantenimiento automático (al arrancar y cada 6 h): borra sesiones caducadas y notificaciones leídas de más de 90 días, y deja como máximo 500 por persona. Con `MUNAY_PURGE_ORPHAN_IMAGES=1` también borra imágenes y adjuntos que nada usa desde hace más de un día; nunca los de un proyecto o issue eliminados (borrado lógico), porque la base lo impide.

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
segundo), Vitest 5 y TypeScript 5.9. En producción solo se instalan 6 dependencias directas
(`react`, `react-dom`, `lucide-react`, `mssql`, `i18next` y `react-i18next`; ver «Idiomas»).

`.npmrc` protege frente a paquetes maliciosos publicados en npm:
- `min-release-age=7`: solo se instalan versiones publicadas hace **7 días o más**. Los paquetes
  comprometidos se suelen detectar y retirar antes. Para un parche de seguridad urgente:
  `npm install <paquete>@<versión> --min-release-age=0`.
- `ignore-scripts=true`: ningún paquete ejecuta código al instalarse (la vía habitual de esos ataques).
- `engine-strict=true`: npm se niega a instalar si la versión de Node no es la que pide `package.json`.

`npm run audit` busca vulnerabilidades conocidas en las dependencias de producción y comprueba las
firmas del registro de npm. Conviene ejecutarlo antes de cada despliegue.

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
│  │  ├─ qa/          Automatización QA: repositorios de pruebas, su página y su formulario
│  │  ├─ members/  admin/  access/ («Sin acceso»)
│  ├─ components/     interfaz reutilizable sin pantalla propia (menús, selectores, modal,
│  │  │               cabecera de página…); content/ = texto enriquecido, imágenes, visor y adjuntos
│  ├─ lib/            sin interfaz: API, estado global (store.tsx), enrutador sin `#` (router.ts),
│  │                  formatos, Markdown, subida de archivos, preferencias, idiomas (i18n.ts, language.ts)
│  ├─ locales/        los textos de la interfaz: un JSON por área y por idioma (es/, en/)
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
│  │  ├─ qa/          Automatización QA: repositorios de pruebas por grupo
│  │  └─ maintenance.ts
│  ├─ data/           acceso a datos: procedimientos (repo.ts), tablas ↔ espacio de trabajo
│  │                  (workspaceRows.ts) y motor de migraciones (schema.ts)
│  ├─ security/       contraseñas (scrypt), tokens, bloqueo de intentos, verificación de imágenes
│  └─ cli/            comandos: schema (status/update), reset-password, import-sqlite
├─ qa-agent/   AGENTE LOCAL de Automatización QA (Node, sin dependencias): lo ejecuta cada persona en
│              su equipo; lee su copia del repositorio de pruebas y la web le pide el catálogo.
│              Solo importa de shared/ (el contrato web ↔ agente está en shared/qaAgent.ts).
│              Ver docs/automatizacion-qa.md
├─ db/         todo el SQL: migraciones versionadas, vistas y procedimientos
├─ tests/      pruebas de arquitectura (reglas de dependencias entre carpetas, back y front)
├─ deploy/     instalación y actualización en Ubuntu 24.04: instalar.sh, actualizar.sh,
│              copia-seguridad.sh, restaurar.sh y plantillas (systemd, Caddy). Ver deploy/README.md
└─ scripts/    compilación del servidor (build-server.mjs) y del agente (build-agent.mjs), paquete para el servidor (release.mjs)
               y logins SQL de producción
```

**Reglas** (si se rompen, falla `npm run typecheck` o `npm test`):
- Cada lado tiene su configuración de TypeScript: `tsconfig.web.json` (navegador, sin Node),
  `tsconfig.server.json` (Node, sin navegador), `tsconfig.shared.json` (ni uno ni otro) y
  `tsconfig.web-tests.json` / `tsconfig.node.json` para pruebas del front y `vite.config.ts`, y
  `tsconfig.agent.json` para el agente local.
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

## Idiomas

La interfaz está en español e inglés, y cada persona elige el suyo: en la esquina inferior derecha de
las pantallas de acceso o en su menú de usuario (junto al tema). El cambio es instantáneo, se guarda en
su cuenta (la sigue a otro equipo) y la primera vez se usa el idioma del navegador. Lo que escriben
las personas (nombres de proyectos, estados, comentarios…) no se traduce.

**Ningún texto visible se escribe en el código.** El código usa claves en inglés que describen el
significado y los textos viven en `src/locales/<idioma>/<área>.json`:

```tsx
const { t } = useTranslation('auth');            // área = archivo auth.json
<h1>{t(($) => $.login.title)}</h1>               // es: "Inicia sesión" · en: "Log in"
<p>{t(($) => $.profile.usernameNote, { username })}</p>   // "Usuario: @{{username}}…"
```

- **Cambiar un texto:** se edita el JSON de cada idioma; el código no se toca. Para encontrar dónde
  sale un texto de la pantalla, la extensión de VS Code *i18n Ally Next* busca por el texto visible y
  muestra cada texto al lado de su clave.
- **Añadir un texto:** la clave en `es/<área>.json` y en `en/<área>.json`. La clave dice qué es
  (`login.title`), no lo que pone, para que cambiar la redacción no obligue a renombrarla.
- **Frases enteras con huecos** (`"{{who}} movió «{{project}}» a «{{state}}»"`), nunca trozos unidos
  en el código: el orden de las palabras cambia entre idiomas.
- **El servidor no redacta textos para la interfaz:** sus errores llevan un código
  (`shared/errors.ts`, p. ej. `auth.invalidCredentials`) que la web traduce con `errors.json`.
- **Fechas y números** con `Intl` en el idioma elegido (`src/lib/format.ts`).
- **Añadir un idioma:** su código en `shared/languages.ts` y una carpeta en `src/locales/` con los
  mismos archivos.

Qué lo vigila (todo dentro de `npm run check`):
- TypeScript: una clave que no existe o un idioma al que le falta una clave no compilan.
- `npm run i18n` (i18next-cli): `lint` falla si aparece texto escrito a mano en JSX (también dentro
  de los componentes propios) o en `title`, `label`, `aria-label`, `placeholder`…; `status` falla si
  falta una traducción o si sobra una clave sin usar.
- `tests/textos.test.ts`: lo que el lint no ve, las cadenas dentro del código
  (`cond ? 'Sin fecha' : …`, constantes con etiquetas). Busca en los archivos ya pasados a claves
  cadenas con aspecto de texto en español; es una heurística, las excepciones van en su lista
  `ALLOWED` con el motivo.
- `src/lib/i18n.test.ts`: mismas claves y mismos `{{datos}}` en cada idioma, ningún texto vacío, y
  un texto para cada código de error del servidor, cada prioridad, cada estado de issue y cada
  tipo de aviso.

**Datos que se traducen al mostrarlos.** Las prioridades y los estados de un issue se guardan con
su código interno (`alta`, `en_progreso`), que nunca se ve: el texto sale de `common.json`
(`priority.alta`, `issueStatus.en_progreso`). Los avisos del Inbox se guardan como código y datos
(`shared/notify.ts`, p. ej. `{ code: 'projectAssigned', who, project }`) y se redactan con
`inbox.json`; los anteriores a la V009 conservan su texto en español.

**Migración en curso.** Las pantallas se pasan a claves área por área. Lo que todavía tiene texto en
el código está anotado en `i18next-lint-baseline.json`: el lint solo falla con texto *nuevo*. Al
terminar un área, `npm run i18n:baseline` regenera ese archivo, que solo puede encoger.

**Compilación.** `npm run build` revisa los tipos, compila la web en `dist/` y el servidor en
`dist-server/` (JavaScript con esbuild; `mssql` queda como dependencia normal) y el agente local en
`dist-agent/munay-qa.mjs` (un solo archivo sin dependencias, sin minificar para que se pueda leer; el
servidor lo ofrece para descargar y calcula su huella para avisar de versiones nuevas). `npm run dev`
también compila el agente; tras cambiar algo en `qa-agent/`, `npm run build:agent`. En producción se
ejecuta con `node`, sin TypeScript ni herramientas de desarrollo.
