import { useLayoutEffect, useRef } from 'react';

/**
 * Обгортка, що м'яко підсвічує оновлення вмісту через композиторні opacity/transform
 * без пофреймової анімації height (нуль reflow під час кліків).
 */
export default function SmoothHeight({ children, className = '' }) {
  const inner = useRef(null);
  const previous = useRef(null);

  useLayoutEffect(() => {
    const innerNode = inner.current;
    if (!innerNode || typeof innerNode.animate !== 'function') return;
    const next = innerNode.offsetHeight;
    const before = previous.current;
    previous.current = next;
    if (before === null || Math.abs(next - before) < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    innerNode.getAnimations().forEach((animation) => {
      if (animation.id === 'smooth-height-inner') animation.cancel();
    });
    innerNode.animate(
      [
        { opacity: 0.72, transform: 'translate3d(0, 3px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { id: 'smooth-height-inner', duration: 220, easing: 'cubic-bezier(0.25, 0.8, 0.35, 1)' },
    );
  });

  return (
    <div className={className}>
      <div ref={inner}>{children}</div>
    </div>
  );
}
