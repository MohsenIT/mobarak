<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Web release workflow

Push requested web changes to `origin/beta` first. Vercel provides the
protected branch preview and GitHub Actions runs reader regression checks.
Share the preview and check results with the user. Only an explicit production
release request authorizes updating `main`. Publish the exact previewed SHA
after its Reader regression checks pass (`bash scripts/publish-web.sh SHA`).

## Interface text

All user-facing interface labels, messages, placeholders and accessibility names
must use i18n keys from `src/messages/<language>.json`; do not hardcode them in
components or UI helpers. Persian remains the default. Preserve placeholders in
all locales. Source content (Quran, translations, dictionary entries and verified
bibliographic metadata) must remain separate and must not be rewritten by UI
localization. See `docs/internationalization.md` and `src/messages/README.md`.

Write a surah name and verse number as a single address with a space, for
example `آل‌عمران ۹`. Use a gap or a separator between that address and other
metadata such as a result count. Keep Quran occurrence lists in mushaf order.
In Persian UI, use the baseline full stop `۔` (U+06D4) for a dot separator
instead of the raised middle dot `·` (U+00B7).

## Architecture and module ownership

This project is a **layered** architecture, not feature-based. Dependencies flow
one direction only: `src/lib/** → src/components/** → src/app/**`. Never import
from `src/app` or `src/components` into `src/lib`. Never import from `src/app`
into `src/components`. This boundary is what keeps one feature from silently
breaking another; do not weaken it to make an import "easier".

Verified (Phase 5 review): the only existing exception is test-only —
`src/lib/translation-audio.test.ts` imports `GET` from
`@/app/api/recitation/route` to exercise the audio-proxy endpoint alongside
the pure `recitation.ts` helpers it already covers. No production file in
`src/lib` or `src/components` imports from `src/app`. This is accepted as-is
(moving the route's validation logic into `src/lib` to avoid it is a larger,
unrelated restructuring, not a boundary violation in shipped code) — do not
add a second instance without discussing it first.

- `src/lib/*.ts`: framework-agnostic data loading, pure business logic, and thin
  platform bridges (`native-*.ts`). Prefer pure functions here — they are the
  cheapest code in the repo to test and the safest to refactor. Most files pair
  with a co-located `*.test.ts`; keep that pairing when adding new logic.
- `src/components/quran/*.tsx`: presentational and interactive building blocks.
  Each component should own a single concern (a panel, a dialog, a reusable
  hook). Shared cross-cutting hooks (`useDismissiblePanel`, `useComparisonHold`,
  `useVisibleSelection`) belong here, not duplicated inline in a component.
- `src/components/ui/*`: generic shadcn/radix primitives. Only `dialog` and
  `popover` are currently used by the app — everything else in this directory
  is dead scaffolding from the project template. Do not add new files here
  speculatively; add a primitive only when a real feature imports it.
- `src/app/page.tsx`: the reading screen's orchestration root — and only that.
  It still owns the state that no single feature can own because several
  features touch it: the reading selection (`sel`/`analysisSelection`/`flash`),
  the reveal target, the data-loading lifecycle (`pageData`/`flowSurah`/
  `loadingPage`), the recitation session cluster, the panel/drawer flags, and
  the navigation seams (`goPage`/`goVerse`/`tapWord`/`panelJump`/...). Everything
  else lives in the hooks below. When adding a new reading-screen feature,
  extract a dedicated hook under `src/components/quran/` (with a
  characterization spec landed first) rather than adding more inline
  `useState`/`useEffect` to `page.tsx`.

  Reading-screen module map (where a change should land):

  | Concern | Module |
  |---|---|
  | Reading position, URL, history, `mushaf.page/mode/surah` | `useReadingRoute.ts` (+ pure logic in `src/lib/reading-route.ts`) |
  | Search panel orchestration (Search and Go, quick/advanced open, search history, occurrence filter, back band) | `useSearchNavigation.ts` |
  | Range comparison state (sheet, range, roots, mute/solo) | `useComparison.ts` (+ rules in `src/lib/root-comparison.ts`) |
  | Presentation settings + `mushaf.*` persistence (theme, translator, scale, bookmarks, pins) | `useReaderPresentation.ts` (+ update rules in `src/lib/reader-settings.ts`) |
  | Startup splash lifecycle | `useStartupSplash.ts` |
  | Toolbar recitation button | `AudioToolbarButton.tsx` |
  | Analysis panel UI | `RootPanel.tsx` (+ `src/lib/analysis.ts`, `src/lib/analysis-view.ts`) |
  | Surah drawer juz index and full juz ranges | `NavDrawer.tsx`, `JuzRail.tsx` (+ pure geometry/boundaries in `src/lib/juz-navigation.ts`) |
  | Advanced search page UI | `QuranSearch.tsx` (+ `src/lib/quran-search*.ts`) |
  | Selection-visible highlighting, comparison hold | `useVisibleSelection.ts`, `useComparisonHold.ts` |

  Pure decision logic is deliberately kept in `src/lib/` (framework-free,
  unit-tested); the hooks under `src/components/quran/` are the React wiring
  around it. An AI agent looking for where to change behavior should find the
  decision in `src/lib/`, the state in a `use*.ts` hook, and the pixels in a
  `*.tsx` component — in that order.
