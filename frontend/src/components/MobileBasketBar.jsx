import { useEffect, useState } from 'react';
import { useBasket } from '../context/basketContext';
import Icon from './Icon';
import { formatMoney, pluralize } from '../utils/format';

const SHOW_UP_AFTER_PX = 700;
// кошик вважається «на екрані», коли видно хоча б 15 % його висоти
const VISIBLE_SHARE = 0.15;

const smooth = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/**
 * Нижня панель каталогу в мобільній версії: кошик стоїть угорі (згорнутий), а список довгий,
 * тому показуємо короткий підсумок (тап відкриває кошик угорі) і кнопку «нагору».
 * Монтується лише на вузькому екрані (див. CatalogPage).
 * basketRef — ref міні-кошика ({ element(), open() }); onOpenBasket розкриває кошик і прокручує до нього.
 */
export default function MobileBasketBar({ basketRef, onOpenBasket }) {
  const { items, pricing } = useBasket();
  const [basketVisible, setBasketVisible] = useState(false);
  const [basketBelow, setBasketBelow] = useState(false);
  const [scrolled, setScrolled] = useState(() => window.scrollY > SHOW_UP_AFTER_PX);

  // Чи видно кошик і з якого він боку: IntersectionObserver сам помічає і прокрутку, і зсув макета
  // (додали товар, розкрили кошик), без вимірювань на кожен scroll.
  useEffect(() => {
    const basket = basketRef?.current?.element();
    if (!basket || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      setBasketVisible(entry.isIntersecting && entry.intersectionRatio >= VISIBLE_SHARE);
      // кошик нижче за екран (ми вище нього) — стрілка вниз, інакше вгору
      setBasketBelow(entry.boundingClientRect.top > 0);
    }, { threshold: [0, VISIBLE_SHARE] });
    observer.observe(basket);
    return () => observer.disconnect();
  }, [basketRef]);

  // Кнопка «нагору»: лише читаємо scrollY, не частіше одного разу за кадр.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        setScrolled(window.scrollY > SHOW_UP_AFTER_PX);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const count = items.length;
  const showBasket = count > 0 && !basketVisible;
  if (!showBasket && !scrolled) return null;

  const single = pricing.analysis?.single;
  let total = '';
  if (pricing.loading) total = 'рахуємо…';
  else if (single) total = `від ${formatMoney(single.total)}`;

  const toTop = () => window.scrollTo({ top: 0, behavior: smooth() });

  return (
    <div className="mobile-bar">
      {showBasket && (
        <button type="button" className="mobile-bar__basket" onClick={onOpenBasket} aria-label="Перейти до кошика">
          <Icon name="cart" size={20} />
          <span className="mobile-bar__count" key={count}>
            {count} {pluralize(count, 'товар', 'товари', 'товарів')}
          </span>
          {total && <span className="mobile-bar__total">{total}</span>}
          <span className="mobile-bar__go" aria-hidden="true">{basketBelow ? '↓' : '↑'}</span>
        </button>
      )}
      {scrolled && (
        <button type="button" className="mobile-bar__up" onClick={toTop} aria-label="Нагору">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </button>
      )}
    </div>
  );
}
