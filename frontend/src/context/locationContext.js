import { createContext, useContext } from 'react';

export const LocationContext = createContext(null);

/** Місто та магазини, з якими працює користувач (не плутати з useLocation з react-router). */
export function useShopLocation() {
  const value = useContext(LocationContext);
  if (!value) throw new Error('useShopLocation має використовуватись всередині <LocationProvider>');
  return value;
}
