import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ChainTable from '../components/ChainTable';
import CityPicker from '../components/CityPicker';
import HomePoint from '../components/HomePoint';
import PageHeader from '../components/PageHeader';
import SmoothHeight from '../components/SmoothHeight';
import QtyValue from '../components/QtyValue';
import WeightControl from '../components/WeightControl';
import OptimizerCard from '../components/OptimizerCard';
import SaveTemplateModal from '../components/SaveTemplateModal';
import RequireAuth from '../components/RequireAuth';
import { useAuth } from '../context/authContext';
import { useBasket } from '../context/basketContext';
import ItemIcon from '../components/ItemIcon';
import { useSmoothHeight } from '../hooks/useSmoothHeight';
import { removeRowAnimated } from '../utils/rowAnimation';
import { formatMoney, pluralize, productSubtitle, productTitle } from '../utils/format';
import { notify } from '../utils/notify';
import { isByWeight } from '../utils/weight';

export default function CabinetPage() {
  const { user } = useAuth();
  const { items, totalUnits, updateCount, setCount, remove, pricing, saveOrder, activeTemplate } = useBasket();
  const navigate = useNavigate();
  const [isSaving, setIsSaving] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const comparisonRef = useSmoothHeight();

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await saveOrder();
      notify('Покупку записано в історію покупок.', 'success');
    } catch (err) {
      console.error('Помилка запису покупки:', err);
      notify(`Не вдалося записати покупку: ${err.message}`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const single = pricing.analysis?.single;
  let totalLine = '';
  if (items.length > 0) {
    if (pricing.loading) totalLine = 'Рахуємо ціни…';
    else if (pricing.error) totalLine = 'Ціни недоступні';
    else if (single) {
      // з дорогою, коли сервер її порахував; поки він не відповів (roadPending), показуємо суму без дороги й кажемо про це
      const withRoad = single.travelCost != null;
      const amount = single.total + (withRoad ? single.travelCost : 0);
      let note = '';
      if (withRoad) note = ', з дорогою';
      else if (single.roadPending) note = ' (без дороги, уточнюємо…)';
      totalLine = `В одному магазині, від ${formatMoney(amount)}${note}`;
    }
    else totalLine = 'Немає повного кошика в одному магазині';
  }

  return (
    <section className="section section--cabinet">
      <PageHeader
        title="Кабінет"
        icon="calc"
        chips={user ? [{ key: 'city', node: <CityPicker /> }] : []}
      >
        Вкажіть, звідки їдете, збирайте кошик і дізнавайтесь, де вийде дешевше.
      </PageHeader>

      <RequireAuth>
        <HomePoint />
        <div className="cabinet-grid">
          <div>
            <div className="card">
              <div className="card-header">
                <h3>Мій кошик</h3>
                <span key={totalUnits} className="badge-pill">{totalUnits} шт.</span>
              </div>
              {items.length > 0 && (
                <p className="mini-basket__meta">
                  {activeTemplate ? `«${activeTemplate.name}» · ` : ''}
                  {items.length} {pluralize(items.length, 'товар', 'товари', 'товарів')} · {totalUnits}{' '}
                  {pluralize(totalUnits, 'одиниця', 'одиниці', 'одиниць')}
                </p>
              )}

              {items.length === 0 ? (
                <div className="empty-state">
                  Кошик порожній. Додайте товари з каталогу.
                  <div>
                    <button className="btn btn--tag" style={{ marginTop: '14px' }} onClick={() => navigate('/catalog')}>
                      Відкрити каталог
                    </button>
                  </div>
                </div>
              ) : (
                <div className="cart-list">
                  {items.map(({ product, count }) => (
                    <div key={product.id} className={`cart-row${isByWeight(product) ? ' cart-row--weight' : ''}`}>
                      <div>
                        <div className="cart-item-title"><ItemIcon variant="inline" name={product.name} category={product.categoryName} imageUrl={product.imageUrl} /> {productTitle(product)}</div>
                        <div className="cart-item-price">{productSubtitle(product)}</div>
                      </div>
                      <div className="cart-controls">
                        {isByWeight(product) ? (
                          <WeightControl
                            product={product}
                            value={count}
                            onChange={(kg) => setCount(product.id, kg)}
                            price={pricing.bestPrices.get(String(product.id)) ?? null}
                            compact
                          />
                        ) : (
                          <>
                            <button
                              className="qty-btn"
                              aria-label={count > 1 ? 'Менше' : 'Прибрати з кошика'}
                              onClick={(event) => (count > 1 ? updateCount(product.id, -1) : removeRowAnimated(event, () => remove(product.id)))}
                            >
                              -
                            </button>
                            <QtyValue value={count} />
                            <button className="qty-btn" aria-label="Більше" onClick={() => updateCount(product.id, 1)}>+</button>
                          </>
                        )}
                        <button className="remove-btn" aria-label="Видалити з кошика" onClick={(event) => removeRowAnimated(event, () => remove(product.id))}>✕</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {items.length > 0 && (
                <>
                  <SmoothHeight className="mini-basket__total">{totalLine}</SmoothHeight>
                  <button className="btn btn--secondary btn--full" onClick={pricing.refresh} disabled={pricing.loading}>
                    {pricing.loading ? 'Оновлюємо…' : 'Оновити порівняння'}
                  </button>
                  <button
                    className="btn btn--outline btn--full"
                    onClick={() => setSavingTemplate(true)}
                    style={{ marginTop: '10px' }}
                  >
                    Зберегти як шаблон
                  </button>
                  <button
                    className="btn btn--outline btn--full"
                    onClick={handleSave}
                    disabled={isSaving}
                    style={{ marginTop: '10px' }}
                    title="Записує покупку із поточними цінами в історію"
                  >
                    {isSaving ? 'Збереження…' : 'Записати покупку в історію'}
                  </button>
                </>
              )}
            </div>

            <button
              className="btn btn--outline btn--full"
              style={{ marginTop: '16px' }}
              onClick={() => navigate('/catalog')}
            >
              + Додати товари з каталогу
            </button>
          </div>

          <div className="cabinet-main">
            <div className="card" ref={comparisonRef}>
              <h3 style={{ marginBottom: '8px' }}>Порівняння цін по мережах</h3>
              {items.length === 0 ? (
                <p className="hint-text">Додайте товари в кошик, щоб порівняти ціни по мережах.</p>
              ) : pricing.loading ? (
                <p className="hint-text">Рахуємо ціни…</p>
              ) : pricing.error ? (
                <div>
                  <p className="hint-text">Не вдалося отримати ціни: {pricing.error}</p>
                  <button className="btn btn--outline" onClick={pricing.refresh} style={{ marginTop: '10px' }}>Спробувати ще</button>
                </div>
              ) : (
                pricing.analysis && <ChainTable table={pricing.analysis.table} itemsCount={items.length} />
              )}
            </div>

            <OptimizerCard />
          </div>
        </div>
        {savingTemplate && <SaveTemplateModal onClose={() => setSavingTemplate(false)} />}
      </RequireAuth>
    </section>
  );
}
