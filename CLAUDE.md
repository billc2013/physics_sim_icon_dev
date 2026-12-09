# CLAUDE.md

Guidance for Claude Code when working in this repository.

> **Note:** This file and `Dev_Tasks.md` are working notes shared between Bill and Claude — they're git-tracked (committed to the repo), not gitignored. Keep them current because Bill relies on them as the running state of the project across Claude sessions.

## What this project is

GIST Physics SVG Asset Manager — a collaborative tool for Bill and Duncan to review, annotate, and iteratively revise SVG icons used in the GIST physics simulation pipeline (LLM → JSON → Planck.js).

The project has migrated from a single Claude.ai artifact ([gist-svg-manager.jsx](gist-svg-manager.jsx), still in the repo as reference) to a working full-stack Vite + React + Vercel + Modal + Supabase app. Phases 1 and 3 are done locally; deploy (Phase 4) and Realtime (Phase 2) are still ahead.

For full project context, architecture diagram, schema details, and rationale, **read [overview_April_7.md](overview_April_7.md)**. That file is the source of truth for "why"; this file is the source of truth for "how to work in the repo." For the *geometry* under the collider tools — reflex vertices, why `quickDecomp` is order- and scale-dependent, and why the ≤8 budget is a warning rather than a gate — read **[Collider_Geometry_Notes.md](Collider_Geometry_Notes.md)**.

## Where this repo lives (since 2026-12-08)

This repo sits beside GIST inside an orchestration folder,
`GIST_Sim_Work/Two_REPOS--gist_and_sim_icon_dev_generator/`, so `../gist` resolves as before
(including the default manifest path in [scripts/collider-lever-probe.js](scripts/collider-lever-probe.js)).
The parent folder's `CLAUDE.md` holds the **cross-repo working contract** (what the generator
guarantees, what GIST guarantees) and the open items ranked for the GIST MVP — read it for
anything that spans both repos; day-to-day work and commits still happen here.

Two things are tied to the folder's absolute path, so re-check them if it ever moves again:

