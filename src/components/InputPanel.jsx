import { EXAMPLE_REFS, LARGE_REF_WARN_THRESHOLD, BATCH_SIZE, RATE_LIMIT_DELAY_MS } from '../constants.js';
import { estimateTime, normalizeReferenceText } from '../utils/helpers.js';

export default function InputPanel({
  input,
  setInput,
  refCount,
  converting,
  progress,
  onConvert,
  onStop,
  onClear,
  hasApiKey,
}) {
  const showProgress = converting || (progress.total > 0 && progress.done < progress.total);
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const isLarge = refCount > LARGE_REF_WARN_THRESHOLD;
  const eta = isLarge ? estimateTime(refCount, BATCH_SIZE, RATE_LIMIT_DELAY_MS) : null;

  return (
    <div className="panel panel-left">
      <div className="panel-header">
        <span className="panel-title">Input — Paste References</span>
        <div className="panel-actions">
          <button className="btn" onClick={() => setInput(EXAMPLE_REFS)}>Load Example</button>
          <button className="btn" onClick={onClear}>Clear</button>
        </div>
      </div>

      <div className="panel-body">
        <textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          onPaste={(e) => {
            const plain = e.clipboardData?.getData('text/plain');
            if (plain == null || plain === '') return;
            e.preventDefault();
            const normalized = normalizeReferenceText(plain.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));
            const ta = e.currentTarget;
            const start = ta.selectionStart;
            const end = ta.selectionEnd;
            const before = input.slice(0, start);
            const after = input.slice(end);
            const next = before + normalized + after;
            setInput(next);
            const caret = start + normalized.length;
            requestAnimationFrame(() => {
              ta.selectionStart = caret;
              ta.selectionEnd = caret;
            });
          }}
          placeholder={`Paste your references here, one per line or numbered list.\n\nExample:\n1. Zhang Y., Li Z. Mesoporous carbon in biomedicine. Carbon 2023;212:118121.\n2. https://example.com (2024)\n3. Wang H.W. Aircraft engine fault diagnosis. M.S. thesis, Nanjing University, 2017.\n\nEach reference will be classified and converted to XML.`}
        />
      </div>

      <div className="convert-bar">
        <div>
          <div className="ref-count">
            {refCount === 0
              ? '0 references detected'
              : <><span>{refCount}</span> Reference{refCount > 1 ? 's' : ''} Detected</>
            }
          </div>

          {isLarge && !converting && (
            <div className="warn-text">
              ⚠ {refCount} refs — estimated {eta}. API costs apply.
            </div>
          )}

          {showProgress && (
            <div className="progress-row">
              <span>{progress.done} / {progress.total}</span>
              <div className="progress-bar-wrap">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span>{pct}%</span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          {converting && (
            <button className="btn btn-danger" onClick={onStop}>
              ■ Stop
            </button>
          )}
          <button
            className="btn btn-primary"
            onClick={onConvert}
            disabled={converting || !hasApiKey || refCount === 0}
            title={!hasApiKey ? 'Set at least one API key in constants.js (DeepSeek, Gemini, or Claude)' : ''}
          >
            {converting ? 'Converting…' : 'Convert'}
          </button>
        </div>
      </div>
    </div>
  );
}
