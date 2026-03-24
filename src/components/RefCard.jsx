import { highlightXML, detectType } from '../utils/helpers.js';

export default function RefCard({ item, onCopy, onRetry }) {
  const { index, status, xml, error, positional } = item;
  const n     = index + 1;
  const label = `REF_${String(n).padStart(3, '0')}`;
  const type  = xml ? detectType(xml) : status;

  const badgeClass =
    type === 'waiting' || type === 'processing' ? 'badge-waiting' :
    type === 'error'   || type === 'missing'    ? 'badge-error'   :
    `badge-${type}`;

  const badgeText =
    type === 'processing' ? 'converting…' :
    type === 'waiting'    ? 'queued…'     : type;

  return (
    <div className="ref-card">
      <div className="ref-card-header">
        <span className="ref-id">{label}</span>
        <div className="ref-card-actions">
          {positional && xml && (
            <span className="positional-warn" title="Matched by position — verify label">⚠ pos</span>
          )}
          <span className={`type-badge ${badgeClass}`}>{badgeText}</span>
          {xml && (
            <button
              className="btn"
              style={{ padding: '3px 9px', fontSize: '10px' }}
              onClick={() => onCopy(index)}
            >
              Copy
            </button>
          )}
        </div>
      </div>

      {xml && (
        <div
          className="ref-card-xml"
          dangerouslySetInnerHTML={{ __html: highlightXML(xml) }}
        />
      )}

      {(status === 'waiting' || status === 'processing') && !xml && (
        <div className="ref-card-xml" style={{ color: 'var(--text3)' }}>
          {status === 'waiting' ? '⟳ Queued…' : '⟳ Converting…'}
        </div>
      )}

      {(status === 'error' || status === 'missing') && (
        <>
          <div className="ref-card-error">✗ {error}</div>
          <div className="ref-card-footer">
            <button
              className="btn btn-danger"
              style={{ padding: '4px 12px', fontSize: '11px' }}
              onClick={() => onRetry(index)}
            >
              ⟳ Retry this ref
            </button>
          </div>
        </>
      )}
    </div>
  );
}
