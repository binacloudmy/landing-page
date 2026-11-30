# bina.cloud engines revamp: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the home page into a one-page developer platform site for three engines (BIM Engine, BINA AI, AR Engine), reusing the 3D scroll story for the BIM Engine.

**Architecture:** Astro static page. `Story.astro` + `src/scene/heroScene.ts` keep the sticky three.js scroll story, now with beats `hero`, `viewer`, `clash`, `sim4d`. A new `src/scene/arScene.ts` renders the same GLB in a phone frame. The other sections are plain Astro components with small inline scripts. One shared `CodeBlock.astro` renders illustrative snippets with Astro's built-in `<Code>` (Shiki).

**Tech Stack:** Astro 5.18, Tailwind 4 (tokens in `src/styles/global.css`), three.js 0.186, GSAP ScrollTrigger, Lenis.

**Spec:** `docs/superpowers/specs/2026-11-30-engines-landing-design.md`

## Global Constraints

- Audience: developers and software firms. Tone: developer platform. Short declarative sentences.
- Never mention Binazone.
- No pricing, no partner logos on the home page, no invented stats, customer counts or certifications.
- Every code sample is wrapped in `CodeBlock` with the caption "Illustrative example". No version numbers, endpoints or real package names.
- Primary CTA label "Talk to sales", linking to `DEMO_URL` from `src/config.ts`.
- Keep existing tokens and classes: `text-display`, `text-title`, `text-lead`, `text-small`, `gutter`, `btn btn-primary`, `btn btn-quiet`, colours `ink`, `ink-2`, `ink-3`, `primary`, `bina-blue`, `polo-blue`. Flat surfaces: no borders, no shadows, square corners (the existing house style).
- Respect `prefers-reduced-motion`: show final states, no typing, no orbit.
- Copy in British English, as today.
- Art direction: the driver loads the `design-taste-frontend` skill before Task 0 and passes its house rules into the worker briefs. Where it clashes with anything above except copy rules, it wins.
- The repo has no test runner. Each task's check is `npx astro check` (0 errors) and `npm run build` (succeeds). Do not add a test framework.
- Do not commit. Leave changes in the working tree.

## File map

| File | Owner | Change |
|---|---|---|
| `src/components/CodeBlock.astro` | Opus, Task 0 | Create |
| `src/scene/loadModel.ts` | Opus, Task 1 | Create: one download of the GLB shared by both scenes |
| `src/scene/heroScene.ts` | Opus, Task 1 | Beats to `hero, viewer, clash, sim4d`; remove review wipe and to-site; add 4D build-up |
| `src/components/Story.astro` | Opus, Task 2 | New copy, 4D scrubber, remove `#cx` handoff |
| `src/scene/arScene.ts`, `src/components/ArEngine.astro` | Opus, Task 3 | Create |
| `src/components/BimMore.astro`, `src/components/Developers.astro` | Worker A, Task 4 | Create |
| `src/components/BinaAI.astro`, `Cta.astro`, `Header.astro`, `Footer.astro`, `src/config.ts`, `src/pages/about-us.astro` | Worker B, Task 5 | Rewrite / edit |
| `src/pages/index.astro`, deletions | Opus, Task 6 | Wire up, delete old files |

Workers A and B touch disjoint files, so they run in parallel in the main working tree without worktrees.

---

### Task 0: CodeBlock component (Opus)

**Files:** Create `src/components/CodeBlock.astro`

**Interfaces:**
- Produces: `<CodeBlock code={string} lang?={'js' | 'ts' | 'bash'} />`. Renders a `<figure>` with a Shiki block and a `<figcaption>` "Illustrative example".

- [ ] **Step 1: Write the component**

