import L from 'leaflet';
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
// Векторна підкладка (MapLibre, ~1,7 МБ) — окремий чанок; у самодостатню демо-збірку не потрапляє зовсім.
// Якщо чанок не завантажився (офлайн, новий деплой), тихо переходимо на растрові плитки, а не валимо сторінку.
function FallBackToRaster({ onFail }) {
  useEffect(() => { onFail(); }, [onFail]);
  return null;
}
const VectorBasemap = import.meta.env.VITE_DEMO_BUILD === 'true'
  ? null
  : lazy(() => import('./VectorBasemap').catch(() => ({ default: FallBackToRaster })));

import { chainAbbreviation, chainColor, chainLogo, isLocalChain } from '../utils/chainBadge';

const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (char) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]
));

// Пін-«крапля»: літера збігається з літерою кроку в картці «Кроки маршруту», підпис поруч називає мережу.
// Вістря піна стоїть рівно в точці магазину (iconAnchor), тому позначка не «пливе» при масштабуванні.
const pinIcon = (letter, kind, label, logo = null) => L.divIcon({
  className: 'rm-pin-host',
  html: `<div class="rm-pin rm-pin--${kind}">
    <svg class="rm-pin__shape" viewBox="0 0 36 46" width="36" height="46" aria-hidden="true">
      <path d="M18 44.5C18 44.5 2.5 29 2.5 17.5a15.5 15.5 0 0 1 31 0C33.5 29 18 44.5 18 44.5Z"/>
    </svg>
    <span class="rm-pin__letter">${escapeHtml(letter)}</span>
    ${label ? `<span class="rm-pin__label${logo ? ' rm-pin__label--logo' : ''}">${logo ? `<img class="rm-pin__logo" src="${escapeHtml(logo)}" alt="">` : ''}${escapeHtml(label)}</span>` : ''}
  </div>`,
  iconSize: [36, 46],
  iconAnchor: [18, 45],
  popupAnchor: [0, -40],
  tooltipAnchor: [18, -24],
});

const homeIcon = pinIcon('A', 'home', 'Ваша точка');

// Позначка «Я»: синя точка зі стрілкою курсу; курс і положення оновлюємо напряму в DOM, щоб точка не блимала
const meIcon = L.divIcon({
  className: 'rm-me-host',
  html: '<div class="rm-me rm-me--nohead"><span class="rm-me__pulse"></span><span class="rm-me__cone"></span><span class="rm-me__dot"></span></div>',
  iconSize: [44, 44],
  iconAnchor: [22, 22],
});

// Іконку створюємо лише при зміні примітивних ознак: інакше кожне оновлення позиції перемальовувало б усі піни.
function StopMarker({ stop, letter, done }) {
  const logo = chainLogo(stop.chain || stop.title);
  const icon = useMemo(() => pinIcon(done ? '✓' : letter, done ? 'done' : 'store', stop.title, logo), [letter, done, stop.title, logo]);
  return (
    <Marker position={[stop.latitude, stop.longitude]} icon={icon} title={stop.title} riseOnHover>
      <Popup>
        <strong className="rm-popup__title">
          {logo && <img className="rm-popup__logo" src={logo} alt="" />}
          {stop.title}
        </strong>
        {stop.subtitle && <span className="rm-popup__addr">{stop.subtitle}</span>}
      </Popup>
    </Marker>
  );
}

