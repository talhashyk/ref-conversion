// API keys for LLM fallback chain: DeepSeek → Gemini → Claude.
// Set at least one locally (do not commit real keys to public repos).
// DeepSeek: https://platform.deepseek.com  ·  Gemini: https://aistudio.google.com/apikey  ·  Claude: https://console.anthropic.com
export const DEEPSEEK_API_KEY = '';
export const GEMINI_API_KEY = 'AIzaSyBDJYtEGetbKI0Z2LEsB6H4P-v3KPkiHR0';
export const CLAUDE_API_KEY = '';

export const DEEPSEEK_MODEL = 'deepseek-chat';
/** Try a model your Anthropic key supports (e.g. claude-3-5-sonnet-20241022, claude-sonnet-4-20250514). */
export const CLAUDE_MODEL = 'claude-3-5-sonnet-20241022';

// ─── Gemini models (tried in order within the Gemini step) ────────────────
export const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
];

// ─── Batch settings ────────────────────────────────────────────────────────
export const BATCH_SIZE = 20;
export const RATE_LIMIT_DELAY_MS = 8000;
/** Extra random delay (0…n ms) added between batch API calls. */
export const BATCH_DELAY_JITTER_MS = 2000;
export const LARGE_REF_WARN_THRESHOLD = 50;

/** Max combined 429 / model-switch backoffs per full Convert run (shared across batches). */
export const GEMINI_MAX_429_BUDGET_PER_RUN = 24;
export const RATE_LIMIT_BACKOFF_BASE_MS = 2000;
export const RATE_LIMIT_BACKOFF_CAP_MS = 32000;

/** Log approximate prompt size per API batch (dev toggle). */
export const LOG_BATCH_PROMPT_STATS =
  typeof process !== 'undefined' && process.env && process.env.NODE_ENV !== 'production';

// ─── Example references ───────────────────────────────────────────────────
export const EXAMPLE_REFS = `1. Zhang Y., Li Z., Zhao Z., Li Y., Liu Z., Sun S. Mesoporous carbon in biomedicine: Modification strategies and biocompatibility. Carbon 2023;212:118121. doi:10.1016/j.carbon.2023.118121
2. https://stemcures.com/adipose-vs-bone-marrow-stem-cells/ (2024)
3. Guo Z., Fu Z.L., Fan S.M., Wen Y. A bearing ring under lubrication structure for an aero-engine. C.N. Patent CN116255247 A, 2023.
4. Mitrovic R.M., Miskovic Z.Z., Djukic M.B., Bakic G.M. Statistical correlation between vibration characteristics, surface temperatures and service life of rolling bearings. Elsevier, 2016, pp. 2338-2346.
5. Wang H.W. Aircraft engine rolling bearing fault diagnosis and prediction key technology research. M.S. thesis, Nanjing University of Aeronautics and Astronautics, Nanjing, China, 2017.
6. Rajeshwari B.S., Dakshayini M. Optimized service level agreement based workload balancing strategy for cloud environment. Advance Computing Conference (IACC), Banglore, India, 2015, pp. 160-165. doi:10.1109/IADCC.2015.7154690`;

// ─── JSON extraction prompt (structured output → XML built in code) ───────
export const SYSTEM_PROMPT_JSON = `You extract academic references into structured JSON ONLY (no markdown, no XML in the response).

For each reference block you are given:
- A 1-based index N — you MUST set "label": N exactly.
- "citationType" must be one of: journal, book, confproc, web, thesis, patent.

FIELD RULES:
- authors: array of { surname, givenNames }. Parse carefully; include every author as separate objects. givenNames can be initials with periods (e.g. Y. or Y.Z.).
- Omit empty or unknown fields from the JSON (do not output empty strings for unknown data).
- doi: only the DOI path (e.g. 10.1016/…), not a full URL unless that is all you have.
- pmid: populate when the text contains [PMID: 12345678] or “PMID: …” anywhere (check all lines).
- journal: volume(issue): split 74(3) into volume "74", issue "3"; if no issue, omit issue.
- pages: a single page or article number (e.g. 118121, e3128) goes in fpage only; use lpage only for a true range (e.g. 12-34).
- book chapter: if “In:” implies a book chapter, put the chapter/paper title in chapterTitle and the book title in source. For a whole book without a chapter, use articleTitle for the book title (no chapterTitle).
- confproc: put venue/year/pages text in confComment.
- web: set webUrl to the primary URL; year if known.
- thesis: source is the degree + university + location line; articleTitle is the thesis title.
- patent: patent is like "C.N. Patent CN116255247 A"; articleTitle is the patent title.

Return JSON with top-level key "references": [ ... ] with one object per input reference, same count and order.`;

