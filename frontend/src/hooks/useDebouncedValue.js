import { useEffect, useState } from 'react';

/** Повертає value із затримкою: корисно, щоб не слати запит на кожну літеру пошуку. */
export function useDebouncedValue(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
