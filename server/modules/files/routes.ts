import { randomUUID } from 'node:crypto';
import { HttpError } from '../../http/errors';
import { HANDLED, readBody, type RouteDef } from '../../http/request';
import { sniffImage } from '../../security/auth';
import type { AppContext } from '../context';
import { FILE_LIMIT, FILE_TYPES, fileExtension, IMAGE_LIMIT, IMAGE_TYPES } from './limits';

/** Subida y descarga de imágenes y adjuntos. Solo los ven los miembros del grupo dueño. */
export function fileRoutes({ repo, requireGroup, visibleGroupIds }: AppContext): RouteDef[] {
  return [
    [
      'POST',
      '/api/groups/:gid/images',
      'user',
      async (r) => {
        const me = r.user!;
        const groupId = r.params.gid;
        await requireGroup(me, groupId);
        const type = String(r.req.headers['content-type'] ?? '')
          .split(';')[0]
          .trim()
          .toLowerCase();
        if (!IMAGE_TYPES.has(type)) throw new HttpError(415, 'Formato de imagen no admitido (PNG, JPEG, GIF, WebP, AVIF o BMP).');
        const data = await readBody(r.req, IMAGE_LIMIT);
        if (!data.length) throw new HttpError(400, 'La imagen está vacía.');
        // The header is only a claim: the bytes must really be that kind of image.
        if (sniffImage(data) !== type) throw new HttpError(415, 'El archivo no es una imagen válida del tipo indicado.');
        let name = 'imagen';
        try {
          name = decodeURIComponent(String(r.req.headers['x-file-name'] ?? 'imagen')).slice(0, 200) || 'imagen';
        } catch {
          // Keep the default name for malformed encodings.
        }
        const id = randomUUID();
        await repo.insertImage({ id, groupId, name, type, data, createdBy: me.id, now: Date.now() });
        return { id };
      },
    ],

    [
      'POST',
      '/api/groups/:gid/files',
      'user',
      async (r) => {
        const me = r.user!;
        const groupId = r.params.gid;
        await requireGroup(me, groupId);
        let name = 'archivo';
        try {
          name =
            decodeURIComponent(String(r.req.headers['x-file-name'] ?? ''))
              .replace(/[\\/\r\n\t"]/g, '_')
              .slice(0, 200) || 'archivo';
        } catch {
          // Nombre mal codificado: se queda el genérico (y fallará la extensión).
        }
        const type = FILE_TYPES[fileExtension(name)];
        if (!type) throw new HttpError(415, `Tipo de archivo no admitido. Se permiten: ${Object.keys(FILE_TYPES).join(', ')}.`);
        const data = await readBody(r.req, FILE_LIMIT);
        if (!data.length) throw new HttpError(400, 'El archivo está vacío.');
        if (type === 'application/pdf' && data.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HttpError(415, 'El archivo no es un PDF válido.');
        const id = randomUUID();
        await repo.insertAttachment({ id, groupId, name, type, data, createdBy: me.id, now: Date.now() });
        return { id, name, size: data.length };
      },
    ],

    [
      'GET',
      '/api/files/:id',
      'user',
      async (r) => {
        const file = await repo.attachment(r.params.id);
        if (!file || !(await visibleGroupIds(r.user!)).includes(file.group_id)) throw new HttpError(404, 'Archivo no encontrado.');
        const inline = file.type === 'application/pdf' && new URL(r.req.url ?? '/', 'http://x').searchParams.get('descargar') !== '1';
        const data = Buffer.from(file.data!);
        r.res.writeHead(200, {
          'Content-Type': file.type,
          'Content-Length': data.byteLength,
          'Cache-Control': 'private, max-age=31536000, immutable',
          // Las descargas van aisladas; el PDF se abre en el visor del navegador (que no ejecuta su JavaScript).
          ...(inline ? {} : { 'Content-Security-Policy': "default-src 'none'; sandbox" }),
          'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        });
        r.res.end(data);
        return HANDLED;
      },
    ],

    [
      'GET',
      '/api/files/:id/info',
      'user',
      async (r) => {
        const file = await repo.attachmentInfo(r.params.id);
        if (!file || !(await visibleGroupIds(r.user!)).includes(file.group_id)) throw new HttpError(404, 'Archivo no encontrado.');
        return { id: file.id, name: file.name, type: file.type, size: file.size };
      },
    ],

    [
      'GET',
      '/api/images/:id',
      'user',
      async (r) => {
        const img = await repo.image(r.params.id);
        if (!img || !(await visibleGroupIds(r.user!)).includes(img.group_id)) throw new HttpError(404, 'Imagen no encontrada.');
        r.res.writeHead(200, {
          'Content-Type': img.type,
          'Content-Length': img.data.byteLength,
          'Cache-Control': 'private, max-age=31536000, immutable',
          'Content-Security-Policy': "default-src 'none'",
          'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(img.name)}`,
        });
        r.res.end(Buffer.from(img.data));
        return HANDLED;
      },
    ],
  ];
}
