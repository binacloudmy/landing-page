# bina.cloud revamp: three engines

Date: 2026-11-30. Branch: `feat/landing-v2`.

## Goal

Reposition bina.cloud from a construction-management product site to a technology platform. Bina Cloud
sells three engines that software teams build construction products on:

1. **BIM Engine**: BIM viewer, clash detection, 4D simulation (comparable scope to Autodesk Platform Services).
2. **BINA AI**: the AI engine for the construction industry.
3. **AR Engine**: an AR SDK for placing BIM models on site (comparable scope to Gamma AR).

## Decisions (from the user, 2026-11-30)

- Audience: developers and software firms (ISVs, integrators, in-house dev teams). Tone: a developer
  platform, in the manner of Autodesk Platform Services or Stripe.
- One long page (`src/pages/index.astro`). No separate product pages.
- Keep the 3D scroll story and retell it as the BIM Engine chapter.
- AR chapter is rendered from the same `hero.glb`; no new image assets.
- Code samples are illustrative and generic. No version numbers, endpoints or package names are claimed as real.
- Binazone is not mentioned anywhere.
- Primary CTA: "Talk to sales" (`DEMO_URL`). No pricing.
- Partner logos (Proof section) are removed.
- Visual language: keep today's dark, Apple-style tokens in `src/styles/global.css`. The
  `design-taste-frontend` skill leads art direction where it conflicts with anything else.
- No invented stats, customer counts or certifications.

## Page outline

| # | Section (id) | Content | Motion |
|---|---|---|---|
| 1 | Header | Logo. Nav: BIM Engine (`#bim`), BINA AI (`#ai`), AR Engine (`#ar`), Developers (`#developers`), Contact (`/contacts`). Login link stays. CTA "Talk to sales". | Existing solid-on-scroll behaviour |
| 2 | Hero (`#hero`) | Headline on the lines of "The engines behind construction software." One line naming the three engines. CTAs: "Talk to sales", "Explore the engines" (`#bim`). | 3D model behind, as today |
| 3 | BIM Engine: Viewer (`#bim`, beat `viewer`) | RVT, IFC and other formats streamed to the browser; federated disciplines with on-canvas labels. | Existing federation beat |
| 4 | BIM Engine: Clash (beat `clash`) | Clash detection between disciplines, results as structured data (a sample clash record card). | Existing clash beat |
| 5 | BIM Engine: 4D (beat `sim4d`, new) | Link schedule tasks to model elements and play construction sequence. A date/phase scrubber in the copy panel tracks the model. | New: discipline groups appear in build order site, structure, architecture, MEP, interior, driven by the scroll timeline |
| 6 | BIM Engine capabilities (`#bim-more`) | Grid: viewer, model derivative/conversion, properties and metadata API, clash, 4D, markups/BCF. Generic snippet such as `viewer.load(modelId)`. | Fade/rise on enter |
| 7 | BINA AI (`#ai`) | Construction-trained AI engine. Animated panel: a natural-language query (e.g. "List clashes on Level 2") produces structured results. Capability grid: ask the model, extract from documents and drawings, understand site photos, compliance checks. Generic `ai.ask(...)` snippet. | DOM/CSS animation, typed query then results rise in |
| 8 | AR Engine (`#ar`) | Phone frame with a second, small three.js view: the model anchored on a ground plane with a contact shadow, slow orbit, scale reticle. Points: plane anchoring, BIM at 1:1 scale on site, iOS, Android and Unity targets. Generic snippet. | Small separate renderer, only renders while on screen |
| 9 | Developers (`#developers`) | "One platform, three engines." Tabbed code samples (BIM, AI, AR). Platform facts limited to what the product does (REST API and JS SDK, supported formats). | Tabs |
| 10 | CTA | "Build on Bina Cloud." Talk to sales. | none |
| 11 | Footer | Existing footer, copy updated. | none |

Removed from the home page: `Construction.astro`, `Mobile.astro`, `Pricing.astro`, `Proof.astro`, the
old `BinaAI.astro` (rewritten), the `review` and `to-site` beats, and the product screenshots under
`src/assets/product/` and `src/assets/partners/` once nothing imports them.

Other pages (`about-us`, `contacts`, legal) stay. Copy on `about-us` that describes the old product is
updated to the platform story. `DEFAULT_DESCRIPTION` and page titles change to match.

## 3D scene changes (`src/scene/heroScene.ts`)

- `BEATS` becomes `['hero', 'viewer', 'clash', 'sim4d']`. `viewer` keeps today's federation motion.
- New `sim4d` beat: the camera settles on a three-quarter view; discipline groups fade and rise into
  place one after another in build order. Group visibility is a timeline-driven value per group, so the
  beat scrubs both ways. Reduced-motion: jump to the final built state.
- The 4D scrubber in the copy panel reads the same timeline progress (custom event or exported getter),
  so the label (e.g. "Week 12 · Structure") matches the model.
- `Story.astro` copy pinning logic stays; the `#cx` (Construction) handoff is removed.

## AR view (`src/scene/arScene.ts`, new)

- Reuses the GLB: loaded once and shared with the hero scene through a module-level promise, so the
  file downloads once.
- Own small renderer sized to the phone frame, pixel ratio capped, renders only while the section is in
  view (IntersectionObserver), pauses when the tab is hidden.
- Ground plane, contact shadow, placement reticle, slow orbit. No WebGL: a static still (reuse
  `hero-poster.webp` cropped in the frame).

## Error handling

- WebGL missing or GLB load fails: today's poster fallback for the hero; poster inside the phone frame
  for AR.
- No JavaScript: sections scroll as plain content, as today.
- `prefers-reduced-motion`: no scrub, no orbit, no typing animation; final states shown.

## Testing

- `npx astro check` and `npm run build` pass.
- Browser check (only with the user's go-ahead): desktop and iPhone 12 emulation, scroll through every
  beat both directions, AR view renders and pauses off screen, no console errors.

## Out of scope

- Real SDK documentation, API keys or a developer console.
- Separate product pages.
- Pricing.
