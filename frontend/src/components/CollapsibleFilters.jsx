import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

const DESKTOP_QUERY = '(min-width: 901px)';
const isDesktop = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia(DESKTOP_QUERY).matches
  : false);
const subscribeDesktop = (onChange) => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

const restoreToggleFocusFromActiveBody = () => {
  if (typeof document === 'undefined') return;
  const activeEl = document.activeElement;
  const sidebar = activeEl instanceof HTMLElement ? activeEl.closest('.catalog-sidebar') : null;
  if (sidebar && activeEl.closest('.catalog-sidebar__body')) {
    sidebar.querySelector('.catalog-sidebar__toggle')?.focus({ preventScroll: true });
  }
};

// Згортана панель фільтрів для всіх розмірів екрана.
// Стан «розкрито/згорнуто» живе тут, а не на сторінці каталогу: так розкриття не перемальовує
// сітку карток, і анімація йде без підвисань. children — функція, якій передаємо close().
export default function CollapsibleFilters({ summary, active, children }) {
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop, () => false);
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const open = desktop ? desktopOpen : mobileOpen;
  const toggleRef = useRef(null);
  const bodyRef = useRef(null);
  const pendingFlipRef = useRef(null);

  const restoreFocusIfInside = useCallback(() => {
    const toggle = toggleRef.current;
    if (toggle && bodyRef.current?.contains(document.activeElement)) {
      toggle.focus({ preventScroll: true });
    }
  }, []);

  const setDesktopOpenAnimated = useCallback((nextOpen) => {
    if (!nextOpen) restoreFocusIfInside();
    const reducedMotion = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setDesktopOpen(nextOpen);
      return;
    }

    const layout = toggleRef.current?.closest('.catalog-layout');
    const results = layout?.querySelector(':scope > .catalog-results');
    const prevRects = new Map();

    if (results) {
      const toolbar = results.querySelector(':scope > .catalog-toolbar');
      if (toolbar) prevRects.set(toolbar, toolbar.getBoundingClientRect());
      const viewportTop = -150;
      const viewportBottom = window.innerHeight + 150;
      results.querySelectorAll('.catalog-list > .catalog-card, .catalog-list > .catalog-skeleton').forEach((card) => {
        const rect = card.getBoundingClientRect();
        if (rect.bottom >= viewportTop && rect.top <= viewportBottom) {
          prevRects.set(card, rect);
        }
      });
    }

    prevRects.forEach((_, el) => {
      el.getAnimations?.().forEach((anim) => {
        if (anim.id === 'catalog-flip') anim.cancel();
      });
    });

    pendingFlipRef.current = prevRects;
    setDesktopOpen(nextOpen);
  }, [restoreFocusIfInside]);

  useLayoutEffect(() => {
    const prevRects = pendingFlipRef.current;
    pendingFlipRef.current = null;
    if (!prevRects || prevRects.size === 0) return;

    // Читаємо всі нові координати одним пакетом до запису стилів (без layout thrashing)
    const moves = [];
    prevRects.forEach((prevRect, el) => {
      if (!el.isConnected || typeof el.animate !== 'function') return;
      const nextRect = el.getBoundingClientRect();
      const dx = prevRect.left - nextRect.left;
      const dy = prevRect.top - nextRect.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      moves.push({ el, dx, dy });
    });

    moves.forEach(({ el, dx, dy }) => {
      el.style.willChange = 'transform';
      const anim = el.animate(
        [
          { transform: `translate3d(${dx}px, ${dy}px, 0)` },
          { transform: 'translate3d(0, 0, 0)' },
        ],
        {
          duration: 280,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          id: 'catalog-flip',
        },
      );
      const cleanup = () => {
        const stillRunning = el.getAnimations?.().some((entry) => entry.id === 'catalog-flip' && entry.playState === 'running');
        if (!stillRunning) el.style.willChange = '';
      };
      anim.finished.then(cleanup, cleanup);
    });
  }, [desktopOpen]);

  useLayoutEffect(() => {
    if (!open) restoreFocusIfInside();
  }, [open, restoreFocusIfInside]);

  useEffect(() => {
    if (!desktop || !desktopOpen) return undefined;
    const onKeyDown = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const inExternalField = Boolean(
        target?.matches('input, textarea, select') && !bodyRef.current?.contains(target),
      );
      if (
        event.key !== 'Escape'
        || event.defaultPrevented
        || document.querySelector('[role="dialog"][aria-modal="true"], .city-picker__menu')
        || inExternalField
      ) {
        return;
      }
      setDesktopOpenAnimated(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [desktop, desktopOpen, setDesktopOpenAnimated]);

  const closeMobile = useCallback(() => {
    restoreToggleFocusFromActiveBody();
    setMobileOpen(false);
  }, []);

  return (
    <div className={`catalog-sidebar${open ? '' : ' catalog-sidebar--collapsed'}`}>
      <button
        ref={toggleRef}
        type="button"
        className="catalog-sidebar__toggle"
        aria-expanded={open}
        aria-controls="catalog-filters"
        aria-label={desktop ? `${open ? 'Сховати' : 'Показати'} категорії та фільтри${active ? `: ${summary}` : ''}` : undefined}
        title={desktop ? `${open ? 'Сховати' : 'Показати'} категорії та фільтри` : undefined}
        onClick={() => (desktop ? setDesktopOpenAnimated(!desktopOpen) : (mobileOpen ? closeMobile() : setMobileOpen(true)))}
      >
        <svg className="catalog-sidebar__icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h4M14 7h6M4 12h8M18 12h2M4 17h2M12 17h8" />
          <circle cx="11" cy="7" r="2.2" fill="var(--tag)" />
          <circle cx="15" cy="12" r="2.2" fill="var(--tag)" />
          <circle cx="9" cy="17" r="2.2" fill="var(--tag)" />
        </svg>
        {active && <span className="catalog-sidebar__active-dot" aria-hidden="true" />}
        <span className="catalog-sidebar__toggle-title">
          <span className="catalog-sidebar__mobile-title">Фільтри</span>
          <span className="catalog-sidebar__desktop-title">Категорії та фільтри</span>
        </span>
        <span className={`catalog-sidebar__summary${active ? ' catalog-sidebar__summary--active' : ''}`}>{summary}</span>
        <svg className="catalog-sidebar__chevron" viewBox="0 0 12 12" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2.5 4.5L6 8l3.5-3.5" />
        </svg>
      </button>
      <div ref={bodyRef} className="catalog-sidebar__body" id="catalog-filters" inert={!open}>
        <div className="catalog-sidebar__inner">
          <button
            type="button"
            className="catalog-sidebar__close"
            aria-label="Сховати категорії та фільтри"
            onClick={() => (desktop ? setDesktopOpenAnimated(false) : closeMobile())}
          >
            ✕
          </button>
          {children(() => { if (!desktop) closeMobile(); })}
        </div>
      </div>
    </div>
  );
}
