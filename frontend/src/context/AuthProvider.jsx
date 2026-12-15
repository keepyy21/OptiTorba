import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, clearToken, getToken, setToken, setUnauthorizedHandler } from '../api';
import { AuthContext } from './authContext';
import { clearSavedBaskets } from './basketStorage';
import { clearLocationData } from './locationStorage';

const toUser = (profile) => ({
  id: profile.id,
  name: profile.name || profile.username || profile.email || 'Користувач',
  email: profile.email,
  username: profile.username,
  phoneNumber: profile.phoneNumber,
  address: profile.address || '',
  // Ім'я цього поля в JSON залежить від Jackson (carFuelConsumption / CarFuelConsumption).
  carFuelConsumption: profile.carFuelConsumption ?? profile.CarFuelConsumption ?? null,
  maxShops: profile.maxShops ?? null,
  maxDistanceOnFoot: profile.maxDistanceOnFoot ?? null,
  // Акаунт, створений через Google, не має пароля, доки користувач його не встановить.
  // Старий бекенд і демо-мок поля не надсилають: тоді пароль є.
  hasPassword: profile.hasPassword !== false,
  linkedProviders: Array.isArray(profile.linkedProviders) ? profile.linkedProviders : [],
});

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(() => Boolean(getToken()));
  const [modal, setModal] = useState({ open: false, mode: 'login' });

  // Збій перевірки сесії (мережа, 5xx): токен збережено, користувач бачить причину й може повторити.
  const [sessionError, setSessionError] = useState('');
  const [sessionTick, setSessionTick] = useState(0);

  // Відновлення сесії за збереженим токеном.
  useEffect(() => {
    const restoringToken = getToken();
    if (!restoringToken) return undefined;
    let cancelled = false;
    api.getProfile()
      .then((profile) => {
        if (cancelled) return;
        setUser(toUser(profile));
        // Вікно входу, відкрите поки сесія відновлювалась, уже не потрібне; інакше його кнопка Google
        // змагалася б із кнопкою на сторінці профілю за спільний callback GIS.
        setModal((current) => (current.open ? { ...current, open: false } : current));
      })
      // Токен прибираємо лише коли сервер його відхилив (401/403): збій мережі чи 5xx не повинен розлогінювати.
      // Чистимо лише той токен, з яким стартували: користувач міг увійти заново, поки профіль вантажився.
      .catch((err) => {
        const rejected = err?.status === 401 || err?.status === 403;
        if (rejected) {
          // Сервер відхилив токен (http.js міг уже прибрати його сам): це звичайний вихід, а не збій.
          if (getToken() === restoringToken) clearToken();
        } else if (!cancelled) {
          setSessionError(err?.message || 'Не вдалося перевірити вхід. Спробуйте оновити сторінку.');
        }
      })
      .finally(() => { if (!cancelled) setInitializing(false); });
    return () => { cancelled = true; };
  }, [sessionTick]);

  const retrySession = useCallback(() => {
    setSessionError('');
    if (!getToken()) return; // токена вже немає (користувач вийшов): повторювати нічого
    setInitializing(true);
    setSessionTick((value) => value + 1);
  }, []);

  const endSession = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  // Явний вихід користувача: заодно прибираємо його збережений кошик із цього браузера
  // (окрім випадку, коли вихід зумовлений зміною пароля: кошик варто зберегти).
  const logout = useCallback(({ keepData = false } = {}) => {
    if (!keepData) {
      clearSavedBaskets();
      clearLocationData(user?.id); // домашня адреса — персональні дані
    }
    endSession();
  }, [endSession, user?.id]);

  // 401 на запит із токеном означає недійсну сесію: виходимо без зациклених редиректів.
  // Кошик при цьому лишається, щоб після повторного входу користувач його не втратив.
  useEffect(() => {
    setUnauthorizedHandler(endSession);
    return () => setUnauthorizedHandler(null);
  }, [endSession]);

  /** Спільне завершення входу (пароль або Google): зберігаємо токен, вантажимо профіль, закриваємо вікно входу. */
  const completeLogin = useCallback(async (data) => {
    const token = typeof data === 'string' ? data : (data?.token || data?.accessToken);
    if (!token) throw new Error('Не вдалося завершити вхід. Спробуйте ще раз.');
    setToken(token);
    let profile;
    try {
      profile = await api.getProfile();
    } catch (err) {
      // Вхід не завершився: не лишаємо токен у сховищі, інакше сесія «оживе» після перезавантаження.
      // Чистимо лише свій токен: за цей час міг з'явитися інший.
      if (getToken() === token) clearToken();
      throw err;
    }
    setUser(toUser(profile));
    setSessionError('');
    setModal((current) => ({ ...current, open: false }));
  }, []);

  const login = useCallback(async ({ login: loginValue, password }) => {
    const data = await api.login({ login: loginValue, password });
    await completeLogin(data);
  }, [completeLogin]);

  /** Вхід або реєстрація через Google за ID-токеном з кнопки GIS. */
  const loginWithGoogle = useCallback(async (credential) => {
    const data = await api.loginWithGoogle(credential);
    await completeLogin(data);
  }, [completeLogin]);

  const register = useCallback((payload) => api.register(payload), []);

  /** Оновлює профіль (лише змінені поля) і поточного користувача в застосунку. */
  const updateProfile = useCallback(async (patch) => {
    const updated = await api.updateProfile(patch);
    setUser(toUser(updated));
    return updated;
  }, []);

  /** Підключає Google до акаунта; password потрібен, якщо в акаунта є пароль. */
  const linkGoogle = useCallback(async ({ idToken, password }) => {
    const updated = await api.linkGoogle({ idToken, password });
    setUser(toUser(updated));
    return updated;
  }, []);

  /** Відключає Google від акаунта (потрібен пароль) і оновлює профіль. */
  const unlinkGoogle = useCallback(async ({ password }) => {
    await api.unlinkGoogle({ password });
    // Відповідь порожня (204): прибираємо Google локально, без зайвого запиту профілю.
    setUser((current) => (current
      ? { ...current, linkedProviders: current.linkedProviders.filter((provider) => provider !== 'google') }
      : current));
  }, []);

  /**
   * Видаляє акаунт і всі локальні дані користувача в цьому браузері.
   * credentials: { password } або { googleIdToken } для акаунта без пароля.
   */
  const deleteAccount = useCallback(async (credentials) => {
    const id = user?.id;
    await api.deleteAccount(credentials);
    if (id) api.clearLocalUserData(id);
    clearSavedBaskets();
    clearLocationData(id);
    endSession();
  }, [user?.id, endSession]);

  const openAuth = useCallback((mode = 'login') => setModal({ open: true, mode }), []);
  const closeAuth = useCallback(() => setModal((current) => ({ ...current, open: false })), []);
  const setAuthMode = useCallback((mode) => setModal((current) => ({ ...current, mode })), []);

  const value = useMemo(() => ({
    user, initializing, sessionError, retrySession, login, loginWithGoogle, register, logout, updateProfile,
    linkGoogle, unlinkGoogle, deleteAccount, authModal: modal, openAuth, closeAuth, setAuthMode,
  }), [user, initializing, sessionError, retrySession, login, loginWithGoogle, register, logout, updateProfile,
    linkGoogle, unlinkGoogle, deleteAccount, modal, openAuth, closeAuth, setAuthMode]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
