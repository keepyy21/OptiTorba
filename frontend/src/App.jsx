import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import AuthModal from './components/AuthModal';
import DemoBadge from './components/DemoBadge';
import Toasts from './components/Toasts';
import Navbar from './components/Navbar';
import AuthProvider from './context/AuthProvider';
import Session from './context/Session';
import BasketsPage from './pages/BasketsPage';
import CabinetPage from './pages/CabinetPage';
import CatalogPage from './pages/CatalogPage';
import HomePage from './pages/HomePage';
import ProfilePage from './pages/ProfilePage';
import RoutePage from './pages/RoutePage';
import './App.css';
import './layout.css';
import './polish.css';
import './catalog.css';

export default function App() {
  const { pathname } = useLocation();

  // нова сторінка завжди відкривається з верху
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <AuthProvider>
      <Session>
        <div className="page-wrapper">
          <Navbar />

          <main className="main-content" key={pathname}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/cabinet" element={<CabinetPage />} />
              <Route path="/catalog" element={<CatalogPage />} />
              <Route path="/baskets" element={<BasketsPage />} />
              <Route path="/route" element={<RoutePage />} />
              <Route path="/profile" element={<ProfilePage />} />
            </Routes>
          </main>

          <AuthModal />
          <Toasts />
          <DemoBadge />
        </div>
      </Session>
    </AuthProvider>
  );
}
