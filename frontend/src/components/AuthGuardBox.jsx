import { useAuth } from '../context/authContext';
import Icon from './Icon';

export default function AuthGuardBox() {
  const { openAuth } = useAuth();

  return (
    <div className="auth-required-box">
      <span className="lock-icon"><Icon name="lock" size={32} /></span>
      <h4>Доступ обмежено</h4>
      <p>Будь ласка, увійдіть або зареєструйтесь, щоб переглядати та редагувати кошик.</p>
      <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
        <button className="btn btn--primary" onClick={() => openAuth('login')}>
          Увійти
        </button>
        <button className="btn btn--secondary" onClick={() => openAuth('register')}>
          Реєстрація
        </button>
      </div>
    </div>
  );
}
