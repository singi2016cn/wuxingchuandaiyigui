import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  tall?: boolean;
}

export function Sheet({ open, onClose, title, subtitle, children, footer, tall = false }: SheetProps) {
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="sheet-root" role="presentation">
      <div className="sheet-overlay" onClick={onClose} />
      <div className={`sheet-panel ${tall ? 'sheet-panel--tall' : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : '弹层'}>
        <div className="sheet-handle" aria-hidden="true" />
        {(title || subtitle) && (
          <header className="sheet-header">
            <div>
              {title && <h2 className="sheet-title">{title}</h2>}
              {subtitle && <p className="sheet-subtitle">{subtitle}</p>}
            </div>
            <button type="button" className="icon-btn icon-btn--soft" onClick={onClose} aria-label="关闭">
              <X size={18} />
            </button>
          </header>
        )}
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
