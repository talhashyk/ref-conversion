import { useState, useRef, useCallback, useEffect } from 'react';
import InputPanel   from './components/InputPanel.jsx';
import OutputPanel  from './components/OutputPanel.jsx';
import ComparePreviewModal from './components/ComparePreviewModal.jsx';
import {
  SYSTEM_PROMPT_JSON,
  BATCH_SIZE,
  RATE_LIMIT_DELAY_MS,
  BATCH_DELAY_JITTER_MS,
  GEMINI_MAX_429_BUDGET_PER_RUN,
  DEEPSEEK_API_KEY,
  GEMINI_API_KEY,
  CLAUDE_API_KEY,
} from './constants.js';
import { parseReferenceLines, buildFullXML } from './utils/helpers.js';
import { convertBatch } from './utils/llmService.js';
import {
  correctReferenceXml,
  findCorrectionCandidates,
  isIncompleteXml,
} from './utils/correctionService.js';
import { downloadBlobWithFilename, saveBlobWithFilePicker } from './utils/saveFile.js';
import './styles.css';

const LLM_API_KEYS = {
  deepseek: DEEPSEEK_API_KEY,
  gemini: GEMINI_API_KEY,
  claude: CLAUDE_API_KEY,
};

function hasAnyLlmApiKey() {
  return [DEEPSEEK_API_KEY, GEMINI_API_KEY, CLAUDE_API_KEY].some((k) => k?.trim());
}

