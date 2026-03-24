function esc(s) {
  if (s == null || s === '') return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function authorNamesXml(authors) {
  if (!authors?.length) return '';
  const inner = authors
    .map((a) => {
      const gn = (a.givenNames || '').trim();
      if (gn) {
        return `<name><surname>${esc(a.surname)}</surname><given-names>${esc(gn)}</given-names></name>`;
      }
      return `<name><surname>${esc(a.surname)}</surname></name>`;
    })
    .join('');
  return `<person-group person-group-type="author">${inner}</person-group>`;
}

function optionalTag(tag, value) {
  const v = (value ?? '').toString().trim();
  if (!v) return '';
  return `<${tag}>${esc(v)}</${tag}>`;
}

function pubDoi(doi) {
  const d = (doi ?? '').toString().trim();
  if (!d) return '';
  return `<pub-id pub-id-type="doi">${esc(d)}</pub-id>`;
}

function pubPmid(pmid) {
  const p = (pmid ?? '').toString().trim();
  if (!p) return '';
  return `<pub-id pub-id-type="pmid">${esc(p)}</pub-id>`;
}

/**
 * Build one <ref id="rN">…</ref> block from structured JSON.
 */
export function buildSingleRefXml(entry) {
  const label = Number(entry.label);
  const n = Number.isFinite(label) ? label : 1;
  const type = (entry.citationType || '').toLowerCase();
  const pg = authorNamesXml(entry.authors);

  let inner = '';

  switch (type) {
    case 'journal': {
      inner += pg;
      inner += optionalTag('article-title', entry.articleTitle);
      inner += optionalTag('source', entry.source);
      inner += optionalTag('year', entry.year);
      inner += optionalTag('volume', entry.volume);
      inner += optionalTag('issue', entry.issue);
      inner += optionalTag('fpage', entry.fpage);
      inner += optionalTag('lpage', entry.lpage);
      inner += pubDoi(entry.doi);
      inner += pubPmid(entry.pmid);
      return `<ref id="r${n}">\n  <label>${n}</label>\n  <nlm-citation citation-type="journal">\n    ${inner.trim()}\n  </nlm-citation>\n</ref>`;
    }
    case 'book': {
      inner += pg;
      const ch = (entry.chapterTitle || '').trim();
      const art = (entry.articleTitle || '').trim();
      if (ch) inner += `<chapter-title>${esc(ch)}</chapter-title>`;
      else if (art) inner += `<article-title>${esc(art)}</article-title>`;
      inner += optionalTag('source', entry.source);
      inner += optionalTag('publisher-loc', entry.publisherLoc);
      inner += optionalTag('publisher-name', entry.publisherName);
      inner += optionalTag('year', entry.year);
      inner += optionalTag('fpage', entry.fpage);
      inner += optionalTag('lpage', entry.lpage);
      inner += pubDoi(entry.doi);
      return `<ref id="r${n}">\n  <label>${n}</label>\n  <nlm-citation citation-type="book">\n    ${inner.trim()}\n  </nlm-citation>\n</ref>`;
    }
    case 'confproc': {
      inner += pg;
      inner += optionalTag('article-title', entry.articleTitle);
      inner += optionalTag('source', entry.source);
      const cc = (entry.confComment || '').trim();
      if (cc) inner += `<comment>${esc(cc)}</comment>`;
      inner += pubDoi(entry.doi);
      return `<ref id="r${n}">\n  <label>${n}</label>\n  <nlm-citation citation-type="confproc">\n    ${inner.trim()}\n  </nlm-citation>\n</ref>`;
    }
    case 'web': {
      inner += optionalTag('year', entry.year);
      const url = (entry.webUrl || '').trim();
      if (url) {
        const eu = esc(url);
        inner += `<comment>Available from: <ext-link xmlns:xlink="http://www.w3.org/1999/xlink" ext-link-type="uri" xlink:href="${eu}">${eu}</ext-link></comment>`;
      }
      return `<ref id="r${n}">\n  <label>${n}</label>\n  <nlm-citation citation-type="web">\n    ${inner.trim()}\n  </nlm-citation>\n</ref>`;
    }
    case 'thesis': {
      inner += pg;
      inner += optionalTag('article-title', entry.articleTitle);
      inner += optionalTag('source', entry.source);
      inner += optionalTag('year', entry.year);
      return `<ref id="r${n}">\n  <label>${n}</label>\n  <nlm-citation citation-type="thesis">\n    ${inner.trim()}\n  </nlm-citation>\n</ref>`;
    }
    case 'patent': {
      inner += pg;
      inner += optionalTag('article-title', entry.articleTitle);
      inner += optionalTag('patent', entry.patent);
      inner += optionalTag('year', entry.year);
      return `<ref id="r${n}">\n  <label>${n}</label>\n  <nlm-citation citation-type="patent">\n    ${inner.trim()}\n  </nlm-citation>\n</ref>`;
    }
    default: {
      inner += pg;
      inner += optionalTag('article-title', entry.articleTitle);
      inner += optionalTag('source', entry.source);
      inner += optionalTag('year', entry.year);
      return `<ref id="r${n}">\n  <label>${n}</label>\n  <nlm-citation citation-type="journal">\n    ${inner.trim()}\n  </nlm-citation>\n</ref>`;
    }
  }
}

/**
 * @param {object[]} references - parsed JSON references array from the model
 * @param {{ idx:number, cacheKey:string }[]} batchItems - uncached items in API order
 * @returns {{ idx:number, xml:string|null, positional:boolean, cacheKey:string }[]}
 */
export function jsonReferencesToResults(references, batchItems) {
  const list = Array.isArray(references) ? references : [];
  const byLabel = new Map();
  for (const r of list) {
    if (r && r.label != null) byLabel.set(Number(r.label), r);
  }

  return batchItems.map(({ idx, cacheKey }, pos) => {
    const n = idx + 1;
    let entry = byLabel.get(n);
    let positional = false;
    if (!entry && list[pos]) {
      entry = list[pos];
      positional = true;
    }
    if (!entry) {
      return { idx, xml: null, positional: false, cacheKey };
    }
    try {
      const xml = buildSingleRefXml({ ...entry, label: n });
      return { idx, xml, positional, cacheKey };
    } catch {
      return { idx, xml: null, positional: false, cacheKey };
    }
  });
}