```astro
---
import { Code } from 'astro:components';

interface Props {
  code: string;
  lang?: 'js' | 'ts' | 'bash';
  class?: string;
}
const { code, lang = 'js', class: cls = '' } = Astro.props;
---

<figure class:list={['code-block bg-ink-2', cls]}>
  <Code code={code.trim()} lang={lang} theme="github-dark-default" wrap={false} />
  <figcaption class="px-5 pb-4 text-small text-polo-blue">Illustrative example</figcaption>
</figure>

<style>
  .code-block :global(pre) {
    background: transparent !important;
    padding: 1.25rem;
    overflow-x: auto;
    font-size: 0.875rem;
    line-height: 1.7;
  }
</style>
```

- [ ] **Step 2: Check** — `npx astro check`: 0 errors.

---

### Task 1: Shared model loader and new beats in heroScene (Opus)

**Files:** Create `src/scene/loadModel.ts`; modify `src/scene/heroScene.ts`.

**Interfaces:**
- Produces: `loadModel(url: string): Promise<GLTF>` — the file downloads once; each call parses its own copy so each scene owns its materials.
- Produces: `BEATS = ['hero', 'viewer', 'clash', 'sim4d']`.
- Produces: `HeroSceneOptions.onSim4d?: (progress: number) => void`, called from `apply()` with the 4D beat progress 0..1 (0 before the beat, 1 after).
- Produces: `BUILD_ORDER = ['site', 'structure', 'architecture', 'mep', 'interior']` (exported for the scrubber labels).

- [ ] **Step 1: `loadModel.ts`**

```ts
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// One download per page; every caller parses its own copy, since the hero scene
// swaps materials on the meshes it gets.
const buffers = new Map<string, Promise<ArrayBuffer>>();

export async function loadModel(url: string): Promise<GLTF> {
  let buf = buffers.get(url);
  if (!buf) {
    buf = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`model ${url}: HTTP ${r.status}`);
      return r.arrayBuffer();
    });
    buffers.set(url, buf);
  }
  const data = await buf;
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data.slice(0), '');
}
```

- [ ] **Step 2: heroScene beats.** In `heroScene.ts`:
  - `BEATS` becomes `['hero', 'viewer', 'clash', 'sim4d']`. Rename `federation` to `viewer` in `SHOTS`, `order`, `ORBITS` and the timeline.
  - Replace `review`/`to-site`/`plan` shots with one `sim4d` shot `{ x: -12, y: 6.5, z: 13, tx: 0, ty: 0.8, tz: 0, fov: 35 }`; `order` becomes `['hero', 'viewer', 'clash', 'clashClose', 'sim4d']`.
  - Delete the version wipe and ghost model (`wipe*`, `ghost*`, `wipePlane`, `ghostPlane` and their uses) and `state.wipe`, `state.fade`.
  - Replace the loader lines with `const gltf = await loadModel(modelUrl);`.
- [ ] **Step 3: 4D build-up.** Add `build: Record<Group, number>` to state (all 1). Timeline from label `sim4d` at 3:

```ts
.addLabel('sim4d', 3)
.to(state, { ...shot(ORBITS.sim4d), ghost: 0, clash: 0, spin: 0.25, duration: move * 0.6 }, 3)
// clear the site while the camera moves, then build in order across the rest of the beat
.to(state.build, { ...Object.fromEntries(GROUPS.map((g) => [g, 0])), duration: 0.15 }, 3)
BUILD_ORDER.forEach((g, i) => tl.to(state.build, { [g]: 1, duration: 0.14, ease: 'power2.out' }, 3.2 + i * 0.15));
tl.addLabel('end', 4);
```

  In `apply()`: each group drops by `(1 - build) * 1.5` scene units (`groups[g].position.y = baseY[g] + (LIFT[g] / scale) * state.lift - ((1 - state.build[g]) * 1.5) / scale`), material opacity multiplies by `state.build[e.group]`, a group with `build < 0.01` gets `visible = false`. Call `opts.onSim4d?.(THREE.MathUtils.clamp((tl.time() - 3.2) / 0.74, 0, 1))`.
- [ ] **Step 4: Reduced motion** jumps to `i + 0.99`, which shows the full build. No change needed beyond the beat list.
- [ ] **Step 5: Check** — `npx astro check`: 0 errors.

---

