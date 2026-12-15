import {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
} from 'react';
import CatalogCard from '../components/CatalogCard';
import CollapsibleFilters from '../components/CollapsibleFilters';
import CityPicker from '../components/CityPicker';
import ItemIcon from '../components/ItemIcon';
import MiniBasket from '../components/MiniBasket';
import MobileBasketBar from '../components/MobileBasketBar';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import ProductDetails from '../components/ProductDetails';
import { api, asList } from '../api';
import { useAuth } from '../context/authContext';
import { useBasket } from '../context/basketContext';
import { useShopLocation } from '../context/locationContext';
import { useAsync } from '../hooks/useAsync';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useFavoriteProducts } from '../hooks/useFavoriteProducts';
import { useNarrow } from '../hooks/useNarrow';
import { formatRadius, pluralize } from '../utils/format';
import { searchProducts } from '../utils/fuzzySearch';
import { groupPrice, singleGroup } from '../utils/productGroups';

const PAGE_SIZE = 24;

const QUICK_SEARCHES = [
  { query: 'молоко', label: 'Молоко' },
  { query: 'хліб', label: 'Хліб' },
  { query: 'яйця', label: 'Яйця' },
  { query: 'картопля', label: 'Картопля' },
  { query: 'гречка', label: 'Гречка' },
];

const SORTS = [
  { value: 'popular', label: 'Популярні', server: 'name,asc' },
  { value: 'price-asc', label: 'За ціною: від дешевих' },
  { value: 'price-desc', label: 'За ціною: від дорогих' },
];

const priceOrder = (direction) => (left, right) => {
  // Картка без ціни завжди в кінці; ціна картки — ціна її найдешевшої марки.
  const leftPrice = groupPrice(left);
  const rightPrice = groupPrice(right);
  if (leftPrice === null && rightPrice === null) return 0;
  if (leftPrice === null) return 1;
  if (rightPrice === null) return -1;
  return direction * (leftPrice - rightPrice);
};

