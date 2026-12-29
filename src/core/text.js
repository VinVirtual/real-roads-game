// Street names come from a public map that anyone can edit. Treat them as untrusted text everywhere.

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\uffff]/g;

/** One tidy line of text: no control or direction-changing characters, limited length. */
export function cleanName(value, max = 80) {
  if (typeof value !== 'string') return '';
  const flat = value.normalize('NFC').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
  const chars = Array.from(flat);
  return chars.length > max ? chars.slice(0, max - 1).join('').trimEnd() + '…' : flat;
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** For the rare place that must build an HTML string. The game itself only uses textContent. */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

/** JSON that is safe inside a <script> element. */
export function scriptJson(value) {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

/** Comparison key: ignores case, accents, punctuation and spacing. */
export function nameKey(value) {
  return cleanName(value, 200).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
