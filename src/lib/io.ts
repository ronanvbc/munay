import type { ExportedImage } from '../../shared/importExport';
import type { Id } from '../../shared/types';

export const imageUrl = (id: Id) => `/api/images/${encodeURIComponent(id)}`;

export function downloadFile(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadJson = (filename: string, data: unknown) => downloadFile(filename, JSON.stringify(data, null, 2), 'application/json');

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Downloads the stored images and embeds them as data URLs for an export file. */
export async function exportImages(ids: Id[]): Promise<Record<Id, ExportedImage>> {
  const out: Record<Id, ExportedImage> = {};
  for (const id of ids) {
    const res = await fetch(imageUrl(id), { credentials: 'same-origin' });
    if (!res.ok) continue;
    const blob = await res.blob();
    const name = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('content-disposition') ?? '')?.[1];
    out[id] = { name: name ? decodeURIComponent(name) : 'imagen', type: blob.type, dataUrl: await blobToDataUrl(blob) };
  }
  return out;
}

const csvCell = (v: string) => `"${v.replace(/"/g, '""')}"`;

/** CSV with a BOM so spreadsheet apps detect UTF-8 accents. */
export const toCsv = (header: string[], rows: string[][]) => `﻿${[header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n')}`;
