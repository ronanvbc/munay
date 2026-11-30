# Seguridad

## Cómo avisar de una vulnerabilidad

**No la publiques en una issue.** Usa el aviso privado de GitHub: pestaña **Security** del
repositorio → **Report a vulnerability**. Solo el mantenedor verá el reporte.

Incluye, si puedes:

- qué permite hacer (leer datos de otro grupo o proyecto, escalar privilegios, ejecutar código…);
- los pasos o la petición exacta para reproducirlo;
- la versión o el commit de Munay afectado.

## Qué esperar

- Acuse de recibo en unos 7 días.
- Mientras se prepara la corrección, el reporte se mantiene privado.
- Al publicar la corrección se te mencionará como descubridor, si quieres.

## Versiones con soporte

Solo la última versión publicada recibe correcciones de seguridad.

## Alcance

Cuenta como vulnerabilidad todo lo que salte las reglas descritas en el README («Grupos y
permisos»): ver o modificar grupos o proyectos ajenos, saltar el bloqueo de intentos de acceso,
subir archivos que no son lo que dicen ser, CSRF, XSS en el texto enriquecido, etc.
