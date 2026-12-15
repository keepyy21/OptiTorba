import { useState } from 'react';
import ItemIcon from '../components/ItemIcon';
import { useShopLocation } from '../context/locationContext';
import { useDishPrices } from '../hooks/useDishPrices';
import { formatCount, unitPriceLabel } from '../utils/weight';
import { formatPriceTime } from '../utils/format';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/authContext';
import { useSmoothNavigate } from '../hooks/useSmoothNavigate';
import Icon from '../components/Icon';

const STEPS = [
  { icon: 'cart', title: 'Складіть список', text: 'Додайте товари з каталогу або візьміть готовий набір для страви.', to: '/catalog', cta: 'Відкрити каталог' },
  { icon: 'calc', title: 'Порівняйте кошик', text: 'Ми порахуємо, у якому магазині або поєднанні до трьох магазинів вийде дешевше.', to: '/cabinet', cta: 'До кабінету' },
  { icon: 'pin', title: 'Йдіть за маршрутом', text: 'Покажемо магазини на карті й відстань від вашої точки старту.', to: '/route', cta: 'Побачити маршрут' },
];

const fmt = (n) => n.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function HomePage() {
  const { user, openAuth } = useAuth();
  const navigate = useSmoothNavigate();
  const {
    stores, chains, storesLoading, chainsLoading, storesError, chainsError, reloadStores,
  } = useShopLocation();
  const live = useDishPrices(stores, chains, !storesLoading);
  const dishes = live.data?.dishes ?? [];
  const [pickedId, setPickedId] = useState('');
  // каркас, поки магазини й ціни ще вантажаться, щоб hero не стрибав. Запит цін вимкнений, поки немає магазинів
  // чи мереж (збій Logistics, порожня зона): тоді live.loading хибне, і каркас не висить вічно
  const pending = storesLoading || chainsLoading || live.loading;
  const dishId = dishes.some((dish) => dish.id === pickedId) ? pickedId : dishes[0]?.id;
  // Збій не те саме, що «цін немає»: порожня зона чи відповідь без пропозицій лишають hero одноколонковим без попередження
  const storesDown = Boolean(storesError || chainsError);
  const pricesDown = Boolean(live.error) || Boolean(live.data?.unavailable);
  const showUnavailable = !pending && dishes.length === 0 && (storesDown || pricesDown);
  const showDishes = pending || dishes.length > 0;

  return (
    <div className="home">
      <section className={`home-hero${showDishes || showUnavailable ? '' : ' home-hero--solo'}`}>
        <div className="home-hero__text">
          <h1 className="home-hero__title">Один список. Кілька магазинів. Менший чек.</h1>
          <p className="home-hero__lead">
            Беріть готовий набір під страву або складайте свій кошик. OptiTorba знайде, де кожен продукт
            дешевший у Львові та області, і розподілить покупки між магазинами.
          </p>
          <div className="home-hero__actions">
            <button className="btn btn--tag btn--lg" onClick={() => (user ? navigate('/cabinet') : openAuth('register'))}>
              {user ? 'Відкрити кошик' : 'Створити акаунт'}
            </button>
            <button className="btn btn--light btn--lg" onClick={() => navigate('/catalog')}>
              Подивитися каталог
            </button>
          </div>
        </div>

        {showUnavailable && (
          <div className="dish">
            <div className="dish__unavailable" role="status">
              <strong>Ціни на набори зараз недоступні</strong>
              <p>
                {storesDown
                  ? 'Не вдалося завантажити список магазинів, тож порахувати набори не вийде.'
                  : 'Не вдалося отримати ціни. Спробуйте ще раз трохи пізніше.'}
              </p>
              <button type="button" className="btn btn--primary" onClick={storesDown ? reloadStores : live.reload}>
                Спробувати ще раз
              </button>
            </div>
          </div>
        )}

        {showDishes && (
          <div className="dish">
            <div className="dish__tabs" role="tablist" aria-label="Набори для страв" hidden={dishes.length === 0}>
              {dishes.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  role="tab"
                  aria-selected={d.id === dishId}
                  className={`dish__tab${d.id === dishId ? ' dish__tab--on' : ''}`}
                  onClick={() => setPickedId(d.id)}
                >
                  {d.title}
                </button>
              ))}
            </div>

            {/* Усі чеки лежать в одній клітинці сітки: висота блоку завжди дорівнює найвищому, тож текст зліва не рухається */}
            <div className="dish__stack">
              {pending && dishes.length === 0 && (
                <div className="receipt receipt--loading" role="status" aria-busy="true" aria-label="Рахуємо набір за поточними цінами" />
              )}
              {dishes.map((dish) => {
                const active = dish.id === dishId;
                return (
                  <figure
                    key={`${dish.id}-${active}`}
                    className={`receipt${active ? '' : ' receipt--hidden'}`}
                    aria-hidden={!active}
                    aria-label={`Набір для страви «${dish.title}»`}
                  >
                    <figcaption className="receipt__head">
                      <strong>Набір «{dish.title}»</strong>
                      <span>{dish.note} · {dish.lines.length} продуктів · {dish.shops} {dish.shops === 1 ? 'магазин' : 'магазини'}</span>
                    </figcaption>
                    <ul className="receipt__lines">
                      {dish.lines.map((line, index) => (
                        <li key={line.product.id} className="receipt__line" style={{ '--i': index }}>
                          <span className="receipt__emoji">
                            <ItemIcon variant="inline" name={line.product.name} category={line.product.categoryName} imageUrl={line.product.imageUrl} />
                          </span>
                          <span className="receipt__name">
                            {line.product.name}
                            <small>
                              {line.shop}
                              {line.byWeight ? ` · ${formatCount(line.product, line.amount)} × ${unitPriceLabel(line.product, fmt(line.unitPrice))}` : ''}
                            </small>
                          </span>
                          <span className="receipt__prices">
                            <b>{fmt(line.total)}</b>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="receipt__total" style={{ '--i': dish.lines.length }}>
                      <span>Разом</span>
                      <b>{fmt(dish.total)}&nbsp;₴</b>
                    </div>
                  </figure>
                );
              })}
            </div>
            <p className="dish__note">
              Найнижчі ціни з сайтів мереж{live.data?.updatedAt ? `, перевірено ${formatPriceTime(live.data.updatedAt)}` : ''}.
              Свої набори можна зберегти як шаблон у розділі «Мої кошики».
            </p>
          </div>
        )}
      </section>

      <section className="home-steps" aria-labelledby="steps-title">
        <h2 id="steps-title" className="home-h2">Як це працює</h2>
        <ol className="steps">
          {STEPS.map((step, index) => (
            <li key={step.title} className="steps__item">
              <span className="steps__emoji" aria-hidden="true"><Icon name={step.icon} size={28} /></span>
              <span className="steps__num" aria-hidden="true">{index + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
              <Link
                to={step.to}
                className="steps__link"
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                  event.preventDefault();
                  navigate(step.to);
                }}
              >
                {step.cta}
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section className="home-cta">
        <div className="home-cta__body">
          <h2 className="home-h2">Складіть перший кошик за хвилину</h2>
          <p>Магазини Львова й області, точка старту за геолокацією або адресою, до трьох магазинів у маршруті.</p>
          <button className="btn btn--tag btn--lg" onClick={() => (user ? navigate('/catalog') : openAuth('register'))}>
            {user ? 'Додати товари' : 'Створити акаунт'}
          </button>
        </div>
      </section>
    </div>
  );
}
