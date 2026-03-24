/** Strip characters unsafe in filenames; ensure .xml suffix. */
export function sanitizeXmlFilename(name) {
  const t = (name || '').trim() || 'references.xml';
  const base = t.replace(/[/\\?%*:|"<>]/g, '') || 'references.xml';
  return /\.xml$/i.test(base) ? base : `${base}.xml`;
}

export function downloadBlobWithFilename(blob, filename) {
  const safe = sanitizeXmlFilename(filename);
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = safe;
  a.click();
  URL.revokeObjectURL(url);
  return safe;
}

/**
 * OS “Save as” dialog (Chrome, Edge). User picks folder + name.
 * @returns {Promise<string|null>} Saved file name, or `null` if API not available.
 * @throws {DOMException} AbortError if user dismisses the dialog.
 */
export async function saveBlobWithFilePicker(blob, suggestedName) {
  if (typeof window.showSaveFilePicker !== 'function') {
    return null;
  }
  const handle = await window.showSaveFilePicker({
    suggestedName: sanitizeXmlFilename(suggestedName),
    types: [{ description: 'XML', accept: { 'application/xml': ['.xml'] } }],
  });
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
  return handle.name || sanitizeXmlFilename(suggestedName);
}
