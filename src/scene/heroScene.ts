// The BIM model in the hero (#bim), shown as the BIM Engine's viewer.
//
// Nothing moves on its own. The visitor picks a view with the buttons beside
// it (setMode): model (assembled), disciplines (groups lifted apart and
// labelled), clash (everything ghosts but the clash pair), 4D (the build
// slider, setBuild, puts the groups up in build order). A switch eases the
// camera and the model to the new view; dragging turns the model.
//
// The model is public/models/hero.glb, built by scripts/build-hero-model.mjs:
// top-level nodes named site, structure, architecture, mep, interior, and the
// clash pair as nodes named clash-a / clash-b.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { loadModel } from './loadModel';

export const MODES = ['model', 'disciplines', 'clash', 'sim4d'] as const;
export type Mode = (typeof MODES)[number];

const GROUPS = ['site', 'structure', 'mep', 'interior', 'architecture'] as const;
type Group = (typeof GROUPS)[number];
// The order the 4D beat builds in: site works, frame, envelope, services, fit-out.
export const BUILD_ORDER: readonly Group[] = ['site', 'structure', 'architecture', 'mep', 'interior'];
const BUILD_DROP = 1.5; // scene units a group rises through as it goes up

// Stack order when the model separates, in building widths (the building is
// scaled to SIZE units across). Architecture lifts highest so the MEP and
// interior inside it come into view.
const SIZE = 10;
const LIFT: Record<Group, number> = { site: -2.2, structure: 0, mep: 2.6, interior: 5.2, architecture: 8 };
export const DISCIPLINE_COLOURS: Record<Group, string> = {
  site: '#7c8f63',
  structure: '#f2a93b',
  mep: '#5bba5f',
  interior: '#90b5cb',
  architecture: '#058dd8',
};
const CLASH_SPIN = 0.2; // turns of the model in the clash view (its camera shot is framed for it)
const CLASH_A = new THREE.Color('#ff2020');
const CLASH_B = new THREE.Color('#ffb020');

interface CameraKey { x: number; y: number; z: number; tx: number; ty: number; tz: number; fov: number }
// What the timeline tweens: the camera on an orbit around its target (azimuth,
// elevation, radius), so a move between two shots swings around the model
// instead of cutting through it.
interface OrbitKey { az: number; el: number; r: number; tx: number; ty: number; tz: number; fov: number }

function toOrbit(k: CameraKey): OrbitKey {
  const dx = k.x - k.tx, dy = k.y - k.ty, dz = k.z - k.tz;
  const r = Math.hypot(dx, dy, dz);
  return { az: Math.atan2(dx, dz), el: Math.asin(dy / r), r, tx: k.tx, ty: k.ty, tz: k.tz, fov: k.fov };
}

// Positions relative to the model's centre, in scene units.
const SHOTS: Record<'hero' | 'viewer' | 'clash' | 'clashClose' | 'sim4d', CameraKey> = {
  hero: { x: 11, y: 6.5, z: 13, tx: 0, ty: 0.6, tz: 0, fov: 35 },
  viewer: { x: 17, y: 10, z: 19, tx: 0, ty: 3.8, tz: 0, fov: 38 },
  clash: { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: 30 }, // filled from the clash pair's position
  clashClose: { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: 30 },
  sim4d: { x: -15.5, y: 8.5, z: 16.5, tx: 0, ty: 0.8, tz: 0, fov: 35 }, // pulled back: the site's walls run wide
};

export interface HeroSceneOptions {
  canvas: HTMLCanvasElement;
  modelUrl: string;
  labels?: HTMLElement; // container for discipline labels, positioned over the canvas
  onReady?: () => void;
}

