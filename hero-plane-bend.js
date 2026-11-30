/* Scroll-driven bow and image displacement for the Hero and About planes. */
(() => {
  'use strict';

  const svgNamespace = 'http://www.w3.org/2000/svg';
  const mapSize = 128;
  const profiles = {
    hero: { bowScale: .18, glitchScale: .064, direction: 1, padX: 0, padY: 0 },
    about: { bowScale: .18, glitchScale: .050, direction: -1, padX: .10, padY: .14 },
  };
  const glitchBands = [
    [.100, .012, .33, -.12],
    [.177, .024, -.72, .09],
    [.282, .011, .52, 0],
    [.394, .030, .84, -.12],
    [.515, .016, -.63, .08],
    [.611, .009, .42, 0],
    [.684, .028, -.88, .13],
    [.784, .017, .71, 0],
    [.870, .012, -.49, -.07],
    [.929, .023, .58, 0],
  ];
  const states = new Map();
  let svg;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const strength = value => Number.isFinite(value) ? clamp(value, 0, 1) : 0;

  function element(name, attributes) {
    const node = document.createElementNS(svgNamespace, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  }

  function createMap(profile, kind) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = mapSize;
    const context = canvas.getContext('2d');
    if (!context) return '';

    const pixels = context.createImageData(mapSize, mapSize);
    const width = 1 + 2 * profile.padX;
    const height = 1 + 2 * profile.padY;
    for (let row = 0; row < mapSize; row++) {
      const v = row / (mapSize - 1) * height - profile.padY;
      const y = clamp(2 * v - 1, -1, 1);
      const band = kind === 'glitch' && glitchBands.find(([center, size]) => Math.abs(v - center) < size / 2);
      for (let column = 0; column < mapSize; column++) {
        const u = column / (mapSize - 1) * width - profile.padX;
        const x = clamp(2 * u - 1, -1, 1);
        const padding = profile.padX && profile.padY
          ? Math.min(1, (u + profile.padX) / profile.padX, (1 + profile.padX - u) / profile.padX,
            (v + profile.padY) / profile.padY, (1 + profile.padY - v) / profile.padY)
          : 1;
        let red = 0;
        let green = 0;
        if (kind === 'bow') {
          // Compress the edges around a forward-facing center, like the Works mesh.
          const edge = 1 - Math.cos(x * Math.PI / 2);
          red = -90 * x * (1 - edge) - profile.direction * 21 * y * y;
          green = 118 * y * edge;
        } else if (band) {
          // Displace the layer content in a few narrow, fixed horizontal strips.
          red = 124 * band[2] * profile.direction * (1 - .18 * x * x);
          green = 124 * band[3];
        }
        const index = 4 * (row * mapSize + column);
        pixels.data[index] = Math.round(127.5 + red * padding);
        pixels.data[index + 1] = Math.round(127.5 + green * padding);
        pixels.data[index + 3] = 255;
      }
    }
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function addDisplacement(filter, region, name, map, input) {
    const source = element('feImage', {
      ...region,
      href: map,
      preserveAspectRatio: 'none',
      result: `${name}Map`,
    });
    const warp = element('feDisplacementMap', {
      ...region,
      in: input,
      in2: `${name}Map`,
      result: name,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      scale: '0',
    });
    filter.append(source, warp);
    return warp;
  }

  function paint(state) {
    if (state.filteredPlane && (state.filteredPlane !== state.plane || !state.active)) {
      state.filteredPlane.style.removeProperty('filter');
      state.filteredPlane = null;
    }
    if (!state.filter || !state.active) return;

    if (state.bow !== state.paintedBow) {
      state.bowWarp.setAttribute('scale', state.bow);
      state.paintedBow = state.bow;
    }
    if (state.glitch !== state.paintedGlitch) {
      const useGlitch = Number(state.glitch) > 0;
      if (useGlitch !== (Number(state.paintedGlitch) > 0)) {
        state.bowWarp.setAttribute('in', useGlitch ? 'glitch' : 'SourceGraphic');
      }
      state.glitchWarp.setAttribute('scale', state.glitch);
      state.paintedGlitch = state.glitch;
    }
    if (!state.filteredPlane) {
      state.filteredPlane = state.plane;
      state.filteredPlane.style.filter = state.reference;
    }
  }

  function initialize(state, profile) {
    state.initialized = true;
    if (!window.CSS?.supports?.('filter', state.reference)) return;
    if (!('scale' in document.createElementNS(svgNamespace, 'feDisplacementMap'))) return;

    let bowMap;
    let glitchMap;
    try {
      bowMap = createMap(profile, 'bow');
      glitchMap = createMap(profile, 'glitch');
    } catch { return; }
    if (!bowMap || !glitchMap) return;

    // Attach the filter only after both textures have decoded, so the live content is always visible.
    const images = [bowMap, glitchMap].map(source => {
      const image = new Image();
      return new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
        image.src = source;
      });
    });
    Promise.all(images).then(() => {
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
      state.glitchWarp = addDisplacement(filter, region, 'glitch', glitchMap, 'SourceGraphic');
      state.bowWarp = addDisplacement(filter, region, 'bow', bowMap, 'SourceGraphic');
      svg.append(filter);
      state.filter = filter;
      paint(state);
    }).catch(() => {});
  }

  window.HeroPlaneBend = {
    set(plane, bend, glitch = 0, profileName = 'hero') {
      const profile = profiles[profileName];
      if (!plane?.style || !profile) return;

      const bow = (profile.bowScale * strength(bend)).toFixed(5);
      const slices = (profile.glitchScale * strength(glitch)).toFixed(5);
      const active = Number(bow) > 0 || Number(slices) > 0;
      let state = states.get(profileName);
      if (!state) {
        if (!active) return;
        const id = `${profileName}-plane-bend-filter`;
        state = { id, reference: `url(#${id})` };
        states.set(profileName, state);
      }

      Object.assign(state, { plane, bow, glitch: slices, active });
      if (!state.initialized && active) initialize(state, profile);
      paint(state);
    },
  };
})();
