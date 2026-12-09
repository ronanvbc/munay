# Munay

[![Licencia: AGPL-3.0](https://img.shields.io/badge/licencia-AGPL--3.0-blue)](LICENSE)

**Gestión de proyectos para equipos que quieren tener sus datos en su propio servidor.**
Tablero kanban, issues, actividades, fechas, comentarios e historial completo de cada cambio, con
permisos por grupo y por proyecto. En español, en tiempo real y sin suscripciones.
Además, **ejecuta tus pruebas de Karate desde la web**, en tu propio equipo.

![Tablero de proyectos de Munay](docs/img/tablero.png)

## ¿Para quién es?

- Equipos de desarrollo, QA o producto que organizan su trabajo en proyectos e issues.
- Empresas que **no pueden o no quieren** dejar sus datos en un servicio de terceros.
- Quien necesita saber **quién cambió qué y cuándo** (historial y auditoría).

## Qué puedes hacer

**Organizar el trabajo**
- Tablero kanban y lista, con arrastrar y soltar entre estados que defines tú.
- Proyectos con lead, miembros, prioridad, etiquetas, fecha de inicio y de fin, y barra de progreso.
- Issues numeradas (`GEN-12`), actividades con responsable y fecha límite, y pestañas propias en cada
  proyecto («Diseños», «Riesgos»…).
- Plantillas de proyecto y de issue (reporte de bug, caso de prueba fallido, plan de pruebas…).
- **Automatización QA** con Karate: ver la sección siguiente.

**Colaborar**
- Los cambios llegan **en tiempo real** a todos los que miran el mismo grupo.
- Comentarios con @menciones y reacciones, y una bandeja de avisos (*Inbox*).
- «Mis tareas»: todo lo asignado a ti, en todos tus grupos.
- Texto enriquecido con imágenes pegadas o arrastradas, casillas de tarea y adjuntos (PDF, Office…).

**Controlar quién ve qué**
- Cada grupo tiene sus propios estados, etiquetas y proyectos; quien no pertenece al grupo no lo ve.
- Cada proyecto solo lo ven su lead, sus miembros, quien lo creó y los administradores.
- Historial de cada cambio con su autor, y auditoría de cuentas para administradores.

**Trabajar rápido**
- Paleta de comandos (`Ctrl+K`) y atajos: `C` nuevo proyecto, `I` nueva issue, `G I` Inbox…
- Filtros y vistas guardadas, tema oscuro y claro, y exportación e importación por grupo.

| Página de un proyecto | Tema claro |
|---|---|
| ![Proyecto con lead, miembros, fechas y progreso](docs/img/proyecto.png) | ![Tablero en tema claro](docs/img/tablero-claro.png) |

## Automatización QA con Karate

Registra los repositorios de pruebas de tu equipo y ejecútalos desde Munay, sin abrir ningún editor.

| Qué | Cómo |
|---|---|
| **Catálogo** | Carpetas, features, escenarios, tags, runners y ambientes de **tu** copia local, detectados solos (Maven o Gradle, sin estructura fija). |
| **Qué corre y dónde** | Eliges ambiente y runner, y cada escenario se marca ✔ o ⊘ con el motivo (`@env`, `@envnot`, `@ignore`, filtro de tags del runner). |
| **Ejecutar** | Un botón lanza runner, feature o escenario; ves la salida en vivo, el resumen, qué falló y el reporte HTML. |
| **Configuración local** | Rellenas tu `local.properties` / `.env` desde su plantilla. Las contraseñas no se vuelven a mostrar. |

**Primeros pasos**

1. En **Automatización QA**, registra el repositorio (URL, rama y framework).
2. En su página, descarga el agente `munay-qa.mjs` (necesita Node.js 22+) y ábrelo con el comando que te da la web.
3. Escribe el código de enlace que muestra la terminal y la ruta de tu copia clonada.

**Seguro por diseño:** el agente corre en tu equipo y solo atiende a tu Munay. Tus archivos, tus
credenciales y la salida de las pruebas no pasan por el servidor. La web no envía comandos: solo
indica qué ejecutar, y el agente lo valida.

Si tu proyecto no sigue lo habitual, un `munay-qa.json` opcional ajusta lo detectado. Playwright está
en construcción. Detalle en [docs/automatizacion-qa.md](docs/automatizacion-qa.md).

## Instalación en tu servidor

Necesitas un VPS con **Ubuntu 24.04** (recomendado: 2 vCPU y 4 GB de RAM). No hace falta dominio:
Munay funciona con la IP del servidor y su propio certificado HTTPS.

```bash
npm ci && npm run release                       # en tu equipo: comprueba, compila y empaqueta
scp release/munay-*.tar.gz root@IP-DEL-SERVIDOR:  # súbelo
# en el servidor:
tar -xzf munay-*.tar.gz && sudo bash munay-*/deploy/instalar.sh
```

El instalador deja SQL Server Express, HTTPS (Caddy), firewall, copias de seguridad nocturnas y
actualizaciones automáticas de Ubuntu. Al final te pide crear la cuenta de administrador. Para
actualizar, `deploy/actualizar.sh` hace una copia de la base antes y, si la versión nueva falla,
vuelve sola a la anterior. Guía completa: [deploy/README.md](deploy/README.md).

## Probarlo en tu equipo

Requiere **Node.js 24** y un **SQL Server** (la edición Express es gratuita).

```bash
npm ci
cp .env.example .env    # pon el servidor SQL y su contraseña
npm run dev             # abre http://localhost:5173
```

La base de datos y sus tablas se crean solas al arrancar. La primera vez, la web te pide crear la
cuenta de administrador; desde «Administración» se crean los grupos y las personas.

## Cómo está hecho

React 19 + TypeScript en el navegador, Node.js en el servidor y SQL Server con todo el acceso a datos
en procedimientos almacenados. Solo 6 dependencias en producción y 390+ pruebas automáticas. El agente
local de Karate es un solo archivo de Node.js, sin dependencias.

| Documento | Contenido |
|---|---|
| [Funciones en detalle](docs/funciones.md) | Todo lo que hace la aplicación, pantalla por pantalla |
| [Automatización QA](docs/automatizacion-qa.md) | Karate: agente local, catálogo, qué corre y dónde, ejecutar, `local.properties`, `munay-qa.json` |
| [Seguridad y permisos](docs/seguridad-y-permisos.md) | Grupos, proyectos privados, sesiones, adjuntos, intentos de acceso |
| [Desarrollo](docs/desarrollo.md) | Comandos, estructura del código, reglas de arquitectura y calidad |
| [Base de datos](docs/base-de-datos.md) | Esquema, migraciones y cómo hacer un cambio |
| [Configuración y producción](docs/configuracion.md) | Variables de entorno e instalación manual (Windows, IIS…) |
| [Despliegue en Ubuntu](deploy/README.md) | Instalar, actualizar, copias de seguridad y restaurar |

## Próximamente

- Papelera para recuperar proyectos e issues eliminados.
- Adjuntos en los comentarios y exportación de los adjuntos.
- Sprints (ciclos de trabajo con fecha de inicio y fin).

¿Echas algo en falta? Propónlo en una *issue*.

## Contribuir y seguridad

Se aceptan reportes de errores e ideas; por ahora no se aceptan *pull requests* con código. Los
detalles están en [CONTRIBUTING.md](CONTRIBUTING.md). Si encuentras un fallo de seguridad, avísalo en
privado como explica [SECURITY.md](SECURITY.md). ¿Usas Munay? Cuéntalo en *Discussions*.

## Licencia

Copyright (c) 2026 Ronald Rodriguez O.

Munay es software libre bajo la [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`):

- Puedes usarlo gratis, también en tu empresa y en tu propio servidor.
- Si lo modificas y lo ofreces a otras personas **como servicio web**, debes publicar el código de
  tus cambios con la misma licencia.
- Se ofrece sin garantía (ver la licencia).

¿Necesitas usarlo en condiciones distintas de la AGPL? Escribe al autor para una licencia comercial.