export interface HeroScene {
  setMode(mode: Mode): void;
  setBuild(progress: number): void; // 4D: 0 bare site to 1 built
  dispose(): void;
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

// Only genuinely weak hardware drops to a soft, aliased render. Screen width
// and core count are no guide: phones render the model sharp, and iOS Safari
// under-reports its cores. deviceMemory is Chromium-only (in GB buckets).
function weakDevice(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return (nav.deviceMemory ?? 8) <= 2;
}

// A tileable greyscale noise for the model's surface: R mixes four octaves
// (blotches down to a fine grain) for colour and roughness, G only the two
// broad ones for the bump, so the shading never sparkles. Seeded, so every
// load looks the same.
function grainTexture(): THREE.DataTexture {
  const N = 256;
  let seed = 7;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const octave = (cells: number) => {
    const g = Array.from({ length: cells * cells }, rand);
    const at = (i: number, j: number) => g[(j % cells) * cells + (i % cells)];
    const out = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * cells, fy = (y / N) * cells;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const sx = smooth(fx - x0), sy = smooth(fy - y0);
        const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
        out[y * N + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
      }
    }
    return out;
  };
  const [o4, o16, o64, o256] = [4, 16, 64, 256].map(octave);
  const mix = (w: number[], ...os: Float32Array[]) => {
    const out = os[0].map((_, i) => os.reduce((s, o, k) => s + o[i] * w[k], 0));
    let lo = Infinity, hi = -Infinity;
    for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return out.map((v) => (v - lo) / (hi - lo));
  };
  const colour = mix([0.35, 0.3, 0.2, 0.15], o4, o16, o64, o256);
  const bump = mix([0.5, 0.5], o4, o16);
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = colour[i] * 255;
    data[i * 4 + 1] = bump[i] * 255;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, N, N);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export async function initHeroScene(opts: HeroSceneOptions): Promise<HeroScene> {
  const { canvas, modelUrl, labels } = opts;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const weak = weakDevice();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !weak, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, weak ? 1.25 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = !weak;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();
  // From the front left of the hero shot, so the shadow falls where it shows.
  const sun = new THREE.DirectionalLight('#ffffff', 1.6);
  sun.position.set(-7, 15, 9);
  sun.castShadow = !weak;
  // Covers the building lifted apart in the viewer beat as well.
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.setScalar(window.innerWidth < 768 ? 1024 : 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  scene.add(sun, new THREE.HemisphereLight('#dbeeff', '#0b1a2a', 0.6));
  const grainMap = grainTexture();
  grainMap.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400);

  // ---- model ------------------------------------------------------------
  const gltf = await loadModel(modelUrl);
  const model = gltf.scene;

  const groups = {} as Record<Group, THREE.Object3D>;
  for (const g of GROUPS) {
    const node = model.getObjectByName(g);
    if (!node) throw new Error(`hero model has no "${g}" group`);
    groups[g] = node;
  }

  // Centre and scale on the building itself; the site runs far wider.
  const buildingBox = new THREE.Box3().setFromObject(groups.architecture);
  const centre = buildingBox.getCenter(new THREE.Vector3());
  const scale = SIZE / Math.max(...buildingBox.getSize(new THREE.Vector3()).toArray());
  const root = new THREE.Group();
  model.position.copy(centre).multiplyScalar(-scale);
  model.position.y = -buildingBox.min.y * scale; // ground floor at y=0
  model.scale.setScalar(scale);
  root.add(model);
  scene.add(root);
  // A quiet ground disc a tone step above the page, so the building sits on something.
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(SIZE * 0.85, 96),
    new THREE.MeshBasicMaterial({ color: '#0a2e4e', transparent: true, depthWrite: false }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.renderOrder = -2;
  // The building's shadow, laid over the disc.
  const SHADOW = 0.4;
  const shadowCatcher = new THREE.Mesh(
    ground.geometry,
    new THREE.ShadowMaterial({ opacity: SHADOW, depthWrite: false }),
  );
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.position.y = -0.015;
  shadowCatcher.renderOrder = -1;
  shadowCatcher.receiveShadow = true;
  scene.add(ground, shadowCatcher);

  const baseY = Object.fromEntries(GROUPS.map((g) => [g, groups[g].position.y])) as Record<Group, number>;

  // Every group gets its own material copies so it can be tinted and ghosted
  // alone. Each entry remembers the material's own look to blend back to.
  interface Mat { m: THREE.MeshStandardMaterial; colour: THREE.Color; opacity: number; transparent: boolean; group: Group; clash?: 'a' | 'b' }
  const mats: Mat[] = [];
  const clashMeshes: THREE.Mesh[] = [];
  const solidMeshes: THREE.Mesh[] = []; // opaque ones: they cast shadows and get edge lines
  const meshGroup = new Map<THREE.Mesh, Group>();
  // The model has no UVs, so the grain is projected from three sides
  // (triplanar) in each group's own frame: it stays put on the surface while
  // the model turns and the groups lift apart. grainSpace takes a vertex there.
  const grainSpace = Object.fromEntries(GROUPS.map((g) => [g, { value: new THREE.Matrix4() }])) as Record<Group, { value: THREE.Matrix4 }>;
  const grainUniforms = {
    grainMap: { value: grainMap },
    grainScale: { value: scale / 2.5 }, // group units to texture tiles: one tile per 2.5 scene units
  };
  const addGrain = (m: THREE.MeshStandardMaterial, g: Group) => {
    // Glass and other see-through materials stay clean.
    const amount = m.transparent ? 0 : 0.4;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, grainUniforms, { grainSpace: grainSpace[g], grainAmount: { value: amount } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 grainSpace;\nvarying vec3 vGrainPos;\nvarying vec3 vGrainNormal;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          mat4 grainM = grainSpace * modelMatrix;
          vGrainPos = (grainM * vec4(transformed, 1.0)).xyz;
          vGrainNormal = mat3(grainM) * objectNormal;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D grainMap;
          uniform float grainScale;
          uniform float grainAmount;
          varying vec3 vGrainPos;
          varying vec3 vGrainNormal;
          // three's perturbNormalArb, which is only compiled in with a bump map.
          vec3 grainBump(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
            vec3 sx = normalize(dFdx(surfPos));
            vec3 sy = normalize(dFdy(surfPos));
            vec3 r1 = cross(sy, surfNorm);
            vec3 r2 = cross(surfNorm, sx);
            float det = dot(sx, r1) * faceDir;
            vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
            return normalize(abs(det) * surfNorm - grad);
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 grainW = pow(abs(normalize(vGrainNormal)), vec3(4.0));
          grainW /= grainW.x + grainW.y + grainW.z;
          vec3 grainP = vGrainPos * grainScale;
          vec4 grain = texture2D(grainMap, grainP.yz) * grainW.x
            + texture2D(grainMap, grainP.xz) * grainW.y
            + texture2D(grainMap, grainP.xy) * grainW.z;
          diffuseColor.rgb *= 1.0 + (grain.r - 0.5) * grainAmount;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + (grain.r - 0.5) * grainAmount, 0.0, 1.0);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = grainBump(-vViewPosition, normal, vec2(dFdx(grain.g), dFdy(grain.g)) * grainAmount * 1.5, faceDirection);`);
    };
  };
  for (const g of GROUPS) {
    const cache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    groups[g].traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const clash = o.name === 'clash-a' ? 'a' : o.name === 'clash-b' ? 'b' : undefined;
      if (clash) clashMeshes.push(mesh);
      const src = mesh.material as THREE.MeshStandardMaterial;
      let m = clash ? undefined : cache.get(src);
      if (!m) {
        m = src.clone();
        m.side = THREE.DoubleSide; // Revit shells are not always closed
        // Faces sit a hair behind their edge lines, so the lines never flicker.
        m.polygonOffset = true;
        m.polygonOffsetFactor = 1;
        m.polygonOffsetUnits = 1;
        addGrain(m, g);
        mats.push({ m, colour: m.color.clone(), opacity: m.opacity, transparent: m.transparent, group: g, clash });
        if (!clash) cache.set(src, m);
      }
      mesh.material = m;
      if (!src.transparent) {
        mesh.castShadow = mesh.receiveShadow = true;
        if (!clash) { solidMeshes.push(mesh); meshGroup.set(mesh, g); }
      } else {
        mesh.receiveShadow = true;
      }
    });
  }

  // Crease lines on every solid mesh, like a drawn model. Built a few meshes
  // per frame after the first render, so the page does not stall on load.
  // One line material per group, so a group's lines fade with it in the 4D beat.
  const EDGE_OPACITY = 0.32;
  const edgeMats = Object.fromEntries(GROUPS.map((g) => [g, new THREE.LineBasicMaterial({ color: '#0b1a2a', transparent: true, opacity: EDGE_OPACITY, depthWrite: false })])) as Record<Group, THREE.LineBasicMaterial>;
  const edgeQueue = [...solidMeshes];
  let edgeTimer = 0;
  const buildEdges = () => {
    const t0 = performance.now();
    while (edgeQueue.length && performance.now() - t0 < 8) {
      const mesh = edgeQueue.pop()!;
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), edgeMats[meshGroup.get(mesh)!]);
      lines.raycast = () => {};
      mesh.add(lines);
    }
    needsRender = true;
    if (edgeQueue.length) edgeTimer = window.setTimeout(buildEdges, 16);
  };
  // Camera shots on the clash pair, now that the model is placed.
  // World matrices are stale until the first render; the boxes below need the placed model.
  scene.updateMatrixWorld(true);
  const clashBox = new THREE.Box3();
  for (const m of clashMeshes) clashBox.expandByObject(m);
  if (!clashBox.isEmpty()) {
    // Only clash-a (the MEP element) decides the framing; the wall is long.
    const a = clashMeshes.find((m) => m.name === 'clash-a');
    // The model stands turned by CLASH_SPIN in the clash view, so frame where the tank is then.
    const focus = new THREE.Box3().setFromObject(a ?? clashMeshes[0]).getCenter(new THREE.Vector3())
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), CLASH_SPIN * Math.PI * 2);
    // Look in at the tank from outside the building, a little off its own bearing.
    const bearing = Math.atan2(focus.x, focus.z) + 0.35;
    const el = 0.42, r = 12;
    const from = (fov: number): CameraKey => ({
      x: focus.x + Math.sin(bearing) * Math.cos(el) * r,
      y: focus.y + Math.sin(el) * r,
      z: focus.z + Math.cos(bearing) * Math.cos(el) * r,
      tx: focus.x, ty: focus.y, tz: focus.z, fov,
    });
    SHOTS.clash = from(30);
    SHOTS.clashClose = from(21);
  }

  // ---- discipline labels -----------------------------------------------------
  const labelEls = {} as Partial<Record<Group, HTMLElement>>;
  if (labels) {
    for (const el of labels.querySelectorAll<HTMLElement>('[data-group]')) {
      labelEls[el.dataset.group as Group] = el;
    }
  }
  const anchor = new THREE.Vector3();
  const anchorBoxes = Object.fromEntries(GROUPS.map((g) => [g, new THREE.Box3().setFromObject(groups[g])])) as Record<Group, THREE.Box3>;

  // ---- animated state ----------------------------------------------------------
  // Each shot as an orbit key, its azimuth unwrapped against the shot before
  // so every swing takes the short way round.
  const order = ['hero', 'viewer', 'clash', 'clashClose', 'sim4d'] as const;
  const ORBITS = {} as Record<(typeof order)[number], OrbitKey>;
  order.forEach((name, i) => {
    const k = toOrbit(SHOTS[name]);
    if (i > 0) {
      const prev = ORBITS[order[i - 1]].az;
      k.az = prev + Math.atan2(Math.sin(k.az - prev), Math.cos(k.az - prev));
    }
    ORBITS[name] = k;
  });

  const state = {
    ...ORBITS.hero,
    spin: 0, // turns of the model about its own axis
    lift: 0, // 0 assembled, 1 fully separated
    tint: 0, // discipline colour on each group
    ghost: 0, // 0 solid, 1 everything but the clash pair see-through
    clash: 0, // red/amber on the pair
    labels: 0,
  };
  // 4D: 0 not yet built (sunk below the ground and see-through), 1 in place.
  const build = Object.fromEntries(GROUPS.map((g) => [g, 1])) as Record<Group, number>;

  // Each view's resting state; a switch tweens state (and the 4D build) to it.
  const VIEWS: Record<Mode, Partial<typeof state>> = {
    model: { ...ORBITS.hero, spin: 0.12, lift: 0, tint: 0, labels: 0, ghost: 0, clash: 0 },
    disciplines: { ...ORBITS.viewer, spin: 0.12, lift: 1, tint: 1, labels: 1, ghost: 0, clash: 0 },
    clash: { ...ORBITS.clashClose, spin: CLASH_SPIN, lift: 0, tint: 0, labels: 0, ghost: 1, clash: 1 },
    sim4d: { ...ORBITS.sim4d, spin: 0.25, lift: 0, tint: 0, labels: 0, ghost: 0, clash: 0 },
  };
  let mode: Mode = 'model';
  let buildProgress = 1;
  // The 4D build: group i goes up over the i-th fifth of the slider.
  const buildTargets = (p: number) =>
    Object.fromEntries(BUILD_ORDER.map((g, i) => [g, THREE.MathUtils.clamp(p * BUILD_ORDER.length - i, 0, 1)])) as Record<Group, number>;
  Object.assign(state, VIEWS.model);

  // ---- apply + render --------------------------------------------------------------
  const tmp = new THREE.Color();
  let needsRender = true;
  let casting = true;
  const drag = { turn: 0 }; // turns added by dragging; a view switch eases it back to 0

  function apply() {
    root.rotation.y = (state.spin + drag.turn) * Math.PI * 2;

    for (const g of GROUPS) {
      groups[g].position.y = baseY[g] + (LIFT[g] / scale) * state.lift - ((1 - build[g]) * BUILD_DROP) / scale;
      groups[g].visible = build[g] > 0.01;
    }
    // The grain follows each group; render() would update these matrices too, but too late for the uniforms.
    root.updateMatrixWorld(true);
    for (const g of GROUPS) grainSpace[g].value.copy(groups[g].matrixWorld).invert();
    // The ground stays through the 4D beat: the building goes up on it.
    ground.material.opacity = 1 - Math.max(state.lift, state.ghost);
    ground.visible = ground.material.opacity > 0.01;
    shadowCatcher.material.opacity = SHADOW * ground.material.opacity;
    shadowCatcher.visible = ground.visible;
    // See-through walls must not darken the clash pair. Toggled per mesh:
    // switching the light's shadow off would recompile every material.
    const cast = state.ghost < 0.02;
    if (cast !== casting) {
      casting = cast;
      for (const mesh of solidMeshes) mesh.castShadow = cast;
    }
    for (const g of GROUPS) {
      const em = edgeMats[g];
      em.opacity = EDGE_OPACITY * (1 - state.ghost) * build[g] ** 2;
      em.visible = em.opacity > 0.01;
    }

    for (const e of mats) {
      if (e.clash) {
        // The tank glows red; the wall it runs into only warms to amber.
        const strength = e.clash === 'a' ? 1 : 0.55;
        e.m.color.copy(e.colour).lerp(e.clash === 'a' ? CLASH_A : CLASH_B, state.clash * strength);
        e.m.emissive.copy(e.clash === 'a' ? CLASH_A : CLASH_B).multiplyScalar(state.clash * (e.clash === 'a' ? 0.35 : 0.1));
        if (e.clash === 'b') {
          // See the tank through the wall it runs into.
          e.m.opacity = 1 - state.clash * 0.5;
          e.m.transparent = e.m.opacity < 0.999;
          e.m.depthWrite = !e.m.transparent;
        }
        continue;
      }
      e.m.color.copy(e.colour).lerp(tmp.set(DISCIPLINE_COLOURS[e.group]), state.tint * 0.45);
      const op = e.opacity * (1 - state.ghost * 0.93) * build[e.group];
      e.m.opacity = op;
      e.m.transparent = e.transparent || op < 0.999;
      e.m.depthWrite = op >= 0.999;
    }

    const flat = Math.cos(state.el) * state.r;
    camera.position.set(
      state.tx + Math.sin(state.az) * flat,
      state.ty + Math.sin(state.el) * state.r,
      state.tz + Math.cos(state.az) * flat,
    );
    camera.lookAt(state.tx, state.ty, state.tz);
    if (camera.fov !== state.fov) {
      camera.fov = state.fov;
      camera.updateProjectionMatrix();
    }

    if (labels) {
      labels.style.opacity = String(state.labels);
      if (state.labels > 0) {
        for (const g of GROUPS) {
          const el = labelEls[g];
          if (!el) continue;
          anchorBoxes[g].setFromObject(groups[g]).getCenter(anchor);
          anchor.x = anchorBoxes[g].max.x;
          anchor.project(camera);
          el.style.transform = `translate(${((anchor.x + 1) / 2) * canvas.clientWidth}px, ${((1 - anchor.y) / 2) * canvas.clientHeight}px)`;
        }
      }
    }
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Narrow screens: pull back so the building still fits across.
    camera.zoom = Math.min(1, camera.aspect / 1.1);
    // Wide screens: the copy runs down the left third (Story.astro), so shift
    // the view to put the model in the right two thirds. Phones and tablets
    // give the model its own block above the copy, so it stays centred.
    if (w >= 1024) camera.setViewOffset(w, h, -w * (w >= 1280 ? 0.24 : 0.2), 0, w, h); // wide screens: a little further, clear of the hero sentence
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    needsRender = true;
  }

  // ---- views, the 4D slider and dragging -----------------------------------------
  const ease = { duration: reduced ? 0 : 1.1, ease: 'power2.inOut', overwrite: true };
  const touch = () => { needsRender = true; };
  function setMode(next: Mode) {
    if (next === mode) return;
    mode = next;
    gsap.to(state, { ...VIEWS[next], ...ease, onUpdate: touch });
    gsap.to(drag, { turn: 0, ...ease, onUpdate: touch });
    // Every view but 4D shows the whole building; 4D shows the slider's stage.
    gsap.to(build, { ...buildTargets(next === 'sim4d' ? buildProgress : 1), ...ease, onUpdate: touch });
  }
  function setBuild(p: number) {
    buildProgress = THREE.MathUtils.clamp(p, 0, 1);
    if (mode !== 'sim4d') return;
    gsap.to(build, { ...buildTargets(buildProgress), duration: reduced ? 0 : 0.35, ease: 'power2.out', overwrite: true, onUpdate: touch });
  }

  let dragFrom: { x: number; turn: number } | undefined;
  const onDown = (e: PointerEvent) => {
    dragFrom = { x: e.clientX, turn: drag.turn };
    gsap.killTweensOf(drag);
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragFrom) return;
    drag.turn = dragFrom.turn + (e.clientX - dragFrom.x) / Math.max(400, canvas.clientWidth);
    needsRender = true;
  };
  const onUp = () => { dragFrom = undefined; };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  // Render only while the canvas is on screen and something is moving.
  let visible = true;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) needsRender = true; });
  io.observe(canvas);
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (!visible || !needsRender) return;
    needsRender = false;
    apply();
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(loop);
  edgeTimer = window.setTimeout(buildEdges, 100);
  opts.onReady?.();
  if (import.meta.env.DEV) Object.assign(window, { __hero: { state, build, camera, root, SHOTS, ORBITS, renderer, scene, setMode, setBuild } });

  const dispose = () => {
    cancelAnimationFrame(raf);
    clearTimeout(edgeTimer);
    gsap.killTweensOf([state, build, drag]);
    io.disconnect();
    ro.disconnect();
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    envTex.dispose();
    grainMap.dispose();
    for (const m of Object.values(edgeMats)) m.dispose();
    renderer.dispose();
  };
  return { setMode, setBuild, dispose };
}
