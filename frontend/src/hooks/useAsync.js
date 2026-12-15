import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

/**
 * Завантаження даних без setState у тілі ефекту:
 *  - результат прив'язаний до ключа запиту, тому «завантаження» виводиться з порівняння ключів;
 *  - стан змінюється тільки у колбеках промісу (асинхронно) та в reload().
 *
 * @param fetcher  () => Promise
 * @param key      рядок; зміна ключа запускає новий запит
 * @param enabled  false — не завантажувати (data = undefined, loading = false)
 *
 * refresh() — тихе оновлення: повторює запит з тим самим ключем, не скидаючи data і не вмикаючи loading;
 * помилку тихого оновлення ігноруємо (на екрані лишаються попередні дані). Повертає проміс з новими даними.
 */
const MAX_CACHE_ENTRIES = 40;
const responseCache = new Map();

function writeCache(key, data) {
  if (responseCache.has(key)) responseCache.delete(key);
  responseCache.set(key, { at: Date.now(), data });
  if (responseCache.size > MAX_CACHE_ENTRIES) {
    const oldest = responseCache.keys().next().value;
    responseCache.delete(oldest);
  }
}

export function useAsync(fetcher, key, enabled = true, cacheMs = 0) {
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState({ key: null, data: undefined, error: null });
  const requestKey = `${key}#${tick}`;
  const hasState = result.key === requestKey;
  const cached = enabled && cacheMs > 0 && tick === 0 ? responseCache.get(key) ?? null : null;
  const load = useEffectEvent(() => fetcher());

  useEffect(() => {
    if (!enabled) return undefined;
    if (cacheMs > 0 && tick === 0) {
      const entry = responseCache.get(key);
      if (entry && Date.now() - entry.at < cacheMs) return undefined;
    }
    let cancelled = false;
    load().then(
      (data) => {
        if (cacheMs > 0) writeCache(key, data);
        if (!cancelled) setResult({ key: requestKey, data, error: null });
      },
      (error) => { if (!cancelled) setResult({ key: requestKey, data: undefined, error }); },
    );
    return () => { cancelled = true; };
  }, [enabled, requestKey, key, cacheMs, tick]);

  const reload = useCallback(() => {
    responseCache.delete(key);
    setTick((value) => value + 1);
  }, [key]);

  const live = useRef({ fetcher, requestKey, enabled, key, cacheMs });
  const refreshSeq = useRef(0);
  useEffect(() => { live.current = { fetcher, requestKey, enabled, key, cacheMs }; });
  const refresh = useCallback(() => {
    const {
      fetcher: current, requestKey: activeKey, enabled: on, key: rawKey, cacheMs: ttl,
    } = live.current;
    if (!on) return Promise.resolve(undefined);
    const seq = ++refreshSeq.current;
    return current().then(
      (data) => {
        if (ttl > 0) writeCache(rawKey, data);
        // відповідь застаріла, якщо за цей час запущено новіший refresh або змінився ключ запиту
        if (seq !== refreshSeq.current || activeKey !== live.current.requestKey) return undefined;
        setResult((previous) => (previous.key === activeKey ? { key: activeKey, data, error: null } : previous));
        return data;
      },
      () => undefined,
    );
  }, []);

  const settled = enabled && (hasState || Boolean(cached));
  return {
    data: hasState ? result.data : (cached ? cached.data : undefined),
    error: hasState ? result.error : null,
    loading: enabled && !settled,
    reload,
    refresh,
  };
}
