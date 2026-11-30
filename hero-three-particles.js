(() => {
  'use strict';
  const hero = document.querySelector('.hero');
  const portraitHost = hero?.querySelector('.hero__portrait-breath');
  const portrait = portraitHost?.querySelector('[data-layer="portrait"]');
  const wordmarkHost = hero?.querySelector('.hero__wordmark-scale');
  const wordmark = wordmarkHost?.querySelector('[data-layer="wordmark"]');
  if (!portrait || !wordmark) return;

  const defaults = Object.freeze({
    target: 'portrait', enabled: true, particleCount: 160000, particleSize: 4.5, particleOpacity: .9,
    speed: 1.5, noiseScale: .005, noiseStrength: .10, damping: .873, lifespan: 960,
    imageOpacity: 1, cursorStrength: .36, cursorRadius: 60,
    showImage: true, cursorInteraction: true, paused: false,
  });
  const limits = {
    particleCount: [10000, 500000], particleSize: [.1, 6], particleOpacity: [0, 1],
    speed: [0, 4], noiseScale: [.0001, .02], noiseStrength: [0, .5], damping: [.8, .999],
    lifespan: [10, 2000], imageOpacity: [0, 1], cursorStrength: [0, .4], cursorRadius: [1, 300],
  };
  const settings = { ...defaults };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const small = matchMedia('(max-width: 1099px)');
  const phone = matchMedia('(max-width: 599px)');
  const images = new Map();
  let engineModule, current, pendingKey, failure;
  let generation = 0, frame = 0, lastFrame = 0, frames = 0;
  let visible = true, status = 'waiting';
  let atTop = (window.HeroDepthEffect?.getScrollGate?.() ?? 1) >= .9999;
  let entered = !window.SitePreloader?.isBlocking?.();
  const pointer = { x: 0, y: 0, fromX: 0, fromY: 0, vx: 0, vy: 0, time: 0, active: false };
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const getSettings = () => ({ ...settings });
  const inHero = () => entered && atTop && visible;
  const getState = () => ({
    status, inHero: inHero(), frames, target: current?.target ?? null, count: current?.renderer.count ?? 0,
    error: status === 'unavailable' ? failure?.error.message : undefined,
  });
  const canPresent = () => settings.enabled && !reduced.matches && inHero() && !document.hidden && hero.heroLayout?.width > 0;
  const canAnimate = () => canPresent() && !settings.paused;

  function notify() {
    window.dispatchEvent(new CustomEvent('hero-three-particles:state', { detail: getState() }));
  }

  function showStatus(next) {
    if (status === next) return;
    status = next;
    notify();
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = 0;
    clearPointer();
  }

  function clearPointer() {
    pointer.active = false;
    pointer.vx = pointer.vy = 0;
  }

  function syncBaseImage() {
    const opacity = settings.showImage ? settings.imageOpacity : 0;
    hero.style.setProperty('--hero-three-image-opacity', opacity);
    window.HeroDepthEffect?.setParticleBaseHidden?.(current?.target === 'portrait' && opacity === 0);
  }

  function dropParticles() {
    if (!current) return;
    const previous = current;
    current = null;
    hero.classList.remove(`has-three-particle-${previous.target}`);
    syncBaseImage();
    previous.canvas.remove();
    previous.renderer.dispose();
  }

  function invalidatePending() {
    generation++;
    pendingKey = null;
  }

  function fallback(error, key) {
    failure = { key, error };
    invalidatePending();
    stop();
    dropParticles();
    showStatus('unavailable');
  }

  function positionCanvas(canvas, bounds) {
    canvas.style.width = `${bounds.width}px`;
    canvas.style.height = `${bounds.height}px`;
    canvas.style.transform = `translate3d(${bounds.x}px,${bounds.y}px,0)`;
  }

  function portraitSource() {
    const bundle = window.HERO_TEXTURES || window.HeroDepthTextures;
    if (location.protocol === 'file:' && bundle) return small.matches ? bundle.colorSmall : bundle.color;
    return small.matches ? portrait.dataset.colorSmall : portrait.dataset.colorLarge;
  }

  function targetProfile() {
    if (settings.target === 'wordmark') {
      const source = wordmark.currentSrc || wordmark.src;
      return { target: 'wordmark', source, key: `wordmark:${source}:${settings.particleCount}` };
    }
    return {
      target: 'portrait', source: portraitSource(),
      key: `portrait:${small.matches ? 'small' : 'large'}:${settings.particleCount}`,
    };
  }

  function targetPlacement(target, image) {
    const layout = hero.heroLayout;
    if (target === 'portrait') return { bounds: layout.portrait };
    const { x, y, scaleX, scaleY } = layout.wordmark;
    return {
      bounds: { x: 0, y: 0, width: layout.width, height: layout.height },
      imageRect: { x, y, width: image.naturalWidth * scaleX, height: image.naturalHeight * scaleY },
    };
  }

  function loadImage(source) {
    if (!images.has(source)) {
      const image = new Image();
      image.src = source;
      const pending = image.decode().then(() => image);
      images.set(source, pending);
      pending.catch(() => images.delete(source));
    }
    return images.get(source);
  }

  function animate(now) {
    frame = 0;
    if (!current || !canAnimate()) return;
    const dt = lastFrame ? clamp((now - lastFrame) / 1000, 0, .05) : 1 / 60;
    lastFrame = now;
    try {
      current.renderer.render(dt, pointer);
      frames++;
    } catch (error) {
      fallback(error, current.key);
      return;
    }
    pointer.fromX = pointer.x;
    pointer.fromY = pointer.y;
    const momentumFade = Math.exp(-dt * 18);
    pointer.vx *= momentumFade;
    pointer.vy *= momentumFade;
    frame = requestAnimationFrame(animate);
  }

  async function prepare({ target, source, key }) {
    const run = ++generation;
    pendingKey = key;
    showStatus('loading');
    let canvas, renderer;
    try {
      engineModule ??= import('./hero-three-particle-engine.js?v=4');
      const [{ createParticleRenderer }, image] = await Promise.all([engineModule, loadImage(source)]);
      if (run !== generation) return;
      if (!canPresent() || targetProfile().key !== key) {
        pendingKey = null;
        sync();
        return;
      }

      const { bounds, imageRect } = targetPlacement(target, image);
      canvas = document.createElement('canvas');
      canvas.className = 'scene-layer scene-layer--three-particles';
      canvas.dataset.layer = 'three-particles';
      canvas.dataset.particleTarget = target;
      canvas.setAttribute('aria-hidden', 'true');
      positionCanvas(canvas, bounds);
      // The engine shares live controls. Count changes get a new simulation.
      const renderSettings = Object.create(settings);
      Object.defineProperty(renderSettings, 'maxDpr', { get: () => phone.matches ? 1 : 1.25 });
      renderer = createParticleRenderer({ canvas, image, width: bounds.width, height: bounds.height, settings: renderSettings, imageRect });
      canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault();
        if (canvas === current?.canvas) fallback(new Error('Particle WebGL context was lost'), current.key);
      });

      const previous = current;
      current = { key, target, canvas, image, renderer, bounds };
      if (previous) {
        previous.canvas.replaceWith(canvas);
        previous.renderer.dispose();
      } else (target === 'wordmark' ? wordmarkHost : portraitHost).append(canvas);
      pendingKey = null;
      failure = null;
      frames++;
      hero.classList.add(`has-three-particle-${target}`);
      syncBaseImage();
      sync();
    } catch (error) {
      if (current?.canvas !== canvas) renderer?.dispose();
      if (run === generation) fallback(error, key);
    }
  }

  function sync() {
    if (!settings.enabled || reduced.matches) {
      invalidatePending();
      stop();
      dropParticles();
      showStatus(reduced.matches ? 'reduced' : 'disabled');
      return;
    }
    if (current && current.target !== settings.target) {
      stop();
      dropParticles();
    }
    if (!canPresent()) {
      stop();
      showStatus(current ? 'paused' : 'waiting');
      return;
    }
    const profile = targetProfile();
    const { key } = profile;
    if (failure?.key === key) {
      showStatus('unavailable');
      return;
    }
    if (current?.key !== key) {
      if (pendingKey !== key) prepare(profile);
      else showStatus('loading');
      return;
    }
    if (pendingKey && pendingKey !== key) invalidatePending();
    if (settings.paused) {
      stop();
      showStatus('paused');
      return;
    }
    showStatus('active');
    if (!frame) frame = requestAnimationFrame(animate);
  }

  function updateLayout() {
    if (current && hero.heroLayout?.width > 0) {
      const { bounds, imageRect } = targetPlacement(current.target, current.image);
      if (bounds.x !== current.bounds.x || bounds.y !== current.bounds.y ||
          bounds.width !== current.bounds.width || bounds.height !== current.bounds.height) clearPointer();
      current.bounds = bounds;
      positionCanvas(current.canvas, bounds);
      try { current.renderer.resize(bounds.width, bounds.height, imageRect); }
      catch (error) { fallback(error, current.key); }
    }
    sync();
  }

  function setSettings(patch) {
    const priorSize = settings.particleSize;
    const priorOpacity = settings.particleOpacity;
    for (const [name, [min, max]] of Object.entries(limits)) {
      const value = patch?.[name];
      if (Number.isFinite(value)) settings[name] = clamp(name === 'particleCount' || name === 'lifespan' ? Math.round(value) : value, min, max);
    }
    if (typeof patch?.enabled === 'boolean') {
      if (!settings.enabled && patch.enabled) { failure = null; engineModule = null; }
      settings.enabled = patch.enabled;
    }
    for (const name of ['showImage', 'cursorInteraction', 'paused']) {
      if (typeof patch?.[name] === 'boolean') settings[name] = patch[name];
    }
    if (patch?.target === 'portrait' || patch?.target === 'wordmark') settings.target = patch.target;
    if (!settings.cursorInteraction) clearPointer();
    syncBaseImage();
    window.dispatchEvent(new CustomEvent('hero-three-particles:settings', { detail: getSettings() }));
    sync();
    if (settings.paused && current && canPresent() &&
        (priorSize !== settings.particleSize || priorOpacity !== settings.particleOpacity)) {
      try { current.renderer.redraw(); }
      catch (error) { fallback(error, current.key); }
    }
    return getSettings();
  }

  function movePointer(event) {
    if (!current || !settings.cursorInteraction || !canAnimate() || event.target?.closest?.('[data-effect-controls]')) return;
    const { bounds } = current;
    const rect = hero.getBoundingClientRect();
    const x = event.clientX - rect.left - bounds.x;
    const y = event.clientY - rect.top - bounds.y;
    const elapsed = event.timeStamp - pointer.time;
    if (pointer.active && elapsed < 230) {
      const dt = Math.max(8, elapsed) / 1000;
      pointer.vx = .18 * pointer.vx + .82 * clamp((x - pointer.x) / dt, -3200, 3200);
      pointer.vy = .18 * pointer.vy + .82 * clamp((y - pointer.y) / dt, -3200, 3200);
    } else {
      pointer.fromX = x;
      pointer.fromY = y;
      pointer.vx = pointer.vy = 0;
    }
    Object.assign(pointer, { active: true, x, y, time: event.timeStamp });
  }

  window.HeroThreeParticles = Object.freeze({
    getSettings, getState, setSettings, resetSettings: () => setSettings(defaults),
    getLimits: () => Object.fromEntries(Object.entries(limits).map(([name, bounds]) => [name, [...bounds]])),
    setAtTop(value) {
      if (atTop === value) return;
      atTop = value;
      sync();
      notify();
    },
  });

  hero.addEventListener('pointermove', movePointer, { passive: true });
  for (const type of ['pointerleave', 'pointerup', 'pointercancel']) {
    hero.addEventListener(type, clearPointer, { passive: true });
  }
  hero.addEventListener('hero:layout', updateLayout);
  wordmark.addEventListener('load', () => { if (settings.target === 'wordmark') sync(); });
  window.addEventListener('site:entered', () => { entered = true; sync(); notify(); }, { once: true });
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('blur', clearPointer);
  reduced.addEventListener('change', sync);
  small.addEventListener('change', sync);
  phone.addEventListener('change', updateLayout);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); notify(); }).observe(hero);
  sync();
})();
