import { useEffect } from 'react';

export const INTERFACE_FONTS = ['Proxima Soft', 'Nunito', 'Rubik', 'Comfortaa', 'Inter', 'IBM Plex Sans'];
export const INTERFACE_FONT_SIZE = { min: 90, max: 110, default: 100 };
export function interfaceFontSize(value) {
  const { min, max, default: fallback } = INTERFACE_FONT_SIZE;
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

export function useInterfaceFontSize(value) {
  const factor = interfaceFontSize(value) / 100;
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--ui-font-scale', String(factor));
    return () => root.style.removeProperty('--ui-font-scale');
  }, [factor]);
}
const customFamily = 'seWer Custom';
const maxFontBytes = 8 * 1024 * 1024;

async function fontStorage(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('sewer-interface-fonts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('fonts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('fonts', mode);
      const request = operation(transaction.objectStore('fonts'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export async function importInterfaceFont(file) {
  if (!/\.ttf$/i.test(file.name) || file.size < 12 || file.size > maxFontBytes) throw new Error('Invalid font file');
  const bytes = await file.arrayBuffer();
  const signature = new DataView(bytes).getUint32(0);
  if (signature !== 0x00010000 && signature !== 0x74727565) throw new Error('Invalid TrueType signature');
  await new FontFace(customFamily, bytes).load();
  const id = crypto.randomUUID();
  await fontStorage('readwrite', fonts => fonts.put(bytes, id));
  return { id, name: file.name.slice(0, 120) };
}

export function useInterfaceFont(selection) {
  const family = INTERFACE_FONTS.includes(selection) ? selection : null;
  const customId = selection?.id;
  useEffect(() => {
    const root = document.documentElement;
    if (family) {
      root.style.setProperty('--ui-font', `"${family}"`);
      return () => root.style.removeProperty('--ui-font');
    }
    if (!customId) return;
    let active = true;
    let face;
    fontStorage('readonly', fonts => fonts.get(customId)).then(async bytes => {
      if (!bytes || !active) return;
      const loaded = await new FontFace(customFamily, bytes).load();
      if (!active) return;
      face = loaded;
      document.fonts.add(face);
      root.style.setProperty('--ui-font', `"${customFamily}"`);
    }).catch(() => {});
    return () => {
      active = false;
      if (face) document.fonts.delete(face);
      root.style.removeProperty('--ui-font');
    };
  }, [family, customId]);
}
