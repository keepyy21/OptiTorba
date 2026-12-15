import { useEffect, useRef, useState } from 'react';
import { TOAST_EVENT } from '../utils/notify';

const LIFETIME = { info: 4500, success: 4500, error: 8000 };
const MAX_VISIBLE = 3;

/** Стос сповіщень: з'являються знизу, зникають самі, закриваються кліком. Помилки лишаються довше. */
export default function Toasts() {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(0);

  useEffect(() => {
    const timers = new Set();
    const onToast = (event) => {
      const { message, kind } = event.detail;
      nextId.current += 1;
      const id = nextId.current;
      setToasts((current) => [...current.slice(-(MAX_VISIBLE - 1)), { id, message, kind }]);
      const timer = setTimeout(() => {
        timers.delete(timer);
        setToasts((current) => current.filter((toast) => toast.id !== id));
      }, LIFETIME[kind] ?? LIFETIME.info);
      timers.add(timer);
    };
    window.addEventListener(TOAST_EVENT, onToast);
    return () => {
      window.removeEventListener(TOAST_EVENT, onToast);
      timers.forEach(clearTimeout);
    };
  }, []);

  // живий регіон завжди в DOM: зчитувачі екрана озвучують текст, що з'являється всередині нього
  return (
    <div className="toasts" role="status" aria-live="polite" aria-label="Сповіщення">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          className={`toast toast--${toast.kind}`}
          title="Закрити"
          onClick={() => setToasts((current) => current.filter((entry) => entry.id !== toast.id))}
        >
          {toast.message}
        </button>
      ))}
    </div>
  );
}
