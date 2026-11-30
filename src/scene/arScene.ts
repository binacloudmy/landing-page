// The AR Engine section's view: the same BIM model, placed the way the AR SDK
// places it on site. On first sight it plays the placement once (the ground's
// feature points appear, the reticle settles, the model drops in at 1:1),
// then turns slowly; the visitor can drag to turn it.
//
// It renders only while on screen and while the tab is visible.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadModel } from './loadModel';

export interface ArSceneOptions {
  canvas: HTMLCanvasElement;
  modelUrl: string;
  // Called as the placement moves through its steps, for the overlay text.
  onStatus?: (status: 'searching' | 'found' | 'anchored') => void;
}

const SIZE = 5; // the building's longest side, in scene units

export async function initArScene(opts: ArSceneOptions): Promise<() => void> {
  const { canvas, modelUrl, onStatus } = opts;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();
  const sun = new THREE.DirectionalLight('#ffffff', 1.8);
  sun.position.set(-5, 9, 6);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
  sun.shadow.mapSize.setScalar(1024);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, new THREE.HemisphereLight('#dbeeff', '#0b1a2a', 0.7));

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(7.2, 5.6, 8.4);
  camera.lookAt(0, 0.9, 0);

  // ---- the model: the building only (the site's panels and turbines run far wider)
  const gltf = await loadModel(modelUrl);
  const model = gltf.scene;
  model.getObjectByName('site')?.removeFromParent();
  const box = new THREE.Box3().setFromObject(model);
  const centre = box.getCenter(new THREE.Vector3());
  const scale = SIZE / Math.max(...box.getSize(new THREE.Vector3()).toArray());
  model.scale.setScalar(scale);
  model.position.set(-centre.x * scale, -box.min.y * scale, -centre.z * scale);
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    m.side = THREE.DoubleSide;
    mesh.castShadow = !m.transparent;
    mesh.receiveShadow = true;
  });
  const placed = new THREE.Group(); // what the drop and the turn move
  placed.add(model);
  scene.add(placed);

  // ---- the detected ground: feature points and a shadow catcher
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.45 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.receiveShadow = true;
  scene.add(shadow);

  const dots = (() => {
    const pts: number[] = [];
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 700; i++) {
      const r = Math.sqrt(rnd()) * 5.5;
      const a = rnd() * Math.PI * 2;
      pts.push(Math.cos(a) * r, 0.005, Math.sin(a) * r);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return new THREE.Points(geo, new THREE.PointsMaterial({ color: '#90b5cb', size: 0.045, transparent: true, opacity: 0, depthWrite: false }));
  })();
  scene.add(dots);

  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(SIZE * 0.5, SIZE * 0.52, 96),
    new THREE.MeshBasicMaterial({ color: '#29aae6', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  reticle.rotation.x = -Math.PI / 2;
  reticle.position.y = 0.01;
  scene.add(reticle);

  // ---- placement: one pass of 0..1 over about 3.2 s, played once
  let placement = reduced ? 1 : 0;
  let playing = false;
  let status: 'searching' | 'found' | 'anchored' | undefined;
  const setStatus = (s: typeof status) => {
    if (s && s !== status) { status = s; onStatus?.(s); }
  };
  const ease = (t: number) => 1 - Math.pow(1 - THREE.MathUtils.clamp(t, 0, 1), 3);
  function applyPlacement() {
    const p = placement;
    // 0.00-0.35 points appear, 0.30-0.50 reticle, 0.45-0.85 model drops in, then points thin out.
    dots.material.opacity = 0.9 * ease(p / 0.35) * (1 - 0.6 * ease((p - 0.8) / 0.2));
    reticle.material.opacity = 0.9 * ease((p - 0.3) / 0.2) * (1 - 0.5 * ease((p - 0.85) / 0.15));
    const drop = ease((p - 0.45) / 0.4);
    placed.visible = drop > 0.001;
    placed.position.y = (1 - drop) * 1.6;
    placed.scale.setScalar(0.92 + 0.08 * drop);
    shadow.material.opacity = 0.45 * drop;
    setStatus(p < 0.3 ? 'searching' : p < 0.85 ? 'found' : 'anchored');
  }
  applyPlacement();

  // ---- turn: a slow idle orbit, and drag to turn
  let turn = -0.5;
  let drag: { x: number; turn: number } | undefined;
  const onDown = (e: PointerEvent) => {
    drag = { x: e.clientX, turn };
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    turn = drag.turn + ((e.clientX - drag.x) / canvas.clientWidth) * Math.PI * 1.5;
  };
  const onUp = () => { drag = undefined; };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Tall views pull back so the building still fits across.
    camera.zoom = Math.min(1, camera.aspect / 1.0);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let onScreen = false;
  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen && placement === 0) playing = true; // the placement starts the first time it is seen
  }, { threshold: 0.35 });
  io.observe(canvas);

  let raf = 0;
  let last = 0;
  let rendered = false;
  const loop = (time: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (time - (last || time)) / 1000);
    last = time;
    if (!onScreen || document.visibilityState !== 'visible') return;
    const moving = playing || !reduced || !!drag;
    if (!moving && rendered) return;
    if (playing) {
      placement = Math.min(1, placement + dt / 3.2);
      if (placement >= 1) playing = false;
      applyPlacement();
    }
    if (!reduced && !drag && placement >= 1) turn += dt * 0.04 * Math.PI * 2 * 0.25;
    placed.rotation.y = turn;
    renderer.render(scene, camera);
    rendered = true;
  };
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf);
    io.disconnect();
    ro.disconnect();
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    envTex.dispose();
    renderer.dispose();
  };
}