### Task 2: Story copy and 4D scrubber (Opus)

**Files:** Modify `src/components/Story.astro`.

**Interfaces:** Consumes `initHeroScene({ ..., onSim4d })`, `BUILD_ORDER` from Task 1.

- [ ] **Step 1: Copy.**
  - Hero: eyebrow none. `h1` "The engines behind construction software." Lead: "BIM, AI and AR engines for teams that build construction apps. Stream models to the browser, ask questions of project data, and put the model on site." Buttons: "Talk to sales" (`DEMO_URL`, `btn-primary`), "Explore the engines" (`#bim`, `btn-quiet`).
  - Wrapper `<div id="design">` becomes `<div id="bim">`.
  - Beat `viewer` (section id `viewer`): eyebrow "BIM Engine · Viewer", h2 "Every model, in the browser.", text "Convert Revit, IFC and other BIM files and stream them to a WebGL viewer. Disciplines federate on shared coordinates, and every element's properties are one call away." Keep the discipline list.
  - Beat `clash`: eyebrow "BIM Engine · Clash detection", h2 "Find the clash in code.", text "Run clash tests between any two disciplines. Each result comes back as data your app can sort, assign and track." Card: `CL-014`, "High", "Water tank intersects external wall, grid C/4", rows "Elements: MEP · Architecture", "Status: Open".
  - Beat `sim4d`: eyebrow "BIM Engine · 4D simulation", h2 "Play the build before it starts.", text "Link schedule tasks to model elements and step through the construction sequence." Scrubber: a 2px track with a `primary` fill and the phase list Site works, Structure, Envelope, MEP, Interiors (one per `BUILD_ORDER` group); the current phase is white, others `white/50`.
  - Delete the `review` and `to-site` sections.
- [ ] **Step 2: Scrubber wiring.** `onSim4d: (p) => { fill.style.transform = \`scaleX(${p})\`; current = Math.min(4, Math.floor(p * 5)); ... }` toggling `data-current` on the phase items. Reduced motion: fill at 1, last phase current.
- [ ] **Step 3:** Remove the `cx` lookup in `pick()`.
- [ ] **Step 4: Check** — `npx astro check` 0 errors; `npm run dev`, scroll through the story; no console errors.

---

### Task 3: AR Engine section (Opus)

**Files:** Create `src/scene/arScene.ts`, `src/components/ArEngine.astro`.

**Interfaces:**
- Consumes: `loadModel(url)` (Task 1), `CodeBlock` (Task 0).
- Produces: `initArScene({ canvas: HTMLCanvasElement, modelUrl: string }): Promise<() => void>`.

- [ ] **Step 1: `arScene.ts`.** Renderer with `alpha: true`, pixel ratio `min(dpr, 2)`. Scene: gradient "camera feed" backdrop is CSS behind the transparent canvas. Model scaled to ~4 units, sitting on a `ShadowMaterial` plane, a ring reticle (`RingGeometry`, `primary` colour) under it that pulses. Slow orbit (0.04 turns/s) unless reduced motion. Render loop only while an `IntersectionObserver` reports the canvas visible and `document.visibilityState === 'visible'`. Returns a dispose function.
- [ ] **Step 2: `ArEngine.astro`.** Section `id="ar"`, `py-[var(--section-gap)]`. Left: eyebrow "AR Engine", h2 "Put the model on site.", lead "An SDK for markerless AR. Find the ground, anchor the BIM model at full scale, and walk around it on the phone in your hand." List: "Plane detection and anchoring", "BIM at 1:1 scale, aligned to the site", "Element properties on tap", "iOS, Android and Unity". Then `CodeBlock` with:

```js
const session = await bina.ar.start({ model: modelId });
const ground = await session.findPlane();
session.anchor(ground, { scale: 1 }); // full size on site
session.on('select', (el) => showProperties(el));
```

  Right: phone frame (CSS: `aspect-[9/19.5]`, `rounded-[2.5rem]` exception for the device only, `bg-ink-3` bezel), inside a dusk-sky-to-ground CSS gradient, the canvas, and a small overlay chip "Plane found · 1:1". Fallback: when WebGL is missing or load fails, show `hero-poster.webp` inside the frame.