export default function CatalogPage() {
  const { user, openAuth } = useAuth();
  const {
    city, stores, storesLoading, storesError, chains, origin, radiusKm, reloadStores,
  } = useShopLocation();
  const { items, add, updateCount, setCount, remove } = useBasket();
  const narrow = useNarrow();
  // Мобільна панель внизу розкриває кошик угорі й прокручує до нього (без глобальних подій і пошуку по DOM).
  const miniBasketRef = useRef(null);
  const openMiniBasket = useCallback(() => {
    const basket = miniBasketRef.current;
    if (!basket) return;
    basket.open();
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    basket.element()?.scrollIntoView({ behavior, block: 'start' });
  }, []);

  const [draftSearch, setDraftSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [chainId, setChainId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [sort, setSort] = useState('popular');
  const [page, setPage] = useState(0);
  const [openedKey, setOpenedKey] = useState('');
  // яку марку обрано на картці групи: ключ групи → id товару (після перезавантаження списку застарілий id ігнорується)
  const [picked, setPicked] = useState({});
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const favorites = useFavoriteProducts(user?.id);
  const favoriteList = [...favorites.ids].sort();

  const query = useDebouncedValue(draftSearch.trim(), 300);
  const sortConfig = SORTS.find((entry) => entry.value === sort);
  const serverSort = sortConfig.server || 'name,asc';

  const categoriesQuery = useAsync(() => api.getCategories(0, 100), 'categories', true, 5 * 60 * 1000);
  const categories = asList(categoriesQuery.data);
  const brandsQuery = useAsync(() => api.getProductBrands(), 'brands', true, 5 * 60 * 1000);
  const brands = asList(brandsQuery.data);

  const storeIds = stores.map((store) => store.id).join(',');
  const catalog = useAsync(
    () => (onlyFavorites
      ? api.getPricedByIds(favoriteList, stores)
      : api.getPricedGroups(page, PAGE_SIZE, stores, { query, categoryId, brandId, sort: serverSort, popular: sort === 'popular' })),
    onlyFavorites
      ? `favorites:${city}|${storeIds}|${favoriteList.join(',')}`
      : `catalog:${city}|${storeIds}|${page}|${query}|${categoryId}|${brandId}|${sort}`,
    !storesLoading,
    onlyFavorites ? 0 : 30 * 1000,
  );

  // «Улюблене» завантажується одним списком товарів, тому пошук і категорія застосовуються до нього тут;
  // кожен улюблений товар показуємо окремою карткою (марки там не зводимо).
  const loadedItems = asList(catalog.data);
  // як і в загальному каталозі: спершу категорія, потім пошук (точний, а за потреби схожий)
  const favoriteSearch = onlyFavorites
    ? searchProducts(
      loadedItems.filter((product) => (!categoryId || product.categoryId === categoryId) && (!brandId || product.brandId === brandId)),
      query,
    )
    : null;
  const pageGroups = onlyFavorites ? favoriteSearch.items.map(singleGroup) : loadedItems;
  const similarShown = onlyFavorites ? Boolean(query) && favoriteSearch.fuzzy && pageGroups.length > 0 : Boolean(catalog.data?.fuzzy);
  const chainStoreIds = chainId
    ? new Set(stores.filter((store) => store.chainId === chainId).map((store) => store.id))
    : null;

  // За мережею лишаємо марки, які в ній продаються; картка без таких марок зникає.
  let visible = chainStoreIds
    ? pageGroups
      .map((group) => ({
        ...group,
        variants: group.variants.filter((variant) => variant.priceOffers.some((offer) => chainStoreIds.has(offer.storeId))),
      }))
      .filter((group) => group.variants.length > 0)
    : pageGroups;
  if (sort.startsWith('price')) visible = [...visible].sort(priceOrder(sort === 'price-asc' ? 1 : -1));

  const total = onlyFavorites ? pageGroups.length : (catalog.data?.totalElements ?? 0);
  const totalPages = onlyFavorites ? 1 : (catalog.data?.totalPages ?? 0);
  const activeCategory = categories.find((entry) => entry.id === categoryId);
  const categoryNames = new Map(categories.map((entry) => [entry.id, entry.name]));
  const activeOf = (group) => group.variants.find((variant) => variant.id === picked[group.key]) || group.variants[0];
  const openedGroup = visible.find((group) => group.key === openedKey);
  // групи вже немає у видимих (фільтр, улюблене): забуваємо її, щоб модалка не відкрилась сама, коли група повернеться
  if (openedKey && !openedGroup) setOpenedKey('');
  const hasFilters = Boolean(draftSearch || categoryId || brandId || chainId || onlyFavorites);

  const changeFilter = (setter) => (value) => {
    setter(value);
    setPage(0);
  };

  const resetFilters = () => {
    setDraftSearch('');
    setCategoryId('');
    setChainId('');
    setBrandId('');
    setOnlyFavorites(false);
    setPage(0);
  };

  // Картка, у яку щойно вперше додали товар (kind 'added') або з якої прибрали (kind 'returned'):
  // лічильник і кнопка з'являються плавно. leavingId — картка, що саме згасає перед видаленням.
  const [flash, setFlash] = useState(null);
  const [leaving, setLeaving] = useState(() => new Set());
  const leavingTimers = useRef(new Map());
  useEffect(() => {
    if (flash === null) return undefined;
    const timer = setTimeout(() => setFlash(null), 800);
    return () => clearTimeout(timer);
  }, [flash]);
  // якщо зі сторінки йдуть, поки картки згасають, відкладені видалення виконуємо одразу
  useEffect(() => {
    const timers = leavingTimers.current;
    return () => {
      timers.forEach((timer, id) => {
        clearTimeout(timer);
        remove(id);
      });
      timers.clear();
    };
  }, [remove]);
  const removeFromBasket = (id) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      remove(id);
      return;
    }
    if (leavingTimers.current.has(id)) return;
    setLeaving((current) => new Set(current).add(id));
    const timer = setTimeout(() => {
      leavingTimers.current.delete(id);
      remove(id);
      setLeaving((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
      setFlash({ id, kind: 'returned' });
    }, 200);
    leavingTimers.current.set(id, timer);
  };

  // На телефоні фільтри згорнуті за кнопкою (стан розкриття живе в CollapsibleFilters, щоб не перемальовувати картки)
  const activeChain = chains.find((entry) => String(entry.id) === String(chainId));
  const activeBrand = brands.find((entry) => String(entry.id) === String(brandId));
  const filterSummary = [activeCategory?.name, activeBrand?.name, activeChain?.name, onlyFavorites ? 'улюблені' : ''].filter(Boolean).join(' · ') || 'усі товари';
  const filterCount = [categoryId, brandId, chainId, onlyFavorites].filter(Boolean).length;

  const handleAdd = (product, amount) => {
    if (!user) {
      openAuth('register');
      return;
    }
    if (!items.some((line) => line.product.id === product.id)) setFlash({ id: product.id, kind: 'added' });
    add(product, amount);
  };

  // Поки вантажиться нова вибірка, список не «схлопується»: зберігаємо висоту попередньої
  // (і показуємо скелет), а якщо користувач прокрутив униз, плавно повертаємо до початку списку,
  // інакше сторінка різко стрибає вгору, коли нова вибірка коротша.
  const busy = catalog.loading || storesLoading;
  const resultsRef = useRef(null);
  const settledHeight = useRef(0);
  useLayoutEffect(() => {
    const element = resultsRef.current;
    if (!element) return;
    if (busy) {
      element.style.minHeight = `${settledHeight.current}px`;
      const offset = element.getBoundingClientRect().top;
      if (offset < 0) {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: window.scrollY + offset - 24, behavior: reduce ? 'auto' : 'smooth' });
      }
    } else {
      element.style.minHeight = '';
      settledHeight.current = element.offsetHeight;
    }
  }, [busy]);

  const countInBasket = (productId) => items.find((item) => item.product.id === productId)?.count || 0;

  const headParts = [
    draftSearch.trim() ? `«${draftSearch.trim()}»` : '',
    activeCategory?.name || '',
    `${total} ${pluralize(total, 'товар', 'товари', 'товарів')}`,
  ].filter(Boolean);

  return (
    <section className="section section--catalog">
      <PageHeader
        title="Каталог товарів"
        icon="cart"
        chips={[{ key: 'city', node: <CityPicker /> }]}
      >
        Додавайте товари в кошик, а ціни в магазинах поруч ми порівняємо самі.
      </PageHeader>

      <div className="catalog-search">
        <label htmlFor="catalog-search" className="sr-only">Пошук за назвою товару</label>
        <div className="catalog-search__field">
          <svg className="catalog-search__icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            id="catalog-search"
            type="search"
            placeholder="Що шукаємо? Наприклад, молоко"
            maxLength={255}
            value={draftSearch}
            onChange={(event) => changeFilter(setDraftSearch)(event.target.value)}
          />
          {draftSearch && (
            <button
              type="button"
              className="catalog-search__clear"
              aria-label="Очистити пошук"
              onClick={() => changeFilter(setDraftSearch)('')}
            >
              ✕
            </button>
          )}
        </div>
        <div className="catalog-search__quick" role="group" aria-label="Швидкий пошук">
          <span>Часто шукають:</span>
          {QUICK_SEARCHES.map((entry) => (
            <button
              key={entry.query}
              type="button"
              className={`catalog-search__chip${draftSearch.trim().toLowerCase() === entry.query ? ' catalog-search__chip--on' : ''}`}
              onClick={() => changeFilter(setDraftSearch)(entry.query)}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      {storesError && (
        <p className="hint-text" role="alert">
          Магазини недоступні: {storesError.replace(/[.!\s]+$/, '')}.{' '}
          <button type="button" className="btn-text" onClick={reloadStores}>Спробувати ще</button>
        </p>
      )}
      {!storesError && !storesLoading && stores.length === 0 && (
        <p className="hint-text">
          {origin
            ? `У радіусі ${formatRadius(radiusKm)} км від точки A немає магазинів, тому ціни не показано. Збільште зону в кабінеті.`
            : (city
              ? `Для міста «${city}» ще немає магазинів, тому ціни не показано.`
              : 'У Львові та Львівській області поки немає магазинів, тому ціни не показано.')}
        </p>
      )}

      <div className={`catalog-layout ${user ? 'catalog-layout--with-basket' : ''}`}>
        <CollapsibleFilters summary={filterSummary} active={filterCount > 0}>
          {(closeFilters) => (
            <>
          <h4 role="heading" aria-level="2">Категорії</h4>
          <div className="category-list">
            <button
              className={`category-btn ${categoryId === '' ? 'category-btn--active' : ''}`}
              aria-pressed={categoryId === ''}
              onClick={() => { changeFilter(setCategoryId)(''); closeFilters(); }}
            >
              <span className="category-btn__emoji" aria-hidden="true"><Icon name="basket" size={18} /></span>
              <span className="category-btn__name">Усі товари</span>
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                className={`category-btn ${categoryId === category.id ? 'category-btn--active' : ''}`}
                aria-pressed={categoryId === category.id}
                onClick={() => { changeFilter(setCategoryId)(category.id); closeFilters(); }}
              >
                <span className="category-btn__emoji" aria-hidden="true"><ItemIcon kind="category" name={category.name} /></span>
                <span className="category-btn__name">{category.name}</span>
              </button>
            ))}
          </div>

          {brands.length > 0 && (
            <div className="form-group" style={{ marginTop: '16px' }}>
              <label htmlFor="catalog-brand">Марка</label>
              <select id="catalog-brand" value={brandId} onChange={(event) => changeFilter(setBrandId)(event.target.value)}>
                <option value="">Усі марки</option>
                {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
              </select>
            </div>
          )}

          <div className="form-group" style={{ marginTop: '16px' }}>
            <label htmlFor="catalog-chain">Мережа</label>
            <select id="catalog-chain" value={chainId} onChange={(event) => changeFilter(setChainId)(event.target.value)}>
              <option value="">Усі мережі</option>
              {chains
                .filter((chain) => stores.some((store) => store.chainId === chain.id))
                .map((chain) => <option key={chain.id} value={chain.id}>{chain.name}</option>)}
            </select>
          </div>

          {user && (
            <label className="favorites-toggle">
              <input
                type="checkbox"
                checked={onlyFavorites}
                onChange={(event) => { setOnlyFavorites(event.target.checked); setPage(0); }}
              />
              <span className="favorites-toggle__text">Лише улюблені</span>
              <span className="favorites-toggle__count" aria-label={`Улюблених: ${favorites.ids.size}`}>{favorites.ids.size}</span>
            </label>
          )}

          {hasFilters && (
            <button className="btn btn--outline btn--full" style={{ marginTop: '16px' }} onClick={resetFilters}>
              Скинути фільтри
            </button>
          )}
            </>
          )}
        </CollapsibleFilters>

        <div className="catalog-results" ref={resultsRef}>
          <div className="catalog-toolbar">
            <p className="catalog-toolbar__summary">{headParts.join(' · ')}</p>
            <select aria-label="Сортування" value={sort} onChange={(event) => setSort(event.target.value)}>
              {SORTS.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
            </select>
          </div>

          {busy ? (
            <div className="catalog-list" aria-busy="true">
              <span className="sr-only" role="status">Завантаження товарів…</span>
              {Array.from({ length: 6 }, (_, index) => <div key={index} className="catalog-skeleton" aria-hidden="true" />)}
            </div>
          ) : catalog.error ? (
            <div className="auth-required-box">
              <h4>Не вдалося завантажити каталог</h4>
              <p>{catalog.error.message}</p>
              <button type="button" className="btn btn--outline" style={{ marginTop: '14px' }} onClick={catalog.reload}>Спробувати ще</button>
            </div>
          ) : visible.length === 0 ? (
            <div className="empty-state empty-state--search" role="status">
              Нічого не знайдено. Спробуйте змінити запит або скинути фільтри.
              {hasFilters && (
                <div>
                  <button type="button" className="btn btn--outline" style={{ marginTop: '14px' }} onClick={resetFilters}>
                    Скинути фільтри
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {similarShown && (
                <p className="catalog-similar">
                  <Icon name="search" size={16} />
                  Точного збігу з «{query}» немає, тож показуємо схожі товари.
                </p>
              )}
              {catalog.data?.pricingError && <p className="hint-text">Ціни недоступні: {catalog.data.pricingError}</p>}
              <div className="catalog-list">
                {visible.map((group) => {
                  const active = activeOf(group);
                  return (
                    <CatalogCard
                      key={group.key}
                      group={group}
                      active={active}
                      categoryName={categoryNames.get(group.categoryId)}
                      countOf={countInBasket}
                      user={user}
                      favorites={favorites}
                      flash={flash}
                      leaving={leaving}
                      onSelectVariant={(id) => setPicked((current) => ({ ...current, [group.key]: id }))}
                      onOpen={() => setOpenedKey(group.key)}
                      onAdd={handleAdd}
                      onChangeCount={updateCount}
                      onSetCount={setCount}
                      onRemove={removeFromBasket}
                    />
                  );
                })}
              </div>

              <div className="pager">
                <span className="hint-text">
                  Показано {visible.length} із {total} {pluralize(total, 'результату', 'результатів', 'результатів')}
                  {chainId ? ' (на цій сторінці — за обраною мережею)' : ''}.
                </span>
                {totalPages > 1 && (
                  <div className="pager__buttons">
                    <button className="btn btn--outline" disabled={page === 0} onClick={() => setPage(page - 1)}>← Назад</button>
                    <span>{page + 1} / {totalPages}</span>
                    <button className="btn btn--outline" disabled={page + 1 >= totalPages} onClick={() => setPage(page + 1)}>Далі →</button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {user && <MiniBasket ref={miniBasketRef} />}
        {/* нижня панель потрібна лише на вузькому екрані: на десктопі її навіть не монтуємо (без слухачів) */}
        {user && narrow && <MobileBasketBar basketRef={miniBasketRef} onOpenBasket={openMiniBasket} />}
      </div>

      {openedGroup && (() => {
        const openedProduct = activeOf(openedGroup);
        return (
          <ProductDetails
            product={openedProduct}
            variants={openedGroup.variants}
            onSelectVariant={(id) => setPicked((current) => ({ ...current, [openedGroup.key]: id }))}
            countOf={countInBasket}
            inBasketCount={countInBasket(openedProduct.id)}
            isFavorite={user ? favorites.ids.has(openedProduct.id) : null}
            onToggleFavorite={() => favorites.toggle(openedProduct.id)}
            onAdd={handleAdd}
            onClose={() => setOpenedKey('')}
          />
        );
      })()}
    </section>
  );
}