- `src/components/quran/useReadingRoute.ts` + `src/lib/reading-route.ts`: own
  the reading position (`page`/`mode`/`surah`), its `mushaf.*` persistence, the
  canonical reading URL, and browser back/forward restoration. `page.tsx` reads
  a location change through callbacks it supplies to the hook
  (`onSearch`, `onVerse`, `onReading`, and the relation entry and exit callbacks) — the hook decides *that* the location
  changed and to what kind of route; `page.tsx` decides what that means for
  selection, flash and the search panel. `src/lib/reading-route.ts` holds the
  pure decision logic (which kind of route a location is, the first-render
  position, the canonical URL, entering/leaving search) so it is unit-testable
  without a DOM; the hook is the thin `useState`/`useEffect`/`window.history`
  wiring around it. See `src/lib/reading-route.test.ts` and
  `tests/e2e/reading-route.spec.cjs` for the pinned contract before changing
  either file.
  Relation links use `/relation/s/<surah>` or `/r/s/<surah>`. Bare links
  use the surah defaults. Shared selections use `from` and `to` with
  comma-separated verse intervals. The destination also accepts `same` or
  `rest`. Opening a comparison from the reader adds a history entry. Valid
  range edits update that entry in place using `/r`, including for links opened
  with `/relation`. Closing restores the originating reader entry when available.

- Reading mode ownership: the `ReadingMode` type (`'mushaf' | 'flow'` —
  continuous page view, translation flow) is declared **once**
  in `src/lib/verse-link.ts` and re-exported by `src/lib/reading-route.ts`;
  do not re-declare it elsewhere. There is exactly **one** mode switch path in
  the UI: `switchMode` (`mode`/`onMode` props). The shared
  `ReaderDisplayControls` renders in `SettingsScreen` and the toolbar eye
  popover (`ReaderDisplayMenu`), explicitly requested as quick access.
  Both use the same route/presentation owners; never fork that state.
  (The old NavDrawer selector was dead UI since release 0.4.52 — the
  drawer's appearance/settings/downloads/about tabs never rendered it; it was
  removed rather than revived.) Pinned by
  `tests/e2e/reading-mode-navigation.spec.cjs`.
- `src/lib/root-comparison.ts`: the root-visibility rules for a range
  comparison — which roots are muted and what tapping one does. Two overlapping
  mechanisms live here (`hidden`, the set the reader tapped off one by one, and
  `solo`, a single root shown on its own) and solo always wins. `page.tsx` keeps
  the `useState` for both sets and the rest of the comparison state; the module
  only decides the resulting display set and the next state after a tap. That
  comparison state now lives in
  `src/components/quran/useComparison.ts` (see below). See
  `src/lib/root-comparison.test.ts` and `tests/e2e/root-comparison.spec.cjs`
  (which pins the tap/long-press/clear behavior through the real UI) before
  changing it — the interaction is easy to break and was untested before this.
- `src/components/quran/useComparison.ts`: owns the range-comparison UI state
  (sheet visibility, the selected range, the root palette colors, and the
  muted/solo visibility sets it drives through `src/lib/root-comparison.ts`).
  `RangeComparison.tsx` renders from it via props (`onRangeChange`/
  `onRootsChange`/`onPickRoot`); `changeRange()` is the one seam that resets
  per-range visibility, and derivations are keyed so a range change cannot
  leak stale state. Behavior is pinned by `tests/e2e/root-comparison.spec.cjs`
  and `tests/e2e/context-comparison.spec.cjs` — run both before touching it.
