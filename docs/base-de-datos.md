# Base de datos

El código **no contiene consultas SQL**: `server/data/repo.ts` solo invoca procedimientos almacenados. Todo el SQL vive en `db/`:

```
db/
├── migrations/      VERSIONADAS: tablas e índices. Se aplican una vez, en orden.
│   ├── V001__esquema_inicial.sql … V004__clave_de_grupo.sql
│   ├── V005__modelo_relacional.sql
│   ├── V006__fechas_de_proyecto.sql   (fecha de inicio y de fin, opcionales)
│   ├── V007__miembros_de_proyecto.sql (quién ve cada proyecto)
│   ├── V008__idioma_de_usuario.sql    (idioma de la interfaz de cada persona)
│   ├── V009__avisos_traducibles.sql   (los avisos guardan qué pasó, no la frase)
│   ├── V010__agente_ia.sql            (configuración del agente de IA, clave cifrada)
│   └── V011__automatizacion_qa.sql    (repositorios de pruebas automatizadas de cada grupo)
└── programmable/    REPETIBLES: vistas y procedimientos (CREATE OR ALTER). Se reaplican al cambiar.
    ├── 10_vistas.sql          (incluye vw_projects, vw_issues, vw_history para seguimiento)
    ├── 20_usuarios.sql
    ├── 30_grupos.sql
    ├── 40_actividad.sql
    ├── 50_adjuntos.sql
    ├── 60_espacio_trabajo.sql (usp_workspace_get / usp_workspace_save)
    ├── 70_agente.sql          (configuración del agente de IA)
    └── 80_automatizacion_qa.sql (repositorios de automatización QA)
```

**Modelo relacional (V005).** Cada entidad tiene su tabla y sus claves foráneas (49 en total):

```
groups_ ─┬─ workflow_states ── projects ─┬─ issues ─┬─ issue_labels ── labels
         ├─ labels                       │          ├─ issue_images ── images
         ├─ templates ── template_labels │          └─ comments (opcional por issue)
         ├─ memberships ── users         ├─ activities ── activity_images
         ├─ images / attachments         ├─ sections ── section_images
         ├─ notifications                ├─ comments ─┬─ comment_mentions ── users
         ├─ qa_repos (repositorios de pruebas; los borra usp_group_delete con el grupo)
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
- Nueva columna, tabla o índice → archivo nuevo con el siguiente número (hoy sería `db/migrations/V012__descripcion.sql`). Nunca edites uno ya aplicado: `schema:update` lo detecta (por checksum) y se detiene.
- Cambiar o añadir un procedimiento o vista → edita o añade un archivo en `db/programmable/` y llámalo desde `repo.ts`.

**Datos.** El esquema viaja con el código; **los datos no**. Una base nueva empieza vacía y pide crear el administrador. Para llevar datos de un servidor a otro, haz un backup (`.bak`) y restáuralo en el destino, y después ejecuta `npm run schema:update`.
