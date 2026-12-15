/**
 * Зелена «шапка» внутрішніх сторінок: заголовок, підзаголовок, чипи з реальними
 * даними сторінки та лінійна іконка збоку.
 * chips: [{ icon, text, tone? }], tone 'tag' = жовтий акцент; або { key, node } для власного елемента (наприклад, вибір міста).
 */
import Icon from './Icon';

export default function PageHeader({ title, children, chips = [], icon }) {
  const visibleChips = chips.filter(Boolean);
  return (
    <header className="page-hero">
      <div className="page-hero__text">
        <h1>{title}</h1>
        {children && <p>{children}</p>}
        {visibleChips.length > 0 && (
          <ul className="page-hero__chips">
            {visibleChips.map((chip) => (chip.node ? (
              <li key={chip.key} className="page-hero__chip-slot">{chip.node}</li>
            ) : (
              <li key={chip.text} className={`page-hero__chip${chip.tone === 'tag' ? ' page-hero__chip--tag' : ''}`}>
                {chip.text}
              </li>
            )))}
          </ul>
        )}
      </div>
      {icon && (
        <div className="page-hero__art" aria-hidden="true">
          <Icon name={icon} size={72} />
        </div>
      )}
    </header>
  );
}
