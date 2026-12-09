# Seguridad y permisos

## Grupos, proyectos y permisos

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
- **Automatización QA**: un repositorio lo ve su grupo, lo registra cualquiera del grupo y lo cambia o
  quita quien lo registró o un administrador (403 para el resto; 404 desde otro grupo). Munay no clona
  ni ejecuta nada en el servidor y rechaza direcciones con usuario o contraseña dentro; la dirección y
  la rama se validan para que el comando `git clone` que ofrece la web sea seguro de pegar
  (`shared/qa.ts`). El catálogo de cada persona lo lee un agente en su propio equipo: solo escucha en
  `127.0.0.1`, comprueba `Host` y `Origin`, se enlaza con un código de un solo uso, no ejecuta nada y no
  envía el contenido de los archivos; el catálogo va del navegador al agente sin pasar por el servidor
  (por eso la CSP permite `connect-src http://127.0.0.1:*`). La configuración local (`local.properties`) se
  edita desde la web pero solo en el equipo: los secretos se escriben y nunca se leen, y solo se escribe
  si git ignora el archivo. Para ejecutar, la web solo envía qué ejecutar (runner, ambiente, feature, tags): el agente
  lo comprueba contra su catálogo y arma él los argumentos, con caracteres seguros. Ver [automatizacion-qa.md](automatizacion-qa.md).
- **Agente de IA**: solo los administradores lo configuran. La clave de API se guarda cifrada
  (AES-256-GCM; la llave `MUNAY_SECRET_KEY` está en la configuración del servidor, no en la base, así
  que una copia de seguridad robada no basta para leerla), nunca vuelve al navegador y no aparece en
  la auditoría ni en los registros. El navegador no habla con la IA: munay hace de intermediario,
  exige `https://` si hay clave (salvo `localhost`), no sigue redirecciones (la clave no puede acabar
  en otro sitio) y limita cada persona a 30 mensajes cada 10 minutos.
- Si cierras la pestaña con cambios aún sin enviar, el navegador te avisa.
