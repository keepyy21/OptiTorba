import { useEffect, useRef } from 'react';

/**
 * Число кількості: короткий GPU-зсув у бік зміни. На першому показі не анімується.
 */
export default function QtyValue({ value, className = 'qty-val', ...rest }) {
  const ref = useRef(null);
  const prev = useRef(value);

  useEffect(() => {
    if (prev.current === value) return;
    const grew = value > prev.current;
    prev.current = value;
    const node = ref.current;
    if (!node || typeof node.animate !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    node.animate(
      [
        { transform: `translate3d(0, ${grew ? 22 : -22}%, 0) scale3d(0.94, 0.94, 1)`, opacity: 0.2 },
        { transform: 'translate3d(0, 0, 0) scale3d(1, 1, 1)', opacity: 1 },
      ],
      { duration: 180, easing: 'cubic-bezier(0.25, 0.8, 0.35, 1)' },
    );
  }, [value]);

  return (
    <span ref={ref} className={className} {...rest}>
      {value}
    </span>
  );
}
