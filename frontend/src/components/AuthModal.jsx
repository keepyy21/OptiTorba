import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/authContext';
import GoogleSignInButton from './GoogleSignInButton';
import { googleErrorText } from '../utils/authErrors';
import { googleEnabled } from '../utils/googleIdentity';
import {
  isValidPhone, normalizePhone, passwordError, PHONE_RULE,
} from '../utils/validation';

// usernameEdited: користувач сам змінив логін, тож більше не підставляємо його з пошти
const EMPTY_FORM = {
  name: '', email: '', username: '', usernameEdited: false, phone: '', password: '',
};
const USERNAME_MAX = 64; // як @Size(max = 64) у CreateUserRequest
const usernameFromEmail = (email) => email.trim().split('@')[0].slice(0, USERNAME_MAX);
// те, що отримує фокус клавіатурою: кнопки, поля й iframe кнопки Google
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), iframe:not([tabindex="-1"]), '
  + '[tabindex]:not([tabindex="-1"]):not([disabled])';

export default function AuthModal() {
  const {
    authModal, closeAuth, setAuthMode, login, loginWithGoogle, register,
  } = useAuth();
  const [method, setMethod] = useState('email');
  const [form, setForm] = useState(EMPTY_FORM);
  // повідомлення показуємо у вікні, під полями: error — помилка, notice — підтвердження
  const [message, setMessage] = useState({ kind: '', text: '' });
  const open = authModal.open;
  // номер останнього запиту: відповідь на запит, що вже втратив актуальність (вікно закрили), ігноруємо
  const attempt = useRef(0);
  const dialogRef = useRef(null);
  const [busy, setBusy] = useState(false);

  // Закриття (хрестик, фон, Esc) повністю очищає форму: наступний, хто відкриє вікно в цьому браузері,
  // не повинен побачити ім'я, пошту, телефон чи пароль попереднього користувача
  const close = useCallback(() => {
    attempt.current += 1;
    setMessage({ kind: '', text: '' });
    setForm(EMPTY_FORM);
    setBusy(false); // запит, що ще триває, уже неактуальний: кнопка не повинна лишатися заблокованою
    closeAuth();
  }, [closeAuth]);

  // Esc закриває вікно, як і решту вікон сайту; Tab і Shift+Tab не виходять за межі вікна.
  // Кнопка Google — cross-origin iframe: клавіші всередині нього сторінка не бачить, тож цикл через неї
  // не гарантований, а коли фокус із неї вийшов за межі вікна, наступний Tab повертає його всередину.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') { close(); return; }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      const outside = !dialogRef.current.contains(active);
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  // Фокус: при відкритті — у перше поле форми, при закритті — назад на те, що відкрило вікно. Залежить лише від
  // `open`, тож перемикання вкладок «Вхід/Реєстрація» чи «Email/Телефон» збережений елемент не скидає.
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    dialogRef.current?.querySelector('input:not([disabled])')?.focus();
    return () => {
      // після успішного входу кнопка «Увійти» в шапці вже зникла з DOM
      if (opener?.isConnected && typeof opener.focus === 'function') opener.focus();
    };
  }, [open]);

  if (!open) return null;

  const switchMode = (next) => {
    attempt.current += 1;
    setMessage({ kind: '', text: '' });
    setBusy(false);
    setAuthMode(next);
  };

  const mode = authModal.mode;
  const isRegister = mode === 'register';
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  // Поки логін не редагували вручну, він повторює локальну частину пошти
  const updateEmail = (event) => {
    const email = event.target.value;
    setForm((current) => ({
      ...current, email, ...(current.usernameEdited ? {} : { username: usernameFromEmail(email) }),
    }));
  };
  // Якщо поле очистити, логін знову підставлятиметься з пошти при її наступній зміні
  const updateUsername = (event) => {
    const username = event.target.value;
    setForm((current) => ({ ...current, username, usernameEdited: username !== '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setMessage({ kind: '', text: '' });
    if (busy) return;
    // Перевіряємо те саме, що й бекенд, щоб не відправляти запит, який він однаково відхилить
    const usesPhone = isRegister || method === 'phone';
    if (usesPhone && !isValidPhone(form.phone)) {
      setMessage({ kind: 'error', text: PHONE_RULE });
      return;
    }
    if (isRegister && !form.username.trim()) {
      setMessage({ kind: 'error', text: 'Вкажіть логін.' });
      return;
    }
    const pwErr = isRegister ? passwordError(form.password) : null;
    if (pwErr) {
      setMessage({ kind: 'error', text: pwErr });
      return;
    }
    attempt.current += 1;
    const mine = attempt.current;
    setBusy(true);
    try {
      if (isRegister) {
        const name = form.name.trim();
        const email = form.email.trim();
        await register({
          name,
          username: form.username.trim(),
          email,
          password: form.password,
          phoneNumber: normalizePhone(form.phone),
        });
        if (attempt.current !== mine) return;
        setForm(EMPTY_FORM);
        setAuthMode('login');
        setMessage({ kind: 'notice', text: 'Акаунт створено. Тепер увійдіть у систему.' });
      } else {
        await login({
          login: method === 'email' ? form.email.trim() : normalizePhone(form.phone),
          password: form.password,
        });
        if (attempt.current !== mine) return;
        setForm(EMPTY_FORM);
      }
    } catch (error) {
      if (attempt.current !== mine) return;
      setMessage({ kind: 'error', text: error.message || 'Не вдалося виконати вхід. Спробуйте ще раз.' });
    } finally {
      // відповідь застарілого запиту не розблоковує новий, що вже виконується
      if (attempt.current === mine) setBusy(false);
    }
  };

  // Вхід і реєстрація через Google: бекенд сам створює акаунт, якщо його ще немає
  const handleGoogleCredential = async (credential) => {
    if (busy) return;
    setMessage({ kind: '', text: '' });
    attempt.current += 1;
    const mine = attempt.current;
    setBusy(true);
    try {
      await loginWithGoogle(credential);
      if (attempt.current !== mine) return;
      setForm(EMPTY_FORM);
    } catch (error) {
      if (attempt.current !== mine) return;
      setMessage({ kind: 'error', text: googleErrorText(error) });
    } finally {
      if (attempt.current === mine) setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={close}>
      <div
        className="modal-content"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="auth-title" className="sr-only">{isRegister ? 'Реєстрація' : 'Вхід'}</h2>
        <button className="modal-close" aria-label="Закрити" onClick={close}>✕</button>

        <div className="auth-tab-bar">
          <button className={`auth-tab-btn ${isRegister ? 'auth-tab-btn--active' : ''}`} onClick={() => switchMode('register')}>
            Реєстрація
          </button>
          <button className={`auth-tab-btn ${!isRegister ? 'auth-tab-btn--active' : ''}`} onClick={() => switchMode('login')}>
            Вхід
          </button>
        </div>

        {!isRegister && (
          <div className="auth-method-bar">
            <button type="button" className={`auth-subtab-btn ${method === 'email' ? 'auth-subtab-btn--active' : ''}`} onClick={() => setMethod('email')}>
              Email
            </button>
            <button type="button" className={`auth-subtab-btn ${method === 'phone' ? 'auth-subtab-btn--active' : ''}`} onClick={() => setMethod('phone')}>
              Телефон
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          {isRegister && (
            <div className="form-group">
              <label htmlFor="auth-name">Ім'я</label>
              <input id="auth-name" type="text" placeholder="Ім'я" autoComplete="name" required value={form.name} onChange={update('name')} />
            </div>
          )}

          {(isRegister || method === 'email') && (
            <div className="form-group">
              <label htmlFor="auth-email">Електронна пошта</label>
              <input id="auth-email" type="email" placeholder="user@gmail.com" autoComplete="email" required value={form.email} onChange={updateEmail} />
            </div>
          )}

          {isRegister && (
            <div className="form-group">
              <label htmlFor="auth-username">Логін</label>
              <input id="auth-username" type="text" placeholder="Підставиться з пошти" autoComplete="username" required maxLength={USERNAME_MAX} value={form.username} onChange={updateUsername} />
            </div>
          )}

          {(isRegister || method === 'phone') && (
            <div className="form-group">
              <label htmlFor="auth-phone">Номер телефону</label>
              <input id="auth-phone" type="tel" placeholder="+380 (__) ___ __ __" autoComplete="tel" required value={form.phone} onChange={update('phone')} />
            </div>
          )}

          <div className="form-group">
            <label htmlFor="auth-password">Пароль</label>
            <input id="auth-password" type="password" placeholder="••••••••" autoComplete={isRegister ? 'new-password' : 'current-password'} required value={form.password} onChange={update('password')} />
          </div>

          {message.text && (
            <p className={`auth-form__message auth-form__message--${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>
              {message.text}
            </p>
          )}

          <button type="submit" className="btn btn--primary btn--full" style={{ marginTop: '12px' }} disabled={busy}>
            {isRegister ? 'Створити акаунт' : 'Увійти'}
          </button>
        </form>

        {googleEnabled() && (
          <>
            <div className="auth-divider" role="separator"><span>або</span></div>
            <GoogleSignInButton text={isRegister ? 'continue_with' : 'signin_with'} onCredential={handleGoogleCredential} />
          </>
        )}
      </div>
    </div>
  );
}
