// ─── Normalize pasted text (Word/Docs smart punctuation, spacing) ───────────
export function normalizeReferenceText(s) {
  if (!s) return '';
  return String(s)
    .replace(/\u00A0/g, ' ')
    .replace(/\u200B/g, '')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .join('\n')
    .trim();
}

/** Stable hash for cache keys (djb2-ish, 32-bit). */
export function hashRefString(s) {
  const t = normalizeReferenceText(s);
  let h = 5381;
  for (let i = 0; i < t.length; i++) {
    h = (h * 33) ^ t.charCodeAt(i);
  }
  return (h >>> 0).toString(16);
}

// ─── Parse raw reference text into individual ref strings ─────────────────
export function parseReferenceLines(text) {
  if (!text.trim()) return [];
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const refs = [];
  let current = '';

  // Handles: [1], 1. 1) 1:
  const numPattern = /^(\[\d+\]|\d+[.):\s]\s{0,2})/;

  for (const line of lines) {
    if (numPattern.test(line)) {
      if (current.trim()) refs.push(normalizeReferenceText(current.trim()));
      current = line;
    } else {
      current = current ? current + ' ' + line : line;
    }
  }
  if (current.trim()) refs.push(normalizeReferenceText(current.trim()));

  return refs.length > 0 ? refs : lines.map(normalizeReferenceText);
}

// ─── Extract all <ref>…</ref> blocks from a raw XML string ────────────────
export function splitXMLRefs(text) {
  const matches = [...text.matchAll(/<ref\s[^>]*>[\s\S]*?<\/ref>/g)];
  return matches.map(m => m[0].trim());
}

// ─── Detect citation type from XML ────────────────────────────────────────
export function detectType(xml) {
  const m = xml.match(/citation-type="(\w+)"/);
  return m ? m[1] : 'unknown';
}

/** Plain text inside a <ref> block — no tags (for previews). */
export function xmlRefToPlainText(xmlString) {
  if (!xmlString || !String(xmlString).trim()) return '';
  const raw = String(xmlString).trim();
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw, 'text/xml');
    if (doc.querySelector('parsererror')) {
      return stripXmlTagsToPlainText(raw);
    }
    const root = doc.querySelector('nlm-citation') || doc.querySelector('ref') || doc.documentElement;
    const text = (root && root.textContent) || '';
    return text.replace(/\s+/g, ' ').trim();
  } catch {
    return stripXmlTagsToPlainText(raw);
  }
}

function stripXmlTagsToPlainText(s) {
  return s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

// ─── Syntax-highlight XML for display ─────────────────────────────────────
export function highlightXML(xml) {
  return xml
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/&lt;(\/?[\w-]+)(.*?)&gt;/g, (_, tag, attrs) => {
      const aH = attrs.replace(
        /([\w:-]+)="([^"]*)"/g,
        '<span class="xml-attr">$1</span>=<span class="xml-val">"$2"</span>'
      );
      return `<span class="xml-tag">&lt;${tag}${aH}&gt;</span>`;
    });
}

// ─── Build full XML download string ───────────────────────────────────────
export function buildFullXML(xmlBlocks) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<ref-list>\n${xmlBlocks.join('\n')}\n</ref-list>`;
}

// ─── Estimate time for N refs ──────────────────────────────────────────────
export function estimateTime(refCount, batchSize, delayMs) {
  const batches = Math.ceil(refCount / batchSize);
  const pauseTotal = (batches - 1) * delayMs;
  const apiTime = batches * 6000; // ~6s per batch estimate
  const totalSec = Math.round((pauseTotal + apiTime) / 1000);
  if (totalSec < 60) return `~${totalSec}s`;
  return `~${Math.ceil(totalSec / 60)}min`;
}
