import Globe from 'globe.gl';
import { Color, TextureLoader } from 'three';

const BASE = import.meta.env.BASE_URL;
const TEX = {
  night: `${BASE}textures/earth-night.webp`,
  day: `${BASE}textures/earth-blue-marble.webp`,
  bump: `${BASE}textures/earth-topology.webp`,
  water: `${BASE}textures/earth-water.webp`,
  sky: `${BASE}textures/night-sky.webp`,
};

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createGlobe(el, { locations, onSelect, theme, onReady }) {
  // No intro animation: the globe fades in over a matching static poster.
  const globe = new Globe(el, { animateIn: false })
    .width(el.clientWidth)
    .height(el.clientHeight)
    .globeImageUrl(theme === 'light' ? TEX.day : TEX.night)
    .bumpImageUrl(TEX.bump)
    .backgroundImageUrl(theme === 'light' ? null : TEX.sky)
    .backgroundColor('rgba(0,0,0,0)')
    .onGlobeReady(() => onReady?.())
    .showAtmosphere(true)
    .atmosphereColor(theme === 'light' ? '#8fd3ff' : '#3b9dff')
    .atmosphereAltitude(0.22)
    // Markers
    .pointsData(locations)
    .pointLat('lat')
    .pointLng('lng')
    .pointAltitude((d) => (d.__selected ? 0.1 : 0.045))
    .pointRadius((d) => (d.__selected ? 0.34 : 0.26))
    .pointColor((d) => (d.__selected ? '#ffd166' : '#ff3b3b'))
    .pointResolution(16)
    .pointsMerge(false)
    .pointsTransitionDuration(400)
    .pointLabel((d) => tooltip(d))
    .onPointClick((d) => onSelect(d.id, { from: 'globe' }))
    .onPointHover((d) => {
      el.style.cursor = d ? 'pointer' : 'grab';
    })
    // Live-data halo: small cyan rings on stations with USGS feeds
    .ringsData(locations)
    .ringLat('lat')
    .ringLng('lng')
    .ringAltitude(0.002)
    .ringColor((d) => (t) =>
      d.__selected ? `rgba(255, 209, 102, ${1 - t})` : d.usgs ? `rgba(56, 220, 255, ${0.75 * (1 - t)})` : `rgba(255, 70, 70, ${0.55 * (1 - t)})`,
    )
    .ringMaxRadius((d) => (d.__selected ? 5 : 2.2))
    .ringPropagationSpeed((d) => (d.__selected ? 2.4 : 1.1))
    .ringRepeatPeriod((d) => (d.__selected ? 700 : 1800))
    // "Where your water comes from" paths
    .pathsData([])
    .pathPoints('path')
    .pathPointLat((p) => p[0])
    .pathPointLng((p) => p[1])
    .pathPointAlt(0.012)
    .pathColor(() => ['rgba(56, 220, 255, 0.15)', 'rgba(120, 240, 255, 1)'])
    .pathStroke(3)
    .pathDashLength(0.25)
    .pathDashGap(0.04)
    .pathDashInitialGap(() => 1)
    .pathDashAnimateTime(reducedMotion ? 0 : 3200)
    .pathTransitionDuration(0);

  // Make the oceans glint: specular map from the water mask.
  const mat = globe.globeMaterial();
  new TextureLoader().load(TEX.water, (tex) => {
    mat.specularMap = tex;
    mat.specular = new Color('#3b4a5c');
    mat.shininess = 14;
    mat.needsUpdate = true;
  });

  const controls = globe.controls();
  controls.autoRotate = !reducedMotion;
  controls.autoRotateSpeed = 0.35;
  controls.enableDamping = true;
  controls.minDistance = 130;
  controls.maxDistance = 700;

  let idleTimer;
  const pauseRotation = () => {
    controls.autoRotate = false;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!reducedMotion && !globe.__hasSelection) controls.autoRotate = true;
    }, 25000);
  };
  el.addEventListener('pointerdown', pauseRotation);
  el.addEventListener('wheel', pauseRotation, { passive: true });

  globe.pointOfView(initialView(), 0);

  const ro = new ResizeObserver(() => {
    globe.width(el.clientWidth).height(el.clientHeight);
  });
  ro.observe(el);

  return {
    instance: globe,
    select(loc) {
      locations.forEach((l) => (l.__selected = l === loc));
      globe.__hasSelection = !!loc;
      globe.pointsData([...locations]);
      globe.ringsData([...locations]);
      if (!loc) {
        globe.pathsData([]);
        return;
      }
      controls.autoRotate = false;
      globe.pathsData(loc.origin?.path ? [{ path: loc.origin.path }] : []);
      const alt = window.innerWidth < 760 ? 2.1 : 1.5;
      // On wide screens, offset the camera so the marker sits left of the details panel.
      const lngOffset = window.innerWidth >= 1100 ? 14 : 0;
      const latOffset = window.innerWidth < 760 ? -22 : 0;
      globe.pointOfView({ lat: loc.lat + latOffset, lng: loc.lng + lngOffset, altitude: alt }, reducedMotion ? 0 : 1600);
    },
    flyTo(lat, lng, altitude = 1.8) {
      controls.autoRotate = false;
      globe.pointOfView({ lat, lng, altitude }, reducedMotion ? 0 : 1400);
    },
    setUser(pos) {
      globe
        .htmlElementsData(pos ? [pos] : [])
        .htmlLat('lat')
        .htmlLng('lng')
        .htmlAltitude(0.01)
        .htmlElement(() => {
          const d = document.createElement('div');
          d.className = 'user-dot';
          d.title = 'You are here';
          return d;
        });
    },
    setTheme(t) {
      globe
        .globeImageUrl(t === 'light' ? TEX.day : TEX.night)
        .backgroundImageUrl(t === 'light' ? null : TEX.sky)
        .atmosphereColor(t === 'light' ? '#8fd3ff' : '#3b9dff');
    },
    resetView() {
      globe.pointOfView(initialView(), reducedMotion ? 0 : 1400);
      if (!reducedMotion) controls.autoRotate = true;
    },
  };
}

function initialView() {
  const mobile = window.innerWidth < 760;
  return { lat: mobile ? 12 : 22, lng: -38, altitude: mobile ? 3.1 : 2.25 };
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function tooltip(d) {
  return `<div class="globe-tip"><strong>${esc(d.name)}</strong><span>${esc(d.region)} · ${esc(d.type)}</span>${
    d.usgs ? '<em>Live USGS data</em>' : ''
  }</div>`;
}
