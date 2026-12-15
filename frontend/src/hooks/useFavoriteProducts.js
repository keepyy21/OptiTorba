import { useCallback, useState } from 'react';
import { api } from '../api';

/** «Улюблені товари» поточного користувача (поки зберігаються локально, див. api/templates.js). */
export function useFavoriteProducts(userId) {
  const [ids, setIds] = useState(() => (userId ? api.readFavoriteProductIds(userId) : new Set()));

  const toggle = useCallback((productId) => {
    if (!userId) return;
    const next = new Set(ids);
    if (next.has(productId)) next.delete(productId);
    else next.add(productId);
    try {
      api.writeFavoriteProductIds(userId, next);
    } catch { /* сховище недоступне: улюблене живе лише в цій сесії */ }
    setIds(next);
  }, [ids, userId]);

  return { ids, toggle };
}
