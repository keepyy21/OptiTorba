import { useAuth } from '../context/authContext';
import AuthGuardBox from './AuthGuardBox';

/** Показує вміст лише авторизованому користувачеві; поки відновлюється сесія, нічого не блимає. */
export default function RequireAuth({ children }) {
  const { user, initializing, sessionError, retrySession } = useAuth();
  if (initializing) return <p>Завантаження...</p>;
  if (!user && sessionError) {
    // Токен є, але сервер не відповів: це не вихід з акаунта, тож пропонуємо повторити, а не входити заново.
    return (
      <div className="auth-required-box" role="alert">
        <h4>Не вдалося перевірити вхід</h4>
        <p>{sessionError}</p>
        <button className="btn btn--primary" onClick={retrySession}>Спробувати ще</button>
      </div>
    );
  }
  if (!user) return <AuthGuardBox />;
  return children;
}
