import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';

interface ModalProps {
  open: boolean;
  title: string;
  onClose?: () => void;
  children: ReactNode;
  closeable?: boolean;
  maxWidthClass?: string;
}

export function Modal({
  open,
  title,
  onClose,
  children,
  closeable = true,
  maxWidthClass = 'max-w-lg',
}: ModalProps) {
  useEffect(() => {
    if (!open || !closeable || !onClose) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, closeable, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div
        className={`w-full ${maxWidthClass} rounded-card border border-borderSoft bg-white p-6 shadow-xl`}
      >
        <div className="flex items-center justify-between border-b border-borderSoft pb-3">
          <h2 className="text-[18px] font-semibold text-ink">{title}</h2>
          {closeable && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded-lg p-1 text-ink-secondary hover:bg-slate-100 hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