// ─── Legacy XML-in-text prompt (kept for reference; app uses JSON path) ──
export const SYSTEM_PROMPT = `You are an expert academic reference XML converter. Convert a reference into structured XML following this exact schema.

RULES:
1. Detect the type: journal, book, confproc, web, thesis, or patent
2. Output ONLY raw XML — no markdown, no explanation, no backticks
3. Use the ref id and label number passed to you
4. Follow these exact templates:

JOURNAL:
<ref id="rN">
  <label>N</label>
  <nlm-citation citation-type="journal">
    <person-group person-group-type="author">
      <name><surname>SURNAME</surname><given-names>I.</given-names></name>
    </person-group>
    <article-title>Title.</article-title>
    <source>Journal Name</source>
    <year>YYYY</year>
    <volume>V</volume>
    <issue>N</issue>
    <fpage>FIRST</fpage>
    <lpage>LAST</lpage>
    <pub-id pub-id-type="doi">10.xxxx/xxxxx</pub-id>
    <pub-id pub-id-type="pmid">NNNNNNN</pub-id>
  </nlm-citation>
</ref>

BOOK:
<ref id="rN">
  <label>N</label>
  <nlm-citation citation-type="book">
    <person-group person-group-type="author">
      <name><surname>SURNAME</surname><given-names>I.</given-names></name>
    </person-group>
    <article-title>Chapter or paper title goes here.</article-title>
    <source>Book Title Here.</source>
    <publisher-loc>City, Country</publisher-loc>
    <publisher-name>Publisher</publisher-name>
    <year>YYYY</year>
    <fpage>FIRST</fpage>
    <lpage>LAST</lpage>
    <pub-id pub-id-type="doi">10.xxxx/xxxxx</pub-id>
  </nlm-citation>
</ref>

CONFPROC:
<ref id="rN">
  <label>N</label>
  <nlm-citation citation-type="confproc">
    <person-group person-group-type="author">
      <name><surname>SURNAME</surname><given-names>I.</given-names></name>
    </person-group>
    <article-title>Paper Title.</article-title>
    <source>Conference Name (ABBREV)</source>
    <comment>City, Country, Year, pp. X-Y,</comment>
    <pub-id pub-id-type="doi">10.xxxx/xxxxx</pub-id>
  </nlm-citation>
</ref>

WEB:
<ref id="rN">
  <label>N</label>
  <nlm-citation citation-type="web">
    <year>YYYY</year>
    <comment>Available from: <ext-link xmlns:xlink="http://www.w3.org/1999/xlink" ext-link-type="uri" xlink:href="URL">URL</ext-link></comment>
  </nlm-citation>
</ref>

THESIS:
<ref id="rN">
  <label>N</label>
  <nlm-citation citation-type="thesis">
    <person-group person-group-type="author">
      <name><surname>SURNAME</surname><given-names>I.</given-names></name>
    </person-group>
    <article-title>Thesis Title.</article-title>
    <source>M.S. thesis, University Name, City, Country</source>
    <year>YYYY</year>
  </nlm-citation>
</ref>

PATENT:
<ref id="rN">
  <label>N</label>
  <nlm-citation citation-type="patent">
    <person-group person-group-type="author">
      <name><surname>SURNAME</surname><given-names>I.</given-names></name>
    </person-group>
    <article-title>Patent Title.</article-title>
    <patent>Country Code Patent NUMBER</patent>
    <year>YYYY</year>
  </nlm-citation>
</ref>

IMPORTANT:
- Parse author names carefully: split surname from given names/initials
- If multiple authors, include all as separate <name> elements
- Omit empty/unknown fields entirely — do not include empty tags
- PMID: ALWAYS output <pub-id pub-id-type="pmid">NUMBER</pub-id> when [PMID: NUMBER] appears anywhere in the reference text (it may be on a separate line after the DOI line)
- DOI: ALWAYS output <pub-id pub-id-type="doi">10.xxxx/xxx</pub-id> extracting only the DOI portion from the URL
- Read ALL lines of a reference — PMID is often on the last line formatted as [PMID: NNNNNNN]
- ISSUE: when volume is written as 74(3), split into <volume>74</volume><issue>3</issue>
- If no issue number is present (e.g. just "74"), omit <issue> entirely
- ARTICLE NUMBERS vs PAGE RANGES: if a reference has a single number like 1295, 100114, e3128 as its page info (not two numbers with a dash), it is an article number — put it in <fpage> only, never add <lpage>
- BOOK CHAPTERS: NEVER use <article-title> for books — ALWAYS use <chapter-title>. Text before "In:" is <chapter-title>, text after "In:" is <source>
- PUBLISHER LOCATION: include <publisher-loc> for books when a city/country is stated
- AUTHOR PARSING: if authors are separated inconsistently, still parse all authors correctly
- Electronic page numbers like e3128 go in <fpage> only`;
