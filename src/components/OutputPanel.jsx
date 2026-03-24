import { useRef } from 'react';
import RefCard from './RefCard.jsx';

export default function OutputPanel({
  cards,
  status,
  onCopy,
  onCopyAll,
  onDownload,
  onRetry,
  onPreviewCompare,
  onCorrect,
  canCorrect,
  correcting,
}) {
  const outputRef = useRef(null);
  const hasResults = cards.some(c => c.xml);
  const canPreview = cards.length > 0;

  return (
    <div className="panel">
      <div className="panel-header">
        <span className="panel-title">Output — XML</span>
        <div className="panel-actions">
          {canPreview && (
            <button
              type="button"
              className="btn"
              onClick={onPreviewCompare}
              title="Side-by-side: your input text vs converted XML"
            >
              Preview
            </button>
          )}
          {hasResults && (
            <>
              {canCorrect && (
                <button className="btn" onClick={onCorrect} disabled={correcting}>
                  {correcting ? 'Correcting…' : 'Correction'}
                </button>
              )}
              <button className="btn" onClick={onCopyAll}>Copy All</button>
              <button className="btn" onClick={onDownload}>Save as…</button>
            </>
          )}
        </div>
      </div>

      <div className="output-body" ref={outputRef}>
        {cards.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">⬡</div>
            <div className="empty-text">
              Paste references on the left<br />and click Convert
            </div>
          </div>
        ) : (
          cards.map(item => (
            <RefCard
              key={item.index}
              item={item}
              onCopy={onCopy}
              onRetry={onRetry}
            />
          ))
        )}
      </div>

      <div className="status-bar">
        <div className={`status-dot ${status.type}`} />
        <span className="status-text">{status.text}</span>
      </div>
    </div>
  );
}
