const LEAVE_DURATION = 260;
const ENTER_DURATION = 320;

/**
 * Плавно прибирає рядок кошика лише через GPU-композитні opacity/transform
 * (без анімації height/padding/margin, які блокували головний потік).
 */
export function removeRowAnimated(event, onDone) {
  const row = event.currentTarget.closest('.cart-row');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!row || reduced || typeof row.animate !== 'function') {
    onDone();
    return;
  }
  if (row.dataset.leaving) return;
  row.dataset.leaving = 'true';
  row.style.pointerEvents = 'none';
  row.style.willChange = 'transform, opacity';

  const animation = row.animate(
    [
      { opacity: 1, transform: 'translate3d(0, 0, 0) scale3d(1, 1, 1)' },
      { opacity: 0, transform: 'translate3d(28px, 0, 0) scale3d(0.97, 0.97, 1)' },
    ],
    { duration: LEAVE_DURATION, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' },
  );
  const finish = () => {
    row.style.willChange = '';
    onDone();
  };
  animation.finished.then(finish, finish);
}

/** Плавна поява нового рядка кошика лише через GPU-композитні opacity/transform. */
export function enterRowAnimated(row) {
  if (!row || typeof row.animate !== 'function') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  row.style.willChange = 'transform, opacity';
  const animation = row.animate(
    [
      { opacity: 0, transform: 'translate3d(0, -8px, 0) scale3d(0.98, 0.98, 1)' },
      { opacity: 1, transform: 'translate3d(0, 0, 0) scale3d(1, 1, 1)' },
    ],
    { duration: ENTER_DURATION, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  );
  const done = () => { row.style.willChange = ''; };
  animation.finished.then(done, done);
}