/** Положення користувача під час навігації: точка, коло похибки GPS і (за потреби) автоцентрування карти. */
function LiveLayer({ fix, following, zoom, onUserMove }) {
  const map = useMap();
  const markerRef = useRef(null);
  const centeredRef = useRef(false);

  useEffect(() => {
    const marker = L.marker(map.getCenter(), { icon: meIcon, interactive: false, keyboard: false, zIndexOffset: 3000 }).addTo(map);
    markerRef.current = marker;
    return () => {
      marker.remove();
      markerRef.current = null;
      centeredRef.current = false;
    };
  }, [map]);

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;
    marker.setLatLng([fix.latitude, fix.longitude]);
    const el = marker.getElement()?.firstElementChild;
    if (!el) return;
    const hasHeading = Number.isFinite(fix.heading);
    el.classList.toggle('rm-me--nohead', !hasHeading);
    if (hasHeading) el.style.setProperty('--h', `${fix.heading}deg`);
  }, [fix.latitude, fix.longitude, fix.heading]);

  useEffect(() => {
    if (!following) return;
    const target = [fix.latitude, fix.longitude];
    if (!centeredRef.current) {
      centeredRef.current = true;
      map.setView(target, zoom, { animate: true });
    } else {
      map.panTo(target, { animate: true, duration: 0.8, easeLinearity: 1 });
    }
  }, [map, following, zoom, fix.latitude, fix.longitude]);

  // Руки користувача на карті (перетягнув, колесо, щипок двома пальцями, кнопки «+/−» і «весь маршрут») вимикають автоцентрування
  useEffect(() => {
    const container = map.getContainer();
    const stop = () => onUserMove();
    const onClick = (event) => { if (event.target.closest?.('.leaflet-control')) onUserMove(); };
    const onTouch = (event) => { if (event.touches.length > 1) onUserMove(); };
    map.on('dragstart', stop);
    container.addEventListener('wheel', stop, { passive: true });
    // у фазі перехоплення: кнопки «+/−» Leaflet зупиняють спливання кліку, і до контейнера він інакше не доходить
    container.addEventListener('click', onClick, true);
    container.addEventListener('touchstart', onTouch, { passive: true });
    return () => {
      map.off('dragstart', stop);
      container.removeEventListener('wheel', stop);
      container.removeEventListener('click', onClick, true);
      container.removeEventListener('touchstart', onTouch);
    };
  }, [map, onUserMove]);

  return fix.accuracy > 20 ? (
    <Circle
      center={[fix.latitude, fix.longitude]}
      radius={fix.accuracy}
      interactive={false}
      pathOptions={{ color: '#2f6fed', weight: 1, opacity: 0.35, fillColor: '#2f6fed', fillOpacity: 0.1 }}
    />
  ) : null;
}

