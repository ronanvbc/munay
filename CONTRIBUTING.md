# Cómo contribuir a Munay

Gracias por tu interés. Munay es un proyecto pequeño mantenido por una sola persona.

## Qué se acepta por ahora

- **Reportes de errores**: abre una *issue* con los pasos para reproducirlo, qué esperabas, qué
  pasó, tu sistema operativo, la versión de Node y la de SQL Server.
- **Ideas y propuestas**: abre una *issue* o una conversación en *Discussions* y cuéntanos el
  problema que quieres resolver antes de proponer una solución.
- **¿Usas Munay?** Cuéntalo en *Discussions*: es la única forma de saber quién lo usa (Munay no
  envía datos de uso a nadie).

## Qué no se acepta todavía

**Por ahora no se aceptan *pull requests* con código.** Munay se distribuye con licencia AGPL-3.0
y su autor quiere conservar la posibilidad de ofrecer también una licencia comercial (doble
licencia). Para eso todo el código tiene que ser suyo. Cuando se abran las contribuciones de código
se pedirá firmar un acuerdo de contribución (CLA) antes de aceptar la primera.

Si encuentras un fallo de seguridad, **no abras una issue pública**: sigue [SECURITY.md](SECURITY.md).

## Antes de enviar un reporte

```bash
npm ci
npm run check   # tipos, lint, código sin usar y pruebas
```

Si el error aparece con `npm run check` en verde, indícalo en el reporte.
