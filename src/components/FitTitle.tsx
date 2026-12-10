import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const MAX = 17;
const MIN = 10;

/**
 * Heading that shrinks its font until the text fits on one line (17px down to 10px).
 * Only if it still does not fit at 10px it wraps onto a second line – it is never cut off.
 */
export function FitTitle({ children, title, textKey }: { children: ReactNode; title?: string; textKey: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const [size, setSize] = useState(MAX);
  const [wrap, setWrap] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.classList.remove('wrap');
      let s = MAX;
      el.style.fontSize = `${s}px`;
      while (el.scrollWidth > el.clientWidth + 0.5 && s > MIN) {
        s -= 0.5;
        el.style.fontSize = `${s}px`;
      }
      const needsWrap = el.scrollWidth > el.clientWidth + 0.5;
      setSize(s);
      setWrap(needsWrap);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el.parentElement ?? el);
    return () => ro.disconnect();
  }, [textKey]);

  return (
    <h1 ref={ref} className={'opening-title' + (wrap ? ' wrap' : '')} style={{ fontSize: `${size}px` }} title={title}>
      {children}
    </h1>
  );
}
