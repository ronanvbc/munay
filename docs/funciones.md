# Funciones en detalle

![Issues de un proyecto](img/issues.png)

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
- **Importar / Exportar** JSON por grupo (incluye imágenes, comentarios e historial).
- Tema oscuro y claro, con una transición en forma de ola que parte del botón pulsado.
- Los campos de contraseña tienen un ojo para ver lo que se escribe.
