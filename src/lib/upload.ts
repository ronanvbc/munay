import i18next from 'i18next';
import type { Id } from '../../shared/types';
import { api } from './api';

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp'];
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Debe coincidir con FILE_TYPES del servidor. */
export const FILE_EXTENSIONS = [
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'odt',
  'ods',
  'csv',
  'txt',
  'md',
  'json',
  'xml',
  'sql',
  'log',
  'zip',
  'rar',
  '7z',
  'eml',
  'msg',
];

const MB = 1024 * 1024;

/** Uploads one image to the group and returns its id. Throws with a readable message (current language). */
export async function uploadImage(groupId: Id, file: File): Promise<Id> {
  const t = i18next.getFixedT(null, 'common');
  if (!IMAGE_TYPES.includes(file.type)) throw new Error(t(($) => $.upload.notImage, { name: file.name }));
  if (file.size > MAX_IMAGE_BYTES) throw new Error(t(($) => $.upload.tooBig, { name: file.name, size: MAX_IMAGE_BYTES / MB }));
  const { id } = await api.post<{ id: Id }>(`/api/groups/${groupId}/images`, file, {
    'content-type': file.type,
    'x-file-name': encodeURIComponent(file.name || 'imagen-pegada.png'),
  });
  return id;
}

/** Sube un archivo que no es imagen (PDF, Excel…) como adjunto del grupo. */
export async function uploadFile(groupId: Id, file: File): Promise<Id> {
  const t = i18next.getFixedT(null, 'common');
  const ext = /\.([a-z0-9]{1,8})$/i.exec(file.name)?.[1].toLowerCase() ?? '';
  if (!FILE_EXTENSIONS.includes(ext)) throw new Error(t(($) => $.upload.typeNotAllowed, { name: file.name, types: FILE_EXTENSIONS.join(', ') }));
  if (file.size > MAX_FILE_BYTES) throw new Error(t(($) => $.upload.tooBig, { name: file.name, size: MAX_FILE_BYTES / MB }));
  const { id } = await api.post<{ id: Id }>(`/api/groups/${groupId}/files`, file, {
    'content-type': 'application/octet-stream',
    'x-file-name': encodeURIComponent(file.name),
  });
  return id;
}

const clean = (name: string) => name.replace(/[[\]\n]/g, '').slice(0, 120);

export const imageMarkdown = (name: string, id: Id) => `![${clean(name).slice(0, 80)}](img:${id})`;
export const fileMarkdown = (name: string, id: Id) => `[${clean(name) || 'archivo'}](file:${id})`;

export const isImage = (f: File) => IMAGE_TYPES.includes(f.type);
export const imageFiles = (list: FileList | null | undefined) => [...(list ?? [])].filter((f) => f.type.startsWith('image/'));
