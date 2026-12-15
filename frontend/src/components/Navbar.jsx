import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../context/authContext';

const ICONS = {
  home: <path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  cabinet: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </>
  ),
  catalog: (
    <>
      <path d="M4 6h16M4 12h16M4 18h10" />
    </>
  ),
  baskets: (
    <>
      <path d="M3 9h18l-2 11H5z" />
      <path d="M8 9l3-5M16 9l-3-5" />
    </>
  ),
  route: (
    <>
      <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
};

function Icon({ name }) {
  return (
    <svg
      className="navbar__icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

const LINKS = [
  { to: '/', label: 'Головна', icon: 'home', end: true },
  { to: '/cabinet', label: 'Кабінет', icon: 'cabinet' },
  { to: '/catalog', label: 'Каталог', icon: 'catalog' },
  { to: '/baskets', label: 'Мої кошики', icon: 'baskets' },
  { to: '/route', label: 'Маршрут', icon: 'route' },
];

export default function Navbar() {
  const { user, logout, openAuth } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  // Esc закриває мобільне меню
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <header className="navbar">
      <Link to="/" className="navbar__logo" onClick={closeMenu}>
        <span className="navbar__mark" aria-hidden="true">₴</span>
        OptiTorba
      </Link>

      <button
        className={`mobile-menu-btn${menuOpen ? ' mobile-menu-btn--open' : ''}`}
        aria-label={menuOpen ? 'Закрити меню' : 'Відкрити меню'}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span className="mobile-menu-btn__bars" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </button>

      {/* тап поза меню закриває його (лише в мобільній версії) */}
      <div className={`navbar__backdrop${menuOpen ? ' navbar__backdrop--open' : ''}`} aria-hidden="true" onClick={closeMenu} />

      <nav className={`navbar__links ${menuOpen ? 'navbar__links--open' : ''}`}>
        <div className="navbar__list">
          {LINKS.map(({ to, label, icon, end }, index) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              style={{ '--i': index }}
              className={({ isActive }) => `navbar__link ${isActive ? 'navbar__link--active' : ''}`}
              onClick={closeMenu}
            >
              <Icon name={icon} />
              {label}
            </NavLink>
          ))}
        </div>

        <div className="navbar__auth" style={{ '--i': LINKS.length }}>
          {user ? (
            <div className="user-profile">
              <Link to="/profile" className="user-name" title="Профіль" onClick={closeMenu}>
                <span className="user-name__avatar" aria-hidden="true">{user.name?.trim()?.[0]?.toUpperCase() || '?'}</span>
                <span className="user-name__text">{user.name}</span>
              </Link>
              <button className="btn-text" onClick={() => { logout(); closeMenu(); }}>Вийти</button>
            </div>
          ) : (
            <div className="auth-buttons">
              <button className="btn btn--primary" onClick={() => { openAuth('register'); closeMenu(); }}>
                Реєстрація
              </button>
              <button className="btn btn--ghost" onClick={() => { openAuth('login'); closeMenu(); }}>
                Увійти
              </button>
            </div>
          )}
        </div>
      </nav>
    </header>
  );
}
