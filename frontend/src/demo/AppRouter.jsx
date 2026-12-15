import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { DEMO } from '../api/config';

// У демо-збірці адресний рядок «пісочниці» не підтримує шляхи (/cabinet), тому маршрути живуть у пам'яті.
export default function AppRouter({ children }) {
  const Router = DEMO ? MemoryRouter : BrowserRouter;
  return <Router>{children}</Router>;
}
