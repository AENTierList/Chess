import { useEffect, type ReactNode } from 'react';

export function Modal({ title, onClose, children, wide, sheet }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; sheet?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className={'modal-backdrop' + (sheet ? ' as-sheet' : '')} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '') + (sheet ? ' sheet-modal' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Schließen">✕</button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
