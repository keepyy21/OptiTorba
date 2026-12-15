import { formatCount, isByWeight } from '../utils/weight';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import RequireAuth from '../components/RequireAuth';
import { api, asList } from '../api';
import { useAuth } from '../context/authContext';
import { useBasket } from '../context/basketContext';
import { useShopLocation } from '../context/locationContext';
import { useAsync } from '../hooks/useAsync';
import { formatMoney, pluralize, productSubtitle, productTitle } from '../utils/format';
import { bestCombination, bestSingleStore, indexOffers } from '../utils/pricing';
import { notify } from '../utils/notify';

const formatDate = (value, withYear = false) => {
  if (!value) return 'дата не вказана';
  return new Date(value).toLocaleDateString('uk-UA', withYear ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' });
};

const EMPTY = [];

export default function BasketsPage() {
  const { user } = useAuth();
  const {
    stores, storesLoading, origin, distanceOf,
  } = useShopLocation();
  const { replace, maxShops } = useBasket();
  const navigate = useNavigate();
  const [tab, setTab] = useState('templates');
  const [search, setSearch] = useState('');

  const userId = user?.id;
  const enabled = Boolean(user);

  // ---- Шаблони ----
  const templatesQuery = useAsync(() => api.listTemplates(userId), `templates:${userId}`, enabled);
  const templates = templatesQuery.data || EMPTY;
  const ids = [...new Set(templates.flatMap((template) => template.items.map((item) => item.productId)))].sort();

  const productsQuery = useAsync(
    async () => (ids.length ? (await api.lookupProducts(ids)).products : []),
    `tproducts:${ids.join(',')}`,
    enabled && templatesQuery.data !== undefined,
  );
  const products = productsQuery.data || EMPTY;
  const storeIds = stores.map((store) => store.id);
  const offersQuery = useAsync(
    async () => (ids.length && storeIds.length ? asList(await api.getPriceOffers(ids, storeIds)) : []),
    `toffers:${storeIds.join(',')}|${ids.join(',')}`,
    enabled && templatesQuery.data !== undefined && !storesLoading,
  );
  const index = useMemo(() => indexOffers(offersQuery.data || EMPTY), [offersQuery.data]);

  const itemsOf = (template) => template.items
    .map((item) => {
      const product = products.find((entry) => String(entry.id) === String(item.productId));
      return product ? { product, count: item.quantity } : null;
    })
    .filter(Boolean);

  // Підсумки цін шаблонів рахуємо один раз на зміну даних, а не на кожен символ у пошуку (перебір комбінацій не безкоштовний).
  const summaries = useMemo(() => {
    const result = new Map();
    if (storesLoading || offersQuery.loading || offersQuery.error) return result;
    templates.forEach((template) => {
      const items = template.items
        .map((item) => {
          const product = products.find((entry) => String(entry.id) === String(item.productId));
          return product ? { product, count: item.quantity } : null;
        })
        .filter(Boolean);
      if (items.length === 0) return;
      const single = bestSingleStore(items, stores, index);
      const combo = bestCombination(items, stores, index, { maxShops, distanceOf: origin ? distanceOf : undefined });
      // Суму показуємо лише для повного кошика: неповна («Від 0 ₴») вводила б в оману.
      const fullCombo = combo && combo.missing.length === 0 ? combo : null;
      result.set(template.id, { single, combo: fullCombo, partial: !single && !fullCombo && Boolean(combo) });
    });
    return result;
  }, [templates, products, stores, storesLoading, index, maxShops, origin, distanceOf, offersQuery.loading, offersQuery.error]);

  const needle = search.trim().toLowerCase();
  const visibleTemplates = templates.filter((template) => {
    if (!needle) return true;
    const names = itemsOf(template).map((line) => productTitle(line.product)).join(' ');
    return `${template.name} ${template.description} ${names}`.toLowerCase().includes(needle);
  });

  const loadTemplate = (template, destination) => {
    const items = itemsOf(template);
    if (items.length === 0) {
      notify('Товарів із цього шаблону більше немає в каталозі.', 'error');
      return;
    }
    replace(items, { id: template.id, name: template.name });
    navigate(destination);
  };

  const removeTemplate = async (template) => {
    if (!window.confirm(`Видалити кошик «${template.name}»?`)) return;
    try {
      await api.deleteTemplate(userId, template.id);
      templatesQuery.reload();
    } catch (err) {
      notify(`Не вдалося видалити: ${err.message}`, 'error');
    }
  };

  const toggleFavorite = async (template) => {
    try {
      await api.setTemplateFavorite(userId, template.id, !template.favorite);
      templatesQuery.reload();
    } catch (err) {
      notify(`Не вдалося змінити: ${err.message}`, 'error');
    }
  };

  const createBasket = () => {
    replace([], null);
    navigate('/catalog');
  };

  // ---- Історія покупок (UserService /orders) ----
  const orders = useAsync(() => api.getSavedBaskets(), 'orders', enabled && tab === 'history');
  const savedOrders = asList(orders.data);

  // Завантажує товари замовлення з каталогу за ID (lookupProducts сам ділить на пачки по 100).
  const repeatOrder = async (order) => {
    try {
      const full = order.items ? order : await api.getSavedBasketById(order.id);
      const orderItems = full?.items || [];
      const orderIds = [...new Set(orderItems.map((item) => item.productId))];
      const { products: found = [] } = orderIds.length ? await api.lookupProducts(orderIds) : {};

      const next = orderItems
        .map((orderItem) => {
          const product = found.find((entry) => String(entry.id) === String(orderItem.productId));
          return product ? { product, count: Number(orderItem.quantity) || 1 } : null;
        })
        .filter(Boolean);

      if (next.length === 0) {
        notify('У цьому замовленні немає товарів, які є в поточному каталозі.', 'error');
        return;
      }
      replace(next, null);
      navigate('/cabinet');
    } catch (err) {
      notify(`Не вдалося відкрити замовлення: ${err.message}`, 'error');
    }
  };

  const renderTemplates = () => {
    // Картки показуємо, коли відомі і шаблони, і їхні товари: інакше «Використати» діяло б на порожній список.
    if (templatesQuery.loading || (templates.length > 0 && productsQuery.loading)) return <p>Завантаження кошиків...</p>;
    const loadError = templatesQuery.error || productsQuery.error;
    if (loadError) {
      return (
        <div className="auth-required-box">
          <h4>Не вдалося завантажити кошики</h4>
          <p>{loadError.message}</p>
        </div>
      );
    }
    if (templates.length === 0) {
      return (
        <div className="empty-state">
          Збережених кошиків поки немає. Складіть кошик у каталозі й натисніть «Зберегти як шаблон».
        </div>
      );
    }
    if (visibleTemplates.length === 0) return <p>Нічого не знайдено за запитом «{search.trim()}».</p>;

    return (
      <div className="baskets-grid">
        {visibleTemplates.map((template) => {
          const items = itemsOf(template);
          const units = items.reduce((sum, line) => sum + (isByWeight(line.product) ? 1 : line.count), 0);
          const missing = template.items.length - items.length;
          const summary = summaries.get(template.id) || null;
          return (
            <div key={template.id} className="card basket-card">
              <div className="card-header">
                <h3>«{template.name}»</h3>
                <button
                  type="button"
                  className={`star-button ${template.favorite ? 'star-button--on' : ''}`}
                  aria-label={template.favorite ? 'Прибрати з улюбленого' : 'Додати в улюблене'}
                  aria-pressed={template.favorite}
                  onClick={() => toggleFavorite(template)}
                >
                  {template.favorite ? '★' : '☆'}
                </button>
              </div>
              <p className="basket-desc">
                Змінено {formatDate(template.updatedAt)}{template.city ? ` · ${template.city}` : ''}
              </p>
              {template.description && <p className="basket-desc">{template.description}</p>}
              <p className="basket-count">
                {items.length} {pluralize(items.length, 'товар', 'товари', 'товарів')} · {units}{' '}
                {pluralize(units, 'одиниця', 'одиниці', 'одиниць')}
              </p>
              <ul className="basket-items">
                {items.map((line) => (
                  <li key={line.product.id}>{productTitle(line.product)} · {productSubtitle(line.product) || '—'} × {formatCount(line.product, line.count)}</li>
                ))}
              </ul>
              {missing > 0 && <p className="hint-text">Недоступних у каталозі: {missing}.</p>}

              <div className="basket-price">
                {summary?.single || summary?.combo ? (
                  <>
                    <strong>Від {formatMoney(Math.min(summary.single?.total ?? Infinity, summary.combo?.total ?? Infinity))}</strong>
                    <span>
                      {summary.combo && summary.combo.groups.length > 1 && (!summary.single || summary.combo.total < summary.single.total)
                        ? `У ${summary.combo.groups.length} магазинах — ${formatMoney(summary.combo.total)}`
                        : 'В одному магазині'}
                    </span>
                  </>
                ) : (
                  <>
                    <strong>{offersQuery.loading || storesLoading ? 'Рахуємо ціни…' : (summary?.partial ? 'Не всі товари є в обраних магазинах' : 'Ціни недоступні')}</strong>
                    <span>Порівняй перед покупкою</span>
                  </>
                )}
              </div>

              <button className="btn btn--primary btn--full" onClick={() => loadTemplate(template, '/cabinet')}>
                Використати кошик
              </button>
              <div className="basket-actions">
                <button className="btn btn--outline" onClick={() => loadTemplate(template, '/catalog')}>Редагувати</button>
                <button className="btn btn--outline" onClick={() => removeTemplate(template)}>Видалити</button>
              </div>
            </div>
          );
        })}
        <button type="button" className="basket-new" onClick={createBasket}>
          <Icon name="basket" size={32} />
          <strong>Створити новий кошик</strong>
          <small>Додайте товари з каталогу й збережіть їх як шаблон</small>
        </button>
      </div>
    );
  };

  const renderHistory = () => {
    if (orders.loading) return <p>Завантаження історії...</p>;
    if (orders.error) {
      return (
        <div className="auth-required-box">
          <h4>Не вдалося завантажити історію</h4>
          <p>{orders.error.message}</p>
        </div>
      );
    }
    if (savedOrders.length === 0) return <p>Історія покупок порожня.</p>;
    return (
      <div className="baskets-grid">
        {savedOrders.map((order) => {
          const total = (order.items || []).reduce((sum, item) => sum + Number(item.buyPrice || 0) * Number(item.quantity || 0), 0);
          return (
            <div key={order.id} className="card basket-card">
              <div className="card-header">
                <h3>Покупка від {formatDate(order.purchaseTime, true)}</h3>
                <span className="badge-pill">{order.items?.length || 0} {pluralize(order.items?.length || 0, 'товар', 'товари', 'товарів')}</span>
              </div>
              <div className="basket-footer">
                <div className="new-price">Сума: {formatMoney(total)}</div>
                <button className="btn btn--primary" onClick={() => repeatOrder(order)}>Повторити покупку</button>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <section className="section section--baskets">
      <PageHeader title="Мої кошики" icon="basket">
        {user && 'Збережені набори для повторних покупок та історія ваших розрахунків.'}
      </PageHeader>

      <RequireAuth>
        <div className="tab-bar" role="tablist">
          <button role="tab" aria-selected={tab === 'templates'} className={`tag-btn ${tab === 'templates' ? 'tag-btn--active' : ''}`} onClick={() => setTab('templates')}>
            Шаблони {templatesQuery.data ? `(${templates.length})` : ''}
          </button>
          <button role="tab" aria-selected={tab === 'history'} className={`tag-btn ${tab === 'history' ? 'tag-btn--active' : ''}`} onClick={() => setTab('history')}>
            Історія покупок
          </button>
        </div>

        {tab === 'templates' && (
          <div className="baskets-toolbar">
            <input
              type="search"
              className="search-input"
              placeholder="Пошук серед моїх кошиків..."
              aria-label="Пошук серед моїх кошиків"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <button className="btn btn--secondary" onClick={createBasket}>+ Створити кошик</button>
          </div>
        )}

        {tab === 'templates' ? renderTemplates() : renderHistory()}

        {tab === 'templates' && templates.length > 0 && (
          <div className="card" style={{ marginTop: '24px' }}>
            <h4>Покупки за збереженим списком</h4>
            <p className="hint-text">
              «Використати кошик» переносить товари в поточний кошик. Там можна змінити кількість, порівняти повний чек та обрати маршрут.
            </p>
          </div>
        )}
      </RequireAuth>
    </section>
  );
}