- **`.venv` is path-bound.** Python bakes the absolute path into every script in `.venv/bin`
  and into `activate`, so after a move `.venv/bin/modal` dies with "bad interpreter". Rebuilt
  2026-12-08 from a `pip freeze` of the old one (identical 95 packages). To repeat:
  `.venv/bin/python -m pip freeze > /tmp/freeze.txt` (this still works when the scripts don't),
  move the old `.venv` aside, `python3.14 -m venv .venv`, `.venv/bin/python -m pip install -r /tmp/freeze.txt`.
- **The Vercel link is NOT path-bound** — `.vercel/project.json` stores only project and org IDs.

## Current state (as of last session)

Working end-to-end **on localhost**:

- ✓ Vite + React app, decomposed into components/hooks/lib
- ✓ Supabase auth (login UI, session handling, sign in / sign up / sign out, password reset — "Lost password?" flow added 2026-07-23)
- ✓ Supabase data layer (`useSvgs` reads `svgs_with_details` view + `svg_feedback`, optimistic update mutations for status/notes/color/feedback)
- ✓ Seed script with all 50 original SVGs in the database, attributed to Bill as `created_by`
- ✓ Bill exists in `project_members` as owner; RLS enforced
- ✓ Modal `generate_svg` deployed with both `modal run` entrypoint and `@modal.fastapi_endpoint` HTTP endpoint
- ✓ Vercel `api/generate.ts` proxy validates JWTs and forwards to Modal (locally via `vercel dev`)
- ✓ Vercel `api/batch-generate.ts` proxy for batch generation (category + color variant modes)
- ✓ Four generation flows working end-to-end through the browser:
  - **Flow A** (Header "Generate one"): brand-new SVG → INSERT into `physics_svgs`
  - **Flow B** (DetailModal "Send to Claude"): revise existing SVG → UPDATE, auto-archives via trigger

Not yet done:

- ✗ Realtime subscriptions (Task 5) — `useSvgs` reloads on mutation, no live cross-user sync
- ✓ Modal `keep_alive()` daily cron (Task 8) — `modal_functions/keep_alive.py`, runs every day 06:00 UTC
- ✗ Push to GitHub + Vercel auto-deploy (Task 9) — production URL doesn't exist yet
- ✗ Duncan in `project_members` (Task 4) — happens after he signs up via the deployed app
- ✗ Zip export of approved SVGs (Task 10)

Done (off-task-list):

- ✓ Collider system — schema, programmatic generator, interactive editor, LLM-generated colliders on Flows A/B/C
- ✓ Parent-child parenting — `parent_id` FK, always-inherit physical_properties, color dots on parent cards, manifest uses effective props
- ✓ Trash (soft delete) + rename — `deleted_at`/`deleted_by` columns, active-only partial unique index, TrashPanel restore/purge, DetailModal rename of slug + label (schema migration 11d). See [Trash and rename](#trash-soft-delete-and-rename)
- ◐ Collider Lab (Task 13, **Phases 1–2 shipped, Phase 3 partial**) — dedicated `Collider Lab` tab: grid-backed ground-truth inspector that reveals out-of-bounds colliders, **in-place polygon editing** with a decluttered editor (color-state dots, keyboard delete, click-edge-to-add — 2026-07-02), pull-in-bounds, save, a **single-item zip download** (SVG + manifest entry) for quick gist sim tests, **two auto-fit outline-trace tools** (single-path + raster silhouette), and **exact Planck verdicts** (Task 15 — since 2026-07-17 `planckReadiness` runs pinned `poly-decomp@0.3.0` verdict-only, reporting real per-part vertex counts against the true cap of 12; forced by the runner/bird specimens). **Collider editing is now Lab-only** — DetailModal's collider section was removed 2026-07-02 (read-only overlay + "Edit in Collider Lab" link). Remaining Phase-2 sub-items (numeric vertex table, "⚠ N out-of-bounds" filter) + pill editor are ahead. See [Collider Lab](#collider-lab) and [DetailModal read-only collider](#detailmodal--read-only-collider-editing-moved-to-the-lab)
- ✓ Manifest v2 (Task 14 + the Task 12 `convex → polygon` rename, 2026-07-16) — entries carry `view_box: [x,y,w,h]` and emit collider type `"polygon"` at the export boundary; gist's loader half landed same day, dynamics_cart round-trip verified. See [Download approved](#download-approved-zip-export)
- ◐ Over-cap triage (Task 16, **2026-07-18 → 2026-08-06**) — **part 2 shipped, part 1 shipped except the compound/pill call**:
  - ✓ **`fix` status** (schema migration 11e, live-migrated + checked) — a collider-quality quarantine for SVGs failing the Planck >12 verdict. `fix` items drop out of the approved/export set automatically (export filters `status === "approved"`). Fully synced across schema file / live DB / `constants.js`; not in the LLM contract, so no `modal deploy`. Return path is **manual** (set status back via DetailModal once the Lab verdict is green — a repaired draft returns to draft, not silently to approved).
  - ✓ **Collider Lab bulk triage** — a **"Move all ✖P → Fix"** button (sweeps *every* over-cap collider regardless of stage, with a status breakdown in the confirm) + **status filter buttons** in the Lab.
  - ✓ **OOB as a second fix-worthy issue (2026-07-24)** — colliders spilling past their icon's viewBox now badge `OOB` in the Lab and have their own **"Move all OOB → Fix"** sweep button. Single-source predicate: `colliderOverflow()` in [svgGeometry.js](src/lib/svgGeometry.js), shared by the inspector's warning, the badge, and the sweep.
  - ◐ **Fix options (part 1):** ✓ **◯ Fit circle / ▭ Fit box** primitive tools + drag-handle **resize** (`PrimitiveEditLayer`) — the direct fix for round/rectangular ✖P items; circle/box are now first-class editable. ✓ **Auto-coarsen until Planck-safe + coarseness slider (2026-08-06)** — both trace tools now escalate their RDP epsilon until the exact Planck verdict passes (`coarsenUntilPlanckSafe` in [colliderGenerator.js](src/lib/colliderGenerator.js)), so a fresh trace is born Planck-safe instead of landing in the fix queue; a **Coarseness slider** in the ground-truth view re-simplifies the raw trace ring live for manual override. `bird` pilot re-traced + verified green 2026-08-06 (closed Task 15, incl. Bill confirming gist's dev-build CC2 warn). Part 1's only open thread: whether compound/pill authoring is still needed.
  - See [Collider Lab](#collider-lab) and [Dev_Tasks.md](Dev_Tasks.md) Task 16.
- ◐ Cross-repo collider parity (Task 17, **2026-12-07 → 12-08**) — the SG packet from gist:
  - ✓ **SG1** (the Planck verdict decomposes the y-flipped ring gist actually builds) and **SG2** (collinear vertices stripped at every write) shipped 2026-12-07, confirmed by gist's own instrument 2026-12-08, and **in production** by a VM browser drive of the live GIST site the same day (`box`/`spike_prime_car` collide and rest at every size tried; 263/263 sprites mirror part-for-part; Dev_Tasks Task 17). SG6 (approved-only export) checked and closed.
  - ✓ **SG5 closed 2026-12-08** — gist now cuts any decomposed part over 12 vertices itself, after scaling. The 12-vertex gate and the `fix` quarantine here are **authoring hygiene**, no longer the thing standing between a sprite and a wrong collider.
  - ✓ **SG3 — `mirrorable: false` manifest field: built and exported 2026-12-09** (export `2026-12-09T16:56:53Z`, 18 sprites flagged: `alarm_clock`, `large_analog_clock_face`, `milk_carton`, `billiard_ball_1`–`15`; `arrow` and `cue_ball` deliberately not). The GIST-side reader is GIST's follow-up. Stored inside `physical_properties` (no migration; variants inherit), set by a "Never mirror" checkbox in DetailModal, exported as a top-level boolean on every entry in **manifest_version 3**. That export also drops `exported_by` from GIST's copy. See Dev_Tasks Task 17 → SG3. SG4 (footprint check) is open and unscheduled.
- ⏸ Collider Lab toolkit (Task 18 — rotate ring, Visvalingam ladder, compound authoring, ≤8 warn) — **PARKED by Bill 2026-12-08 until after the GIST MVP. Don't start any part of it unprompted.** The measurement behind it is committed: [scripts/collider-lever-probe.js](scripts/collider-lever-probe.js) and [Collider_Geometry_Notes.md](Collider_Geometry_Notes.md).

See [Dev_Tasks.md](Dev_Tasks.md) for the prioritized backlog and what each remaining task involves.

## Working with Bill

- Bill is an educator with a physics/ME background. Comfortable with code as a tool, not a professional dev.
- Mac on Apple Silicon.
- Prefers concise, decision-oriented responses. Explain tradeoffs in plain language, not jargon.
- When introducing new tooling or commands, briefly say *why* it exists, not just how to run it.
- Default to small, reviewable changes. One concern per commit / PR.
- Bill runs commands himself in his own terminal — prefer to *coach* through terminal steps rather than running them via Bash unless verification is needed.
- For multi-step tasks (especially involving secrets, deploys, or external dashboards), present the steps as a numbered walkthrough Bill follows, then let him report back with results or errors.
- Use the `AskUserQuestion` tool to gather decisions when there are real choices to make (see prior session pattern in this repo).

## Tech stack

| Layer       | Tech                          | Notes |
|-------------|-------------------------------|-------|
| Frontend    | Vite + React 19 (.jsx)        | SPA, no SSR |
| Styling     | Inline styles                 | No Tailwind, no CSS modules. Migration is a possible future task — do not switch unprompted |
| Hosting     | Vercel                        | Project linked locally as `bill-churchs-projects/physics-sim-icon-dev`. Auto-deploy from GitHub `main` is Task 9 |
| API proxy   | Vercel serverless (`api/`)    | TypeScript, Node runtime, thin auth proxy only |
| Compute     | Modal.com (Python)            | Holds all secrets, calls Claude, writes to Supabase. Workspace: `billc2013` |
| LLM         | Anthropic Claude API          | `claude-sonnet-4-6` (Standard) / `claude-opus-5` (Advanced, adaptive thinking @ high effort) — see Model tiers |
| Database    | Supabase Postgres (free tier) | Project ref `ohsehevfhfnbrfpnhyxv` (separate org from Bill's Pro account) |
| Auth        | Supabase Auth (email/password)| JWT-based. Bill uses a Supabase publishable key (`sb_publishable_...`) format, not a classic JWT anon key — works fine |
| Realtime    | Supabase Realtime             | Tables enabled in schema, no client subscriptions yet |

## Architectural ground rules

Do not violate these without explicit discussion:

1. **The browser never sees the Anthropic API key.** All Claude calls go through Vercel → Modal. Vercel validates the user's Supabase JWT, then forwards to Modal.
2. **Vercel functions are thin proxies.** No business logic, no Claude calls, no Supabase writes from Vercel. They exist to validate auth and forward.
3. **The Vercel proxy injects `requested_by` from the validated JWT** — never trust whatever value the client sends for that field.
4. **All secrets live in Modal** (`modal.Secret`) — the Anthropic key and the Supabase **service role** key. Vercel only has the Supabase URL and publishable/anon key.
5. **RLS is enforced.** The browser uses the publishable key and gets RLS-restricted access. Modal uses the service role key and bypasses RLS for system-level writes (generation logs, version archival, seed).
6. **Schema source of truth is [gist-supabase-schema.sql](gist-supabase-schema.sql)** (git-tracked). Schema changes are made by editing that file *and* running the migration in the Supabase SQL editor. Do not let the file drift from the live DB.
7. **Realtime, not polling.** Use Supabase Realtime channels for cross-user sync once Task 5 lands.
8. **Versioning is automatic.** The `archive_svg_version()` trigger snapshots old rows to `svg_versions` on UPDATE. Don't reimplement version tracking client-side.
9. **The seed script and Modal both need a real `auth.users.id` for `created_by` / `requested_by`.** There's no NULL fallback; bootstrap by signing up first, then seeding.

## Actual file structure

```
.
├── api/
│   └── generate.ts               Vercel proxy: JWT validation + Modal forward
├── modal_functions/
│   ├── generate_svg.py           Modal function with both `modal run` entry
│   │                              and `@modal.fastapi_endpoint` HTTP endpoint
│   ├── keep_alive.py             Daily cron: pings heartbeat table to prevent
│   │                              Supabase free-tier pause. Separate Modal app.
│   └── requirements.txt          Stale leftover from another Bill project — Modal
│                                  reads deps from image.pip_install(), not this file
├── scripts/
│   ├── seed.js                   One-shot Node script: inserts 50 SVGs with
│   │                              service role key passed inline at run time
│   ├── clean-collinear.js        One-shot SG2 sweep: strips exactly-collinear
│                                  vertices from stored colliders. Dry-run by
│                                  default; --apply writes. Imports the app's
│                                  own normalizeCollider so there's one filter.
│   └── collider-lever-probe.js   READ-ONLY measurement harness for the collider
│                                  levers (Task 18). The ONE place in this repo that
│                                  models gist's per-axis SCALE — for measurement
│                                  only, never a stored verdict. Sweeps (w,h) for
│                                  worst-case max-verts-per-part. Modes:
│                                  feasibility / rotation / oracle. Reads gist's
│                                  served manifest, or --from-db for the live library.
├── src/
│   ├── main.jsx
│   ├── App.jsx                   Auth gate + SignedInApp orchestration; holds
│   │                              two useGeneration instances (Flow A and Flow B)
│   ├── index.css                 Theme variables matching the artifact's
│   │                              Claude.ai-style CSS variable references
│   ├── components/
│   │   ├── ColliderEditor.jsx    ORPHANED (2026-07-02) — legacy DetailModal polygon
│   │   │                          editor; no importers. See Known minor issues.
│   │   ├── ColliderPreview.jsx   Static collider overlay (blue dashed shape); optional
│   │   │                          viewBoxMinX/MinY for an expanded coord space
│   │   ├── ColliderLab.jsx       Collider Lab tab: facet grouping + triage list (Task 13)
│   │   ├── ColliderGroundTruth.jsx  Grid-backed inspector + in-place polygon editor
│   │   │                          (color-state dots, keyboard delete, click-edge-to-add)
│   │   ├── ColorPaletteTag.jsx
│   │   ├── DetailModal.jsx       Inline "revision preview" panel for Flow B, READ-ONLY
│   │   │                          collider overlay + "Edit in Collider Lab" link, inheritance
│   │   ├── FeedbackHistory.jsx
│   │   ├── FilterBar.jsx
│   │   ├── GenerateNewModal.jsx  Flow A overlay with collision detection
│   │   ├── GeneratePanel.jsx     STUB — leftover from Task 2, not used. Remove or repurpose.
│   │   ├── Header.jsx
│   │   ├── LoginPage.jsx         Sign in / sign up / forgot-password modes
│   │   ├── ResetPasswordPage.jsx Set-new-password screen shown after a
│   │   │                          password-recovery email link
│   │   ├── SvgCard.jsx           Color dots on parent cards, ↑parent on variant cards
│   │   ├── SvgGrid.jsx
│   │   ├── SystemPrompt.jsx
│   │   └── Toast.jsx
│   ├── hooks/
│   │   ├── useAuth.js            Session, signIn/signUp/signOut, onAuthStateChange
│   │   ├── useGeneration.js      State machine for /api/generate calls
│   │   └── useSvgs.js            Loads view + feedback, exposes mutations,
│   │                              transforms schema rows into artifact item shape
│   └── lib/
│       ├── colliderGenerator.js  Programmatic SVG → collider (convex hull, no deps)
│       ├── colliderSchema.js     Collider types, validation, editing helpers
│       ├── constants.js          STATUSES, STATUS_CONFIG, COLOR_RAMPS,
│       │                          buildSystemPrompt() — keep in sync with Python
│       ├── seedData.js           SVG_DATA constant + createInitialItems()
│       └── supabase.js           Singleton client from import.meta.env
├── .env.local                    GITIGNORED. Holds VITE_SUPABASE_URL,
│                                  VITE_SUPABASE_ANON_KEY, MODAL_ENDPOINT_URL
├── .env.local.example            Template, also gitignored (Bill's call)
├── CLAUDE.md                     This file. Git-tracked.
├── Dev_Tasks.md                  Backlog. Git-tracked.
├── eslint.config.js              Two configs: src/ for browser, scripts/ for Node
├── gist-supabase-schema.sql      Full schema. Git-tracked.
├── Collider_Geometry_Notes.md    The geometry underneath the Lab's tools: why
│                                 engines need convex shapes, reflex-vertex bounds,
│                                 why decomposition is a CHOICE, and why ≤8 can't
│                                 be a guarantee. Measured from this library.
├── gist-svg-manager.jsx          Original artifact. Kept as reference; not in build.
├── overview_April_7.md           Project overview, architecture, rationale
├── package.json
└── vite.config.js
```

## Schema ↔ item shape mapping

`useSvgs` transforms Postgres rows into the artifact's item shape so the components don't need to know the schema. **This mapping is load-bearing — components rely on it.**

| Component / artifact field     | Schema source                              | Notes |
|--------------------------------|--------------------------------------------|-------|
| `item.id` (string)             | `physics_svgs.name`                        | Used as React keys, item lookup, and as `object_name` for generation |
| `item.label` (string)          | `physics_svgs.display_name`                | Human-readable, capitalized in UI |
| `item.svg` (string)            | `physics_svgs.svg_content`                 | Inline SVG markup |
| `item.status` (enum)           | `physics_svgs.status`                      | draft / revised / approved / fix / idea_only |
| `item.notes` (string)          | `physics_svgs.notes`                       | Used by idea_only items |
| `item.colorTag` (string)       | joined `color_palettes.name`               | e.g. "blue"; null if no palette set |
| `item.feedback` (array)        | `svg_feedback` rows for this svg_id        | `[{text, date}]` shape |
| `item.version` (int)           | `physics_svgs.version`                     | Bumped by the archive trigger on content/status change |
| `item.updatedAt`               | `physics_svgs.updated_at`                  | Auto-bumped by `moddatetime` on every UPDATE. Compared against `lastExportedAt` for the stale check. |
| `item.lastExportedAt`          | `physics_svgs.last_exported_at`            | ISO timestamp or null — set by the Download approved flow via the `mark_svgs_exported` RPC |
| `item.lastExportedVersion`     | `physics_svgs.last_exported_version`       | `version` value at time of last export. Displayed in the "Exported as v3" line; NOT used for the stale check. |
| `item.lastExportedByName`      | joined `project_members.display_name` via `last_exported_by` | Who last exported this item |
| `item.physicalProperties`      | `physics_svgs.physical_properties` (jsonb) | Own physical props (null for children). V1 shape: `{collider, mass_kg, length_m, width_m, notes}`, plus `mirrorable` (boolean, SG3, 2026-12-09; absent = true). Writes always MERGE, so a key set here survives collider saves, rescales and Claude revisions |
| `item.deletedAt` (string\|null) | `physics_svgs.deleted_at`                 | ISO timestamp if trashed, else null. Trashed items live in `trashedItems`, NOT `items`. |
| `item.deletedByName` (string\|null) | joined `project_members.display_name` via `deleted_by` | Who trashed it |
| `item.parentId` (string\|null) | joined `physics_svgs.name` via `parent_id`  | Parent's item.id (name), null if root/standalone |
| `item._parentUuid` (string\|null) | `physics_svgs.parent_id`                | **Private**. Parent's UUID for write paths |
| `item._uuid` (string)          | `physics_svgs.id`                          | **Private**. Only used for write paths and as `svg_id` in revisions. |
| `item.variants` (array)        | Computed client-side by `addVariantInfo()`  | `[{id, colorTag}]` — children of this item. Empty if not a parent. |
| `item.effectivePhysicalProperties` | Computed client-side by `addVariantInfo()` | Parent's `physicalProperties` if child, own if root. **Always use this for reads.** |

When writing back: `useSvgs` looks up `_uuid` via `findUuid(id)`, translates `colorTag` (string) → `color_id` (UUID) via a cached `paletteIdByNameRef`, and always sets `updated_by = user.id` so the version-archive trigger attributes the OLD row correctly.

**Parenting rule:** `physical_properties` writes (collider, mass, etc.) always target the parent item for children. The `updatePhysicalProperties` mutation propagates changes optimistically to all children's `effectivePhysicalProperties`.

## Generation pipeline (four flows)

Single-object flows hit: browser → `/api/generate` (Vercel) → Modal `generate_svg_http` → `generate_svg.local(...)` → Claude → Supabase audit log → JSON back.

Batch flows hit: browser → `/api/batch-generate` (Vercel) → Modal `batch_generate_svg_http` → `batch_generate_svg.local(...)` → Claude (single call returning JSON array) → audit log → JSON back.

### Flow A — Generate one

- Triggered by Header **"Generate one"** button
- Opens `<GenerateNewModal>` overlay
- Collision detection on input change against `existingNames` Set passed in from App
- On Accept: `useSvgs.insertSvg({ name, displayName, svgContent, physicalProperties })` → INSERT into `physics_svgs` with collider from the LLM response baked into `physical_properties`, then `refresh()`

### Flow B — Revise existing (queued)

- Triggered by DetailModal **"Send to Claude"** button
- **Fire-and-forget**: adds a job to the generation queue and toasts "Revision queued". The user can close the DetailModal and work on other items immediately.
- Includes the item's existing `feedback` AND any unsaved text in the feedback textarea
- Sends `svg_id`, `current_svg`, `color_palette` derived from `colorTag`
- When the job completes, a toast notifies the user. They open the **QueuePanel** (Header badge) to preview and Accept/Discard the revision.
- On Accept: `useSvgs.updateSvgContent(id, newSvg)` → UPDATE `physics_svgs` (trigger archives prior version, bumps version int). Also saves the LLM-generated collider to the **parent** item (or self if no parent) via `updatePhysicalProperties`.
- While on the item, a blue inline bar shows queue status: `Queue: 1 generating — open Queue to review`

### Flow C — Batch generate by category (queued)

- Triggered by Header **"Batch generate"** button
- Opens `<BatchGenerateModal>` — **setup only** (category dropdown from `shared/system_prompt.json` categories array, free-text "Other" option, model tier toggle). On Generate, adds a job to the queue and closes.
- Fixed at 10 items per batch
- One Claude call returns `[{name, svg, collider}]` JSON array
- Results reviewed in **QueuePanel**: cherry-pick grid with checkboxes. Items whose name already exists get auto-deselected with a red "(exists)" badge.
- On Accept: loops through selected items, calling `useSvgs.insertSvg` for each
- Batch endpoint: `batch_generate_svg` in [generate_svg.py](modal_functions/generate_svg.py) with mode `"category"`, proxied through [api/batch-generate.ts](api/batch-generate.ts). **Requires `MODAL_BATCH_ENDPOINT_URL` env var** in the Vercel project (separate from `MODAL_ENDPOINT_URL`). URL printed by `modal deploy`.

### Flow D — Color variants (queued)

- Triggered by DetailModal **"Generate in N colors"** button
- **Fire-and-forget**: multi-select color swatches below the existing single-select `ColorPaletteTag`; defaults to the item's current color tag. On click, adds a job to the queue.
- One Claude call returns `[{color, svg}]` JSON array using the same batch endpoint with mode `"color_variants"`
- Results reviewed in **QueuePanel**: cherry-pick grid. Each variant is named `{color}_{objectName}` (e.g., `blue_bowling_ball`) and inserted as a **new separate item** with `colorTag` set — they are NOT replacements of the original item.
- On Accept: loops through selected variants, calling `useSvgs.insertSvg` with `{ name, displayName, svgContent, colorTag }` for each

### Generation queue

[useGenerationQueue.js](src/hooks/useGenerationQueue.js) is a global sequential job queue. Flows B, C, and D all fire-and-forget into it; Flow A stays blocking because the user needs to type the item name.

- **Sequential processing**: one job runs at a time. When a job finishes, the next queued job starts automatically. At Sonnet prices this means a 3-job queue takes ~30-45 seconds total.
- **Job lifecycle**: `queued → generating → ready | error`. Ready jobs wait for the user to review in QueuePanel. Error jobs show the error with a Retry button.
- **Toast notifications**: "X ready — open Queue to review" on completion, "X failed" on error. Fires while the user is working on other items.
- **Header badge**: `Queue (1 running, 2 queued)` in blue, switches to green `(1 ready)` when results are available. Only shown when the queue has activity.
- **DetailModal inline status**: when the currently-open item has jobs in the queue, a blue info bar shows the count without blocking the modal.
- **State is ephemeral**: jobs live in React state only. Refreshing the browser clears the queue. The actual Claude call still happened (audit row exists in `generation_sessions`), but the result preview is lost. Acceptable for now.
- **QueuePanel**: [QueuePanel.jsx](src/components/QueuePanel.jsx) is a modal opened from the Header badge. Shows all jobs as expandable cards with status badges. Each job type has its own review UI: revise (SVG preview + Accept), batch (cherry-pick grid + Accept N), colors (cherry-pick grid with `{color}_{object}` naming + Accept N).

App.jsx holds **one `useGeneration`** instance (Flow A, blocking) and **one `useGenerationQueue`** instance (Flows B, C, D, fire-and-forget).

### Batch endpoint details

The `batch_generate_svg` Modal function and its HTTP wrapper live in [generate_svg.py](modal_functions/generate_svg.py). It:
- Shares the same `MODEL_TIERS`, system-prompt builder, and Supabase/Anthropic client setup as the single-object function
- Uses `max_tokens=32768` and `timeout=300` (vs 4096/120 for single)
- Claude returns a JSON array; `extract_json_from_response` tries direct parse, code-fence stripping, and bracket-extraction fallback
- Writes one `generation_sessions` audit row per batch call (the `response_svg` column stores the raw JSON response text for auditability)
- The proxy [api/batch-generate.ts](api/batch-generate.ts) validates mode (`category` | `color_variants`), model tier, and per-mode required fields, then forwards to `MODAL_BATCH_ENDPOINT_URL`

### System prompt categories

The `categories` array in [shared/system_prompt.json](shared/system_prompt.json) is the single source of truth for:
- The system prompt's `- Categories: ...` line (rendered by both JS and Python)
- The category dropdown in `BatchGenerateModal` (imported as `CATEGORIES` from [constants.js](src/lib/constants.js))

Adding a category to the JSON automatically updates both. Editing requires `modal deploy` for the Python side, same as any system prompt change.

### Download approved (zip export)

Header **"Download approved"** opens [DownloadApprovedModal.jsx](src/components/DownloadApprovedModal.jsx), which presents a scope radio + manifest checkbox and calls `handleConfirmDownload` in App.jsx on confirm.

- **Two scopes:** `new_or_updated` (default) and `all_approved`. Counts shown inline so you know what you're committing to. The scope filter uses `needsExport(item)` from [useSvgs.js](src/hooks/useSvgs.js) (`lastExportedAt == null || isStale(item)`).
- **Manifest (default on):** `manifest.json` emitted into the zip with shape `{ manifest_version: 3, exported_at, export_mode, items: [{ name, display_name, status, version, color_tag, parent, view_box, mirrorable, physical_properties }] }`. The downstream physics-sim pipeline reads this to pick up metadata (mass, length, width) that's not encoded in the SVG itself. Bump `manifest_version` when the shape changes. **Each item entry is built by the shared `buildManifestEntry(item)` helper in [App.jsx](src/App.jsx)** — reused by both this zip export and the Collider Lab single-item download so the manifest shape (a gist-read contract) can't drift between the two. `physical_properties` uses `effectivePhysicalProperties` (inherited from parent for children); `parent` is the parent's name or null. **Manifest v3 (SG3, 2026-12-09):** every entry carries a top-level boolean `mirrorable` — `false` only for sprites that must never mirror (numerals, text), which gist treats as a hard override that beats an authored `facing`. It is stored inside `physical_properties` (so colour variants inherit it with the collider) and lifted out at export by `buildManifestEntry`; if nothing else is left in `physical_properties`, that exports as `null`, as before. Emitted on every entry, not only when false, so a missing field means a pre-v3 manifest. gist does not read `manifest_version` (it appears only in comments there); the bump marks the contract change. **No `exported_by` (removed 2026-12-09):** GIST serves this file publicly at `/renderables/manifest.json`, so it must carry nothing personal; who exported each item lives in the DB (`last_exported_by`). The Data Transforms `<name>_pipeline.json` dropped the same field at the same time. Removing a field no consumer read did not bump `manifest_version`. Copies exported before the fix remain in GIST's public git history (12 commits as of 2026-12-09); rewriting that history is Bill's call and has not been done.
- **Manifest v2 (2026-07-16, Task 14 export half + Task 12 rename):** each entry carries `view_box: [x, y, w, h]` — the collider's authoring coordinate space, parsed from the item's own SVG via `parseViewBox` (`null` if unparseable → gist falls back to fetch-and-infer for that sprite). Lets gist skip its per-sprite viewBox fetch pass at sim mount (a mount-latency win on slow networks, not a correctness fix — gist's Option A already maps correctly). Additionally, the stored collider type `"convex"` is emitted as `"polygon"` (incl. inside `compound` parts) per the joint rename — **boundary-only**: DB rows, validation, the LLM contract, and all internal code still say `"convex"`; only `toManifestCollider()` in [App.jsx](src/App.jsx) translates at export.
- **Zip filename:** `physics-sim-svgs-YYYY-MM-DD.zip`. Re-exporting the same day means your browser auto-renames `(1)`, `(2)`, etc.
- **JSZip** does the zipping in-browser. No server-side zip function. ~50 × 1 KB files takes milliseconds.
- **DB stamping via RPC:** after a successful zip, `useSvgs.markExported(uuids)` calls the `mark_svgs_exported` Postgres RPC (schema migration 11b). Server-side because `updated_at` and `last_exported_at` need to end up set to the SAME transaction-local `now()` — a client-supplied ISO string diverges from moddatetime's server timestamp by the network round trip, and that's enough to make the stale check fire on items you just exported. The RPC runs SECURITY DEFINER with an `auth.uid()` project-membership gate so it's safe from client tampering.
- **Failure mode:** if the zip download succeeds but `markExported` fails (e.g. RLS/network), we show a toast explaining the mismatch but we don't try to "undo" the download. The next export will re-include the un-stamped items — harmless, just slightly inefficient.
- **Stale predicate — single source of truth.** `isStale(item)` from [useSvgs.js](src/hooks/useSvgs.js) is `lastExportedAt != null && updatedAt > lastExportedAt`. Used by **SvgCard** (amber dot bottom-right), **DetailModal** (the "(changes since)" suffix on the exported-as line), and transitively by **DownloadApprovedModal** via `needsExport`. All three MUST use this helper so they always agree — diverging predicates confuse users about which items will be in the next export.
- **Why `updatedAt > lastExportedAt`, not `version > lastExportedVersion`?** The archive-version trigger only bumps `version` on content/status changes. A color-tag change or a physical_properties change bumps `updated_at` (via moddatetime) but NOT `version`, and those changes matter because `color_tag` and `physical_properties` are both in the manifest. The updatedAt predicate catches them; the version predicate doesn't. Slight side effect: notes-only changes also mark stale even though notes aren't in the manifest. Harmless false positive — a re-export just re-ships identical files.
- **Optimistic-update contract:** mutations that touch `physics_svgs` (`updateStatus`, `updateNotes`, `updateColor`, `updateSvgContent`, and the status-promotion branch of `addFeedback`) all chain `.select("version, updated_at").single()` and return those values from `dbWrite` so `optimisticUpdate` can patch them back into local state. Without this, the client's local `updatedAt` drifts from the DB after any mutation and the stale check silently misses changes until the next refresh.
- **Exported-as line in DetailModal:** single 11px line below the SVG image, shown only when `lastExportedAt != null`, reading `Exported as v3 · 2026-04-09 · Bill` with an amber `(changes since)` suffix driven by `isStale(item)`. Hidden for idea_only items.
- **FilterBar "Downloaded" toggle:** independent boolean that intersects with the status filter set. When on, only items with `lastExportedAt != null` are visible. Counts show `Downloaded (N)` regardless of the status filter so it always reflects the global project state.

### Model tiers

All four flows let the user pick between two Claude models before firing a generation. The selector is a shared `<ModelTierToggle>` pill switch rendered in [GenerateNewModal.jsx](src/components/GenerateNewModal.jsx), [DetailModal.jsx](src/components/DetailModal.jsx), and [BatchGenerateModal.jsx](src/components/BatchGenerateModal.jsx).

| Tier       | Model ID              | Price (in/out per MTok) | When to use |
|------------|-----------------------|-------------------------|-------------|
| Standard   | `claude-sonnet-4-6`   | $3 / $15                | Default for all generations. Runs thinking-off (the `thinking` param is omitted, which on Sonnet 4.6 means no thinking) |
| Advanced   | `claude-opus-5`       | $5 / $25                | Escalate when Standard can't nail the SVG. Runs **adaptive thinking at high effort** (2026-08-06): `MODEL_TIERS["advanced"]` carries `thinking`/`effort` keys that [generate_svg.py](modal_functions/generate_svg.py) turns into `thinking={"type": "adaptive"}` + `output_config={"effort": "high"}` on both the single and batch calls. Because `max_tokens` caps thinking + answer together on Opus 5, the thinking tier gets extra headroom (16000 single / 64000 batch vs 4096 / 32768), the single-flow Modal timeout was raised 120→300s, and both calls fail loudly on a `stop_reason: "refusal"` safety decline instead of surfacing an empty SVG. Thinking tokens are billed as output — expect higher `cost_usd` per advanced call than Opus 4.8 produced at the same price sheet |

Behavior:

- The tier toggle **resets to Standard each time DetailModal opens a new item** (`useEffect` on `item.id`), so Advanced is never sticky across objects. Explicit opt-in per-call prevents accidental runaway Opus spend.
- The frontend sends `model_tier: "standard" | "advanced"` in the `/api/generate` POST body. The Vercel proxy validates against that allow-list before forwarding (defense in depth — don't trust an arbitrary string from the client).
- Modal's [generate_svg.py](modal_functions/generate_svg.py) defines `MODEL_TIERS` mapping each tier to `{ model, input_price_per_mtok, output_price_per_mtok }` plus optional per-tier request-behavior keys (`thinking`, `effort` — present on `advanced` only, since 2026-08-06). The function looks up the tier, uses its model id for the Anthropic call, applies the behavior keys as `thinking=` / `output_config=` kwargs, and uses its pricing in the `cost_usd` audit column. **Behavior keys are Python-only by design** — they are not part of the three-way tier contract below, which only shares the tier *names*.
- The **UI intentionally does not label which model produced a given SVG** — Bill's call. The attribution lives in the database: `generation_sessions.model` records the resolved model id per call, so dev review can go through the table to see tier usage.
- Pricing constants in `MODEL_TIERS` are used only for the audit `cost_usd` column, not for real billing. Mild drift vs. Anthropic's actual prices is tolerable; update when they change.

To add/remove/rename a tier, edit both `MODEL_TIERS` in `generate_svg.py` AND the `ALLOWED_MODEL_TIERS` array in `api/generate.ts`, plus the `tiers` array in `ModelTierToggle.jsx`. All three must agree. (If this becomes a recurring chore, move the tier list to a shared JSON file alongside `shared/system_prompt.json`.)

### Collider generation

All generation flows (except Flow D) now ask Claude to return a `collider` object alongside the SVG. The collider schema, rules, and coordinate space are defined in `shared/system_prompt.json` under `colliderRules`.

**Response format change:** Single-object flows (A/B) now expect JSON `{"svg": "...", "collider": {...}}` instead of raw SVG. The Python `extract_svg_and_collider()` function handles this with graceful fallback to raw-SVG-only if Claude doesn't return JSON (e.g., older cached prompts).

**Per-flow behavior:**
- **Flow A** (Generate one): collider baked into `physical_properties` on INSERT (single DB write)
- **Flow B** (Revise existing): collider saved to the **parent** item (or self if root) via `updatePhysicalProperties` after the SVG update
- **Flow C** (Batch by category): collider baked into each item's `physical_properties` on INSERT
- **Flow D** (Color variants): no collider generated — inherits from parent

**Programmatic fallback:** The client-side programmatic generator (`colliderGenerator.js`) extracts vertices from SVG elements, computes a convex hull, and simplifies to ≤12 vertices (`MAX_CONVEX_VERTICES`, the true Planck cap since 2026-07-17) — no LLM call. It **auto-runs on Import** (`handleImportAccept` in [App.jsx](src/App.jsx)) so a disk-imported SVG lands with a starter collider. Useful for SVGs that pre-date the LLM collider feature, or when the LLM's collider needs correction; refine the result in the Collider Lab.

**Collider editing lives ONLY in the Collider Lab.** As of 2026-07-02 the DetailModal collider generate/edit/save section was removed (Task 13 decision). DetailModal now shows a **read-only** collider overlay on the thumbnail + an **"Edit in Collider Lab" link**; all generate/edit/save happens in the Lab's ground-truth view. See [Collider Lab](#collider-lab) and [DetailModal → read-only collider](#detailmodal--read-only-collider-editing-moved-to-the-lab).

> **Direction note (partly shipped):** the *generator* is still **convex-only today**, but the downstream gist repo's concave-collider refactor (Phase 0 SHIPPED there) means this repo gains a **concave outer-boundary outline** path — emit the true concave silhouette labeled `type:"convex"` (gist decomposes it into a `compound` at load via `poly-decomp`; we do NOT add that dependency here). **Already shipped (2026-06-25, Task 12 change-set #2):** the validation layer no longer treats concave as forbidden. `validateConvex` now enforces the 8-vertex cap **only for genuinely-convex polygons** (the shapes Planck consumes directly); a concave outline just has to be a **simple (non-self-intersecting) closed ring** — the per-part ≤8 limit is gist's to enforce *after* decomposition, since this repo can't run `poly-decomp` to compute it. New `isSimplePolygon()` helper does the self-intersection test. The **Collider Lab editor** shows "concave → decomposed downstream (allowed)"; the old **DetailModal `ColliderEditor` "engine will use the convex hull" warning** (Task 12 change-set #3) is **RESOLVED BY REMOVAL** — 2026-07-02 the whole DetailModal collider section (incl. `ColliderEditor`) was removed, so there's no stale warning left to flip. **Shipped 2026-06-29 (Task 12 #1):** ordered outer-boundary extraction, as a **two-tool auto-fit series** in the Collider Lab — `computeConcaveOutline` (single dominant filled path) and `computeSilhouetteOutline` (raster silhouette) — see [Collider Lab](#collider-lab) Phase 3. **SUPERSEDED:** the earlier "chosen approach is vector polygon union (`polygon-clipping`), not bitmap" plan — the raster Moore-neighbor trace won for multi-shape (dependency-free; the old "bitmap rejected" reasoning was about OpenCV's 8 MB WASM, not a ~120-line hand-rolled trace). Note: the vertex cap exists **solely for Planck** — matter.js was removed from gist 2026-05-11, and Rapier re-hulls each part with no limit. **UPDATE 2026-07-17: the "we do NOT add poly-decomp" rule is REVISED** — `poly-decomp@0.3.0` (pinned to gist's exact version) is now a dependency, **verdict-only**: `planckReadiness` runs the same `makeCCW`+`quickDecomp` gist runs at load so concave verdicts are exact (the runner-vs-bird specimens proved outline-level heuristics can't work); decomposed parts are never stored or exported, and gist stays the single source of decomposition for physics. Cap corrected 8 → **12** everywhere (`MAX_CONVEX_VERTICES`). See **Dev_Tasks.md → Task 12 / 15** and [../gist/Notes_on_Concave_Colliders_Refactor.md](../gist/Notes_on_Concave_Colliders_Refactor.md).

### Collider Lab

A dedicated **`Collider Lab`** tab (third tab in [TabStrip.jsx](src/components/TabStrip.jsx), alongside SVG Manager + Data Transforms) that pulls collider review out of the cramped DetailModal into a spatial audit/triage surface. **Task 13 — Phases 1–2 shipped, Phase 3 partially shipped** (audit/triage + polygon editing + single-item download + two auto-fit outline-trace tools + exact Planck verdicts). Remaining: Phase-2 sub-items (numeric vertex table, "⚠ N out-of-bounds" filter) + the pill editor are in [Dev_Tasks.md](Dev_Tasks.md).

- **A view over existing data — no schema change.** Reads `useSvgs` items, writes via the existing `updatePhysicalProperties` (and `updateStatus` for the bulk-move). Gated behind `needsLibrary` in [App.jsx](src/App.jsx) so it loads the library like the SVG tab.
- **Collider-issue triage (Task 16b, 2026-07-18; OOB added 2026-07-24).** A **status filter row** (draft/revised/approved/fix; mirrors FilterBar's solo behavior, idea_only excluded) intersects with the shape grouping. **One sweep button per fix-worthy issue**, both sharing `bulkMoveToFix(set, reason)` in [ColliderLab.jsx](src/components/ColliderLab.jsx) (targets computed from the FULL set so a filtered view can't hide any; `status !== "fix"` excluded so re-running is a no-op; status-breakdown `window.confirm`):
  - **"Move all ✖P → Fix (N)"** — colliders failing the Planck verdict (`planckLevel === "fail"`).
  - **"Move all OOB → Fix (N)"** — colliders extending outside their icon's viewBox. The predicate is the shared **`colliderOverflow(collider, W, H)`** helper in [svgGeometry.js](src/lib/svgGeometry.js) — single source for the ground-truth inspector's overflow warning, the Lab's amber `OOB` card badge, and this sweep (the `isStale()` discipline; don't reimplement inline). **It carries an effective ~0.05-unit tolerance, NOT the "any spill counts, no epsilon" this file claimed until 2026-12-07** — `getColliderBounds` passes through `boundsFromPoints`, which `round1`s the bounds to 1 dp, so a collider whose true extent is 64.04 in a 64-wide viewBox rounds to 64.0 and reads as in-bounds. Measured on the 2026-12-08 export: 16 entries spill by 0.00–0.04 units and are (correctly) invisible to the badge and the sweep. The tolerance is sane — 0.04 of 64 units is 0.06%, far below anything physical — but it is a property of `round1`, not a deliberate epsilon, so don't rely on it staying put if that rounding ever changes. An item can be both ✖P and OOB; whichever sweep runs first takes it.

  `fix` pulls the item out of the approved/export set until repaired. See [Current state → Over-cap triage](#current-state-as-of-last-session).
- **Third sweep: "Clean collinear (N)" — a REPAIR, not a quarantine (2026-12-07).** Strips exactly-collinear vertices across the library via `bulkCleanCollinear` in [ColliderLab.jsx](src/components/ColliderLab.jsx). Deliberately different from the two above in three ways: it **writes geometry, not status** (statuses are left exactly where they were), it is **not filtered by `status`** (a `fix` item is as worth cleaning as an approved one — cleaning is the repair), and it wears **neutral styling** rather than the Fix palette so the distinction is visible. Items where normalization is a no-op are excluded, so re-running it is harmless. Exists because `normalizeCollider` guards new writes but nothing in the UI re-saves an untouched collider (`saveDisabled = !dirty || …`), so the pre-2026-12-07 back-catalogue was unreachable from the GUI — it needed either this or `scripts/clean-collinear.js`.
- **Grouping is an EXTENSIBLE facet.** [ColliderLab.jsx](src/components/ColliderLab.jsx) buckets items via a `facet` object (`{ groups[], bucketOf() }`). Phase 1 ships the **shape facet** (circle / box / polygon=`convex` / compound / none). Bill's planned **physics-perspective facets** slot in as additional facet objects — no rewrite. Children (variants) and `idea_only` concepts are excluded.
- **Polygon group = stored `type:"convex"`** (the accepted-concave misnomer). A **"concave" badge** (detected via `isConvexPolygon`) flags closed concave outlines (cups/wagons) that gist will decompose downstream.
- **Ground-truth inspector** ([ColliderGroundTruth.jsx](src/components/ColliderGroundTruth.jsx)): three aligned layers (icon → coordinate grid → collider overlay) in an **aspect-correct box, so non-square rescaled viewBoxes align with no letterboxing** — this sidesteps the `ColliderEditor` 64×64-hardcode bug. Reuses `ColliderPreview` + `GeometryInfo`, plus a monospace coordinate readout.
- **Reveals out-of-bounds colliders.** When a collider's vertices fall outside 0–W/0–H, the coordinate space **expands with a gutter** (instead of clipping at the edge): extended gridlines + labels, the real viewBox boundary drawn, red markers on off-canvas vertices, an amber warning quantifying the overflow per edge, and `⚠` flags in the readout. This surfaced a real data-quality issue — several seeded colliders (e.g. `dynamics_cart`, `fire_truck`, `flat_asteroid`) have vertices below the viewBox. Fixing them was the motivation for Phase 2 editing.

**Phase 2 — in-place polygon editing (shipped 2026-06-25).** Editing was built **directly into the ground-truth view's expandable coordinate space**, NOT by porting `ColliderEditor` (the original Task 13 plan) — that sidesteps its 64×64-hardcode bug entirely and is the only way to reach a vertex sitting far off-canvas.

- **"Edit collider"** (convex polygons only this phase) drops into a draft: drag vertices (via `getScreenCTM().inverse()`, works in any viewBox), **click an edge to insert** a vertex at the click point, **Delete/Backspace** to remove the hovered/selected one, and **"Pull in-bounds"** to clamp all vertices into 0–W/0–H at once. The edit canvas is a **fixed generous space computed on entry** (viewBox ∪ collider bounds + margin) so the grid doesn't rescale mid-drag and every vertex stays reachable.
- **Editor interaction redesign (2026-07-02) — legible with MANY vertices.** The `runner` sprite (33-vert silhouette) made the old per-vertex index-number + `×` + per-edge `+` scheme unreadable. The `PolygonEditLayer` ([ColliderGroundTruth.jsx](src/components/ColliderGroundTruth.jsx)) now conveys state by **dot color only, no size change**: blue = idle, **white = hovered**, **red = clicked/dragging**, red ring = out-of-bounds. Hit-testing is **geometric** (nearest-vertex / nearest-edge distance), not DOM-based, so the whole edit `<svg>` is pointer-active and the polygon fill never swallows clicks. **Add** = click an edge (cursor turns to the `copy` "+" arrow when hovering an edge that can accept one; suppressed at the convex-8 cap). **Delete** = keyboard, via a window `keydown` listener that targets `hoverIdx ?? dragIdx ?? selectedIdx` and ignores keystrokes while a text field is focused (a "latest-values" ref keeps the listener bound once). Instruction text lives in the edit toolbar below the grid. The **Planck verdict was moved BELOW the grid** (next to the concave/validity notes) so it never shifts the icon/grid when it appears or its text changes mid-edit.
- **Save writes through `updatePhysicalProperties(id, { collider })`** — which **merges** (preserves mass/length/width/notes) and round-trips server `version`/`updatedAt` so the export-stale check stays correct. The Lab only shows parents/standalones, so the save target is always the selected item. App passes the **raw** mutation (not the error-swallowing `wrapMutation`) so the editor's own try/catch reports failures accurately instead of falsely toasting success.
- **Edit state resets by REMOUNTING** — the parent passes `key={selected.id}`, so there's no item-change effect to keep in sync.
- **Validation is convexity-aware** (mirrors `validateConvex`, keep in sync): a genuinely-convex polygon is hard-gated at ≤12 vertices (Planck eats it directly; cap corrected from 8 on 2026-07-17); a **concave outline is gated only on "simple closed ring"** (`isSimplePolygon`) with no outline vertex cap — its decomposed-part sizes are reported exactly by the Planck verdict (see Phase 3). Out-of-bounds **warns but allows save** (Bill's call); the amber overflow warning renders **below the canvas** so toggling it as a vertex crosses the edge never reflows the icon/grid/handles.
- **Single-item zip download** (`↓ Download`, shown when not editing so it grabs the saved state): a `{name}.zip` containing `{name}.svg` + `{name}.manifest.json` (one `buildManifestEntry`). For a quick gist sim test — unzip, drop the SVG in gist's `public/renderables/`, splice the manifest entry. Intentionally does **NOT** call `markExported` (dev-test grab, must not touch stale-export tracking).

**Phase 3 — auto-fit outline tools + Planck-readiness (shipped 2026-06-29).** Collider *generation* is framed as a **series of auto-fit tools you try per shape** (Bill's direction), not one universal extractor. All client-side in [colliderGenerator.js](src/lib/colliderGenerator.js), surfaced as buttons in the ground-truth view that drop the result into the Phase-2 edit draft for review/Save.

- **⬡ Trace path** (`computeConcaveOutline`) — samples ONE dominant filled element's boundary *in order* via native `getTotalLength()`/`getPointAtLength()` (SVG mounted offscreen in the live DOM so the metrics are non-zero; `getCTM()` maps to viewBox units, handling group transforms). Zero dep. Best for **single-path concave shapes** (cup). No-go for multi-shape — it picks only the largest filled element (confirmed on the cactus: traced just the trunk).
- **▦ Trace silhouette** (`computeSilhouetteOutline`) — renders the whole SVG to an offscreen canvas (4× supersample), thresholds alpha, keeps the largest connected blob, **Moore-neighbor boundary-traces** it, then RDP-simplifies. Zero dep, **structure-agnostic** (N shapes + group transforms + rounded corners + stroke-only elements all handled by the renderer). Best for **multi-shape sprites** (cactus/duck). This SUPERSEDED the planned `polygon-clipping` vector union (see the Direction note in [Collider generation](#collider-generation)).
- Both emit `type:"convex"` with the raw ordered ring, **no hull**. Convex blobs (asteroid, balls) are still often better served by **◯ Fit circle / ≤12-hull** semantically, but since auto-coarsen (below) a trace on a convex blob no longer strands an over-cap polygon — it coarsens down to a Planck-safe ≤12-vertex ring.
- **Auto-coarsen until Planck-safe + coarseness slider (Task 16 part 1, shipped 2026-08-06).** Both trace tools end in "RDP an ordered ring", so Planck safety is largely a function of RDP epsilon (fine epsilon → smooth arcs decompose into many-vertex parts). `coarsenUntilPlanckSafe(ring)` in [colliderGenerator.js](src/lib/colliderGenerator.js) escalates epsilon (×1.4/pass, ≤12 passes, bail at ≤4 verts) re-running the **exact** `planckReadiness` verdict each pass until `ok` — it is the default inside BOTH `computeSilhouetteOutline` and `computeConcaveOutline` (`autoCoarsen:false` opts out), which now also return their raw `ring`. In the ground-truth view, while a trace draft is active, a **Coarseness slider** (between the Planck verdict and the edit toolbar) re-runs `ringToCollider(ring, ε)` live — the verdict recomputes as you slide (left = tighter fit, right = fewer verts). **Hand-editing a vertex or Pull-in-bounds detaches the slider** (the draft stops deriving from the ring, so re-sliding can't silently discard hand work); Fit circle/box, Edit collider, and Cancel clear it. The edit canvas is computed from the RAW ring's bounds so no slider position can push a vertex off-canvas. If even the coarsest pass fails (rare), the trace still stages the last attempt with a toast pointing at the slider/manual edit.
- **◯ Fit circle / ▭ Fit box** (`computeColliderForType`, added 2026-07-18 as a Task 16 part-1 fix option) — fit a Planck-safe **primitive** to the content (circle = centroid + max-distance bounding circle of the hull; box = axis-aligned bbox). Synchronous, mount-free (reuses `extractFilledVertices` + `convexHull`). This is the **fix for round/rectangular SVGs stuck as ✖P** — a primitive is always under the vertex cap, so it turns the verdict green. Like the trace tools, the result is **staged as a draft for review** (the overlay + Planck verdict update live) and written on Save via `onSaveCollider`.
- **Primitive resize (`PrimitiveEditLayer`, 2026-07-18).** Circle/box drafts are **interactively resizable**, not just fit-and-Save: a circle gets 4 cardinal radius handles + a center-move handle; a box gets 4 corner + 4 edge handles (opposite edge/corner anchored) + center-move. Same `getScreenCTM().inverse()` coordinate mapping as `PolygonEditLayer`; handles carry the pointer events, the shape outline doesn't. **Circle/box are now first-class `editable`** — the **"Edit collider"** button enters this resize editor on a *stored* circle/box (preserving its geometry), while **Fit circle/box** re-derive from content. Only `compound` stays read-only. The `EditToolbar` branches on `draft.type` (polygon → vertex-drag instructions + Pull-in-bounds; primitive → resize-handle instructions).

- **Planck-readiness verdicts (authoring-time, EXACT since 2026-07-17; measuring the RIGHT RING since 2026-12-07).** `planckReadiness(collider)` in [colliderSchema.js](src/lib/colliderSchema.js) returns `{ level: "ok" | "warn" | "fail", message }`. Concave outlines are **decomposed in place** with the same pinned `poly-decomp` calls gist runs at load (`makeCCW` + `quickDecomp`, mirroring gist's `decomposePolygonShape`), so the verdict reports **real per-part vertex counts**: circle/box/convex≤12 → `ok`; **convex >12 → `fail`** (decomposition can't reduce it); **concave, all parts ≤12 → `ok`** (with part facts, e.g. "39 verts → 10 parts, max 7"); **concave, any part >12 → `fail`** (with the offending parts, e.g. "part 10: 16 verts"); self-intersecting or decomposition-error → `warn`. The rewrite was forced by the **runner/bird specimens** (2026-07-16): both are "concave >8", yet runner decomposes safe and bird harmful — no outline-level threshold separates them. Surfaced as a colored **verdict line** in the ground-truth view (`PlanckVerdict`, recomputed live during edit) and **`⚠P`/`✖P` triage badges** in the Lab list ([ColliderLab.jsx](src/components/ColliderLab.jsx) `planckLevel`). Since auto-coarsen (2026-08-06) the trace buttons rarely emit a failing result; when even the coarsest pass fails, the toast points at the coarseness slider / manual edit / ◯▭ instead of the old "wrong tool" nudge.
- **⚠ The ring is y-flipped before decomposing, and that is load-bearing (SG1, 2026-12-07).** gist decomposes the ring its `mapCanonical` builds — centred, **y-flipped** into physics-Y-up, per-axis scaled. `quickDecomp` branches on vertex order and a y-flip reverses handedness, so decomposing the **raw SVG ring** (what this gate did for its whole prior history) corresponded to gist's *mirrored* collider, never the unmirrored one it actually builds. Measured over all 175 polygon entries of the shipped manifest: **28 disagreements → 1** with the flip, **→ 0** once SG2's collinear filter closes the residual (`box`). Centring and scale are deliberately NOT reproduced — decomposition is invariant under translation and uniform scale, and we can't know gist's authored size; verified identical at 1×, 0.05×, 0.02×. **gist confirmed the fix with its own instrument 2026-12-08** (`mirror_stability.ts`: 0 over-cap, 0 zero-part, `--sweep` hazard cells **439 → 0**), closing SG1/SG2 on both sides. **A VM browser drive of the live site (GIST `b98c2bf`, our 2026-12-08 export) then confirmed both in production**: 0 empty decompositions over 199,962 cells, and the former zero-part sprites collide and rest on both engines. **Known residual, gist's to resolve, and it is ROUTINE rather than rare:** a sprite instantiated *off its native aspect ratio* has gist decomposing an anisotropically distorted ring (divergence 24 of 175 at a square 1×1 instantiation), which no transform here can predict — and gist's answer to our Q1 is that **17 of 33** of its fixture instantiations are distorted, with LLM-authored sims unable to aim at native aspect at all. Read the longer treatment under [Known minor issues](#known-minor-issues--deferred-cleanup) before relying on a verdict as exact. See Dev_Tasks Task 17 / SG1.
- **Collinear vertices are stripped at every write (SG2, 2026-12-07).** `normalizeCollider()` in [colliderSchema.js](src/lib/colliderSchema.js) drops vertices whose cross product with their neighbours is ~0 (`COLLINEAR_EPSILON = 1e-6`). **Not cosmetic:** such a vertex is exactly 0 in exact arithmetic, lands on ±ε once gist scales the ring, and `quickDecomp` branches on the sign and returns an **empty part array** — a body with **no collider** (Planck drops it through the floor, Rapier pins it in midair, neither warns). Called from `ringToCollider` ([colliderGenerator.js](src/lib/colliderGenerator.js), *after* `round2` — rounding to 2dp can itself create collinearity) and from `normalizePhysicalProperties` wrapping **both DB write paths** in [useSvgs.js](src/hooks/useSvgs.js). The DB placement is deliberate: all ten offenders in the library were authored by **Claude** (45° chamfers drawn as two segments), not by the trace tools. [App.jsx](src/App.jsx)'s `findCollinearInExport` console-warns at export as a backstop — **reports, never mutates**, so the export always ships what the library actually holds. One-time back-catalogue pass: [scripts/clean-collinear.js](scripts/clean-collinear.js).
- **Why verdict-only + still authoritative-in-gist:** `poly-decomp@0.3.0` is pinned to **gist's exact version** (the package is frozen upstream — latest since 2018 — so drift risk is nil). Decomposed parts are **discarded after the verdict** — never stored, never exported; gist remains the single source of decomposition for physics, and its dev-build post-decompose warn (gist roadmap CC2) is the engine-side backstop. The manifest carries **no** Planck field — gist already has the vertices, so stamping a heuristic would only duplicate + risk staleness.

> **We develop to Planck deliberately.** GIST keeps a **two-engine adapter (Planck + Rapier) with no default** — for the learning and to keep the adapter seam clean for future 3D / better-2D / cross-domain numerical engines. Planck is the strictest (12-vertex convex cap — `Settings.maxPolygonVertices`; **silently truncates to the first 12 verts then re-hulls**, distorting the fixture invisibly rather than crashing — the bird underbelly exhibit), so authoring to it means Rapier (which re-hulls every part) is safe for free. See **Dev_Tasks.md → Task 15**.

### DetailModal — read-only collider (editing moved to the Lab)

**Shipped 2026-07-02 (Task 13 decision).** DetailModal's collider generate/edit/save section (and the `ColliderEditor` overlay it used) was **removed**. Rationale: collider work belongs on the spatial, grid-backed Collider Lab surface, not in the cramped modal — and removing it also retired the last stale "engine will use the convex hull" concave warning (Task 12 #3, resolved by removal).

- **What DetailModal shows now:** the saved collider as a **read-only overlay** on the thumbnail (inherited from the parent for children), a one-line summary (`Collider: convex · inherited from <parent>` or "No collider yet"), and an **"Edit in Collider Lab ↗"** button (reads "Add in Collider Lab" when there's none). No Generate/Edit/Save/Remove/Show-Hide controls.
- **The jump link** ([DetailModal.jsx](src/components/DetailModal.jsx) `onEditInColliderLab` → `handleEditInColliderLab` in [App.jsx](src/App.jsx)) closes the modal, switches `activeTab` to `"collider"`, and sets `colliderLabFocusId` to the collider's owner — **the parent's id for children**, since the Lab only lists parents/standalones. [ColliderLab.jsx](src/components/ColliderLab.jsx) reads `initialSelectedId` as its initial selection on mount (the Lab remounts on each tab switch, so it captures the latest focus id). Not cleared on tab revisit — revisiting the Lab reselects the last-linked item, which is benign/useful.
- **The Rescale-to-fit flow stays in DetailModal** and still transforms the collider (`transformCollider` + `validateCollider`), staged through `pendingUpload`. Only the interactive editor left.
- **Orphaned:** [src/components/ColliderEditor.jsx](src/components/ColliderEditor.jsx) now has no importers (see "Known minor issues").

### Parent-child relationships (color variants)

Color variants point to their canonical parent via `physics_svgs.parent_id` (self-referencing FK, added in migration 11c). Design rules:

1. **One level only.** Variants always point to a root parent, never to another variant. If generating variants from a variant, `parent_id` resolves to the root.
2. **Always inherit.** Children never store their own `physical_properties` — the frontend reads from the parent at display time via `item.effectivePhysicalProperties`.
3. **Flat grid.** All items are visible in the grid. Parents show color dots (bottom-left) for their variants. Children show `↑ parent_name` (bottom-left).

**Schema:** `parent_id uuid REFERENCES physics_svgs(id) ON DELETE SET NULL`. The `svgs_with_details` view joins to `physics_svgs parent` to return `parent_name`.

**Frontend:** `addVariantInfo()` runs after loading all items — populates `item.variants[]` on parents and `item.effectivePhysicalProperties` on all items. `updatePhysicalProperties` optimistically propagates changes to all children.

**Manifest export:** Each item's `physical_properties` in the manifest uses `effectivePhysicalProperties` (inherited from parent for children). A `parent` field is included so GIST knows which items are variants of the same physics object.

**Backfill:** Existing variants are linked manually via SQL. Pattern:
```sql
UPDATE physics_svgs SET parent_id = (SELECT id FROM physics_svgs WHERE name = '<parent>')
WHERE name IN ('<color>_<parent>', ...) AND parent_id IS NULL;
```

## Trash (soft delete) and rename

Both features live in [useSvgs.js](src/hooks/useSvgs.js) (mutations), [DetailModal.jsx](src/components/DetailModal.jsx) (rename + trash buttons), [TrashPanel.jsx](src/components/TrashPanel.jsx), and the Header `Trash (N)` button. Schema is migration **11d** in [gist-supabase-schema.sql](gist-supabase-schema.sql) (run by Bill 2026-06-24).

**Soft delete, not hard delete.** Trashing sets `physics_svgs.deleted_at`/`deleted_by` instead of removing the row. `useSvgs.refresh()` splits rows: active (`deleted_at is null`) go into `items`, trashed go into a separate `trashedItems` list. **Because trashed rows are excluded from `items`, every existing consumer — the grid, export scope, `existingNames` collision checks, `addVariantInfo` inheritance — automatically ignores them with no extra filtering.**

**Names are unique among ACTIVE items only.** Migration 11d drops the global `unique (name)` constraint and replaces it with a partial unique index `physics_svgs_name_active_key on (name) where deleted_at is null`. Filesystem semantics: trashing frees the name instantly (you can immediately create a new `wheel`), multiple trashed rows may share a name, but only one active row per name (DB-enforced). Collision checks (creation, rename, restore) compare against active names only.

**Restore with rename-on-collision.** Restore is keyed by `_uuid` (trashed names can collide, so `id` is not unique in the trash). If the original name is still free, it restores as-is; if an active item now holds that name, [TrashPanel.jsx](src/components/TrashPanel.jsx) makes the user type a NEW slug before restoring. **We never auto-suffix to something like `wheel_old`** — the `name`/slug is semantic input the downstream GIST LLM uses to pick objects per the teacher's prompt, so a junk slug degrades selection. See [[project_gist_pipeline]].

**Cascade to variants.** Trash/restore/permanent-delete on a **parent** cascade to its color variants (children always inherit physical_properties, so they move as a set). `trashSvg` does it in one `.or("id.eq.X,parent_id.eq.X")` UPDATE; DetailModal confirms with the variant count first.

**RLS permission split (no new policies needed):** trash/restore are UPDATEs → editors allowed; permanent delete is a DELETE → owners only (existing "Owners can delete SVGs" policy). On permanent delete, `svg_versions`/`svg_feedback` cascade and `generation_sessions.svg_id` nulls (audit preserved).

**Rename changes BOTH the slug (`name`/`item.id`) and the display label (`display_name`).** In DetailModal the **slug is the primary, autofocused field**; the display label auto-follows it (underscores → spaces, matching how `insertSvg` derives display names) until the user edits the label directly. Because the slug IS `item.id` (the React key + the open modal's selector), `renameSvg` is DB-first and calls an `onRenamed(newId)` callback so App re-points `modalItemId` in the same render tick — never a frame where the modal's id matches no item. Renaming a parent doesn't break variant links (those are by UUID); children's `parentId` label is patched locally.

## Modal secrets and env vars (Bill-specific naming)

These names diverged from the original plan in CLAUDE.md after Bill set them up. Use these:

| Modal secret name           | Env vars exposed inside the function           |
|-----------------------------|-----------------------------------------------|
| `anthropic-api`             | `ANTHROPIC_API_KEY`                           |
| `supabase_for_svg_gen`      | `SUPABASE_DATA_URL`, `SUPABASE_SERVICE_ROLE_KEY` |

The function references both via `modal.Secret.from_name(...)` in [modal_functions/generate_svg.py](modal_functions/generate_svg.py).

> **Key format note:** since **2026-12-09** `SUPABASE_SERVICE_ROLE_KEY` holds a new **`sb_secret_…` secret key**, not the legacy `service_role` JWT (Supabase deletes legacy keys late 2026). The variable *name* was kept on purpose, so no code changed; the name is historical. Verified the same day: both Modal apps redeployed, keep-alive ran without a 401, a Flow A generation succeeded. The `supabase==2.28.3` pin is what lets the client accept a non-JWT key — don't downgrade it. Still open (Dev_Tasks.md task 11): delete the legacy key in the Supabase dashboard. Local scripts that take the key inline need the `sb_secret_` key too.

## Vercel env vars — important behavior

`vercel dev` reads env vars from the **linked Vercel project's dashboard first**, NOT from `.env.local`. If the project dashboard has nothing, the function gets `undefined` even when `.env.local` is populated.

This caused a long debugging session at the end of Task 7. The fix is to put the same three vars in the Vercel project at `development` scope:

```bash
vercel env add VITE_SUPABASE_URL development
vercel env add VITE_SUPABASE_ANON_KEY development
vercel env add MODAL_ENDPOINT_URL development
vercel env add MODAL_BATCH_ENDPOINT_URL development
```

Verify with `vercel env ls`. **For Task 9 (production deploy)**, repeat with `production` scope.

The browser-side Vite app reads from `import.meta.env.VITE_*` at build time, which DOES use `.env.local`. So `.env.local` is still load-bearing for the React app — the Vercel-dashboard requirement is only for the `api/` function process.

## System prompt — single source of truth

The Claude generation prompt lives in **[shared/system_prompt.json](shared/system_prompt.json)**. Both runtimes read the same file:

- [src/lib/constants.js](src/lib/constants.js) — `buildSystemPrompt(items)` imports the JSON at build time and renders it for the SystemPrompt overlay
- [modal_functions/generate_svg.py](modal_functions/generate_svg.py) — `build_system_prompt(library_names)` reads `/root/system_prompt.json` from inside the Modal container and renders it for actual Claude calls

Shape: `{ header, rules[], colliderRules[], categories[], librarySection }`. Both renderers prefix each rule with `- ` and substitute `{count}` and `{names}` in `librarySection`. `colliderRules` are rendered under a "Collider rules:" heading. If you change the JSON shape (not the content), update both renderers in lockstep.

**Redeploy reminder: editing the JSON requires `modal deploy modal_functions/generate_svg.py`** to push the change to the Python side. The image definition uses `.add_local_file(...)` to bake the JSON into the container, so Modal only sees the version from the last deploy. The Vite side picks up JSON edits on the next dev reload / build automatically.

Expected iteration loop while tuning the prompt: edit `shared/system_prompt.json` → refresh browser to verify the overlay → `modal deploy modal_functions/generate_svg.py` → trigger a generation to test against Claude.

## SVG conventions

- 64×64 viewBox, inline SVG markup stored as `text` in Postgres
- Monochromatic 3-tone (light/mid/dark from one hue) — see palette table in [overview_April_7.md](overview_April_7.md#color-palette-ramps-8-available)
- People rendered as traffic-sign pictograms, no faces or details (per Bill's prompt edit)
- Status workflow: `draft` → `revised` → `approved`, plus `idea_only` for concepts that map to physics-engine primitives (rope → distance joint, etc.) rather than standalone SVGs, plus `fix` — a collider-quality quarantine (Task 16b, 2026-07-18) for SVGs whose collider fails Planck's 12-vertex verdict **or extends outside its icon's viewBox (OOB, added 2026-07-24)**. `fix` items drop out of the approved/export set automatically (export filters `status === "approved"`). The Collider Lab has per-issue bulk buttons — **"Move all ✖P → Fix"** and **"Move all OOB → Fix"** (each sweeps every matching collider regardless of stage, with a status breakdown in the confirm) — plus status filter buttons. Return path is manual — set the status back via DetailModal once the Lab verdict is green (a repaired draft returns to draft, not silently to approved).

## UI behaviors worth preserving

These are intentional design decisions, not bugs:

- **Filter solo behavior.** Clicking a status filter when all are shown solos that status. Clicking the soloed filter restores all four. More intuitive than separate all/none controls.
- **Idea-only modal variant.** When `status === "idea_only"`, the DetailModal shows a "Notes" textarea (how the concept maps to the physics engine) instead of the feedback form.
- **Per-revision history via the DB.** The `archive_svg_version` trigger snapshots every status/content change to `svg_versions`. The artifact's in-memory undo stack was dropped in Task 3 because "undo" against a shared DB has weird multi-user semantics; a "restore previous version" UI built on `svg_versions` is the planned replacement.
- **Auto-promote draft → revised on feedback OR on revision accept.** Adding feedback to a draft, or accepting a Claude revision on a draft, promotes the status to `revised`. Other statuses are left alone. **Manual uploads also auto-promote** because they go through the same `updateSvgContent` path.
- **Two-flow generation.** Generate-new vs revise-existing are separate UIs with separate state — don't try to unify them.
- **Manual SVG download/upload in DetailModal.** Inline `↓ Download` / `↑ Upload` row directly under the existing SVG image. Hidden when `status === "idea_only"`. Workflow: download → edit in Inkscape (or any external editor) → upload → preview → Accept. Upload goes through `useSvgs.updateSvgContent` — same path as Claude revisions — so the version-archive trigger fires and a draft auto-promotes to revised. From the schema's POV an uploaded SVG and a Claude-generated SVG are indistinguishable; only `generation_sessions` records "Claude was involved".
- **SVG sanitization on upload.** All uploaded SVGs are sanitized with [DOMPurify](https://github.com/cure53/DOMPurify) (`USE_PROFILES: { svg: true, svgFilters: true }`) before they hit state. This strips `<script>`, `on*` event attrs, `javascript:` URLs, `<foreignObject>` HTML payloads, and external `<use href>` exfiltration. If the sanitized output differs from the input the preview surfaces a non-blocking yellow warning so silent stripping isn't a mystery. **Note:** Claude-generated SVGs are NOT yet sanitized; that's a backlog item in [Dev_Tasks.md](Dev_Tasks.md).
- **Upload size cap: 100 KB.** Existing files are ~1 KB; cap exists to catch "wrong file" disasters, not as a real budget.
- **Keyboard nav.** Esc closes modal/system-prompt overlay; ← / → navigate visible items in modal. (Cmd/Ctrl+Z undo was removed in Task 3.)
- **Password reset flow (2026-07-23).** "Lost password?" on [LoginPage.jsx](src/components/LoginPage.jsx) → email-only form → `resetPassword(email)` in [useAuth.js](src/hooks/useAuth.js) (`supabase.auth.resetPasswordForEmail` with `redirectTo: window.location.origin`). Clicking the emailed link signs the user in with a temporary session (that's Supabase's recovery model — the link IS the proof of identity) and fires `PASSWORD_RECOVERY`; App's gate then **forces** [ResetPasswordPage.jsx](src/components/ResetPasswordPage.jsx) (set new password via `supabase.auth.updateUser`) before the grid renders, so a recovery session can't wander into the app without setting a password. The login form's "reset link sent" hint deliberately says "if an account exists…" so it doesn't reveal which emails are registered. **External-config dependency:** the redirect origin must be in the Supabase dashboard's **Auth → URL Configuration** allow-list — localhost is there now; **the production URL must be added when Task 9b deploys** (noted in Dev_Tasks 9b scope), or reset emails will bounce users to localhost. Built-in Supabase mailer is rate-limited to a few emails/hour on free tier — fine for two users.

## Commands

```bash
# Frontend
npm install
npm run dev          # Vite-only dev server (no /api routes), localhost:5173
npm run build        # Production build to dist/
npm run preview      # Preview production build locally
npm run lint         # ESLint

# Full stack local dev (frontend + Vercel api/ function)
vercel dev           # Runs Vite AND api/ on the same port (typically localhost:3000)

# Seed script — service role key is grabbed inline so it never lives on disk
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... BILL_USER_ID=... node scripts/seed.js

# One-time SG2 collinear-vertex sweep over stored colliders (same env vars).
# Dry run prints full before/after geometry — that printout IS the audit record,
# because a physical_properties-only UPDATE doesn't snapshot to svg_versions.
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... BILL_USER_ID=... node scripts/clean-collinear.js
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... BILL_USER_ID=... node scripts/clean-collinear.js --apply

# Collider lever measurement (Task 18). READ-ONLY: no secrets, no writes, safe to
# re-run. Reads gist's SERVED manifest by default, so it measures what's deployed —
# the Supabase library can be ahead of the last export; the script prints which.
node scripts/collider-lever-probe.js                    # library-wide <=8 feasibility
node scripts/collider-lever-probe.js --mode=rotation    # is a chosen start index robust?
node scripts/collider-lever-probe.js --mode=oracle      # greedy vs optimal decomposition

# ...and the same probe against the LIVE library instead of the deployed manifest
# (the tinker-then-verify loop: a collider saved in the Lab isn't in a manifest yet).
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/collider-lever-probe.js --from-db

# Modal — run from the repo's .venv (`source .venv/bin/activate` first, or use
# .venv/bin/modal directly). The venv holds modal + pydantic + fastapi, which the
# deploy-time parse of generate_svg.py needs; a bare brew/pipx modal lacks pydantic.
modal deploy modal_functions/generate_svg.py  # Deploys both `modal run` and HTTP endpoint
modal run modal_functions/generate_svg.py --object-name foo --requested-by <uuid>

# Vercel env vars (set once per env scope)
vercel env add VITE_SUPABASE_URL development
vercel env ls
```

## Working conventions

- **Read before edit.** Always read the current file before proposing changes.
- **Small commits.** One concern per commit. Conventional commit prefixes welcome but not required. Bill creates commits himself.
- **Don't add features that weren't asked for.** No speculative abstractions, no scope creep, no "while I'm here" cleanups.
- **Don't introduce dependencies casually.** Each new package is a thing Bill has to maintain. Justify additions.
- **Confirm before destructive or shared-state actions** (force-push, deleting files outside the worktree, deploying, schema changes, sending anything to a third party).
- **If you're stuck on a config issue, check the env vars in Vercel dashboard before assuming the code is wrong.** This bit us hard at the end of Task 7.
- **Keep [overview_April_7.md](overview_April_7.md), this file, and [Dev_Tasks.md](Dev_Tasks.md) in sync** when architectural decisions change.

## Known minor issues / deferred cleanup

Things noted but not yet fixed. Don't surprise-fix them; flag and ask.

- `src/components/GeneratePanel.jsx` is a leftover stub from Task 2. The real Flow A UI lives in `GenerateNewModal.jsx`. Either delete or repurpose.
- `src/components/ColliderEditor.jsx` is **orphaned** as of 2026-07-02 — the DetailModal collider section that imported it was removed (editing moved to the Collider Lab's `PolygonEditLayer`). No remaining importers. Safe to delete; kept for now in case its 64×64-viewBox editor is a useful reference. Delete once the Lab editor is settled.
- `gist-svg-manager.jsx` is still on disk. Bill kept it as a reference after Task 3. Delete whenever it's no longer useful for comparison.
- `modal_functions/requirements.txt` is from another Bill project — Modal reads deps from `image.pip_install(...)`, not this file. Probably safe to delete but confirm with Bill.
- `@vercel/node` (devDep, used only for TypeScript types in `api/generate.ts`) brings transitive `undici` audit warnings. Runtime impact is zero; the fix would be a breaking downgrade. Left alone.
- `.env.local.example` is currently gitignored — that's intentional per Bill (the file lives only on his machine). For Task 9 deploy docs we may want to commit a copy.
- **Anisotropic instantiation diverges from gist, can't be fixed here, and is the NORMAL case — not a rare residual** (SG1 residual, measured 2026-12-07; reframed 2026-12-08 by gist's answer to our Q1). `planckReadiness` matches gist's decomposition exactly for any *aspect-preserving* instantiation. If a sim instantiates a non-square sprite **off its native aspect ratio**, gist's `mapCanonical` hands `quickDecomp` an anisotropically distorted ring: affine distortion preserves convexity and collinearity but not the distances `quickDecomp` picks its diagonals by, so part counts can differ — **24 of 175** entries at a square 1×1 instantiation (vs 0 at aspect-preserving scales). Nothing on this side can predict it without knowing the authored width/height. **Don't "fix" it here by guessing a size.**
  - **How common: routine, and this is the part that was wrong until 2026-12-08.** gist measured its own hand-authored fixtures — **17 of 33** sprite instantiations are distorted, and **11 of the 15** on a polygon collider (`dynamics_cart` ×1.167, `truck` ×1.153, `box` ×1.10–1.14). LLM-authored sims are worse *structurally*: gist's objects prompt says "keep the svg's natural aspect ratio" while its `manifest_names_block()` sends names and display names only, so **the model is told to preserve a ratio it is never shown** and cannot systematically respect it. gist's own summary: *"the generator's gate is exact for almost nothing in production"* — through no fault of this repo's, since no authoring-time transform can predict a non-similarity scale.
  - **So treat `planckReadiness` as exact-at-native-aspect and a close heuristic elsewhere, not a guarantee.** The compensation *was to be* **headroom** — SG5's ≤8-per-part ratchet, a target with a warn, never a block (Dev_Tasks Task 17 → SG5). **Superseded later the same day: see the ✅ bullet below — gist now holds the guarantee, so the ratchet has no correctness role.** A green verdict here is a dated measurement at one aspect ratio, which is exactly how three over-cap sprites hid until 2026-12-08.
  - **✅ gist now holds the per-part guarantee (2026-12-08, later the same day).** Its `decomposePolygonShape` cuts any convex part over 12 vertices into under-cap convex pieces after scaling — lossless, same silhouette. So a collider this repo passes (or even one it misses) can no longer reach Planck over cap, at any size or aspect. **Consequences here:** the 12-vertex gate and the `fix` quarantine stay as authoring hygiene, but a miss is no longer a wrong collider in gist; the ≤8 ratchet has no correctness role left; and **Task 18 (headroom tooling against the cap) is PARKED by Bill, 2026-12-08, until after the GIST MVP — don't start it unprompted.** gist's build-time over-cap census (card A10) is no longer coming, because there is nothing for it to catch. Unchanged, each for its own reason: the **collinear filter (SG2) still protects the shape** — gist's fallback for an empty decomposition is the convex hull, which silently fills in a concave sprite; the **y-flip in `planckReadiness` (SG1) is now accuracy rather than safety** — it keeps the hygiene verdict measuring the ring gist builds, but nothing downstream breaks without it; and **`mirrorable` (SG3) was the one cross-repo item this repo had outstanding** (code done 2026-12-09; reaches gist with the next full export). Detail: `../gist/SVG_Generator_Open_Items.md`, block at the top.
  - **Corollary for verification: sweep, don't spot-check.** `dress_shoe`, `cactus` and `pumpkin` all passed a native-aspect check while crossing the 12-cap under distortion (first failures ×1.34 / ×1.41 / ×2.08). A re-trace is confirmed by gist's `scripts/facing/mirror_stability.ts --sweep`, not by the Lab's single verdict line.
- **Self-intersection check has two known coverage gaps** (noted 2026-07-18, not yet fixed — no repro has bitten). `isSimplePolygon()` in [colliderSchema.js:243](src/lib/colliderSchema.js#L243) is the authoring-time gate that stops a self-intersecting concave outline from being saved (enforced in `validateConvex` [colliderSchema.js:121](src/lib/colliderSchema.js#L121), the live editor's save-block [ColliderGroundTruth.jsx:277](src/components/ColliderGroundTruth.jsx#L277), and the `⚠P` verdict). It's our proxy for what gist's `poly-decomp` will accept at load — so a case that passes here but fails there is the failure mode. Two gaps: **(1) coverage** — the check only runs on **concave `type:"convex"`** colliders (the concave branch of `validateConvex`). Convex polygons are simple by definition; circle/box are primitives; compound recurses per-part. So there is no self-intersection gate for a stored circle/box/compound — correct today, but a coverage boundary to remember. **(2) proper-crossings only** — `segmentsProperlyIntersect` uses strict sign difference (`d1 !== d2 && d3 !== d4`), so it catches clean crossings but **not degenerate touches**: a vertex lying exactly on a non-adjacent edge, or two collinear edges overlapping, both pass as "simple". Those can still choke gist's `poly-decomp` downstream. The trace tools rarely emit exact-collinear-touch rings, so this hasn't surfaced; if gist ever rejects a collider this repo passed, this is the first suspect. Promote to a `Dev_Tasks.md` task if it bites.