- [ ] **Step 3: Check** — `npx astro check` 0 errors.

---

### Task 4: BIM capabilities and Developers sections (Worker A, Sonnet)

**Files:** Create `src/components/BimMore.astro`, `src/components/Developers.astro`. Touch no other file.

**Interfaces:** Consumes `CodeBlock` from `src/components/CodeBlock.astro` (props `code`, `lang`, `class`).

- [ ] **Step 1: `BimMore.astro`.** `<section id="bim-more" class="py-[var(--section-gap)]">`. Header: eyebrow `text-small font-semibold text-bina-blue` "BIM Engine", h2 `text-title` "Everything a BIM app needs, as an API." Grid `gap-px sm:grid-cols-2 lg:grid-cols-3`, each cell `bg-ink-2 p-6 sm:p-8`, `h3 text-lead font-semibold` + `p text-white/75`:
  - Viewer — "A WebGL viewer for large federated models. Section, measure, isolate and walk through them in any modern browser."
  - Model conversion — "Upload Revit, IFC and other BIM files. The engine converts them to a streamable format with geometry, properties and hierarchy."
  - Properties and metadata — "Query element properties, categories and families from your own code."
  - Clash detection — "Run clash tests between disciplines and get each result as data: elements, location and severity."
  - 4D simulation — "Link schedule tasks to model elements and play the build sequence on a timeline."
  - Markups and issues — "Pin issues and markups to elements and exchange them as BCF."

  Below the grid, a two-column row (`lg:grid-cols-[5fr_7fr]`): left lead "Load a model, run a clash test, show the result. Three calls."; right `CodeBlock`:

```js
const viewer = await bina.bim.createViewer('#viewer');
await viewer.load(modelId);

const clashes = await bina.bim.clash.run({ a: 'Structure', b: 'MEP' });
viewer.isolate(clashes[0].elements);
```

  Cells rise in on enter: add `data-reveal` and a small inline script with `IntersectionObserver` that sets `data-shown`; CSS `[data-reveal]{opacity:0;transform:translateY(24px);transition:opacity .6s, transform .8s var(--ease-out-expo)} [data-reveal][data-shown]{opacity:1;transform:none}`. Reduced motion is already handled globally by `global.css`, but also skip the hidden state under `@media (prefers-reduced-motion: reduce)`. Without JS the cells must be visible: set the hidden state only under a `.js` class the script adds to `<html>`.
- [ ] **Step 2: `Developers.astro`.** `<section id="developers" class="bg-ink-2 py-[var(--section-gap)]">`. Eyebrow "Developers", h2 `text-display` "One platform. Three engines.", lead "The engines share one model ID, so a model you load in the viewer is the same one BINA AI answers questions about and the AR Engine puts on site." Facts list (three short items, `text-small` labels + body): "REST API" — "Every engine is reachable over HTTPS from any backend."; "JavaScript SDK" — "Viewer, AI and AR clients for the browser and mobile web."; "Model formats" — "Revit, IFC and other common BIM formats."
  Tabs (WAI-ARIA tabs pattern: `role="tablist"`, buttons `role="tab"` with `aria-selected`/`aria-controls`, panels `role="tabpanel"`, arrow-key navigation, only the active panel visible; without JS all three panels show stacked). Tabs and snippets:
  - BIM Engine:
```js
const viewer = await bina.bim.createViewer('#viewer');
await viewer.load(modelId);
const props = await viewer.getProperties(elementId);
```
  - BINA AI:
```js
const answer = await bina.ai.ask({
  model: modelId,
  question: 'List the clashes on Level 2',
});
// answer.items: [{ id, elements, level, severity }]
```
  - AR Engine:
```js
const session = await bina.ar.start({ model: modelId });
session.anchor(await session.findPlane(), { scale: 1 });
```
  Active tab: white text with a 2px `primary` underline; inactive `text-white/60`.
