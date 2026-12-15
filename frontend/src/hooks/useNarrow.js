import { useEffect, useState } from 'react';

/** Межа мобільного макета каталогу: нижче неї кошик стоїть угорі сторінки (див. layout.css). */
export const NARROW_QUERY = '(max-width: 1280px)';

/** Чи вузький екран: там кошик стоїть угорі каталогу, згортається, і внизу з'являється мобільна панель. */
export function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW_QUERY);
    const onChange = (event) => setNarrow(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return narrow;
}
