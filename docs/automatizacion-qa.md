# Automatización QA

La sección **Automatización QA** reúne los repositorios de pruebas automatizadas de cada grupo: dónde
están, qué rama usar y cómo prepararlos en local. Sirve para cualquier equipo y cualquier proyecto de
pruebas; Munay no asume ninguna estructura de carpetas, entorno ni convención concreta.

**Principios**

- **Munay no clona ni ejecuta nada en el servidor.** Cada persona clona el repositorio en su equipo con su
  propio acceso (GitHub, GitLab, Azure DevOps, un servidor propio…).
- **Munay no guarda credenciales.** La dirección del repositorio no puede llevar usuario ni contraseña, y
  las credenciales de las pruebas (archivos de configuración local, variables de entorno) nunca salen del
  equipo de cada persona.
- **Lo ve el grupo; lo cambia quien lo registró.** Cualquier miembro del grupo registra repositorios; solo
  quien lo registró o un administrador puede editarlo o quitarlo. Un repositorio de otro grupo no existe
  para ti (el servidor responde «no encontrado»).

## Frameworks

| Framework | Estado |
|---|---|
| Karate | Disponible |
| Playwright | En construcción: aparece en el formulario, pero todavía no se puede elegir |

La lista vive en `shared/qa.ts` (`QA_FRAMEWORKS` y los que ya funcionan); la web y el servidor usan la
misma regla, así que activar uno nuevo es un cambio en un solo sitio.

## Registrar un repositorio

En **Automatización QA → Añadir repositorio**:

| Campo | Qué poner |
|---|---|
| Nombre | Cómo lo reconoce el equipo («Pruebas de la API»). |
| Grupo | Quién lo ve. No cambia después. |
| Dirección | `https://servidor/equipo/repo.git`, `ssh://…` o `git@servidor:equipo/repo.git`. Sin usuario ni contraseña. |
| Rama | La que se clona por defecto (`main`, `develop`…). |
| Framework | Karate (Playwright, en construcción). |
| Cómo prepararlo | Opcional, en Markdown: requisitos (Java, Maven, Node…), qué archivo de configuración copiar, comandos útiles. |

La página del repositorio muestra sus datos, el comando `git clone --branch <rama> <dirección>` con un
botón «Copiar» y las instrucciones. La dirección y la rama se validan para que ese comando sea seguro
de pegar en cualquier consola (sin espacios, `;`, `&`, `$`, ni ramas que empiecen por `-`).

## Tu copia local (agente `munay-qa`)

En la página de un repositorio, la sección **Tu copia local** muestra el catálogo de pruebas de la copia
que tienes en **tu** equipo: carpetas, features, escenarios, tags, runners y entornos. Solo la ves tú.

Para leer tu disco, la web necesita un pequeño programa que corre en tu equipo: el **agente local**
(`munay-qa.mjs`, un solo archivo de Node.js, sin instalar nada más).

**Primera vez**

