import { useState } from 'react';
import PageHeader from '../components/PageHeader';
import GoogleSignInButton from '../components/GoogleSignInButton';
import RequireAuth from '../components/RequireAuth';
import { api } from '../api';
import { useAuth } from '../context/authContext';
import { googleErrorText } from '../utils/authErrors';
import {
  DEFAULT_FUEL_PRICE, isValidFuelPrice, MAX_FUEL_PRICE, saveFuelPrice, useFuelPrice,
} from '../utils/fuelPrice';
import { googleEnabled } from '../utils/googleIdentity';
import { notify } from '../utils/notify';
import {
  isValidPhone, normalizePhone, passwordError, PHONE_RULE,
} from '../utils/validation';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Порівнює значення форми з поточним профілем і збирає PATCH лише зі змінених полів. */
const diff = (pairs) => Object.fromEntries(pairs.filter(([, current, next]) => String(current ?? '') !== String(next ?? '')).map(([key, , next]) => [key, next]));

function Feedback({ state }) {
  if (!state.message) return null;
  return <p className={state.ok ? 'profile__ok' : 'home-point__error'} role={state.ok ? 'status' : 'alert'}>{state.message}</p>;
}

function ProfileForms({ user }) {
  const {
    updateProfile, deleteAccount, logout, linkGoogle, unlinkGoogle,
  } = useAuth();
  const googleLinked = user.linkedProviders.includes('google');
  const storedFuelPrice = useFuelPrice(); // ціна пального живе в цьому браузері, не в UserService

  const [data, setData] = useState({
    name: user.name || '', email: user.email || '', phone: user.phoneNumber || '', address: user.address || '',
  });
  const [dataState, setDataState] = useState({ message: '', ok: false, busy: false });

  const [settings, setSettings] = useState({
    maxShops: user.maxShops ?? '', maxDistanceOnFoot: user.maxDistanceOnFoot ?? '', carFuelConsumption: user.carFuelConsumption ?? '',
    fuelPrice: String(storedFuelPrice),
  });
  const [settingsState, setSettingsState] = useState({ message: '', ok: false, busy: false });

  const [password, setPassword] = useState({ current: '', next: '', repeat: '' });
  const [passwordState, setPasswordState] = useState({ message: '', ok: false, busy: false });

  const [googlePassword, setGooglePassword] = useState('');
  const [googleState, setGoogleState] = useState({ message: '', ok: false, busy: false });

  const [deletePassword, setDeletePassword] = useState('');
  const [deleteState, setDeleteState] = useState({ message: '', ok: false, busy: false });
  // акаунт без пароля підтверджує видалення входом у Google: спершу показуємо пояснення і кнопку Google
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const run = async (setState, action, success, errorText = (err) => err.message) => {
    setState({ message: '', ok: false, busy: true });
    try {
      const result = await action();
      setState({ message: success || '', ok: true, busy: false });
      return result;
    } catch (err) {
      setState({ message: errorText(err), ok: false, busy: false });
      return undefined;
    }
  };

  // 401 без коду в діях із паролем означає хибний пароль; решта — українські тексти за кодом помилки
  const passwordOrGoogleError = (fallback) => (err) => (
    err?.status === 401 && !err?.code ? 'Пароль невірний.' : googleErrorText(err, fallback)
  );

  const saveData = (event) => {
    event.preventDefault();
    const name = data.name.trim();
    const email = data.email.trim();
    const phone = normalizePhone(data.phone);
    const address = data.address.trim();
    if (!name || name.length > 100) return setDataState({ message: 'Ім’я не може бути порожнім або довшим за 100 символів.', ok: false, busy: false });
    if (!EMAIL.test(email) || email.length > 254) return setDataState({ message: 'Вкажіть коректну електронну пошту.', ok: false, busy: false });
    // Перевіряємо лише змінений телефон: порожнім він може лишатися, коли його ще немає (акаунт через Google),
    // а старий нестандартний номер, якого не чіпали, не блокує збереження інших даних
    if (phone !== (user.phoneNumber ?? '') && !isValidPhone(phone)) {
      return setDataState({ message: PHONE_RULE, ok: false, busy: false });
    }
    if (address.length > 255) return setDataState({ message: 'Адреса не може бути довшою за 255 символів.', ok: false, busy: false });

    const patch = diff([
      ['newName', user.name, name],
      ['newEmail', user.email, email],
      ['newPhoneNumber', user.phoneNumber, phone],
      ['newAddress', user.address, address],
    ]);
    if (address === '') delete patch.newAddress; // бекенд не приймає порожню адресу
    if (Object.keys(patch).length === 0) return setDataState({ message: 'Змін немає.', ok: true, busy: false });
    return run(setDataState, () => updateProfile(patch), 'Дані збережено.');
  };

  const saveSettings = (event) => {
    event.preventDefault();
    const shops = settings.maxShops === '' ? null : Number(settings.maxShops);
    const walk = settings.maxDistanceOnFoot === '' ? null : Number(settings.maxDistanceOnFoot);
    const fuel = settings.carFuelConsumption === '' ? null : Number(settings.carFuelConsumption);
    // порожнє поле = ціна за замовчуванням; ціна пального не потрапляє в профіль UserService
    const price = settings.fuelPrice === '' ? DEFAULT_FUEL_PRICE : Number(settings.fuelPrice);
    const bad = (value, min, max) => value !== null && (!Number.isInteger(value) || value < min || value > max);
    if (bad(shops, 1, 100)) return setSettingsState({ message: 'Кількість магазинів: ціле число від 1 до 100.', ok: false, busy: false });
    if (bad(walk, 0, 100000)) return setSettingsState({ message: 'Піша дистанція: ціле число метрів від 0 до 100 000.', ok: false, busy: false });
    if (bad(fuel, 0, 100)) return setSettingsState({ message: 'Витрата палива: ціле число від 0 до 100 л/100 км.', ok: false, busy: false });
    if (!isValidFuelPrice(price)) return setSettingsState({ message: `Ціна пального: число більше 0 і не більше ${MAX_FUEL_PRICE} грн/л.`, ok: false, busy: false });

    const patch = {};
    if (shops !== null && shops !== user.maxShops) patch.newMaxShops = shops;
    if (walk !== null && walk !== user.maxDistanceOnFoot) patch.newMaxDistanceOnFoot = walk;
    if (fuel !== null && fuel !== user.carFuelConsumption) patch.newCarFuelConsumption = fuel;
    const priceChanged = Math.round(price * 100) / 100 !== storedFuelPrice;
    if (Object.keys(patch).length === 0) {
      // змінили лише ціну пального: вона зберігається локально, до бекенду звертатися не треба
      if (!priceChanged) return setSettingsState({ message: 'Змін немає.', ok: true, busy: false });
      saveFuelPrice(price);
      return setSettingsState({ message: 'Налаштування збережено.', ok: true, busy: false });
    }
    return run(setSettingsState, async () => {
      await updateProfile(patch);
      if (priceChanged) saveFuelPrice(price);
    }, 'Налаштування збережено.');
  };

  const changePassword = async (event) => {
    event.preventDefault();
    if (!user.hasPassword) return setFirstPassword();
    if (!password.current) return setPasswordState({ message: 'Введіть поточний пароль.', ok: false, busy: false });
    const nextPwErr = passwordError(password.next, { isNew: true });
    if (nextPwErr) {
      return setPasswordState({ message: nextPwErr, ok: false, busy: false });
    }
    if (password.next !== password.repeat) return setPasswordState({ message: 'Паролі не збігаються.', ok: false, busy: false });
    if (password.next === password.current) return setPasswordState({ message: 'Новий пароль має відрізнятися від поточного.', ok: false, busy: false });

    setPasswordState({ message: '', ok: false, busy: true });
    try {
      // Бекенд не вимагає поточного пароля для зміни, тому підтверджуємо його окремим входом.
      try {
        await api.login({ login: user.email, password: password.current });
      } catch (err) {
        // Лише 401 означає невірний пароль; 429, 5xx чи збій мережі показуємо з їхнім власним повідомленням
        if (err?.status === 401) throw new Error('Поточний пароль невірний.', { cause: err });
        throw err;
      }
      await updateProfile({ newPassword: password.next });
      notify('Пароль змінено. Увійдіть із новим паролем.', 'success');
      logout({ keepData: true }); // токени з попередньою версією пароля більше не діють
      return undefined;
    } catch (err) {
      return setPasswordState({ message: err.message, ok: false, busy: false });
    }
  };

  // Перший пароль для акаунта, створеного через Google: поточного пароля немає, сесія лишається чинною.
  const setFirstPassword = async () => {
    const firstPwErr = passwordError(password.next);
    if (firstPwErr) {
      return setPasswordState({ message: firstPwErr, ok: false, busy: false });
    }
    if (password.next !== password.repeat) return setPasswordState({ message: 'Паролі не збігаються.', ok: false, busy: false });
    const updated = await run(setPasswordState, () => updateProfile({ newPassword: password.next }), 'Пароль встановлено. Тепер можна входити й поштою з паролем.');
    if (updated) setPassword({ current: '', next: '', repeat: '' });
    return undefined;
  };

  const connectGoogle = (credential) => {
    if (googleState.busy) return undefined;
    if (user.hasPassword && !googlePassword) {
      return setGoogleState({ message: 'Спершу введіть пароль, потім виберіть акаунт Google.', ok: false, busy: false });
    }
    return run(setGoogleState, async () => {
      await linkGoogle({ idToken: credential, password: user.hasPassword ? googlePassword : undefined });
      setGooglePassword('');
    }, 'Готово: тепер можна входити через Google.', passwordOrGoogleError('Не вдалося підключити Google. Спробуйте ще раз.'));
  };

  const disconnectGoogle = (event) => {
    event.preventDefault();
    if (!googlePassword) return setGoogleState({ message: 'Введіть пароль для підтвердження.', ok: false, busy: false });
    return run(setGoogleState, async () => {
      await unlinkGoogle({ password: googlePassword });
      setGooglePassword('');
    }, 'Google відключено.', passwordOrGoogleError('Не вдалося відключити Google. Спробуйте ще раз.'));
  };

  const removeAccountWithGoogle = (credential) => {
    if (deleteState.busy) return undefined;
    if (!window.confirm('Видалити акаунт назавжди? Історію покупок буде втрачено, цю дію не можна скасувати.')) return undefined;
    return run(setDeleteState, () => deleteAccount({ googleIdToken: credential }), '',
      (err) => googleErrorText(err, 'Не вдалося видалити акаунт. Спробуйте ще раз.'));
  };

  const removeAccount = async (event) => {
    event.preventDefault();
    if (!deletePassword) return setDeleteState({ message: 'Введіть пароль для підтвердження.', ok: false, busy: false });
    if (!window.confirm('Видалити акаунт назавжди? Історію покупок буде втрачено, цю дію не можна скасувати.')) return undefined;
    // тут є лише поле пароля, тож замість «пошта, телефон чи пароль» кажемо про пароль. Інші 401
    // (протермінована сесія) лишають свій текст
    return run(setDeleteState, () => deleteAccount({ password: deletePassword }), '',
      (err) => (err?.data?.detail === 'Invalid login or password' ? 'Пароль невірний.' : err.message));
  };

  const dataField = (key) => (event) => setData((current) => ({ ...current, [key]: event.target.value }));
  const settingsField = (key) => (event) => setSettings((current) => ({ ...current, [key]: event.target.value }));
  const passwordField = (key) => (event) => setPassword((current) => ({ ...current, [key]: event.target.value }));

  return (
    <div className="profile-grid">
      <div className="profile-col">
        <form className="card" onSubmit={saveData} noValidate>
          <h3>Особисті дані</h3>
          <div className="form-group"><label htmlFor="p-name">Ім’я</label><input id="p-name" value={data.name} onChange={dataField('name')} maxLength={100} /></div>
          <div className="form-group"><label htmlFor="p-email">Електронна пошта</label><input id="p-email" type="email" value={data.email} onChange={dataField('email')} /></div>
          <div className="form-group"><label htmlFor="p-phone">Телефон</label><input id="p-phone" type="tel" value={data.phone} onChange={dataField('phone')} /></div>
          <div className="form-group">
            <label htmlFor="p-address">Домашня адреса</label>
            <input id="p-address" value={data.address} onChange={dataField('address')} maxLength={255} placeholder="Наприклад, вул. Володимира Великого, 20" />
          </div>
          <p className="hint-text">Логін: {user.username}. Він не змінюється.</p>
          <Feedback state={dataState} />
          <button type="submit" className="btn btn--primary btn--full" disabled={dataState.busy} style={{ marginTop: '12px' }}>
            {dataState.busy ? 'Збереження…' : 'Зберегти дані'}
          </button>
        </form>

        <form className="card" onSubmit={changePassword} noValidate>
          <h3>{user.hasPassword ? 'Змінити пароль' : 'Встановити пароль'}</h3>
          {!user.hasPassword && (
            <p className="hint-text" style={{ marginBottom: '12px' }}>Акаунт створено через Google. З паролем можна входити й поштою.</p>
          )}
          {user.hasPassword && (
            <div className="form-group"><label htmlFor="pw-current">Поточний пароль</label><input id="pw-current" type="password" autoComplete="current-password" value={password.current} onChange={passwordField('current')} /></div>
          )}
          <div className="form-group"><label htmlFor="pw-next">{user.hasPassword ? 'Новий пароль' : 'Пароль'}</label><input id="pw-next" type="password" autoComplete="new-password" value={password.next} onChange={passwordField('next')} /></div>
          <div className="form-group"><label htmlFor="pw-repeat">{user.hasPassword ? 'Повторіть новий пароль' : 'Повторіть пароль'}</label><input id="pw-repeat" type="password" autoComplete="new-password" value={password.repeat} onChange={passwordField('repeat')} /></div>
          {user.hasPassword && <p className="hint-text">Після зміни пароля потрібно буде увійти знову на всіх пристроях.</p>}
          <Feedback state={passwordState} />
          <button type="submit" className="btn btn--primary btn--full" disabled={passwordState.busy} style={{ marginTop: '12px' }}>
            {user.hasPassword
              ? (passwordState.busy ? 'Змінюємо…' : 'Змінити пароль')
              : (passwordState.busy ? 'Зберігаємо…' : 'Встановити пароль')}
          </button>
        </form>
      </div>

      <div className="profile-col">
        <form className="card" onSubmit={saveSettings} noValidate>
          <h3>Параметри оптимізації</h3>
          <p className="hint-text" style={{ marginBottom: '12px' }}>Використовуються при підборі магазинів і маршруту.</p>
          <div className="form-group">
            <label htmlFor="p-shops">Максимум магазинів за одну поїздку</label>
            <input id="p-shops" type="number" placeholder="Напр., 3" min="1" max="100" value={settings.maxShops} onChange={settingsField('maxShops')} />
          </div>
          <div className="form-group">
            <label htmlFor="p-walk">Комфортна піша дистанція, м</label>
            <input id="p-walk" type="number" placeholder="Напр., 1500" min="0" max="100000" step="50" value={settings.maxDistanceOnFoot} onChange={settingsField('maxDistanceOnFoot')} />
            <p className="hint-text">Якщо весь маршрут не довший за цю відстань, їдемо пішки й пальне не рахується.</p>
          </div>
          <div className="form-group">
            <label htmlFor="p-fuel">Витрата пального авто, л/100 км</label>
            <input id="p-fuel" type="number" placeholder="Напр., 8" min="0" max="100" value={settings.carFuelConsumption} onChange={settingsField('carFuelConsumption')} />
            <p className="hint-text">Разом із ціною пального вмикає вартість дороги в оптимізаторі (0 — без витрат на пальне).</p>
          </div>
          <div className="form-group">
            <label htmlFor="p-fuel-price">Ціна пального, грн/л</label>
            <input id="p-fuel-price" type="number" inputMode="decimal" placeholder={`За замовчуванням ${DEFAULT_FUEL_PRICE}`} min="0.01" max={MAX_FUEL_PRICE} step="0.1" value={settings.fuelPrice} onChange={settingsField('fuelPrice')} />
            <p className="hint-text">Зберігається лише на цьому пристрої.</p>
          </div>
          <Feedback state={settingsState} />
          <button type="submit" className="btn btn--primary btn--full" disabled={settingsState.busy} style={{ marginTop: '12px' }}>
            {settingsState.busy ? 'Збереження…' : 'Зберегти налаштування'}
          </button>
        </form>

        {googleEnabled() && (
          // Enter у полі пароля, поки Google не підключено, не повинен слати запит на відключення
          <form className="card" onSubmit={googleLinked ? disconnectGoogle : (event) => event.preventDefault()} noValidate>
            <h3>Вхід через Google</h3>
            {googleLinked ? (
              <>
                <p className="hint-text" style={{ marginBottom: '12px' }}>Google підключено. Можна входити кнопкою «Увійти через Google».</p>
                {user.hasPassword ? (
                  <>
                    <div className="form-group"><label htmlFor="google-password">Пароль для підтвердження</label><input id="google-password" type="password" autoComplete="current-password" value={googlePassword} onChange={(event) => setGooglePassword(event.target.value)} /></div>
                    <Feedback state={googleState} />
                    <button type="submit" className="btn btn--outline btn--full" disabled={googleState.busy} style={{ marginTop: '12px' }}>
                      {googleState.busy ? 'Відключаємо…' : 'Відключити'}
                    </button>
                  </>
                ) : (
                  <>
                    <p className="hint-text">Щоб відключити Google, спершу встановіть пароль: інакше не буде чим увійти в акаунт.</p>
                    <Feedback state={googleState} />
                  </>
                )}
              </>
            ) : (
              <>
                <p className="hint-text" style={{ marginBottom: '12px' }}>Підключіть Google, щоб входити в один клік без пароля.</p>
                {user.hasPassword && (
                  <div className="form-group"><label htmlFor="google-password">Пароль для підтвердження</label><input id="google-password" type="password" autoComplete="current-password" value={googlePassword} onChange={(event) => setGooglePassword(event.target.value)} /></div>
                )}
                <Feedback state={googleState} />
                {/* на сторінці лише одна кнопка Google: поки триває підтвердження видалення (лише без пароля), кнопку тут ховаємо */}
                {/* з паролем кнопка з'являється після його введення: інакше вікно Google довелося б проходити двічі */}
                {user.hasPassword && !googlePassword && (
                  <p className="hint-text" style={{ marginTop: '12px' }}>Введіть пароль, і з'явиться кнопка Google.</p>
                )}
                {!(confirmingDelete && !user.hasPassword) && (!user.hasPassword || Boolean(googlePassword)) && (
                  <div style={{ marginTop: '12px' }}>
                    <GoogleSignInButton text="continue_with" onCredential={connectGoogle} />
                  </div>
                )}
              </>
            )}
          </form>
        )}

        {user.hasPassword ? (
          <form className="card profile__danger" onSubmit={removeAccount} noValidate>
            <h3>Видалення акаунта</h3>
            <p className="hint-text" style={{ marginBottom: '12px' }}>Акаунт та історія покупок будуть видалені назавжди.</p>
            <div className="form-group"><label htmlFor="del-password">Пароль для підтвердження</label><input id="del-password" type="password" autoComplete="current-password" value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} /></div>
            <Feedback state={deleteState} />
            <button type="submit" className="btn btn--outline btn--full btn--danger" disabled={deleteState.busy} style={{ marginTop: '12px' }}>
              {deleteState.busy ? 'Видаляємо…' : 'Видалити акаунт'}
            </button>
          </form>
        ) : (
          <div className="card profile__danger">
            <h3>Видалення акаунта</h3>
            <p className="hint-text" style={{ marginBottom: '12px' }}>Акаунт та історія покупок будуть видалені назавжди.</p>
            {!confirmingDelete && (
              <button type="button" className="btn btn--outline btn--full btn--danger" onClick={() => { setDeleteState({ message: '', ok: false, busy: false }); setConfirmingDelete(true); }}>
                Видалити акаунт
              </button>
            )}
            {confirmingDelete && (
              <>
                {googleEnabled() ? (
                  <p className="hint-text" style={{ marginBottom: '12px' }}>Пароля в акаунта немає, тому підтвердіть видалення входом у підключений Google-акаунт.</p>
                ) : (
                  <p className="hint-text" style={{ marginBottom: '12px' }}>Вхід через Google зараз недоступний. Встановіть пароль і видаліть акаунт з ним.</p>
                )}
                {googleEnabled() && !deleteState.busy && <GoogleSignInButton text="continue_with" onCredential={removeAccountWithGoogle} />}
                <Feedback state={deleteState} />
                {deleteState.busy && <p className="hint-text">Видаляємо…</p>}
                <button type="button" className="btn btn--outline btn--full" disabled={deleteState.busy} style={{ marginTop: '12px' }} onClick={() => { setDeleteState({ message: '', ok: false, busy: false }); setConfirmingDelete(false); }}>
                  Скасувати
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  return (
    <section className="section section--profile">
      <PageHeader title="Профіль" icon="user">
        Особисті дані, параметри підбору маршруту та безпека акаунта.
      </PageHeader>
      <RequireAuth>
        {/* key: форми ініціалізуються з профілю і перемонтовуються, якщо він змінився ззовні */}
        {user && <ProfileForms key={user.id} user={user} />}
      </RequireAuth>
    </section>
  );
}
