import BasketProvider from './BasketProvider';
import LocationProvider from './LocationProvider';
import { useAuth } from './authContext';

/**
 * Усе, що належить користувачеві (місто, магазини, кошик), перемонтовується при зміні користувача.
 * Так вихід або вхід під іншим акаунтом очищає стан без жодних ефектів-скидань.
 */
export default function Session({ children }) {
  const { user } = useAuth();
  return (
    <LocationProvider key={user?.id ?? 'anon'}>
      <BasketProvider>{children}</BasketProvider>
    </LocationProvider>
  );
}
