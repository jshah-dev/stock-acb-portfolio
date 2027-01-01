import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';

interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
  className?: string;
  disabled?: boolean;
}

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  side = 'top',
  delay = 40,
  className = '',
  disabled = false,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [coords, setCoords] = useState<{ x: number; y: number; effectiveSide: 'top' | 'bottom' | 'left' | 'right' }>({
    x: 0,
    y: 0,
    effectiveSide: side,
  });

  const triggerRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<any>(null);

  const calculatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    let effectiveSide = side;

    // Flip side if too close to viewport edges
    if (side === 'top' && rect.top < 50) {
      effectiveSide = 'bottom';
    } else if (side === 'bottom' && rect.bottom + 50 > window.innerHeight) {
      effectiveSide = 'top';
    }

    let x = rect.left + rect.width / 2;
    let y = effectiveSide === 'top' ? rect.top - 6 : rect.bottom + 6;

    if (effectiveSide === 'left') {
      x = rect.left - 6;
      y = rect.top + rect.height / 2;
    } else if (effectiveSide === 'right') {
      x = rect.right + 6;
      y = rect.top + rect.height / 2;
    }

    // Keep horizontally safe from viewport edges
    x = Math.max(120, Math.min(window.innerWidth - 120, x));

    setCoords({ x, y, effectiveSide });
  }, [side]);

  const showTooltip = () => {
    if (disabled || !content) return;
    calculatePosition();
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      calculatePosition();
      setIsVisible(true);
    }, delay);
  };

  const hideTooltip = () => {
    clearTimeout(timerRef.current);
    setIsVisible(false);
  };

  useEffect(() => {
    const handleScrollOrResize = () => {
      clearTimeout(timerRef.current);
      setIsVisible(false);
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      clearTimeout(timerRef.current);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, []);

  const getTransform = () => {
    switch (coords.effectiveSide) {
      case 'top':
        return 'translate(-50%, -100%)';
      case 'bottom':
        return 'translate(-50%, 0)';
      case 'left':
        return 'translate(-100%, -50%)';
      case 'right':
        return 'translate(0, -50%)';
      default:
        return 'translate(-50%, -100%)';
    }
  };

  return (
    <>
      <div
        ref={triggerRef}
        onMouseEnter={showTooltip}
        onMouseLeave={hideTooltip}
        onFocus={showTooltip}
        onBlur={hideTooltip}
        className={`inline-flex items-center ${className}`}
      >
        {children}
      </div>

      {isVisible &&
        createPortal(
          <div
            className="app-custom-tooltip fixed z-[999999] pointer-events-none transition-opacity duration-150 opacity-100"
            style={{
              left: `${coords.x}px`,
              top: `${coords.y}px`,
              transform: getTransform(),
            }}
          >
            <div className="app-custom-tooltip-bubble px-2.5 py-1.5 rounded-lg text-xs font-medium max-w-sm whitespace-normal shadow-xl border">
              {content}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