// Бейдж мережі для «фонових» магазинів: іконки кешуємо за назвою, щоб не створювати їх сотнями.
const chainIcons = new Map();
const chainIcon = (name) => {
  if (!chainIcons.has(name)) {
    const logo = chainLogo(name);
    const inner = logo
      ? `<img class="rm-chain__logo" src="${escapeHtml(logo)}" alt="">`
      : escapeHtml(chainAbbreviation(name));
    chainIcons.set(name, L.divIcon({
      className: 'rm-chain-host',
      html: `<span class="rm-chain${logo ? ' rm-chain--logo' : ''}${isLocalChain(name) ? ' rm-chain--local' : ''}" style="--c:${chainColor(name)}">${inner}</span>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      tooltipAnchor: [0, -14],
    }));
  }
  return chainIcons.get(name);
};

const hasWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // не тримаємо зайвий контекст, їх ліміт обмежений
    return Boolean(gl);
  } catch {
    return false;
  }
};

function fitTo(map, points, animate = true) {
  if (points.length === 0) return;
  if (points.length === 1) {
    map.setView(points[0], 15, { animate });
    return;
  }
  // праворуч від піна стоїть підпис мережі, тому запас справа більший, щоб підпис не обрізався краєм карти
  const right = Math.round(Math.min(130, map.getSize().x * 0.4));
  map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [56, 64], paddingBottomRight: [right, 56], maxZoom: 16, animate });
}

// Точки передаємо рядком і підганяємо вікно лише при зміні самих точок (дім і зупинки), а не при відповіді
// маршрутизатора чи перемиканні «пішки/авто»: інакше карта «стрибає» під рукою.
function FitBounds({ pointsKey }) {
  const map = useMap();
  useEffect(() => {
    fitTo(map, JSON.parse(pointsKey));
  }, [map, pointsKey]);
  return null;
}

/**
 * Керування мишею. Колесо масштабує до курсора (scrollWheelZoom). Пересування: лівою або СЕРЕДНЬОЮ кнопкою (колесом).
 * На телефоні: один палець тягне карту, два пальці (щипок) масштабують, подвійний тап наближає.
 * Leaflet уже тягне карту середньою кнопкою, але браузер на середній клік вмикає автопрокрутку сторінки: гасимо її.
 */
function MouseControls() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const stopAutoscroll = (event) => {
      if (event.button === 1) event.preventDefault();
    };
    container.addEventListener('mousedown', stopAutoscroll);
    return () => {
      container.removeEventListener('mousedown', stopAutoscroll);
    };
  }, [map]);
  return null;
}

/**
 * Розмір позначок мереж плавно залежить від масштабу: найбільші на «оглядовому» зумі (~15,5), а далі зменшуються
 * в обидва боки. Здалеку це цятки (щоб не було каші), зблизька позначки теж стискаються й не затуляють карту.
 */
const chainScale = (zoom) => {
  if (zoom < 13.5) return 0.36;
  if (zoom <= 15.5) return 0.62 + (zoom - 13.5) * 0.19;
  return Math.max(0.5, 1 - (zoom - 15.5) * 0.14);
};

function ZoomClass() {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const update = () => {
      const zoom = map.getZoom();
      const scale = chainScale(zoom);
      container.style.setProperty('--rm-k', scale.toFixed(3));
      container.classList.toggle('rm-zoom-lo', zoom < 13.5);
      container.classList.toggle('rm-zoom-xs', zoom > 17.5); // дрібні позначки без тексту
    };
    update();
    map.on('zoom zoomend', update);
    return () => { map.off('zoom zoomend', update); };
  }, [map]);
  return null;
}

const FIT_ICON = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7V3.5H7M13 3.5h3.5V7M16.5 13v3.5H13M7 16.5H3.5V13"/><circle cx="10" cy="10" r="1.6"/></svg>';

/** Кнопка під «+/−»: повертає вікно так, щоб було видно весь маршрут. */
function FitControl({ pointsKey }) {
  const map = useMap();
  useEffect(() => {
    const control = L.control({ position: 'topleft' });
    control.onAdd = () => {
      const box = L.DomUtil.create('div', 'leaflet-bar leaflet-control rm-fit');
      const button = L.DomUtil.create('a', '', box);
      button.href = '#';
      button.setAttribute('role', 'button');
      button.setAttribute('title', 'Показати весь маршрут');
      button.setAttribute('aria-label', 'Показати весь маршрут');
      button.innerHTML = FIT_ICON;
      L.DomEvent.disableClickPropagation(box);
      L.DomEvent.on(button, 'click', (event) => {
        L.DomEvent.preventDefault(event);
        fitTo(map, JSON.parse(pointsKey));
      });
      return box;
    };
    control.addTo(map);
    return () => { control.remove(); };
  }, [map, pointsKey]);
  return null;
}

/** Leaflet не стежить за зміною розміру контейнера (карта стає вищою в режимі навігації): підказуємо йому самі. */
function ResizeWatcher() {
  const map = useMap();
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

const cssColor = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** Інший магазин зони. Окремий memo-компонент: на кожному тіку GPS карта перемальовується, а ці позначки ні. */
const BackgroundMarker = memo(function BackgroundMarker({ store }) {
  return (
    <Marker
      position={[store.latitude, store.longitude]}
      icon={chainIcon(store.chain || store.title)}
      zIndexOffset={isLocalChain(store.chain || store.title) ? -1000 : -500}
      keyboard={false}
    >
      <Tooltip direction="top">
        <strong>{store.title}</strong>{store.subtitle ? <><br />{store.subtitle}</> : null}
      </Tooltip>
    </Marker>
  );
});

/**
 * Карта маршруту: точка A (ваша точка), зупинки B, C… і лінія маршруту.
 * @param origin    { latitude, longitude, label } | null
 * @param stops     [{ id, latitude, longitude, title, chain, subtitle }] (chain: назва мережі для логотипа) у порядку обходу
 * @param route     { coords: [lat, lon][] } | null: маршрут по вулицях; без нього малюємо пунктир по прямій
 * @param nearby    [{ id, latitude, longitude, title, chain, subtitle }]: усі магазини зони (дрібні точки на canvas)
 * @param radiusKm  радіус зони навколо A, км
 * @param live      null або живий шлях: { fix, following, zoom, onUserMove, trail: { done, rest } | null, straight, visited }
 *                  (visited: скільки зупинок уже пройдено)
 */
export default function RouteMap({ origin, stops, route = null, nearby = [], radiusKm = null, live = null }) {
  const originPoint = origin ? [origin.latitude, origin.longitude] : null;
  const stopPoints = stops.map((stop) => [stop.latitude, stop.longitude]);
  const path = originPoint ? [originPoint, ...stopPoints] : stopPoints;
  const letters = 'ABCDEFGH';
  // тема на сайті одна, колір не змінюється: читаємо стилі один раз, а не на кожному тіку GPS
  const brand = useMemo(() => cssColor('--brand', '#0d6b4c'), []);
  const stopIds = new Set(stops.map((stop) => stop.id));
  const background = originPoint ? nearby.filter((store) => !stopIds.has(store.id)) : [];
  const pathKey = JSON.stringify(path);
  const [raster, setRaster] = useState(() => !VectorBasemap || !hasWebGL());
  const useRasterTiles = useCallback(() => setRaster(true), []);

  return (
    <MapContainer
      center={path[0] || [49.8397, 24.0297]}
      zoom={13}
      scrollWheelZoom
      dragging
      touchZoom
      doubleClickZoom
      boxZoom={false}
      bounceAtZoomLimits={false}
      zoomSnap={0.5}
      zoomDelta={1}
      wheelPxPerZoomLevel={40}
      wheelDebounceTime={30}
      minZoom={4}
      maxZoom={19}
      preferCanvas
      className="route-map"
      aria-label="Карта маршруту"
    >
      {raster ? (
        <TileLayer
          className="rm-raster"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
      ) : <Suspense fallback={null}><VectorBasemap onFail={useRasterTiles} /></Suspense>}
      <FitBounds pointsKey={pathKey} />
      <FitControl pointsKey={pathKey} />
      <MouseControls />
      <ResizeWatcher />
      <ZoomClass />
      {originPoint && radiusKm > 0 && (
        <Circle
          center={originPoint}
          radius={radiusKm * 1000}
          interactive={false}
          pathOptions={{ color: brand, weight: 1.5, opacity: 0.45, dashArray: '2 7', lineCap: 'round', fillColor: brand, fillOpacity: 0.035 }}
        />
      )}
      {background.map((store) => <BackgroundMarker key={store.id} store={store} />)}
      {/* лінія з білою обводкою: читається на будь-якій підкладці */}
      {live?.trail && (
        <>
          <Polyline positions={live.trail.done} pathOptions={{ color: '#ffffff', weight: 8, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }} />
          <Polyline positions={live.trail.done} pathOptions={{ color: '#9aa8a0', weight: 4, opacity: 1, lineCap: 'round', lineJoin: 'round' }} />
          <Polyline positions={live.trail.rest} pathOptions={{ color: '#ffffff', weight: 9, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }} />
          <Polyline
            positions={live.trail.rest}
            pathOptions={{ color: brand, weight: 5, opacity: 1, lineCap: 'round', lineJoin: 'round', dashArray: live.straight ? '9 9' : undefined }}
          />
        </>
      )}
      {!live?.trail && path.length > 1 && (route
        ? (
          <>
            <Polyline positions={route.coords} pathOptions={{ color: '#ffffff', weight: 9, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }} />
            <Polyline positions={route.coords} pathOptions={{ color: brand, weight: 5, opacity: 1, lineCap: 'round', lineJoin: 'round' }} />
          </>
        )
        : (
          <>
            <Polyline positions={path} pathOptions={{ color: '#ffffff', weight: 6, opacity: 0.9, lineCap: 'round' }} />
            <Polyline positions={path} pathOptions={{ color: brand, weight: 4, opacity: 0.95, dashArray: '9 9', lineCap: 'round' }} />
          </>
        ))}
      {originPoint && (
        <Marker position={originPoint} icon={homeIcon} title="Ваша точка" riseOnHover>
          <Popup>
            <strong className="rm-popup__title">Ваша точка</strong>
            {origin.label && <span className="rm-popup__addr">{origin.label}</span>}
          </Popup>
        </Marker>
      )}
      {stops.map((stop, index) => (
        <StopMarker
          key={`${stop.latitude}-${stop.longitude}-${index}`}
          stop={stop}
          letter={originPoint ? (letters[index + 1] || String(index + 2)) : String(index + 1)}
          done={Boolean(live) && index < live.visited}
        />
      ))}
      {live?.fix && <LiveLayer fix={live.fix} following={live.following} zoom={live.zoom} onUserMove={live.onUserMove} />}
    </MapContainer>
  );
}
