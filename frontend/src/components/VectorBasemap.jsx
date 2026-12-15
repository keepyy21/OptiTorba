import { maplibreGL } from '@maplibre/maplibre-gl-leaflet';
import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect } from 'react';
import { useMap } from 'react-leaflet';

// Воркер MapLibre лежить окремим файлом у збірці (?url).
setWorkerUrl(workerUrl);

// Векторна підкладка OpenFreeMap (без ключа): чіткі лінії, плавний зум, світлий сучасний стиль.
// Якщо стиль не завантажився, RouteMap переходить на растрові плитки OpenStreetMap (onFail).
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const BASEMAP_ATTRIBUTION = '&copy; <a href="https://openfreemap.org">OpenFreeMap</a> '
  + '<a href="https://www.openmaptiles.org/">&copy; OpenMapTiles</a> '
  + 'Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
// підписи українською, а якщо перекладу немає, то місцева назва (замість «Lviv Львів»)
const LABEL_FIELD = ['coalesce', ['get', 'name:uk'], ['get', 'name']];

const FETCH_TIMEOUT_MS = 8000; // стиль не прийшов за цей час: переходимо на растрові плитки
const RENDER_TIMEOUT_MS = 15000; // карта не відрендерилась (тайли, шрифти): так само

async function loadStyle() {
  const response = await fetch(STYLE_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Стиль карти недоступний: ${response.status}`);
  const style = await response.json();
  if (!Array.isArray(style.layers)) throw new Error('Стиль карти пошкоджено');
  style.layers.forEach((layer) => {
    const field = layer.layout?.['text-field'];
    if (field && JSON.stringify(field).includes('name')) layer.layout['text-field'] = LABEL_FIELD;
  });
  return style;
}

export default function VectorBasemap({ onFail }) {
  const map = useMap();
  useEffect(() => {
    let cancelled = false;
    let layer = null;
    let watchdog = 0;
    loadStyle().then((style) => {
      if (cancelled) return;
      // атрибуцію показуємо нашу, а не ту, що приходить з сервера: вона вставляється в сторінку як HTML
      const candidate = maplibreGL({ style, padding: 0.2, attributionControl: { customAttribution: BASEMAP_ATTRIBUTION } });
      try {
        candidate.addTo(map);
      } catch (error) {
        // WebGL не створився: Leaflet уже міг зареєструвати шар, тож прибираємо його, а далі йдемо на растр
        try { candidate.remove(); } catch { /* шар не встиг ініціалізуватися */ }
        throw error;
      }
      layer = candidate;
      const gl = candidate.getMaplibreMap();
      gl.once('load', () => window.clearTimeout(watchdog));
      watchdog = window.setTimeout(() => { if (!cancelled) onFail(); }, RENDER_TIMEOUT_MS);
    }).catch(() => {
      if (!cancelled) onFail();
    });
    return () => {
      cancelled = true;
      window.clearTimeout(watchdog);
      if (layer) {
        try { layer.remove(); } catch { /* карта вже знищена або WebGL втрачено: нічого прибирати */ }
      }
    };
  }, [map, onFail]);
  return null;
}
