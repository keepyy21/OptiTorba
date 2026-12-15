import { useLayoutEffect, useRef } from 'react';

/**
 * Легке GPU-згладжування оновлення вмісту картки без пофреймової анімації height
 * (анімація height у головному потоці викликала reflow усієї сторінки на кожному кадрі).
 */
export function useSmoothHeight() {
  const ref = useRef(null);
  const previous = useRef(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof node.animate !== 'function') return;
    const next = node.offsetHeight;
    const before = previous.current;
    previous.current = next;
    if (before === null || Math.abs(next - before) < 4) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    node.getAnimations().forEach((animation) => {
      if (animation.id === 'smooth-height') animation.cancel();
    });
    node.animate(
      [
        { opacity: 0.92, transform: 'translate3d(0, 4px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      { id: 'smooth-height', duration: 240, easing: 'cubic-bezier(0.25, 0.8, 0.35, 1)' },
    );
  });

  return ref;
}