- `src/components/quran/useSearchNavigation.ts`: owns the search *panel*
  orchestration state (advanced/quick panel open flags, quick-highlight list,
  the `start` descriptor handed to `QuranSearch`, the occurrence-picker filter
  and the leave-for-reading return flag). The URL remains owned by
  `useReadingRoute` (`writeSearchState`/`leaveSearch`); this hook never writes
  history itself. The pending-reveal target stays in `page.tsx` because verse
  deep links set it too. Pinned by
  `tests/e2e/search-orchestration.spec.cjs` (landed before the extraction) plus
  the search-history/progress/menu-dismissal specs — re-run all four when
  touching search behavior.
- `src/lib/reader-settings.ts`: the pure update rules for reader presentation
  settings — scale clamping/stepping, the recent-surah list (front-insert,
  de-duplicate, capped at 12, invalid numbers filtered because this runs on
  every page load), pinned surahs, bookmark removal, and resolving the initial
  translator from `mushaf.tr` + the `mushaf.safavi-default.v1` opt-in marker.
  `page.tsx` still owns the `useState` and the `mushaf.*` writes, so the values
  keep their existing lifecycle and persistence timing; only the arithmetic
  lives here. See `src/lib/reader-settings.test.ts` and
  `tests/e2e/reader-settings.spec.cjs`.
- Font calibration is shared through `readerFontSize` in `reader-settings.ts`.
  `useReaderPresentation` owns per-mode scales in `mushaf.scales.v1`, seeded from
  the legacy `mushaf.scale` without renaming it. Fixed mushaf lines pan inside
  their page when needed rather than shrinking the selected font silently.
  See `docs/reader-display.md` and `tests/e2e/reader-font-memory.spec.cjs`.
- `src/lib/study-anchors.ts`: `anchorOptions(kind, surah, source, personal)` —
  the single place that decides which entity a study note can be anchored to
  (verse, root, lemma, form, or context). It was inline in `StudyNotebook.tsx`
  and untested; the notebook now just renders what this returns.
  `src/lib/study.ts` holds the workspace model and its invariants
  (`validPartition`, `moveBoundary`, `splitContext`, `mergeContext`,
  `validateStudy`, `upsertNote`) — keep new study logic there or in
  `study-anchors.ts`, not back in the component. Coverage:
  `src/lib/study-anchors.test.ts`, `tests/e2e/study-anchors.spec.cjs`.
- `src/app/study/`: the standalone study-notebook route (`/study/taha`, Surah 20
  — **Surah Taha, not Maryam** — see "Data facts" below).
- `public/data/`: Quran text, translations, roots, fonts. Read-only from the
  app's perspective; see "Quranic data integrity" below.

### Feature-change workflow (required for every change)

Every feature or behavior change starts by answering *where it lives*, in this
order. A change that cannot name its owning module for each part is not ready
to be written.

1. **Name the owning module first.** Use the module map above. If no existing
   module owns the concern, decide where it belongs (and say so in the
   commit/PR) before writing code — do not let new logic drift into whatever
   file you already have open.
2. **Pure domain decisions go in `src/lib/`.** Rules, arithmetic, routing
   decisions, validation — framework-free, with a co-located `*.test.ts`
   (see "Required testing"). React state and DOM access do not belong here.
3. **Stateful feature orchestration goes in a cohesive hook or component**
   under `src/components/quran/`, sized to one concern (see `useComparison`,
   `useReaderPresentation` for the shape). The hook is the wiring around the
   `src/lib` decision — it should add state and effects, not new rules.
4. **`src/app/page.tsx` coordinates; it must not accumulate feature logic.**
   It composes hooks/components and owns only the state several features share
   through the navigation seams. New reading-screen features land as a new
   hook/component — characterization spec landed first — never as fresh inline
   `useState`/`useEffect` in `page.tsx`.
5. **Do not duplicate ownership.** Before adding state, persistence, routing
   or a helper, check whether it already exists: state (which hook owns it),
   persistence (`mushaf.*` writes live with their owning hook), routing
   (URL/history is `useReadingRoute`'s alone), utilities (`grep` `src/lib`
   first). Prefer wiring the existing owner over re-implementing it.
6. **Before modifying a shared module, know its blast radius.** List its
   consumers (`grep -rl "<module>" src`) and the specs that pin its behavior
   (each module entry above names them). Run those specs before and after the
   change; if you cannot explain the delta, revert.
