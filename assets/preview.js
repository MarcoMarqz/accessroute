import {prepareRoute, sampleRoute, projectPoint, stepAtPosition} from './route-math.mjs';
import {loadCampusScene,makeWorld} from './scene-data.mjs';
import {buildSurfaces,paintWorld,addWorldToThree} from './campus-world.mjs';

const el = id => document.getElementById(id);
let threePromise;
export function createPreview(onPosition, notify) {
  const panel = el('preview-panel'), stage = el('preview-stage');
  let THREE, renderer, scene, camera, marker, prepared, route, origin, baseline, campus, world, surfaces;
  let fallback = false, fallbackPoints = [], context;
  let playing = false, progress = 0, frame = 0, lastTime = 0, generation = 0;
  let returnFocus, width = 1, height = 1;
  const slider = el('route-slider');

  function setPlayable(enabled) {
    for (const id of ['route-slider', 'btn-play', 'btn-restart']) el(id).disabled = !enabled;
  }
  function pause() {
    playing = false; cancelAnimationFrame(frame); frame = 0; lastTime = 0;
    el('btn-play').textContent = progress >= 1 ? 'Replay' : 'Play';
  }
  function disposeScene() {
    if (!scene) return;
    const geometries = new Set(), materials = new Set();
    scene.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => materials.add(m));
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
    scene = null; marker = null;
  }
  function resize() {
    if ((!renderer && !fallback) || panel.hidden) return;
    width = Math.max(1, stage.clientWidth); height = Math.max(1, stage.clientHeight);
    if (fallback) {
      const canvas = el('fallback-canvas'), ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * ratio; canvas.height = height * ratio; context.setTransform(ratio,0,0,ratio,0,0);
    } else { renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); }
    if (prepared && (scene || fallback)) seek(progress);
  }
  new ResizeObserver(resize).observe(stage);

  function drawFallback(eye,target,position) {
    paintWorld(context,{world,surfaces,eye,target,position,width,height});
  }

  function seek(value) {
    if (!prepared || (!fallback && (!renderer || !scene))) return;
    progress = Math.max(0, Math.min(1, value));
    const sample = sampleRoute(prepared, progress);
    const point = projectPoint(sample, origin, baseline); point.y = .24;
    // Follow the next several metres of actual route; at the end retain the last heading.
    const lookAhead = Math.min(1, progress + Math.min(.02, 8 / prepared.total));
    const other = projectPoint(sampleRoute(prepared, lookAhead > progress ? lookAhead : Math.max(0, progress - 8 / prepared.total)), origin, baseline); other.y = .24;
    let dx = other.x - point.x, dz = other.z - point.z;
    if (lookAhead === progress) { dx = -dx; dz = -dz; }
    const magnitude = Math.hypot(dx, dz) || 1;
    dx /= magnitude; dz /= magnitude;
    const walking = el('preview-view').value === 'walk';
    const cameraDistance = walking ? 3.5 : 85;
    const eye = {x:point.x - dx * cameraDistance + dz * (walking ? 1.3 : 30),
      y:walking ? 3.2 : 82, z:point.z - dz * cameraDistance - dx * (walking ? 1.3 : 30)};
    const target = {x:point.x + dx * (walking ? 12 : 10),y:walking ? 1.7 : 1,z:point.z + dz * (walking ? 12 : 10)};
    if (fallback) drawFallback(eye, target, point);
    else {
      camera.position.set(eye.x,eye.y,eye.z); camera.lookAt(target.x,target.y,target.z);
      marker.position.set(point.x, point.y + 1.3, point.z);
      renderer.render(scene, camera);
    }
    if (!playing) el('btn-play').textContent = progress >= 1 ? 'Replay' : 'Play';
    slider.value = String(progress * 100);
    const distance = Math.round((route.distance_m || prepared.total) * progress);
    el('route-position').textContent = `${Math.round(progress * 100)}%`;
    el('preview-distance').textContent = `${distance} / ${Math.round(route.distance_m || prepared.total)} m`;
    slider.setAttribute('aria-valuetext', `${Math.round(progress * 100)} percent, ${distance} metres along the route`);
    const step = stepAtPosition(route.steps, sample);
    el('preview-instruction').textContent = progress >= 1 ? 'End of mapped path preview. Check the destination entrance.' : step?.instruction || 'Drag the slider to move forward or back.';
    onPosition(sample);
  }
  function animate(time) {
    if (!playing || panel.hidden) return;
    if (lastTime) progress += Math.min((time - lastTime) / 1000, .1) / 45;
    lastTime = time; seek(progress);
    if (progress >= 1) pause(); else frame = requestAnimationFrame(animate);
  }
  el('btn-play').addEventListener('click', () => {
    if (playing) { pause(); return; }
    if (progress >= 1) seek(0);
    playing = true; lastTime = 0; el('btn-play').textContent = 'Pause';
    frame = requestAnimationFrame(animate);
  });
  el('btn-restart').addEventListener('click', () => { pause(); seek(0); });
  slider.addEventListener('input', () => { pause(); seek(Number(slider.value) / 100); });
  el('preview-view').addEventListener('change', () => { pause(); seek(progress); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  function syncFullscreen() {
    const expanded = panel.classList.contains('expanded') || document.fullscreenElement === panel;
    el('btn-fullscreen').setAttribute('aria-pressed', String(expanded));
    el('btn-fullscreen').querySelector('span').textContent = expanded ? 'Exit full screen' : 'Full screen';
    resize();
  }
  el('btn-fullscreen').addEventListener('click', async () => {
    if (document.fullscreenElement === panel) {
      try { await document.exitFullscreen(); } catch { /* browser controls can still exit */ }
    } else if (panel.classList.contains('expanded')) {
      panel.classList.remove('expanded');
    } else {
      // CSS expansion also works where the browser Fullscreen API is unavailable.
      panel.classList.add('expanded');
      try { if (panel.requestFullscreen) { await panel.requestFullscreen(); panel.classList.remove('expanded'); } } catch { /* keep viewport expansion */ }
    }
    syncFullscreen();
  });
  document.addEventListener('fullscreenchange', syncFullscreen);
  function close(restoreFocus = true) {
    generation++; pause();
    if (document.fullscreenElement === panel) document.exitFullscreen().catch(() => {});
    panel.classList.remove('expanded'); panel.hidden = true; el('preview-backdrop').hidden = true;
    el('workspace').inert = false; el('workspace').removeAttribute('aria-hidden');
    document.querySelector('.app-header').inert = false;
    document.body.style.overflow = '';
    syncFullscreen();
    if (restoreFocus && returnFocus?.isConnected) returnFocus.focus();
  }
  el('btn-close-preview').addEventListener('click', () => close());
  el('preview-backdrop').addEventListener('click', () => close());
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (panel.classList.contains('expanded')) { panel.classList.remove('expanded'); syncFullscreen(); }
      else if (!document.fullscreenElement) close();
    }
    if (event.key === 'Tab') {
      const controls = [...panel.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]')];
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  el('three-canvas').addEventListener('webglcontextlost', event => {
    event.preventDefault(); pause(); setPlayable(false);
    el('preview-status').textContent = 'The 3D view was interrupted. Close and reopen it to try again.';
    el('preview-status').hidden = false;
  });
  el('three-canvas').addEventListener('webglcontextrestored', () => {
    if (!panel.hidden && route) build(route).catch(showError);
  });

  function showError(error) {
    setPlayable(false);
    el('preview-status').hidden = false;
    el('preview-status').textContent = '3D preview could not load. Check your connection and WebGL support, then close and reopen it. Your map and directions are still available.';
    notify('Your route is ready, but the 3D preview is unavailable.');
    console.warn('3D preview:', error.message);
  }
  async function build(nextRoute) {
    const token = ++generation; pause(); setPlayable(false);
    el('preview-status').textContent = 'Building your campus scene…'; el('preview-status').hidden = false;
    if (!threePromise) threePromise = import('./vendor/three.module.mjs').catch(error => { threePromise = null; throw error; });
    const [three,data] = await Promise.all([threePromise.catch(() => null),loadCampusScene(campus.id).catch(() => null)]);
    THREE = three;
    if (token !== generation || panel.hidden) return;
    prepared = prepareRoute(nextRoute.geometry); route = nextRoute; origin = route.geometry[0];
    baseline = route.geometry.reduce((lowest,p) => Math.min(lowest,p[2] ?? 0), Infinity);
    world = makeWorld(data,route.geometry); surfaces = buildSurfaces(world);
    el('scene-detail').textContent = route.is_preview ? 'Map-based preview · accessibility unverified' : world.hasScenery ? 'Mapped buildings · simplified heights' : 'Buildings unavailable · showing the route';
    el('scene-credit').hidden = false;
    fallback = !THREE;
    if (!fallback && !renderer) {
      try {
        renderer = new THREE.WebGLRenderer({canvas: el('three-canvas'), antialias: true});
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      } catch { fallback = true; }
    }
    el('three-canvas').hidden = fallback;
    el('fallback-canvas').hidden = !fallback;
    el('preview-mode-note').hidden = !fallback;
    if (fallback) {
      disposeScene();
      context = el('fallback-canvas').getContext('2d');
      if (!context) throw new Error('Canvas rendering is unavailable.');
      fallbackPoints = world.route;
      progress = 0; resize(); seek(0); setPlayable(true); el('preview-status').hidden = true;
      return;
    }
    disposeScene(); scene = new THREE.Scene(); scene.background = new THREE.Color(0xc2dceb);
    scene.fog = new THREE.Fog(0xc2dceb,160,450);
    camera = new THREE.PerspectiveCamera(55,1,.3,3000);
    scene.add(new THREE.HemisphereLight(0xfffcf0,0x8b9c73,2));
    const sun = new THREE.DirectionalLight(0xfff2d8,2); sun.position.set(-80,150,-40); scene.add(sun);
    addWorldToThree(THREE,scene,world,surfaces);
    const points = world.route.map(p => new THREE.Vector3(p.x,p.y,p.z));
    for (const [point,color] of [[points[0],0x8cdbbf],[points.at(-1),0x326da0]]) {
      const endpoint = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 12), new THREE.MeshLambertMaterial({color}));
      endpoint.position.copy(point); endpoint.position.y += 1.5; scene.add(endpoint);
    }
    marker = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), new THREE.MeshLambertMaterial({color:0xf3b747}));
    scene.add(marker); progress = 0; resize(); seek(0);
    setPlayable(true); el('preview-status').hidden = true;
  }
  return {
    async open(nextRoute,nextCampus) {
      campus = nextCampus;
      returnFocus = document.activeElement; panel.hidden = false; el('preview-backdrop').hidden = false;
      el('btn-close-preview').focus();
      el('workspace').inert = true; el('workspace').setAttribute('aria-hidden','true');
      document.querySelector('.app-header').inert = true; document.body.style.overflow = 'hidden';
      el('btn-close-preview').focus();
      try { await build(nextRoute); } catch (error) { showError(error); }
    },
    close,
    reset() { close(false); disposeScene(); prepared = null; route = null; world = null; surfaces = null; progress = 0; setPlayable(false); },
  };
}
