function textOf(el, tag) {
  const n = el.querySelector(tag);
  return n ? (n.textContent || '').trim() : '';
}

function ensure(parent, tag) {
  let n = parent.querySelector(tag);
  if (!n) {
    n = parent.ownerDocument.createElement(tag);
    parent.appendChild(n);
  }
  return n;
}

function firstYearFromDateParts(parts) {
  if (!Array.isArray(parts) || !parts.length || !Array.isArray(parts[0])) return '';
  return String(parts[0][0] || '').trim();
}

function extractDoi(raw) {
  const m = String(raw || '').match(/\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+\b/i);
  return m ? m[0] : '';
}

function extractPmid(raw) {
  const m = String(raw || '').match(/\bPMID[:\s\]]*\s*(\d{5,12})\b/i);
  return m ? m[1] : '';
}

function isIncompleteXml(xml) {
  if (!xml) return true;
  try {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    if (doc.querySelector('parsererror')) return true;
    const c = doc.querySelector('nlm-citation');
    if (!c) return true;
    const type = c.getAttribute('citation-type') || '';
    const hasTitle = !!textOf(c, 'article-title') || !!textOf(c, 'chapter-title');
    const hasSource = !!textOf(c, 'source');
    const hasYear = !!textOf(c, 'year');
    const hasAuthor = c.querySelectorAll('person-group name').length > 0;
    if (type === 'web') return !hasYear || !c.querySelector('ext-link');
    return !hasTitle || !hasSource || !hasYear || !hasAuthor;
  } catch {
    return true;
  }
}

async function fetchCrossref(refText, doi) {
  const url = doi
    ? `https://api.crossref.org/works/${encodeURIComponent(doi)}`
    : `https://api.crossref.org/works?rows=1&query.bibliographic=${encodeURIComponent(refText)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
  const data = await res.json();
  const msg = data?.message || {};
  return doi ? msg : (Array.isArray(msg.items) ? msg.items[0] : null);
}

async function fetchPubmed(refText, pmid) {
  let id = pmid;
  if (!id) {
    const esearch = await fetch(
      `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=1&term=${encodeURIComponent(refText)}`
    );
    if (!esearch.ok) throw new Error(`PubMed search HTTP ${esearch.status}`);
    const s = await esearch.json();
    id = s?.esearchresult?.idlist?.[0] || '';
  }
  if (!id) return null;
  const esummary = await fetch(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${encodeURIComponent(id)}`
  );
  if (!esummary.ok) throw new Error(`PubMed summary HTTP ${esummary.status}`);
  const sum = await esummary.json();
  return sum?.result?.[id] || null;
}

function applyAuthorNames(citation, authors) {
  if (!Array.isArray(authors) || !authors.length) return;
  if (citation.querySelector('person-group name')) return;
  const pg = citation.ownerDocument.createElement('person-group');
  pg.setAttribute('person-group-type', 'author');
  authors.forEach((a) => {
    const family = (a.family || a.name || '').trim();
    if (!family) return;
    const name = citation.ownerDocument.createElement('name');
    const sur = citation.ownerDocument.createElement('surname');
    sur.textContent = family;
    name.appendChild(sur);
    const given = (a.given || '').trim();
    if (given) {
      const gn = citation.ownerDocument.createElement('given-names');
      gn.textContent = given;
      name.appendChild(gn);
    }
    pg.appendChild(name);
  });
  if (pg.childNodes.length) citation.insertBefore(pg, citation.firstChild);
}

