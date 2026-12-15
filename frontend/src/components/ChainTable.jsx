import { formatCount } from '../utils/weight';
import { useEffect, useRef, useState } from 'react';
import { formatMoney, pluralize } from '../utils/format';

/** Таблиця «товар × мережа»: ціна кожного товару в найдешевшому магазині кожної мережі. */
export default function ChainTable({ table, itemsCount }) {
  const { chains, rows, cheapestChainId } = table;
  // якщо таблиця ширша за екран, показуємо «затухання» справа, доки є що гортати
  const scrollRef = useRef(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return undefined;
    const update = () => setMore(node.scrollWidth - node.clientWidth - node.scrollLeft > 4);
    update();
    node.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(node);
    if (node.firstElementChild) observer?.observe(node.firstElementChild);
    return () => {
      node.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [table]);
  const cheapest = chains.find((entry) => entry.chain.id === cheapestChainId);

  if (chains.length === 0) {
    return (
      <p className="hint-text">
        {itemsCount > 0
          ? 'Жодна мережа поруч не має товарів із кошика.'
          : 'У магазинах міста немає мереж для порівняння.'}
      </p>
    );
  }

  return (
    <>
      <p className="hint-text" style={{ marginBottom: '12px' }}>
        Один і той самий повний кошик · у кожній мережі береться найдешевший магазин
      </p>
      <div className={`table-scroll-wrap${more ? ' table-scroll-wrap--more' : ''}`}>
      <div className="table-scroll" ref={scrollRef}>
        <table className="compare-table">
          <thead>
            <tr>
              <th>Товар · кількість</th>
              {chains.map(({ chain }) => (
                <th key={chain.id} className="compare-table__num">{chain.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ product, count, prices }) => (
              <tr key={product.id}>
                <td>{product.name} <span className="compare-table__qty">× {formatCount(product, count)}</span></td>
                {chains.map(({ chain }) => (
                  <td key={chain.id} className="compare-table__num">
                    {prices[chain.id] === null ? '—' : formatMoney(prices[chain.id] * count)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Разом · {itemsCount} {pluralize(itemsCount, 'товар', 'товари', 'товарів')}</td>
              {chains.map(({ chain, total, complete, covered }) => (
                <td
                  key={chain.id}
                  className={`compare-table__num ${chain.id === cheapestChainId ? 'compare-table__best' : ''}`}
                >
                  {formatMoney(total)}
                  {!complete && <span className="compare-table__partial"> ({covered} з {itemsCount})</span>}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      </div>
      <p className="hint-text" style={{ marginTop: '10px' }}>
        {cheapest
          ? `${cheapest.chain.name} — ${formatMoney(cheapest.total)}. Найнижчий чек в одній мережі.`
          : 'Жодна мережа не має повного кошика: у таблиці лише ті товари, які є в наявності.'}
      </p>
    </>
  );
}
