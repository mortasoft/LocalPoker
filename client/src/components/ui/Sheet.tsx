import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface SheetProps {
  open: boolean;
  title?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  /** Ancho máximo en pantallas grandes */
  maxWidth?: string;
}

/**
 * Hoja inferior en móvil, diálogo centrado en tablet/escritorio.
 */
export const Sheet: React.FC<SheetProps> = ({
  open,
  title,
  onClose,
  children,
  maxWidth = 'sm:max-w-md',
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`vip-panel-gold w-full ${maxWidth} rounded-t-[28px] sm:rounded-[28px] animate-sheet-up pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-0 max-h-[88dvh] flex flex-col`}
      >
        <div className="sm:hidden flex justify-center pt-2.5">
          <span className="w-10 h-1 rounded-full bg-white/15" />
        </div>
        {title !== undefined && (
          <div className="flex items-center justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3">
            <h2 className="font-display text-base tracking-wider text-gold-100">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Cerrar" className="icon-btn !min-w-9 !min-h-9">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <div className="px-5 pb-5 overflow-y-auto vip-scroll">{children}</div>
      </div>
    </div>,
    document.body
  );
};