export default function App() {
  const [input,      setInput]      = useState('');
  const [cards,      setCards]      = useState([]);
  const [converting, setConverting] = useState(false);
  const [progress,   setProgress]   = useState({ done: 0, total: 0 });
  const [status,     setStatus]     = useState({
    type: '',
    text: 'Idle — paste references and click Convert',
  });
  /** When set, show “Save as” modal (browsers without native picker, or after picker error). */
  const [saveAsDialog, setSaveAsDialog] = useState(null);
  const [comparePreviewOpen, setComparePreviewOpen] = useState(false);
  const [correcting, setCorrecting] = useState(false);

  useEffect(() => {
    if (!saveAsDialog) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setSaveAsDialog(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saveAsDialog]);

  // Store raw refs so retries can look them up
  const refsStoreRef  = useRef([]);
  // AbortController for the current conversion run
  const abortRef      = useRef(null);
  // Shared done counter across parallel batches
  const doneCountRef  = useRef(0);

  // ─── Helpers ──────────────────────────────────────────────────────────────
  const refCount = parseReferenceLines(input).length;

  /** Merge a patch array into cards in a single setState call */
  const applyCardPatches = useCallback((patches) => {
    setCards(prev => {
      const next = [...prev];
      for (const { index, ...patch } of patches) {
        const i = next.findIndex(c => c.index === index);
        if (i !== -1) next[i] = { ...next[i], ...patch };
      }
      return next;
    });
  }, []);

  // ─── Convert ──────────────────────────────────────────────────────────────
  async function handleConvert() {
    const refs = parseReferenceLines(input);
    if (!refs.length) {
      setStatus({ type: 'error', text: 'Could not parse references' });
      return;
    }

    refsStoreRef.current = refs;
    doneCountRef.current  = 0;

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const retryState = { budget: GEMINI_MAX_429_BUDGET_PER_RUN, attempts: 0 };

    setConverting(true);
    setProgress({ done: 0, total: refs.length });
    setStatus({ type: 'working', text: `Converting ${refs.length} reference${refs.length > 1 ? 's' : ''}…` });

    // Initialise all cards as "waiting" in one setState call
    setCards(refs.map((_, i) => ({ index: i, status: 'waiting', xml: null, error: null, positional: false })));

    // Build batches
    const batches = [];
    for (let i = 0; i < refs.length; i += BATCH_SIZE) {
      batches.push(
        refs.slice(i, i + BATCH_SIZE).map((ref, j) => ({ ref, idx: i + j }))
      );
    }

    // Mark all refs in a batch as "processing" — batched update
    function markProcessing(batch) {
      applyCardPatches(batch.map(({ idx }) => ({ index: idx, status: 'processing' })));
    }

    // Process one batch and update cards
    async function processBatch(batch, batchIndex) {
      if (ctrl.signal.aborted) return;
      markProcessing(batch);

      // Delay between batches to respect rate limits (skip first batch)
      if (batchIndex > 0) {
        setStatus({ type: 'working', text: `Pausing before batch ${batchIndex + 1}…` });
        const pause = RATE_LIMIT_DELAY_MS + Math.random() * BATCH_DELAY_JITTER_MS;
        await new Promise(r => setTimeout(r, pause));
      }

      if (ctrl.signal.aborted) return;

      setStatus({ type: 'working', text: `Converting refs ${batch[0].idx + 1}–${batch[batch.length - 1].idx + 1} of ${refs.length}…` });

      try {
        const results = await convertBatch(batch, SYSTEM_PROMPT_JSON, LLM_API_KEYS, ctrl.signal, {
          retryState,
          batchStats: { batchIndex },
        });

        const patches = results.map(({ idx, xml, positional }) => {
          if (xml) {
            doneCountRef.current += 1;
            return { index: idx, status: 'done', xml, error: null, positional };
          }
          return { index: idx, status: 'missing', xml: null, error: 'Not returned in batch', positional: false };
        });

        applyCardPatches(patches);
        setProgress({ done: doneCountRef.current, total: refs.length });

      } catch (err) {
        if (err.name === 'AbortError') return;
        const patches = batch.map(({ idx }) => ({
          index: idx, status: 'error', xml: null, error: err.message, positional: false,
        }));
        applyCardPatches(patches);
      }
    }

    // Run batches sequentially (rate-limit safe; parallel would exhaust quota)
    for (let i = 0; i < batches.length; i++) {
      if (ctrl.signal.aborted) break;
      await processBatch(batches[i], i);
    }

    setConverting(false);
    abortRef.current = null;

    if (ctrl.signal.aborted) {
      setStatus({ type: 'error', text: `Stopped — ${doneCountRef.current} refs converted before cancel` });
    } else {
      setStatus(
        doneCountRef.current > 0
          ? { type: 'ready', text: `Done — ${doneCountRef.current} of ${refs.length} converted successfully` }
          : {
              type: 'error',
              text: 'Failed — check DeepSeek / Gemini / Claude keys and quotas',
            }
      );
    }
  }

  // ─── Stop ─────────────────────────────────────────────────────────────────
  function handleStop() {
    abortRef.current?.abort();
    setConverting(false);
  }

  // ─── Retry single ref ─────────────────────────────────────────────────────
  async function handleRetry(index) {
    const refText = refsStoreRef.current[index];
    if (!refText) return;

    applyCardPatches([{ index, status: 'processing', xml: null, error: null, positional: false }]);
    const n = index + 1;
    setStatus({ type: 'working', text: `Retrying ref ${n}…` });

    try {
      const results = await convertBatch(
        [{ ref: refText, idx: index }],
        SYSTEM_PROMPT_JSON,
        LLM_API_KEYS,
        abortRef.current?.signal,
        {
          retryState: { budget: GEMINI_MAX_429_BUDGET_PER_RUN, attempts: 0 },
          batchStats: { batchIndex: 0 },
        }
      );
      const { xml, positional } = results[0];
      if (xml) {
        doneCountRef.current += 1;
        applyCardPatches([{ index, status: 'done', xml, error: null, positional }]);
        setProgress(p => ({ ...p, done: Math.min(p.done + 1, p.total) }));
        setStatus({ type: 'ready', text: `Ref ${n} converted successfully` });
      } else {
        throw new Error('No XML returned');
      }
    } catch (err) {
      applyCardPatches([{ index, status: 'error', xml: null, error: err.message, positional: false }]);
      setStatus({ type: 'error', text: `Ref ${n} failed — ${err.message}` });
    }
  }

  // ─── Copy single ref ──────────────────────────────────────────────────────
  function handleCopyCard(index) {
    const xml = cards.find(c => c.index === index)?.xml;
    if (!xml) return;
    navigator.clipboard.writeText(xml).then(() =>
      setStatus({ type: 'ready', text: `Copied ref ${index + 1} to clipboard` })
    );
  }

  // ─── Copy all ─────────────────────────────────────────────────────────────
  function handleCopyAll() {
    const valid = cards.filter(c => c.xml).map(c => c.xml);
    if (!valid.length) return;
    const text = `<ref-list>\n${valid.join('\n')}\n</ref-list>`;
    navigator.clipboard.writeText(text).then(() =>
      setStatus({ type: 'ready', text: `Copied all ${valid.length} references to clipboard` })
    );
  }

  // ─── Save file (no silent download: OS dialog or user-chosen name) ─────────
  async function handleDownload() {
    const valid = cards.filter(c => c.xml).map(c => c.xml);
    if (!valid.length) return;
    const full = buildFullXML(valid);
    const blob = new Blob([full], { type: 'application/xml' });
    const suggestedName = 'references.xml';

    try {
      const savedName = await saveBlobWithFilePicker(blob, suggestedName);
      if (savedName) {
        setStatus({ type: 'ready', text: `Saved ${savedName}` });
        return;
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      setStatus({ type: 'error', text: 'Could not save — name the file below.' });
      setSaveAsDialog({ blob, filename: suggestedName });
      return;
    }

    setSaveAsDialog({ blob, filename: suggestedName });
  }

  function handleSaveAsConfirm() {
    if (!saveAsDialog) return;
    const name = downloadBlobWithFilename(saveAsDialog.blob, saveAsDialog.filename);
    setSaveAsDialog(null);
    setStatus({ type: 'ready', text: `Saved as ${name}` });
  }

  function handleSaveAsCancel() {
    setSaveAsDialog(null);
  }

  function handlePreviewCompare() {
    setComparePreviewOpen(true);
  }

  async function handleCorrection() {
    const candidateIndexes = findCorrectionCandidates(cards).filter((idx) => {
      const xml = cards.find((c) => c.index === idx)?.xml;
      return isIncompleteXml(xml);
    });
    if (!candidateIndexes.length) {
      setStatus({ type: 'ready', text: 'No incomplete converted references found.' });
      return;
    }

    setCorrecting(true);
    let changed = 0;
    let attempted = 0;
    let failed = 0;

    setStatus({ type: 'working', text: `Correction started for ${candidateIndexes.length} reference(s)…` });
    for (const index of candidateIndexes) {
      const refText = refsStoreRef.current[index] || '';
      const card = cards.find((c) => c.index === index);
      if (!card?.xml) continue;
      attempted += 1;
      setStatus({
        type: 'working',
        text: `Correction: checking ref ${index + 1} (${attempted}/${candidateIndexes.length})…`,
      });
      try {
        const out = await correctReferenceXml(card.xml, refText);
        if (out.changed) {
          changed += 1;
          applyCardPatches([{ index, xml: out.xml, status: 'done', error: null }]);
        }
      } catch {
        failed += 1;
      }
    }

    setCorrecting(false);
    if (!changed && failed) {
      setStatus({ type: 'error', text: `Correction finished with errors. Updated 0/${attempted}.` });
      return;
    }
    setStatus({
      type: 'ready',
      text: `Correction complete — updated ${changed}/${attempted}${failed ? `, failed ${failed}` : ''}.`,
    });
  }

  /** Align input lines with cards (prefer snapshot from last conversion). */
  function buildComparePairs() {
    const stored = refsStoreRef.current;
    const fromInput = parseReferenceLines(input);
    let lines;
    if (cards.length && stored.length === cards.length) {
      lines = stored;
    } else if (cards.length && fromInput.length === cards.length) {
      lines = fromInput;
    } else {
      lines = stored.length >= cards.length ? stored : fromInput;
    }
    return cards.map((c) => ({
      index: c.index,
      source: lines[c.index] ?? '',
      xml: c.xml,
      error: c.error,
    }));
  }

  // ─── Clear ────────────────────────────────────────────────────────────────
  function handleClear() {
    if (converting) handleStop();
    setInput('');
    setCards([]);
    refsStoreRef.current = [];
    setProgress({ done: 0, total: 0 });
    setStatus({ type: '', text: 'Idle — paste references and click Convert → XML' });
  }

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="app-root">

      {/* Header */}
      <header className="header">
        <div className="logo">
          <div className="logo-dot" />
          REF//XML — Reference Converter
        </div>
        <div className="header-meta">Journal · Book · Confproc · Web · Thesis · Patent</div>
      </header>

      {/* Main Panels */}
      <div className="app-body">
        <InputPanel
          input={input}
          setInput={setInput}
          refCount={refCount}
          converting={converting}
          progress={progress}
          onConvert={handleConvert}
          onStop={handleStop}
          onClear={handleClear}
          hasApiKey={hasAnyLlmApiKey()}
        />

        <OutputPanel
          cards={cards}
          status={status}
          onCopy={handleCopyCard}
          onCopyAll={handleCopyAll}
          onDownload={handleDownload}
          onRetry={handleRetry}
          onPreviewCompare={handlePreviewCompare}
          onCorrect={handleCorrection}
          canCorrect={!converting && !correcting && cards.some((c) => c.xml && isIncompleteXml(c.xml))}
          correcting={correcting}
        />
      </div>

      <ComparePreviewModal
        open={comparePreviewOpen}
        onClose={() => setComparePreviewOpen(false)}
        pairs={comparePreviewOpen ? buildComparePairs() : []}
      />

      {saveAsDialog && (
        <div className="modal-backdrop" role="presentation" onClick={handleSaveAsCancel}>
          <div
            className="modal"
            role="dialog"
            aria-labelledby="save-as-title"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="save-as-title" className="modal-title">
              Save XML file
            </h2>
            <p className="modal-hint">Choose a file name. Your browser will ask where to save it.</p>
            <label className="modal-label" htmlFor="save-filename">
              File name
            </label>
            <input
              id="save-filename"
              className="modal-input"
              type="text"
              value={saveAsDialog.filename}
              onChange={(e) =>
                setSaveAsDialog((d) => (d ? { ...d, filename: e.target.value } : null))
              }
              autoFocus
              spellCheck={false}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveAsConfirm();
              }}
            />
            <div className="modal-actions">
              <button type="button" className="btn" onClick={handleSaveAsCancel}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSaveAsConfirm}>
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