- [ ] **Step 3: Check** — run `npx astro check` (0 errors) and `npm run build` (succeeds). Report the exact output tail. These components are not yet imported by `index.astro`; the driver wires them in Task 6. To preview, temporarily import them into a scratch page you delete afterwards.

---

### Task 5: BINA AI, CTA, header, footer, config, About (Worker B, Sonnet)

**Files:** Modify `src/components/BinaAI.astro` (full rewrite), `src/components/Cta.astro`, `src/components/Header.astro`, `src/components/Footer.astro`, `src/config.ts`, `src/pages/about-us.astro`. Touch no other file.

**Interfaces:** Consumes `CodeBlock`. Produces `NAV` entries used by the header.

- [ ] **Step 1: `config.ts`.**

```ts
export const DEFAULT_TITLE = 'Bina Cloud | BIM, AI and AR engines for construction software';
export const DEFAULT_DESCRIPTION = 'Bina Cloud builds the BIM Engine, BINA AI and the AR Engine: the technology construction software is built on.';
export const NAV = [
  { label: 'BIM Engine', href: '/#bim' },
  { label: 'BINA AI', href: '/#ai' },
  { label: 'AR Engine', href: '/#ar' },
  { label: 'Developers', href: '/#developers' },
  { label: 'Contact', href: '/contacts' },
];
```
- [ ] **Step 2: Header.** Change both "Book a demo" labels to "Talk to sales". Nothing else.
- [ ] **Step 3: `BinaAI.astro` rewrite.** `<section id="ai" class="py-[var(--section-gap)]">`. Eyebrow "BINA AI", h2 `text-display max-w-[14ch]` "An AI engine that reads construction.", lead "Ask questions of models, drawings, documents and site photos, in English or Bahasa Malaysia. Answers come back as data your software can use, linked to the elements they come from."
  Demo panel (`bg-ink-2 p-6 sm:p-10`, `role="figure"`, `aria-label="Example BINA AI query and result"`): a query line with a blinking caret that types "List the clashes on Level 2" (40 ms per character) once the panel is 40% in view, then a results table rises in row by row (120 ms stagger):

  | ID | Disciplines | Location | Severity |
  |---|---|---|---|
  | CL-014 | MEP · Architecture | Grid C/4 | High (`text-danger`) |
  | CL-015 | MEP · Structure | Grid D/2 | Medium (`text-[#f2a93b]`) |
  | CL-021 | Structure · Architecture | Grid B/6 | Low (`text-white/70`) |

  Caption under it `text-small text-polo-blue`: "Illustrative example". Without JS or with reduced motion, the full query and table show at once (hidden states only under an `html.js` class the script adds). Plays once.
  Capability grid (`gap-px sm:grid-cols-2`, cells `bg-ink-2 p-6 sm:p-8`):
  - Ask the model — "Natural-language queries over BIM data: quantities, elements, levels and clashes."
  - Read documents and drawings — "Extract schedules, specifications and fields from PDFs and drawings."
  - Understand site photos — "Describe progress and classify defects from photos taken on site."
  - Check compliance — "Run codified rules against a model and return each failure with the element it applies to."

  Then `CodeBlock`:
```js
const answer = await bina.ai.ask({
  model: modelId,
  question: 'List the clashes on Level 2',
});
// answer.items: [{ id, elements, level, severity }]
```
  Remove the old Revit chat, JKR and MS Project copy and the "CLAIMS PENDING" comment.
