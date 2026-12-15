import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const MAX = 17;
const MIN = 12;

/**
 * Heading that shrinks its font until the text fits on one line (17px down to 12px).
 * If it still does not fit it wraps onto further lines – it is never cut off.
 * Line breaking is set directly on the element (not through a class React might not
 * re-apply), so a later re-measure cannot leave a long name cut off.
 */
export function FitTitle({ children, title, textKey }: { children: ReactNode; title?: string; textKey: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const [size, setSize] = useState(MAX);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.whiteSpace = 'nowrap';
      let s = MAX;
      el.style.fontSize = `${s}px`;
      while (el.scrollWidth > el.clientWidth + 0.5 && s > MIN) {
        s -= 0.5;
        el.style.fontSize = `${s}px`;
      }
      el.style.whiteSpace = el.scrollWidth > el.clientWidth + 0.5 ? 'normal' : 'nowrap';
      setSize(s);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el.parentElement ?? el);
    return () => ro.disconnect();
  }, [textKey]);

  return (
    <h1 ref={ref} className="opening-title" style={{ fontSize: `${size}px` }} title={title}>
      {children}
    </h1>
  );
}
