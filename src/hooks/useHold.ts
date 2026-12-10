import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Press-and-hold interaction (no click semantics). Active exactly while a pointer is held
 * down on the element. Releasing anywhere – also outside the button – ends it, as do
 * pointercancel, losing pointer capture, window blur and the tab becoming hidden.
 */
export function useHold(onStart?: () => boolean | void) {
  const [holding, setHolding] = useState(false);
  const pointer = useRef<number | null>(null);

  const end = useCallback(() => {
    pointer.current = null;
    setHolding(false);
  }, []);

  useEffect(() => {
    if (!holding) return;
    const up = (e: PointerEvent) => {
      if (pointer.current === null || e.pointerId === pointer.current) end();
    };
    const vis = () => document.hidden && end();
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('blur', end);
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('blur', end);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [holding, end]);

  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      if (onStart && onStart() === false) return;
      pointer.current = e.pointerId;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* capture not available */
      }
      setHolding(true);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    // pointerleave: with capture active, leave only fires on release/cancel; without capture
    // (e.g. capture refused) it ends the hold so the hint never sticks.
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
      if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) end();
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !holding) {
        e.preventDefault();
        if (onStart && onStart() === false) return;
        setHolding(true);
      }
    },
    onKeyUp: (e: React.KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') end();
    },
    onBlur: end,
    // A plain click must never toggle anything.
    onClick: (e: React.MouseEvent) => e.preventDefault(),
  };
  return { holding, handlers };
}