- [ ] **Step 4: `Cta.astro`.** h2 "Build on Bina Cloud." Paragraph `text-lead` "Tell us what you are building. We will set up access to the engines you need." Buttons: "Talk to sales" (`DEMO_URL`, `bg-ink text-white hover:bg-ink-3`), "Email us" (`mailto:` `CONTACT.email`, `bg-white text-ink hover:bg-paper`). Keep the phone and email line. Remove the `APP_URL` import.
- [ ] **Step 5: Footer.** Add a first nav column "Engines" with links BIM Engine `/#bim`, BINA AI `/#ai`, AR Engine `/#ar`, Developers `/#developers`; grid becomes `md:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]`. Rest unchanged.
- [ ] **Step 6: About page.** Title "About Us | Bina Cloud", description = the new `DEFAULT_DESCRIPTION` (import it). Replace the intro paragraph with: "Bina Cloud is a Malaysian technology company, Bina Cloudtech Sdn Bhd. We build the engines construction software runs on: the BIM Engine for viewing, coordinating and simulating models, BINA AI for reading construction data, and the AR Engine for putting models on site." Replace `benefits` with: "Engines, not apps" — "We build the technology layer, so software teams can ship construction products faster."; "Built in Malaysia" — "Designed and engineered in Putrajaya."; "Engineers first" — "A team of developers who work with yours." Keep images and the contact section. Fix nothing else.
- [ ] **Step 7: Check** — `npx astro check` (0 errors) and `npm run build` (succeeds); report the output tail.

---

### Task 6: Wire the page, remove old sections, verify (Opus)

**Files:** Modify `src/pages/index.astro`. Delete `src/components/Construction.astro`, `Mobile.astro`, `Pricing.astro`, `Proof.astro`, `YouTube.astro` (if nothing else imports it), `src/assets/product/`. Keep `src/assets/partners/` (used by `contacts.astro`).

- [ ] **Step 1: `index.astro`.**

```astro
---
import Base from '../layouts/Base.astro';
import Story from '../components/Story.astro';
import BimMore from '../components/BimMore.astro';
import BinaAI from '../components/BinaAI.astro';
import ArEngine from '../components/ArEngine.astro';
import Developers from '../components/Developers.astro';
import Cta from '../components/Cta.astro';
---

<Base>
  <Story />
  <BimMore />
  <BinaAI />
  <ArEngine />
  <Developers />
  <Cta />
</Base>
```
- [ ] **Step 2:** `grep -rn "Construction\|Mobile\|Pricing\|Proof\|YouTube\|assets/product" src` returns nothing; then delete the files.
- [ ] **Step 3:** `grep -rni "binazone\|book a demo\|pricing" src` returns nothing on the home page path.
- [ ] **Step 4: Check** — `npx astro check` 0 errors; `npm run build` succeeds. Review both worker diffs.
- [ ] **Step 5:** Ask the user (AskUserQuestion) whether to run a browser check in Orca's browser (desktop and iPhone 12).

---

## Art direction amendments (design-taste-frontend, direction `product-performs`, seed 570705925)

Brand palette and type kept (`--keep palette,type`). The approved 3D hero stays; the direction applies to the sections around it. These amendments override the task text above where they differ:

- **No eyebrow labels** anywhere (no small coloured line above a heading). The engine name goes into the heading or the first sentence.
- **No card grids.** BIM capabilities become single-column rows on a 5/7 split: a statement left, a believable interface fragment right (root marked `data-ui`), fragments varying in size. BINA AI's capability grid is replaced by the typed query (below).
- **BINA AI "headline you can type":** the query is a real `<input>` set large; the answer fragment under it updates for four preset examples (model, documents, site photo, compliance), chosen by plain text buttons beneath. This is the page's live thing.
- **CTA "first step, already open":** an access-request fragment (`data-ui`): "What are you building?" text field with an editable example, an engine choice (BIM Engine / BINA AI / AR Engine, multi-select), primary button "Talk to sales" that opens `mailto:` with the typed values; a secondary link to `DEMO_URL` for booking a call.
- **Motion:** hero headline lines rise from behind their own baseline (masked line reveal); each section's parts enter staggered 60–90 ms, 16–32 px, once; hover/press feedback on every control.
- House rules from the skill: headlines two lines max at every width, no monospace outside code, no index numbers, no thin rules or 1px boxes outside `data-ui`/tables/code, no gradients (the AR backdrop is a flat two-tone ground, not a gradient), no shadows at rest, no tiny uppercase tracked labels.