1. Instala [Node.js](https://nodejs.org) 22 o superior.
2. En la sección *Tu copia local*, pulsa **Descargar munay-qa.mjs**.
3. Abre una terminal (en Windows, PowerShell) y pega el comando que muestra la web. Supone que el
   navegador lo guardó en Descargas; si no, cambia esa parte de la ruta. Por ejemplo:
   `node "$HOME\Downloads\munay-qa.mjs" --munay https://munay.miempresa.com` (Windows) o
   `node ~/Downloads/munay-qa.mjs --munay https://munay.miempresa.com` (macOS / Linux). Deja la terminal abierta.
4. La terminal muestra un **código de enlace** (p. ej. `K9K-D32`, válido 10 minutos). Pulsa
   **Ya lo abrí, comprobar** y escríbelo en la web.
5. Escribe la **ruta completa** de la carpeta donde clonaste el repositorio (la que tiene `pom.xml`,
   `build.gradle` o `.git`) y pulsa **Vincular carpeta**.

**Las siguientes veces** basta con `node munay-qa.mjs` (recuerda la dirección, el enlace y las carpetas).
**Actualizar** vuelve a leer la carpeta; **Cambiar carpeta** y **Desvincular** no tocan nada de tu disco.

| Opción | Para qué |
|---|---|
| `--munay <dirección>` | La web de Munay a la que atiende. Si cambia, hay que enlazar el navegador de nuevo. |
| `--puerto <n>` | Otro puerto local (por defecto 47821). Indícalo también en la web, en «Puerto del agente». |
| `olvidar` | Desconecta todos los navegadores y olvida las carpetas vinculadas. |
| `--ayuda`, `--version` | Ayuda y versión. |

El agente guarda su configuración en `~/.munay-qa/config.json` (o en la carpeta de `MUNAY_QA_HOME`):
la dirección de Munay, el puerto, las carpetas vinculadas y la **huella** (SHA-256) de cada enlace, nunca
el enlace en sí. Habla en el idioma del equipo (español o inglés; `MUNAY_QA_LANG=es|en` lo fuerza).

### Versiones nuevas

El agente se descarga desde tu propio Munay, así que siempre es el que corresponde a esa versión. Cuando
el servidor se actualiza (una nueva publicación) y tu agente es anterior, la web muestra un aviso
**Hay una versión nueva del agente** con el botón de descarga. «Más tarde» lo oculta hasta la siguiente
versión; la etiqueta junto al título sigue visible. Si el cambio es incompatible (otro protocolo), la
sección no continúa hasta que descargues el nuevo.

### Qué detecta (sin suponer una estructura)

| Qué | Cómo |
|---|---|
| Proyecto | `pom.xml` (Maven) o `build.gradle(.kts)` (Gradle) en la raíz; avisa si no menciona Karate. |
| Features | Todos los `*.feature` del repositorio. La raíz del árbol es la carpeta común a todos. |
| Escenarios | `Scenario` y `Scenario Outline` con su línea y sus tags; los tags de la `Feature` valen para todos sus escenarios. |
| Runners | Clases `*Runner.java`, `*Test.java` o `*IT.java` que lanzan Karate (`Karate.run`, `@Karate.Test`, `Runner.path`…): qué carpetas lanzan, su ambiente por defecto (`karateEnv(System.getProperty("karate.env", "x"))`, o fijo con `karateEnv("x")`) y su filtro de tags (`.tags("~@ignore", …)`). |
| Entornos | `karate-config-<entorno>.js`, las comparaciones con `karate.env` en `karate-config.js`, el **archivo de ambientes** que `karate-config.js` carga con `karate.read(...)` y luego indexa con el ambiente (`envs[env]`; YAML o JSON) y, si existe, `munay-qa.json`. Del archivo de ambientes solo se toman los **nombres** de las claves (primer nivel = ambientes; segundo nivel = lo que contiene cada uno), nunca los valores. |
| Ambiente por defecto | `munay-qa.json` o, si no, `karate.env \|\| 'dev'` / `if (!env) env = 'dev'` en `karate-config.js`. |

Se saltan las carpetas de compilación y dependencias (`target`, `build`, `node_modules`, `.git`…) y los
archivos demasiado grandes. Lo que falte se muestra como aviso, nunca como error.

### `munay-qa.json` (opcional)

Si tu proyecto no sigue lo habitual (entornos en un YAML, carpetas que conviene ocultar, nombres más
claros), añade en la raíz del repositorio un `munay-qa.json`. Todas las claves son opcionales:

```json
{
  "featuresRoot": "src/test/java",
  "envs": ["dev", "qa", "staging"],
  "defaultEnv": "qa",
  "exclude": ["src/test/java/legacy"],
  "labels": { "src/test/java/payments": "Pagos" },
  "envsByFolder": { "src/test/java/payments": ["qa", "staging"] }
}
```

| Clave | Qué hace |
|---|---|
| `featuresRoot` | Carpeta desde la que empieza el árbol. |
| `envs` | Entornos que se suman a los detectados. |
| `defaultEnv` | El entorno marcado «por defecto». |
| `exclude` | Carpetas que no se muestran. |
| `labels` | Nombre visible de una carpeta. |
| `envsByFolder` | En qué ambientes funciona cada carpeta (la más específica manda). Úsalo cuando una parte de las pruebas solo existe en algunos ambientes. |

Las rutas son relativas al repositorio, con `/`, y no pueden salir de él. Si el archivo está mal escrito
se ignora entero y la web lo avisa.

### Qué corre y dónde (panel «Ejecutar»)

Al elegir un **ambiente** y, si quieres, un **runner**, el árbol marca cada escenario: ✔ corre, o ⊘ con
el motivo. «Solo lo que corre» oculta el resto. Las reglas son las de Karate:

| Regla | Efecto |
|---|---|
| `@ignore` | Nunca se ejecuta. |
| `@env=a,b` / `@envnot=a,b` (feature o escenario) | Solo en esos ambientes / en todos menos esos. |
| Filtro de tags del runner (`.tags(...)`) | Cada elemento se cumple a la vez; las comas son «o» y `~` es «no». Los tags de la feature valen para sus escenarios. |
| Carpetas del runner (`Runner.path(...)`) | Fuera de ellas, el runner no lanza nada. |
| `envsByFolder` de `munay-qa.json` | La carpeta solo funciona en esos ambientes. |

Con la mira (⌖) de una feature o un escenario eliges **qué lanzar**. El panel dice cuántos escenarios
correrían y arma el comando para pegarlo en una terminal abierta en la carpeta del repositorio:

```
mvn test "-Dtest=app.login.LoginRunner" "-Dkarate.env=qa" "-Dkarate.options=classpath:app/login/login.feature:65"
```

- Sin runner elegido, se usa el más específico que lanza esa feature.
- Los tags elegidos van en `--tags`. **Karate reemplaza así el filtro del runner** (por ejemplo,
  `~@escritura`); la casilla «Mantener también el filtro del runner» lo añade de nuevo.
- Con Gradle el comando es `./gradlew test --tests "<runner>" …`; el `build.gradle` debe pasar
  `karate.env` y `karate.options` al test (como en la plantilla de Karate).
- Un runner que fija su ambiente (`karateEnv("x")`) no se puede cambiar con `-Dkarate.env`: se avisa.

**Ambientes por carpeta deducidos.** Si dentro de cada ambiente del archivo de ambientes hay claves
que se llaman igual que una carpeta de primer nivel de las pruebas (p. ej. `qa: { billing: … }` y la
carpeta `billing/`), Munay deduce que esa carpeta solo funciona en los ambientes que la tienen y lo
**aplica** al árbol y al panel. Lo que pongas en `envsByFolder` de `munay-qa.json` manda sobre lo
deducido; la sección «Entornos» muestra lo deducido listo para copiar y corregir.

**Runners del ambiente.** Con un ambiente elegido, la lista de runners muestra solo los que tienen al
menos un escenario que corre en él, con cuántos («LoginRunner · 8 escenarios»). «Ver todos» enseña el
resto. Si cambias a un ambiente donde el runner elegido no corre nada, vuelve a «Automático».

### Ejecutar desde Munay

Con el comando armado, **Ejecutar** lo lanza el agente en tu equipo. No hace falta tener abierto
ningún editor (VS Code, IntelliJ…): Karate lo ejecuta Maven o Gradle, que son programas aparte. Solo
tiene que estar abierta la terminal del agente.

- **Encima del árbol aparece la ejecución**: estado (Ejecutando, Pasó, Falló, Error, Detenida), tiempo,
  resumen (escenarios, pasaron, fallaron), «Qué falló» (el bloque `failed features` de Karate) y la
  salida en vivo. La salida sigue el final, salvo que subas a leer.
- **Detener** corta la ejecución y sus procesos hijos (Maven arranca otro Java para las pruebas).
- **Abrir reporte** abre `target/karate-reports/karate-summary.html` (o `build/…` con Gradle) de esa
  ejecución con el navegador predeterminado.
- Una ejecución a la vez por agente. Si cierras el agente (Ctrl+C), también se detiene lo que corría.
- **Confirmación:** si eliges tags y desmarcas «Mantener también el filtro del runner», se pide
  confirmar, porque pueden correr pruebas que el runner excluye a propósito (p. ej. `~@escritura`).
- Si prefieres tu terminal, «O cópialo para una terminal» sigue dando el comando.

**Qué Maven o Gradle usa:** el wrapper del repositorio (`mvnw`, `gradlew`) si existe; si no, el
indicado en `MUNAY_QA_MAVEN` / `MUNAY_QA_GRADLE` (ruta completa) al abrir el agente; si no,
`MAVEN_HOME` / `GRADLE_HOME`; y si no, el del `PATH`. Java tiene que estar instalado como para
ejecutarlo desde una terminal.

**Seguridad de la ejecución**

- **La web nunca envía un comando.** Envía qué runner, ambiente, feature, línea y tags; el agente
  vuelve a leer el repositorio y comprueba que cada dato exista en su catálogo. Los tags deben tener
  forma de tag. Después arma él los argumentos.
- Cada argumento solo puede tener letras, números y `_ . : / @ ~ , = -` (y el espacio de `--tags`):
  nada de comillas, `$`, `%`, `&`, `|`, `<`, `>`, `^` ni `!`. Se lanza sin consola intermedia; en
  Windows, un `mvn.cmd` exige `cmd.exe`, y ahí cada argumento va entre comillas.
- La salida queda solo en la memoria del agente y se lee desde el navegador; no pasa por el servidor
  de Munay ni se guarda en disco. Puede contener lo que tus pruebas impriman (si tu proyecto enmascara
  contraseñas y tokens en el log, como recomienda Karate, también quedan enmascarados aquí).

### Configuración local (`local.properties`, `.env`…)

Debajo de «Ejecutar», el panel **Configuración local** rellena el archivo con usuarios, contraseñas y
conexiones que cada persona tiene en su copia y que no se sube a git.

- **Qué archivos:** los que el proyecto declara con una plantilla junto a ellos:
  `local.properties.example` → `local.properties`, `.env.example` → `.env` (también `.sample`,
  `.template` y `.dist`, hasta 4 carpetas de profundidad). Sin plantilla no aparece nada.
- **Claves:** las de la plantilla, en su orden y con el comentario que las precede; las comentadas
  (`# clave=`) son opcionales. Las que solo están en tu archivo también aparecen.
- **Estado:** «Falta» si una obligatoria no tiene valor; «Valor de ejemplo» si sigue con el de la
  plantilla. «Solo pendientes» muestra solo esas.
- **Por ambiente:** con la convención `<ambiente>.<clave>` (p. ej. `qa.db.password`), cada clave
  muestra sus variantes y «Solo para un ambiente» añade una. Un prefijo cuenta como ambiente solo si
  el resto se parece a las demás claves, para no confundir una aplicación que se llama como un
  ambiente.
- **Guardar** cambia solo las líneas de esas claves y deja igual el resto del archivo (comentarios,
  orden, fin de línea y bytes). Una clave nueva se coloca junto a su familia. En `.properties` lo que
  no es ASCII se escribe como `\uXXXX`, porque Java lee estos archivos en ISO-8859-1. Si el archivo no
  existe, se crea copiando la plantilla.
- **Si vuelves a clonar en otra carpeta** y usas «Cambiar carpeta», el panel ofrece **copiar el
  archivo de la carpeta anterior**. Un `git pull` no lo toca: git no modifica archivos ignorados.

**Seguridad de este panel**

- Las claves que parecen secretas (`password`, `pwd`, `token`, `secret`, `api_key`, `credential`,
  `…key`) **se escriben pero nunca se leen**: el agente no devuelve su valor y la web solo muestra
  «•••••• guardada». La web rechaza una respuesta que traiga el valor de una clave secreta.
- **Solo se escribe si git ignora el archivo** (`git check-ignore`) o si la carpeta no es un
  repositorio. Un archivo ya subido a git no está ignorado aunque figure en `.gitignore`. Así no se
  termina subiendo una contraseña por error.
- Los valores van del navegador al agente de tu equipo; **no pasan por el servidor de Munay** ni se
  guardan en su base de datos.
- Solo se escribe en archivos con plantilla y dentro de la carpeta vinculada (sin enlaces
  simbólicos). Las claves y los valores se validan (nombre, longitud, sin caracteres nulos).

### Seguridad del agente

- **Solo escucha en tu equipo** (`127.0.0.1`) y rechaza peticiones con otro `Host` (evita que una web
  ajena se haga pasar por tu equipo, el llamado *DNS rebinding*).
- **Solo atiende a tu Munay:** comprueba el `Origin` exacto; cualquier otra página que visites recibe un
  rechazo y el navegador no le deja leer la respuesta.
- **Enlace con código de un solo uso:** caduca a los 10 minutos y cambia tras usarse o tras 5 intentos
  fallidos. A cambio, el navegador recibe un enlace propio; el agente solo guarda su huella.
- **Solo ejecuta cuando lo pides con «Ejecutar»**, con las reglas de la sección anterior. Para el catálogo lee `*.feature`, `*.java`, `karate-config*.js`, el archivo de
  compilación, `munay-qa.json` y el archivo de ambientes que `karate-config.js` indexa con el
  ambiente (de este, solo los nombres de las claves). Envía nombres, rutas, tags y títulos, **no el
  contenido** de los archivos.
- **La configuración local** (`local.properties`, `.env`) solo se lee y se escribe desde su panel,
  con las reglas de arriba: los secretos nunca salen del equipo y solo se escribe si git ignora el
  archivo.
- **El catálogo no pasa por el servidor de Munay:** va directo de tu navegador a tu equipo. La web lo
  comprueba (forma y límites) antes de mostrarlo.
- Para hablar con el agente, la política de seguridad de la web permite conexiones a
  `http://127.0.0.1:*` y `http://localhost:*`. Si tu Munay no usa HTTPS (salvo en tu propio equipo), el
  navegador puede bloquear esa conexión: la web lo avisa.

## Qué viene después

| Fase | Qué hace |
|---|---|
| 1 · Registro (hecha) | Repositorios por grupo, comando para clonar e instrucciones. |
| 2 · Agente local + catálogo (hecha) | Lo descrito arriba. |
| 2.5 · Qué corre y dónde (hecha) | Ambientes del archivo de ambientes, reglas de Karate, comando para copiar y configuración local (`local.properties`) desde la web. |
| 3 · Ejecutar (hecha) | Lanzar un runner, feature, escenario o tags en tu equipo desde la web, con la salida en vivo, detener y reporte. |
| 4 · Historial | Ejecuciones anteriores y crear un issue a partir de un escenario que falla. |
