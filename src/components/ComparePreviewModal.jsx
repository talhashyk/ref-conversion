import { useEffect } from 'react';
import { xmlRefToPlainText } from '../utils/helpers.js';

/**
 * @param {{ open: boolean, onClose: () => void, pairs: Array<{ index: number, source: string, xml: string | null, error?: string | null }> }} props
 */
export default function ComparePreviewModal({ open, onClose, pairs }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop preview-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="preview-compare-modal"
        role="dialog"
        aria-labelledby="preview-compare-title"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="preview-compare-header">
          <div>
            <h2 id="preview-compare-title" className="preview-compare-title">
              Input vs converted XML
            </h2>
            <p className="preview-compare-sub">
              Compare what you pasted on the left with the generated XML for each reference.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="preview-compare-table-head">
          <span>Your input (reference text)</span>
          <span>Converted content (plain text)</span>
        </div>

        <div className="preview-compare-body">
          {pairs.map(({ index, source, xml, error }) => {
            const n = index + 1;
            return (
              <div key={index} className="preview-compare-row">
                <div className="preview-compare-cell preview-compare-source">
                  <span className="preview-ref-num">Reference {n}</span>
                  <pre className="preview-pre">{source || '—'}</pre>
                </div>
                <div className="preview-compare-cell preview-compare-xml">
                  {xml ? (
                    <pre className="preview-pre preview-pre-plain">{xmlRefToPlainText(xml)}</pre>
                  ) : (
                    <pre className="preview-pre preview-pre-error">
                      {error ? `✗ ${error}` : '— No XML for this item yet.'}
                    </pre>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
