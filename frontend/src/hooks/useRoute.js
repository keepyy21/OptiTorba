import { useEffect, useState } from 'react';
import { getRoute, routingEnabled } from '../api/routing';

/**
 * Маршрут по вулицях для точок [{ latitude, longitude }] і способу 'walk' | 'car'.
 * status: 'idle' (менше двох точок), 'off' (вимкнено), 'loading', 'ok', 'failed'.
 */
export function useRoute(points, mode) {
  const key = points && points.length >= 2
    ? `${mode}|${points.map((point) => `${point.latitude},${point.longitude}`).join(';')}`
    : '';
  const [state, setState] = useState({ key: '', route: null });

  useEffect(() => {
    if (!key || !routingEnabled) return undefined;
    let cancelled = false;
    getRoute(points, mode).then((route) => { if (!cancelled) setState({ key, route }); });
    return () => { cancelled = true; };
    // points і mode повністю закодовані в key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!key) return { status: 'idle', route: null };
  if (!routingEnabled) return { status: 'off', route: null };
  if (state.key !== key) return { status: 'loading', route: null };
  return { status: state.route ? 'ok' : 'failed', route: state.route };
}