function fillFromCrossref(citation, work) {
  if (!work) return;
  if (!textOf(citation, 'article-title') && !textOf(citation, 'chapter-title')) {
    const t = Array.isArray(work.title) ? work.title[0] : '';
    if (t) ensure(citation, 'article-title').textContent = t;
  }
  if (!textOf(citation, 'source')) {
    const src = Array.isArray(work['container-title']) ? work['container-title'][0] : '';
    if (src) ensure(citation, 'source').textContent = src;
  }
  if (!textOf(citation, 'year')) {
    const y =
      firstYearFromDateParts(work['published-print']?.['date-parts']) ||
      firstYearFromDateParts(work.published?.['date-parts']) ||
      firstYearFromDateParts(work.created?.['date-parts']);
    if (y) ensure(citation, 'year').textContent = y;
  }
  if (!textOf(citation, 'volume') && work.volume) ensure(citation, 'volume').textContent = String(work.volume);
  if (!textOf(citation, 'issue') && work.issue) ensure(citation, 'issue').textContent = String(work.issue);
  if (!textOf(citation, 'fpage') && work.page) {
    const [f, l] = String(work.page).split('-').map((s) => s.trim());
    if (f) ensure(citation, 'fpage').textContent = f;
    if (l && !textOf(citation, 'lpage')) ensure(citation, 'lpage').textContent = l;
  }
  if (!citation.querySelector('pub-id[pub-id-type="doi"]') && work.DOI) {
    const doi = citation.ownerDocument.createElement('pub-id');
    doi.setAttribute('pub-id-type', 'doi');
    doi.textContent = String(work.DOI);
    citation.appendChild(doi);
  }
  applyAuthorNames(citation, work.author);
}

function fillFromPubmed(citation, rec) {
  if (!rec) return;
  if (!textOf(citation, 'article-title') && rec.title) ensure(citation, 'article-title').textContent = rec.title;
  if (!textOf(citation, 'source') && rec.fulljournalname) ensure(citation, 'source').textContent = rec.fulljournalname;
  if (!textOf(citation, 'year') && rec.pubdate) {
    const y = String(rec.pubdate).match(/\b(19|20)\d{2}\b/);
    if (y) ensure(citation, 'year').textContent = y[0];
  }
  if (!textOf(citation, 'volume') && rec.volume) ensure(citation, 'volume').textContent = String(rec.volume);
  if (!textOf(citation, 'issue') && rec.issue) ensure(citation, 'issue').textContent = String(rec.issue);
  if (!textOf(citation, 'fpage') && rec.pages) {
    const [f, l] = String(rec.pages).split('-').map((s) => s.trim());
    if (f) ensure(citation, 'fpage').textContent = f;
    if (l && !textOf(citation, 'lpage')) ensure(citation, 'lpage').textContent = l;
  }
  if (!citation.querySelector('pub-id[pub-id-type="pmid"]') && rec.uid) {
    const pmid = citation.ownerDocument.createElement('pub-id');
    pmid.setAttribute('pub-id-type', 'pmid');
    pmid.textContent = String(rec.uid);
    citation.appendChild(pmid);
  }
}

export async function correctReferenceXml(xml, rawReferenceText) {
  if (!xml) return { changed: false, xml };
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) return { changed: false, xml };
  const citation = doc.querySelector('nlm-citation');
  if (!citation) return { changed: false, xml };

  const currentDoi = textOf(citation, 'pub-id[pub-id-type="doi"]') || extractDoi(rawReferenceText);
  const currentPmid = textOf(citation, 'pub-id[pub-id-type="pmid"]') || extractPmid(rawReferenceText);
  const before = new XMLSerializer().serializeToString(doc);

  const errors = [];
  try {
    const work = await fetchCrossref(rawReferenceText, currentDoi);
    fillFromCrossref(citation, work);
  } catch (e) {
    errors.push(e.message);
  }
  try {
    const pub = await fetchPubmed(rawReferenceText, currentPmid);
    fillFromPubmed(citation, pub);
  } catch (e) {
    errors.push(e.message);
  }

  const after = new XMLSerializer().serializeToString(doc);
  return { changed: before !== after, xml: after, errors };
}

export function findCorrectionCandidates(cards) {
  return cards
    .filter((c) => c.xml && (c.status === 'done' || c.status === 'missing' || c.status === 'error'))
    .map((c) => c.index)
    .filter((i, idx, arr) => arr.indexOf(i) === idx);
}

export { isIncompleteXml };
