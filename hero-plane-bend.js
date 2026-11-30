/* Surface bow shared by Hero, About and the Services cards. */
(() => {
  'use strict';

  const svgNamespace = 'http://www.w3.org/2000/svg';
  const mapSize = 128;
  const profiles = {
    hero: { scale: .18, direction: 1, padX: 0, padY: 0 },
    about: { scale: .18, direction: -1, padX: .10, padY: .14 },
    card: { scale: .30, direction: 0, padX: 0, padY: 0, horizontalStrength: .75 },
  };
  const states = new Map();
  const cardStates = new WeakMap();
  const maps = new WeakMap();
  let cardFilterCount = 0;
  let svg;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const strength = value => Number.isFinite(value) ? clamp(value, 0, 1) : 0;

  function element(name, attributes) {
    const node = document.createElementNS(svgNamespace, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  }

  function createMap(profile) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = mapSize;
    const context = canvas.getContext('2d');
    if (!context) return '';

    const pixels = context.createImageData(mapSize, mapSize);
    const width = 1 + 2 * profile.padX;
    const height = 1 + 2 * profile.padY;
    const horizontalStrength = profile.horizontalStrength ?? 1;
    for (let row = 0; row < mapSize; row++) {
      const v = row / (mapSize - 1) * height - profile.padY;
      const y = clamp(2 * v - 1, -1, 1);
      for (let column = 0; column < mapSize; column++) {
        const u = column / (mapSize - 1) * width - profile.padX;
        const x = clamp(2 * u - 1, -1, 1);
        const padding = profile.padX && profile.padY
          ? Math.min(1, (u + profile.padX) / profile.padX, (1 + profile.padX - u) / profile.padX,
            (v + profile.padY) / profile.padY, (1 + profile.padY - v) / profile.padY)
          : 1;
        // Compress the edges around a forward-facing center, like the Works mesh.
        const edge = 1 - Math.cos(x * Math.PI / 2);
        const red = -90 * horizontalStrength * x * (1 - edge) - profile.direction * 21 * y * y;
        const green = 118 * y * edge;
        const index = 4 * (row * mapSize + column);
        pixels.data[index] = Math.round(127.5 + red * padding);
        pixels.data[index + 1] = Math.round(127.5 + green * padding);
        pixels.data[index + 3] = 255;
      }
    }
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function getMap(profile) {
    if (!maps.has(profile)) {
      // Attach filters after their texture has decoded so the live content stays visible.
      const texture = new Promise(resolve => {
        const map = createMap(profile);
        if (!map) { resolve(null); return; }
        const image = new Image();
        image.onload = () => resolve(map);
        image.onerror = () => resolve(null);
        image.src = map;
      }).catch(() => null);
      maps.set(profile, texture);
    }
    return maps.get(profile);
  }

  function paint(state) {
    const active = Number(state.bow) > 0;
    if (state.filteredSurfaces && (state.filteredSurfaces !== state.surfaces || !active)) {
      for (const surface of state.filteredSurfaces) surface.style.removeProperty('filter');
      state.filteredSurfaces = null;
    }
    if (!state.bowWarp || !active) return;

    if (state.bow !== state.paintedBow) {
      state.bowWarp.setAttribute('scale', state.bow);
      state.paintedBow = state.bow;
    }
    if (!state.filteredSurfaces) {
      state.filteredSurfaces = state.surfaces;
      for (const surface of state.surfaces) surface.style.filter = state.reference;
    }
  }

  function initialize(state, profile) {
    state.initialized = true;
    if (!window.CSS?.supports?.('filter', state.reference)) return;
    if (!('scale' in document.createElementNS(svgNamespace, 'feDisplacementMap'))) return;

    getMap(profile).then(map => {
      if (!map) return;
      if (!svg) {
        svg = element('svg', { width: '0', height: '0', 'aria-hidden': 'true', focusable: 'false' });
        svg.style.position = 'absolute';
        document.body.append(svg);
      }

      const region = { x: -profile.padX, y: -profile.padY, width: 1 + 2 * profile.padX, height: 1 + 2 * profile.padY };
      const filter = element('filter', {
        ...region,
        id: state.id,
        filterUnits: 'objectBoundingBox',
        primitiveUnits: 'objectBoundingBox',
        'color-interpolation-filters': 'sRGB',
      });
      const source = element('feImage', {
        ...region,
        href: map,
        preserveAspectRatio: 'none',
        result: 'bowMap',
      });
      state.bowWarp = element('feDisplacementMap', {
        ...region,
        in: 'SourceGraphic',
        in2: 'bowMap',
        xChannelSelector: 'R',
        yChannelSelector: 'G',
        scale: '0',
      });
      filter.append(source, state.bowWarp);
      svg.append(filter);
      paint(state);
    });
  }

  function createState(id, surfaces) {
    return { id, reference: `url(#${id})`, surfaces };
  }

  function setBow(state, profile, bend) {
    state.bow = (profile.scale * bend).toFixed(5);
    if (!state.initialized && Number(state.bow) > 0) initialize(state, profile);
    paint(state);
  }

  window.HeroPlaneBend = {
    set(plane, bend, profileName = 'hero') {
      const profile = profiles[profileName];
      if (!plane?.style || !profile) return;

      const amount = strength(bend);
      let state = states.get(profileName);
      if (!state) {
        if (!amount) return;
        state = createState(`${profileName}-plane-bend-filter`, [plane]);
        states.set(profileName, state);
      }

      if (state.surfaces[0] !== plane) state.surfaces = [plane];
      setBow(state, profile, amount);
    },
    setCard(surfaces, bend) {
      if (!surfaces?.length) return;
      const amount = strength(bend);
      let state = cardStates.get(surfaces);
      if (!state) {
        if (!amount) return;
        state = createState(`services-card-bend-filter-${++cardFilterCount}`, surfaces);
        cardStates.set(surfaces, state);
      }
      setBow(state, profiles.card, amount);
    },
  };
})();
