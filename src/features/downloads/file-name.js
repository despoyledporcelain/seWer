/* имя файла: Windows не любит \/:*?"<>| и хвостовые точки */
const ILLEGAL_FS = /[<>:"/\\|?*\x00-\x1f]/g;
const fileNameFor = (artist, title) =>
  (artist && artist !== '—' ? `${artist} - ${title}` : (title || 'track'))
    .replace(ILLEGAL_FS, '_')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim() || 'track';

export { fileNameFor }
