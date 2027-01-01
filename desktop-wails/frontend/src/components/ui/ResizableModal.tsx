import React, { useEffect, useRef, useState, useCallback } from 'react';

interface ResizableModalProps {
  children: React.ReactNode;
  defaultWidth: number;
  defaultHeight: number;
  minWidth?: number;
  minHeight?: number;
  storageKey?: string;
  className?: string;
  backdropClassName?: string;
  onBackdropClick?: () => void;
}

interface ModalSize {
  width: number;
  height: number;
}

const VIEWPORT_MARGIN = 24;

function clampSize(size: ModalSize, minWidth: number, minHeight: number): ModalSize {
  const maxW = Math.max(320, window.innerWidth - VIEWPORT_MARGIN);
  const maxH = Math.max(260, window.innerHeight - VIEWPORT_MARGIN);
  const effMinW = Math.min(minWidth, maxW);
  const effMinH = Math.min(minHeight, maxH);
  return {
    width: Math.min(maxW, Math.max(effMinW, size.width)),
    height: Math.min(maxH, Math.max(effMinH, size.height)),
  };
}

function loadSavedSize(storageKey: string | undefined, fallback: ModalSize): ModalSize {
  if (!storageKey || typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number' &&
      isFinite(parsed.width) &&
      isFinite(parsed.height)
    ) {
      return { width: parsed.width, height: parsed.height };
    }
  } catch {
    // Ignore storage read errors
  }
  return fallback;
}

export const ResizableModal: React.FC<ResizableModalProps> = ({
  children,
  defaultWidth,
  defaultHeight,
  minWidth = 420,
  minHeight = 320,
  storageKey,
  className = '',
  backdropClassName = '',
  onBackdropClick,
}) => {
  const [size, setSize] = useState<ModalSize>(() =>
    clampSize(loadSavedSize(storageKey, { width: defaultWidth, height: defaultHeight }), minWidth, minHeight)
  );
  const [isResizing, setIsResizing] = useState(false);

  const dragStartRef = useRef<{
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  } | null>(null);
  const latestSizeRef = useRef<ModalSize>(size);
  latestSizeRef.current = size;

  // Keep modal clamped inside viewport when window resizes (e.g. moving between laptop & monitor)
  useEffect(() => {
    const handleWindowResize = () => {
      setSize((prev) => clampSize(prev, minWidth, minHeight));
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, [minWidth, minHeight]);

  const handleResizeStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      dragStartRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        startW: latestSizeRef.current.width,
        startH: latestSizeRef.current.height,
      };
      setIsResizing(true);

      const prevCursor = document.body.style.cursor;
      const prevSelect = document.body.style.userSelect;
      document.body.style.cursor = 'nwse-resize';
      document.body.style.userSelect = 'none';

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (!dragStartRef.current) return;
        // Centered modal grows symmetrically; multiply delta by 2 so the bottom-right corner tracks the cursor accurately
        const deltaX = (moveEvent.clientX - dragStartRef.current.startX) * 2;
        const deltaY = (moveEvent.clientY - dragStartRef.current.startY) * 2;
        const next = clampSize(
          {
            width: dragStartRef.current.startW + deltaX,
            height: dragStartRef.current.startH + deltaY,
          },
          minWidth,
          minHeight
        );
        setSize(next);
      };

      const handlePointerUp = () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerUp);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevSelect;
        setIsResizing(false);
        dragStartRef.current = null;
        if (storageKey) {
          try {
            localStorage.setItem(storageKey, JSON.stringify(latestSizeRef.current));
          } catch {
            // Ignore storage write errors
          }
        }
      };

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerUp);
    },
    [minWidth, minHeight, storageKey]
  );

  const handleResetSize = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      const reset = clampSize({ width: defaultWidth, height: defaultHeight }, minWidth, minHeight);
      setSize(reset);
      if (storageKey) {
        try {
          localStorage.removeItem(storageKey);
        } catch {
          // Ignore storage errors
        }
      }
    },
    [defaultWidth, defaultHeight, minWidth, minHeight, storageKey]
  );

  return (
    <div
      className={`modal-backdrop fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 ${backdropClassName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && onBackdropClick) {
          onBackdropClick();
        }
      }}
    >
      <div
        style={{ width: `${size.width}px`, height: `${size.height}px` }}
        className={`relative bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-w-[calc(100vw-24px)] max-h-[calc(100vh-24px)] ${
          isResizing ? 'ring-2 ring-emerald-500/40' : ''
        } ${className}`}
      >
        {children}

        {/* Bottom-right resize grip handle */}
        <div
          role="separator"
          aria-label="Resize window"
          title="Drag corner to resize (double-click to reset)"
          onPointerDown={handleResizeStart}
          onDoubleClick={handleResetSize}
          className="modal-resize-handle absolute bottom-0 right-0 w-5 h-5 z-40 cursor-nwse-resize flex items-end justify-end p-0.5 select-none touch-none group"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            className="text-slate-400 group-hover:text-emerald-400 transition-colors"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <line x1="11" y1="3" x2="3" y2="11" />
            <line x1="11" y1="7" x2="7" y2="11" />
          </svg>
        </div>
      </div>
    </div>
  );
};