7. **Every new feature and behavior change ships with a test** — a
   characterization test *first* when touching fragile orchestration (URL/
   history, persistence, native bridges, offline). See "Required testing" for
   the exact commands.
8. **Do not create a hook or abstraction by default.** If ownership is already
   clear and a simpler change inside the existing module suffices, do that.
   Extract only when a cohesive cluster with one responsibility actually
   exists (the recent-surahs memory staying in `page.tsx` — see
   `useReaderPresentation`'s header — is the documented counter-example).
9. **Protected surfaces are never renegotiated by a refactor:** Quran source
   data (`public/data/**` — content changes are a separate review), offline
   behavior (`public/sw.js` + the generated manifest, see
   "Platform-specific constraints"), native integrations (`native-*.ts`
   message shapes), and storage contracts (`localStorage` keys are append
   only — new key, never rename or repurpose).

### Data facts (verified, do not re-derive from assumption)

- Surah 19 = مریم (Maryam). Surah 20 = طه (Taha). The study workspace
  (`src/lib/study.ts`, `src/lib/study-store.ts`) hardcodes `20`/Taha — this is
  intentional (matches the `/study/taha` route), not a bug and not Maryam.
  If you introduce a named constant for it, name it for Taha.
- Only `dialog` and `popover` under `src/components/ui/` are imported by the
  app — every other file that used to live in `src/components/ui/` (48 files:
  accordion, alert-dialog, alert, aspect-ratio, avatar, badge, breadcrumb,
  button, calendar, card, carousel, chart, checkbox, collapsible, command,
  context-menu, drawer, dropdown-menu, form, hover-card, input-otp, input,
  label, menubar, navigation-menu, pagination, progress, radio-group,
  resizable, scroll-area, select, separator, sheet, sidebar, skeleton,
  slider, sonner, switch, table, tabs, textarea, toaster, toast,
  toggle-group, toggle, tooltip) was dead shadcn scaffolding with zero
  imports anywhere in the app and was deleted (Phase 10), along with the two
  hooks (`src/hooks/use-toast.ts`, `src/hooks/use-mobile.ts`) that only those
  dead files referenced. Re-verify with
  `grep -rl "components/ui/<name>" src/components/quran src/app` before
  assuming a ui/* primitive is live if this ever needs re-checking.

## Dependency boundaries

- Do not add a new npm dependency if an existing one already solves the problem
  (check `package.json` first).
- Removed (Phase 10) as confirmed-dead scaffolding — zero imports anywhere in
  `src/` or `scripts/`, verified by repo-wide grep excluding `.next/standalone`
  build artifacts: `@dnd-kit/*`, `@hookform/resolvers`, `@mdxeditor/editor`,
  `@prisma/client`, `prisma` (+ the generic unused `prisma/schema.prisma`
  scaffold and its `db:*` package.json scripts — this app has no database),
  all unused `@radix-ui/react-*` primitives (kept only `react-dialog` and
  `react-popover`, the two actually imported by `dialog.tsx`/`popover.tsx`),
  `@reactuses/core`, `@tanstack/react-query`, `@tanstack/react-table`,
  `class-variance-authority`, `cmdk`, `date-fns`, `embla-carousel-react`,
  `framer-motion`, `input-otp`, `next-auth`, `next-intl`, `next-themes`,
  `react-day-picker`, `react-hook-form`, `react-markdown`,
  `react-resizable-panels`, `react-syntax-highlighter`, `recharts`, `sharp`,
  `sonner`, `uuid`, `vaul`, `z-ai-web-dev-sdk`, `zod`, `zustand`. Also removed
  `tailwindcss-animate` and `tailwind.config.ts` itself — Tailwind v4's
  CSS-first config (`@import "tailwindcss"` + `@theme inline` in
  `src/app/globals.css`) made the JS config file fully redundant; confirmed
  via byte-identical build output (`sha256sum` on the generated CSS chunk)
  with and without the file before deleting it. The app uses `tw-animate-css`
  (devDependency, `@import "tw-animate-css"` in `globals.css`) instead.
- The app has no database and no server-side auth. Do not add either without
  an explicit product decision — persistence is local (`localStorage`,
  IndexedDB via `study-store.ts`) by design.

## Coding conventions

- TypeScript `strict` is on; `noImplicitAny` is currently off (legacy setting,
  not a license to add untyped code — add explicit types on new code anyway).
- Resolve TypeScript errors with the narrowest fix that matches the actual
  problem. Classify every fix before writing it:
  - **Type-only correction** (annotation/narrowing changes compile-time types
    only, zero emitted-JS difference) — lowest risk, always preferred when
    applicable.
  - **Validation improvement** (adds a runtime check that was previously
    assumed) — changes behavior only for previously-invalid inputs; needs a
    test.
  - **Runtime bug fix** (changes behavior for previously-valid inputs) — needs
    a test that captures the old (wrong) and new (correct) behavior, and
    product sign-off for user-visible changes.
  - **Refactor** (restructures code without intending any behavior change) —
    verify with a before/after diff of compiled output or an equivalent test
    run, not just "it compiles now".
  Never pick a fix that silently falls into a more invasive category than
  necessary just because it's faster to write.
- Do not add `// eslint-disable` or broaden `eslint.config.mjs` to make a
  warning disappear. Fix the underlying issue, or leave the pre-existing
  warning in place and mention it in the PR/commit description.

## Reusable components and interfaces

- Localized panels/dialogs use the shared `dialog`/`popover` primitives from
  `src/components/ui/`; reuse them for new panels instead of hand-rolling
  position/overlay logic.
- Native-bridge style integrations (Tauri, Android Auto) follow the
  `nativeCommand` / `subscribeNative*` pattern in `src/lib/native-*.ts`
  (listener registration + typed postMessage envelope). Follow this pattern
  for any new native integration rather than inventing a new messaging shape.
- Adding a new translation only requires a new JSON file under `public/data`
  and a catalogue entry in `src/lib/quran.ts` / `src/lib/translations.ts` — no
  `page.tsx` changes should be required. If you find yourself touching
  `page.tsx` to add a translation, something is architecturally wrong; stop
  and reconsider.

## Quranic data integrity

- Never edit Quran text, verse/word ordering, or translation content in
  `public/data/**` as part of an architectural or UI change. Content changes
  are a different, separate kind of change requiring their own review.
- `src/lib/mushaf-page-regression.test.ts` is a whole-corpus regression check
  (604 pages × 6236 verses). If a refactor touches rendering/data loading, this
  test passing is a necessary (not sufficient) signal of data integrity.
- `src/lib/quran-display.ts` (`quranDisplayText`) is a presentation-only
  adapter (hides a small, explicitly audited set of codepoints for the bundled
  font). Do not broaden what it strips without re-reading
  `docs/reader-rendering.md` and re-auditing against the shipped font's cmap.

## Required testing

- Unit tests: `bun test src/lib` (uses `bun:test`, not Jest/Vitest). Any
  non-trivial pure function in `src/lib` should have a co-located
  `*.test.ts`.
- Type check: `bunx tsc --noEmit`.
- Lint: `bun run lint`.
- Browser regression: `bunx playwright test --project=chromium-phone
  --project=chromium-desktop --project=android-bridge-phone` (requires
  `bunx playwright install chromium`; a local standalone server must be
  running — see `scripts/verify-release.mjs` for the exact sequence CI/the
  pre-push hook use).
- Before changing fragile orchestration code (URL/history sync, IndexedDB
  study persistence, native bridge messages), add a characterization test
  that captures *current* behavior first, then refactor, then confirm the
  characterization test still passes unless the behavior change is
  intentional and approved.
- Never report a test as passing without actually running it. Never weaken or
  delete a test to make a broken implementation look correct — fix the
  implementation, or revert the change.

## Safe development procedure

1. Record a baseline: `bun test src/lib`, `bunx tsc --noEmit`, `bun run lint`,
   `bun run build` — note pre-existing failures before changing anything.
2. Make the smallest change that addresses the actual problem; keep unrelated
   refactors out of the same change.
3. Re-run the baseline commands; the only differences from baseline should be
   ones you intended and can explain.
4. For changes touching reading state, navigation, search, selection, audio,
   settings persistence, study workspace, offline/service worker, or native
   bridges, re-read the relevant section of this file and the matching doc
   under `docs/` before editing.
5. Commit with a message that states what changed and why, not just what file
   moved.

## Platform-specific constraints

- **Offline / Service Worker**: `public/sw.js` + `scripts/build-offline-manifest.mjs`
  are a critical contract — the manifest is generated, never hand-edited.
  `src/lib/mushaf-offline-refresh.test.ts` simulates the worker via `node:vm`;
  treat it as a required regression gate for any change to caching, the
  manifest shape, or API routes the worker depends on. See `docs/offline-data.md`.
- **Native bridge (Android WebView / Android Auto)**: the `window.QuranNativeAudio`
  message-passing protocol (`src/lib/native-recitation.ts`) is covered by
  `src/lib/native-recitation.test.ts` on the JS side only. The Java
  implementation under `android-auto/` has no automated test coverage in this
  repo's standard dev environment — do not change the JS-side message shape
  without manually checking (or asking a maintainer to check) the
  corresponding Java/Kotlin handler. See `docs/android-auto.md`.
- **Tauri desktop**: `src-tauri/`, `NEXT_PUBLIC_DESKTOP` env flag gates
  desktop-only behavior across several files (e.g. `/study/taha.html` vs
  `/study/taha`). There is no automated test coverage for the desktop shell in
  this environment; treat changes here as unvalidated until manually checked.
- **LocalStorage keys**: reading state is persisted under the `mushaf.*`
  namespace (`mushaf.page`, `mushaf.mode`, `mushaf.surah`, `mushaf.showTrans`,
  `mushaf.theme`, `mushaf.tr`, `mushaf.scale`, `mushaf.marks`,
  `mushaf.pinned-surahs`, `mushaf.recent-surahs`, `mushaf.safavi-default.v1`,
  `mushaf.desktop-navigation-width`, `mushaf.desktop-analysis-width`) plus a
  few feature-specific keys elsewhere (e.g. `mubarak.copy-format.v1`). Never
  rename or repurpose an existing key — that silently resets real users'
  settings. Add a new key for new data instead.

## Known technical debt (tracked, not yet fixed)

- `src/app/page.tsx` is down to ~648 lines and ~24 `useState` of genuine
  orchestration state (selection, data loading, recitation session, drawers,
  navigation seams) after five extractions, each landed with a
  characterization spec first: URL/history/reading-position into
  `useReadingRoute`, search orchestration into `useSearchNavigation`, range
  comparison into `useComparison`, presentation settings into
  `useReaderPresentation`, and the splash lifecycle into `useStartupSplash`
  (plus `AudioToolbarButton` and the deduplicated `RootPanel` mount). What
  remains is state several features legitimately share through the navigation
  seams; splitting it further would add indirection without reducing the
  screen's knowledge. Any future extraction should follow the same
  test-first pattern — never a big rewrite.
- `react-hooks/exhaustive-deps` and `react-hooks/purity` are disabled
  repo-wide in `eslint.config.mjs`. Other React Compiler-aware hooks rules
  (`refs`, `set-state-in-effect`, `preserve-manual-memoization`) are **not**
  disabled and currently surface 18 real diagnostics across 10 files
  (`page.tsx`, `ContinuousMushaf.tsx`, `QuranSearch.tsx`, `RootPanel.tsx`,
  `SurahPull.tsx`, `AnalysisSections.tsx`, `DictationInput.tsx`,
  `QuickSurahSearch.tsx`, `RangeComparison.tsx`,
  `useRecitationMediaSession.ts`). Composition: 7
  `refs`, 9 `set-state-in-effect`, 2 `preserve-manual-memoization`.
  These are two recurring, intentional
  patterns — "latest ref" (`const r = useRef(x); r.current = x` during
  render, so a callback/effect can read the newest value without
  re-subscribing) and "reset state at the top of an effect that then loads
  async data" or "read an external store / unsupported-API probe only after
  mount" — not accidental bugs. `bun run lint` is left non-zero on
  purpose rather than suppressed: fixing each requires rewriting the
  surrounding effect (e.g. moving the reset into an event handler, or
  switching to a key-based remount) with a characterization test proving no
  behavior change, file by file, not a rule-level `"off"`.
  Files fixed this way so far: `MaqayisMeaning.tsx` and
  `IshtiqaqiMeaning.tsx` scoped their disclosure state to the root it was
  opened for (`expandedFor === root`) instead of resetting it in the loading
  effect — and since `RootMeaning` already keys those components by
  `${book.id}:${root}`, the reset was dead code (their replacement coverage is
  `tests/e2e/root-dictionaries.spec.cjs`); `page.tsx` converted `pullArrival`
  from a render-read ref into state and derived `startupLeaving` instead of
  setting it in an effect (coverage: `tests/e2e/react-ref-defects.spec.cjs`);
  `OccurrencePicker.tsx` moved its scroll-memory reset from render into an
  effect keyed on the group (same spec); and the remaining reset-on-identity
  sites now use React's documented render-time adjust-state pattern instead
  of effects, each pinned by a characterization spec landed first: the
  panel-maximize reset (`tests/e2e/panel-max.spec.cjs`), the search facet
  reset (`tests/e2e/search-facets.spec.cjs`), the release-notes pagination
  reset (`tests/e2e/release-notes.spec.cjs`), the form-tab fallback
  (`tests/e2e/analysis-form-tab.spec.cjs`), the occurrence-filter retune and
  the copy-link feedback reset in QuranSearch (covered by
  `tests/e2e/search-orchestration.spec.cjs` and the new
  `tests/e2e/search-copy-link.spec.cjs`). Note the compiler aborts analysis
  for a whole component on a single `refs` violation, so fixing one can
  unmask further diagnostics in the same file — re-check counts after such
  fixes. What remains was re-triaged: the SSR-safe mount reads
  (`AnalysisSections` localStorage, `DictationInput` SpeechRecognition)
  would need a `useSyncExternalStore`/lazy-init rewrite with real hydration
  risk, and the rest are the two documented patterns above.
- `RangeComparison.tsx` sorts its memoized rows with `.slice().sort(...)` rather
  than in place. The React Compiler still reports two
  `preserve-manual-memoization` diagnostics there (it cannot prove `from`/`to`
  are not mutated later); do not "fix" those by dropping the memoization —
  the in-place mutation really was a bug and the copy is the point.
- `src/lib/study-store.ts` (IndexedDB read/write for the study workspace) has
  direct characterization coverage in `src/lib/study-store.test.ts` (fake
  IndexedDB via `fake-indexeddb`, one fresh module instance per test because
  the module keeps top-level state). The pure logic in `src/lib/study.ts` has
  its own, separate test file.

## Definition of Done

The experimental keyness model is precomputed by `scripts/keyness/run.ts`.
The tracked legacy baseline and experimental results are described in
[the keyness methodology](docs/keyness/method.md). The beta preview loads
the versioned artifact only on opt-in and shares its scores between the
surah index and range comparison. Keep human reference labels in the
experiment scripts and the range connection score independent.

Search and Go is enabled at build time with `NEXT_PUBLIC_SEARCH_AND_GO=1`.
`useReadingRoute` owns its single overlay entry and reading-origin snapshot.
A jump or advanced-search handoff replaces that entry. Typing and focus stay
local to the surface. The versioned storage keys, rollback and test commands
are documented in [the phase-one delivery notes](docs/search-and-go-phase-1.md).

Quick-search scope is owned by `useSearchNavigation` and persisted under the
append-only `mushaf.quick-search-scope` key. Quick matching preferences use
`mushaf.quick-search-matching.v1` and travel in the same search session options
for local and worker searches. Ordinary multiword quick queries use the shared
professional matcher with the selected order and word-gap settings. The
reading-origin snapshot and single-entry result journey belong to `useReadingRoute`; do not add separate
history writes for quick results. The captured visible word/offset restores
flow or mushaf on the return chip and browser Back. Coverage:
`tests/e2e/quick-search-journey.spec.cjs`. Responsive morphology facet sizing
uses the reusable `SearchFilterRow` component (labels/options/counts/selection,
without lemma/form-specific rules), backed by `src/lib/search-facet-layout.ts`,
and is covered by its unit test and
`tests/e2e/search-facet-layout.spec.cjs`; do not restore a fixed chip count.

A change is done when:

- The specific problem it targets is fixed, with no unrelated files touched.
- `bun test src/lib`, `bunx tsc --noEmit`, and `bun run lint` show no new
  failures compared to the baseline recorded before the change (pre-existing
  failures are documented, not silently inherited as "fine").
- `bun run build` succeeds.
- Any fragile behavior that was touched (URL/history, persistence, native
  bridges, offline) has a passing characterization test covering the
  preserved behavior, or the intentional behavior change is explicitly called
  out and approved.
- Quran source data in `public/data/**` is untouched, unless the change is
  explicitly a content change (different review process).
- This file and the relevant `docs/*.md` are updated if the change affects
  the architecture, contracts, or constraints they describe.
