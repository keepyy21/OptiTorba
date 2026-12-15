import { createContext, useContext } from 'react';

export const BasketContext = createContext(null);

export function useBasket() {
  const value = useContext(BasketContext);
  if (!value) throw new Error('useBasket має використовуватись всередині <BasketProvider>');
  return value;
}
