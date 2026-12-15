import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/authContext';
import { useBasket } from '../context/basketContext';
import { useShopLocation } from '../context/locationContext';

/** Збереження поточного кошика як шаблону: новий шаблон або оновлення того, з якого кошик завантажено. */
export default function SaveTemplateModal({ onClose }) {
  const { user } = useAuth();
  const { city } = useShopLocation();
  const { items, activeTemplate, setActiveTemplate } = useBasket();
  const [name, setName] = useState(activeTemplate?.name || '');
  // null = поле не чіпали: при оновленні шаблону його поточний опис лишається без змін.
  const [description, setDescription] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (asNew) => {
    setBusy(true);
    setError('');
    try {
      const saved = await api.saveTemplate(user.id, {
        id: asNew ? undefined : activeTemplate?.id,
        name,
        description: description ?? undefined,
        city,
        items: items.map((item) => ({ productId: item.product.id, quantity: item.count })),
      });
      setActiveTemplate({ id: saved.id, name: saved.name });
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    save(!activeTemplate);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-label="Зберегти кошик як шаблон"
        onClick={(event) => event.stopPropagation()}
      >
        <button className="modal-close" aria-label="Закрити" onClick={onClose}>✕</button>
        <h3 style={{ marginBottom: '12px' }}>Зберегти кошик як шаблон</h3>

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="template-name">Назва</label>
            <input
              id="template-name"
              type="text"
              maxLength={80}
              placeholder="Наприклад, «На тиждень»"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="template-description">Опис (необов’язково)</label>
            <input
              id="template-description"
              type="text"
              maxLength={200}
              placeholder={activeTemplate ? 'Залиште порожнім, щоб не змінювати опис' : 'Наприклад, святкова вечеря для родини'}
              value={description ?? ''}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          {error && <p className="home-point__error" role="alert">{error}</p>}

          {activeTemplate ? (
            <>
              <button type="submit" className="btn btn--primary btn--full" disabled={busy} style={{ marginTop: '12px' }}>
                Оновити «{activeTemplate.name}»
              </button>
              <button type="button" className="btn btn--outline btn--full" disabled={busy} style={{ marginTop: '10px' }} onClick={() => save(true)}>
                Зберегти як новий
              </button>
            </>
          ) : (
            <button type="submit" className="btn btn--primary btn--full" disabled={busy} style={{ marginTop: '12px' }}>
              Зберегти
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
