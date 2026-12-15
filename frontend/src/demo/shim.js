// Демо-збірка працює у «пісочниці» (наприклад, сторінка за посиланням), де браузерні діалоги alert()/confirm() не
// показуються: alert нічого не виводить, а confirm одразу повертає false. Тому в демо підміняємо їх на повідомлення
// в самій сторінці. confirm у демо погоджується автоматично (дії відбуваються на вигаданих даних у цьому браузері).
import { DEMO } from '../api/config';

function toast(message) {
  const host = document.createElement('div');
  host.setAttribute('role', 'status');
  host.textContent = String(message);
  Object.assign(host.style, {
    position: 'fixed',
    left: '50%',
    bottom: '24px',
    transform: 'translateX(-50%)',
    maxWidth: 'min(92vw, 560px)',
    padding: '12px 18px',
    borderRadius: '10px',
    background: '#0f172a',
    color: '#f8fafc',
    font: '500 14px/1.4 system-ui, sans-serif',
    boxShadow: '0 8px 30px rgba(15, 23, 42, 0.35)',
    zIndex: '100000',
  });
  document.body.appendChild(host);
  setTimeout(() => host.remove(), 4500);
}

if (DEMO) {
  window.alert = toast;
  window.confirm = () => true;
}
