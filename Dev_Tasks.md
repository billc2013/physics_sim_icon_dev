# Dev Tasks

Prioritized backlog for migrating the GIST Physics SVG Asset Manager from a single Claude.ai artifact into a deployed full-stack app.

> **Note:** This file (and CLAUDE.md) is git-tracked — working notes shared between Bill and Claude, committed to the repo as the running project state across sessions.

See [CLAUDE.md](CLAUDE.md) for working conventions, repo state, and the schema-vs-item-shape mapping. See [overview_April_7.md](overview_April_7.md) for full architectural context.

Status legend: `[ ]` not started · `[~]` in progress · `[x]` done

---

## Snapshot

Done locally:
- ✓ Tasks 1, 2, 3, 6, 7, 8
- ✓ Task 10 zip export (shipped ahead of Task 9; production walkthrough still pending)
- ✓ Batch generate by category (Flow C) + color variant generation (Flow D)
- ✓ Generation queue: Flows B, C, D are fire-and-forget with sequential processing and QueuePanel review
- ✓ Color variants insert as NEW items named `{color}_{objectName}` with `colorTag` set
- ✓ Task 8 keep_alive cron (modal_functions/keep_alive.py, daily 06:00 UTC since 2026-06-24; was Sunday-only)
- ✓ Collider system: schema + validation, programmatic SVG→collider generator, interactive vertex editor, LLM-generated colliders on Flows A/B/C
- ✓ Parent-child parenting: `parent_id` column, always-inherit physical_properties, color dots on parent cards, ↑parent on variant cards, manifest uses effectivePhysicalProperties

Remaining:
- Tasks 4, 5, 9b, 11, and the production-walkthrough piece of 10 (9a — GitHub push — is done)
- Task 11 (Supabase `sb_secret_` key migration): swap done and verified 2026-12-09; only deleting the legacy key remains

The app works end-to-end on `vercel dev` (login → grid → review → four generate flows with queue + collider generation → audit log → manual download/upload → zip export with manifest + colliders). What's missing is multi-user (Realtime), production deploy, Duncan's bootstrap, and the prod walkthrough of the zip export.

**Batch generation + queue requires:**
- `modal deploy modal_functions/generate_svg.py` (deploys the new `batch_generate_svg_http` endpoint)
- `vercel env add MODAL_BATCH_ENDPOINT_URL development` (the URL printed by `modal deploy` for the batch endpoint)

**Where things stand, 2026-12-08 (read this before the older order below):** the
GIST MVP beta now sets priorities, and most of what a teacher would notice is
GIST-side work. From this repo:

1. **Task 11 — key swap ✅ done 2026-12-09.** Modal's `supabase_for_svg_gen`
   secret now holds an `sb_secret_…` key; both Modal apps redeployed, keep-alive
   ran without a 401, and a Flow A generation worked through `vercel dev`. The
   deletion deadline no longer threatens this repo. **Left:** delete the legacy
   `service_role` key in the Supabase dashboard once the scheduled keep-alive has
   run on its own.
2. **Task 17 → SG3** (`mirrorable: false` manifest field) — ✅ **built and
   exported 2026-12-09** (stored inside `physical_properties`, no migration;
   manifest v3; 18 sprites flagged). GIST's reader is its follow-up.
3. **Task 18 is PARKED** (Bill, 2026-12-08) until after the MVP. Task 17's SG5 is
   closed; SG4 is open and unscheduled.
4. ✅ **Code done 2026-12-09; reaches GIST with the SG3 export.** **Drop `exported_by` from the export manifest** (Bill, 2026-12-08, recorded in
   the orchestration folder's open items, #8). Removed from both `manifest.json` and
   the Data Transforms `<name>_pipeline.json`, with no replacement. GIST's live copy
   keeps the address until it takes the next full export, which rides with SG3.
   What the item said before the fix: `handleConfirmDownload` in
   [App.jsx](src/App.jsx) writes `exported_by: user.email` into the manifest, and GIST
   serves the manifest publicly at `/renderables/manifest.json`. Fix it here, then
   GIST needs a fresh export. The `last_exported_by` DB column is unaffected.

The app-deploy order below is unchanged but sits behind the MVP.

**Suggested next-task order from here:**
1. **Task 9b** (Vercel auto-deploy) — unlocks Duncan signing up via the production URL AND unblocks the remaining production-walkthrough piece of Task 10. *Deferred by Bill for now — still testing on localhost.*
2. **Task 4** (insert Duncan into project_members) — 10-second SQL after he signs up
3. **Task 5** (Realtime) — multi-user live sync, biggest UX win once Duncan is in
4. Finish **Task 10** prod walkthrough

---

## Phase 1 — Foundation

### 1. Initialize git repository `[x]`

Done. Initial commit `dd008e5 initial commit`.

---

### 2. Vite + React scaffold and decompose the monolithic .jsx `[x]`

Done. Commit `e89d109 First major commit -- Vite scaffold + decompose initial single file proof of concept`.

What landed:
- `npm create vite@latest .` with React + JS template, `npm install`, `npm run dev/build/preview` all work
- Decomposed into `src/{App.jsx, components/, hooks/, lib/}` per the structure in [CLAUDE.md](CLAUDE.md#actual-file-structure)
- Inline styles preserved verbatim; theme variables added to `index.css`
- Cryptic short names expanded (`SC` → `STATUS_CONFIG`, etc.)
- localStorage bridge replaced `window.storage` (later removed in Task 3)
- All artifact behaviors preserved (filter solo, idea-only modal, search, color tagging)

Note: `gist-svg-manager.jsx` is still on disk as reference. Original Task 3 plan said to delete it; Bill kept it.

---

### 3. Wire Supabase, ship login UI, seed the database, and build the Modal generate_svg() function `[x]`

Done. Commit `18a61f4 Phase 3 Done -- login, supabase integration, auth, modal pipeline tested`.

What landed:
- `@supabase/supabase-js` installed; singleton client in [src/lib/supabase.js](src/lib/supabase.js)
- [src/hooks/useAuth.js](src/hooks/useAuth.js) — session state, sign in/up/out
- [src/components/LoginPage.jsx](src/components/LoginPage.jsx) — minimal email/password gate
- [src/hooks/useSvgs.js](src/hooks/useSvgs.js) — loads `svgs_with_details` view + `svg_feedback` rows in parallel, transforms into the artifact's item shape, exposes optimistic mutations
- localStorage bridge removed
- In-memory undo stack dropped (DB-side history via `archive_svg_version` trigger is the replacement)
- [scripts/seed.js](scripts/seed.js) — Node script seeded all 50 SVGs with `created_by = Bill's auth.users.id`
- Bill bootstrapped into `project_members` as owner via SQL editor
- [modal_functions/generate_svg.py](modal_functions/generate_svg.py) — Modal function deployed and verified via `modal run`
- Modal secrets created with names that diverged from the original plan: `anthropic-api` and `supabase_for_svg_gen` (env vars `ANTHROPIC_API_KEY`, `SUPABASE_DATA_URL`, `SUPABASE_SERVICE_ROLE_KEY`)
- First end-to-end test: generated a `football` SVG via `modal run`, then promoted manually with SQL — exercised the version-archive trigger successfully

Discoveries (now reflected in CLAUDE.md):
- The `feedback_with_author` view drops `author_id`, so `useSvgs` reads raw `svg_feedback` rows directly. Switch to the view in a later task when we want to display "Duncan said..." attribution.
- The `useFeedback.js` hook from the original plan got rolled into `useSvgs.js` because feedback is part of the item shape — splitting them would have meant maintaining two parallel shapes through every component.

---

### 4. Insert Bill and Duncan into `project_members` `[~]`

Bill is in. Duncan is not yet.

**Remaining scope**
- After Duncan signs up via the deployed production URL (waits on Task 9), grab his `auth.users.id` from the Supabase auth dashboard
- Run a one-line `INSERT INTO project_members (user_id, display_name, role) VALUES (...)` snippet in the Supabase SQL editor with role `owner`
- Verify Duncan can read `physics_svgs` from the deployed app

**Acceptance**
- Two owner rows in `project_members`
- Both users see the seeded grid in their browsers

---

## Phase 2 — Realtime sync

### 5. Add Realtime subscriptions to `useSvgs` `[ ]`

Deferred from Task 3 to keep that PR scoped. Now blocking the multi-user UX (without it, Bill and Duncan see stale data until they refresh).

**Scope**
- Subscribe to `postgres_changes` on `physics_svgs` and `svg_feedback` inside `useSvgs.js`
- Reconcile incoming events with local state. **Be aware of the item-shape transform:** events arrive as raw schema rows, but local state holds shaped items with `_uuid`, joined `colorTag`, embedded `feedback[]`, etc. Two reasonable approaches:
  - **(a)** Re-call `refresh()` on any incoming event. Simple, slightly wasteful, fine for 50–100 items.
  - **(b)** Patch local state surgically by mapping the raw row through `shapeItem()`. Requires fetching the joined view row separately, since `postgres_changes` returns the base table row not the view row. More work.
- Consider how Realtime interacts with the **optimistic update** pattern in `useSvgs`. When my own UPDATE comes back to me as a Realtime event, I shouldn't double-apply it. Two options:
  - Diff against current state and skip no-op patches
  - Track an "in-flight" set keyed by `(table, id)` and ignore events for those rows
- Handle subscription cleanup on unmount and on auth changes (sign out should close all channels)
- Verify two browser windows logged in as different users see live updates

**Out of scope**
- Realtime presence ("Duncan is viewing this item") — backlog
- Conflict resolution beyond last-write-wins — backlog

**Acceptance**
- Two-window test: status change, color change, feedback post, notes edit, accept-revision all propagate without refresh
- Subscriptions don't leak across logout/login (no zombie channels in the Supabase dashboard's Realtime metrics)
- The in-flight Bill-typing-into-the-textbox case doesn't get clobbered by his own UPDATE round-tripping back

---

## Phase 3 — Generation pipeline

### 6. Build Vercel serverless proxy `api/generate.ts` `[x]`

Done. Commit `3637657 modal set-up; web feature for updating and creating svgs with llm call enabled`.

What landed:
- [api/generate.ts](api/generate.ts) — TypeScript Node function
- Validates Supabase JWT from `Authorization: Bearer ...` header by calling `supabase.auth.getUser(jwt)`
- **Injects** `requested_by` from the validated user (overrides whatever the client sent)
- Forwards JSON body to `MODAL_ENDPOINT_URL`
- Returns 401 / 400 / 502 / 500 with structured error messages
- `@vercel/node` installed as a devDep for type definitions
- Improved error message at the end of the dev session reports *which specific* env vars are missing rather than a generic "misconfigured"

Discoveries (now reflected in CLAUDE.md):
- `vercel dev` reads env vars from the linked **Vercel project's dashboard first**, not `.env.local`. Populating `.env.local` alone is not enough — you have to also `vercel env add ... development` for each var. This took ~30 minutes to debug.
- Modal endpoint URLs that look like `https://modal.com/apps/<workspace>/main/deployed/<app>` are the **dashboard URLs**, NOT the function endpoint. The real endpoint is `https://<workspace>--<app>-<function-with-hyphens>.modal.run` and is printed by `modal deploy`.

---

### 7. Build the GeneratePanel UI — two flows `[x]`

Done. Same commit as Task 6.

What landed:
- [src/hooks/useGeneration.js](src/hooks/useGeneration.js) — state machine: `idle → generating → ready/error`. App holds two instances (`newGeneration`, `reviseGeneration`) so the two flows don't collide.
- [src/components/GenerateNewModal.jsx](src/components/GenerateNewModal.jsx) — Flow A overlay, name input + color picker + preview + accept/discard. Includes name normalization (lowercase + snake_case) and collision detection against `existingNames`.
- [src/components/DetailModal.jsx](src/components/DetailModal.jsx) extended with an inline "Revision preview" panel for Flow B. "Send to Claude" button now wires to a real handler and disables during generation.
- [src/hooks/useSvgs.js](src/hooks/useSvgs.js) gained `insertSvg` (Flow A accept) and `updateSvgContent` (Flow B accept) mutations. Both set `created_by`/`updated_by` correctly so the version-archive trigger attributes prior versions to the right user.
- [.env.local.example](.env.local.example) updated with `MODAL_ENDPOINT_URL`
- [modal_functions/generate_svg.py](modal_functions/generate_svg.py) gained `@modal.fastapi_endpoint` HTTP wrapper that calls `generate_svg.local(...)` internally — preserves the `modal run` test path

Verified end-to-end via `vercel dev`:
- Flow A: typed `coffee_mug`, generated, accepted → new draft card appeared in grid, row in `physics_svgs`, row in `generation_sessions`
- Flow B: opened `bowling_ball`, sent to Claude, accepted → version bumped, prior version archived to `svg_versions`, status promoted draft→revised
- Collision path: typing `football` disabled the Generate button and offered "Open it to revise" jump

**Note for Task 5:** The optimistic update pattern in `useSvgs` needs to play nicely with Realtime — see notes there.

---

### 8. Build Modal `keep_alive()` weekly cron `[x]`

Done. File: `modal_functions/keep_alive.py`.

What landed:
- Separate Modal app (`gist-keep-alive`) with a single `keep_alive` function
- Schedule: `modal.Cron("0 6 * * 0")` — every Sunday at 06:00 UTC (matches the pg_cron fallback in the schema). **Changed to daily, `"0 6 * * *"`, on 2026-06-24** (commit `54503f2`); the code is the reference.
- Reuses the existing `supabase_for_svg_gen` Modal secret — no new secret needed
- Updates the `heartbeat` singleton row (`id = 1`) with `last_ping = now()`
- Includes a `modal run` local entrypoint for manual testing
- Lightweight image: only `supabase==2.9.1`, no Anthropic dependency

Deploy: `modal deploy modal_functions/keep_alive.py`
Test:   `modal run modal_functions/keep_alive.py`

The schema (section 8) also has a `pg_cron` job that does the same update, but `pg_cron` can't fire if the project is already paused. The Modal cron is the external watchdog that prevents the pause from happening in the first place.

---

## Phase 4 — Deploy & polish

### 9. Push to GitHub (9a) and set up Vercel auto-deploy (9b)

Splits into two: 9a (GitHub) is **done**; 9b (Vercel auto-deploy) is **deliberately deferred** while Bill keeps testing on localhost.

#### 9a. Push to GitHub `[x]`

Done. The repo is public on GitHub (public since 2026-06-23). Decision on what to commit was resolved: `CLAUDE.md`, `Dev_Tasks.md`, and `gist-supabase-schema.sql` are all now **git-tracked** (previously local-only). `.env*` stays gitignored. `.env.local.example` remains untracked (Bill's call).

#### 9b. Set up Vercel auto-deploy from `main` `[ ]`

**Deferred deliberately** — Bill is still testing on his local machine and isn't ready for a production URL / auto-deploy yet. This still unblocks Duncan signing up (Task 4) once it lands.

**Prerequisites**
- The Vercel project is already linked locally (`.vercel/project.json` shows `bill-churchs-projects/physics-sim-icon-dev`)
- Add `__pycache__/` to gitignore if not already (Modal creates these locally)

**Scope**
- Connect the GitHub repo to Vercel (already linked locally so this should be a few clicks in the dashboard)
- **Configure Vercel env vars at `production` scope** (NOT just `development`):
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `MODAL_ENDPOINT_URL`
  - `MODAL_BATCH_ENDPOINT_URL` (added for Flows C/D — CLAUDE.md's Vercel env section lists all four)
  - Use `vercel env add <name> production` from the CLI for each
- **Add the production URL to Supabase's Auth → URL Configuration allow-list** (Site URL or Additional Redirect URLs). The password-reset flow (shipped 2026-07-23) redirects recovery emails to `window.location.origin` — without this, reset emails from the production site bounce users to localhost
- Possibly add `vercel.json` if a rewrite/header is needed (probably not)
- Verify push to `main` triggers a deploy
- Smoke-test the production URL: sign up as Duncan, sign in as Bill, generate something, accept it

**Out of scope**
- GitHub Actions / CI beyond Vercel's built-in
- Branch protection, code review requirements
- Custom domain (use the default `*.vercel.app` URL for now)

**Acceptance**
- Production URL works end-to-end with auth (including a password-reset email round-trip), generation (both flows), and persistence
- Pushing to `main` redeploys automatically
- Duncan can sign up via the production URL (Task 4 then unblocks)

---

### 10. End-to-end test + zip export of approved SVGs `[~]`

**Zip export: done locally.** Shipped ahead of the Task 9 deploy because it turned out to be a useful standalone feature.

What landed:
- Schema: four new nullable columns on `physics_svgs` — `last_exported_at`, `last_exported_version`, `last_exported_by`, `physical_properties` (jsonb). Added to [gist-supabase-schema.sql](gist-supabase-schema.sql) section 11a as an idempotent `alter ... if not exists` block; table definition and `svgs_with_details` view also updated inline. Migration run by Bill on 2026-04-08.
- Section 11b follow-up migration: `mark_svgs_exported(uuid[])` RPC (server-side stamp). See "Stale-detection fix" below for why. Migration run by Bill on 2026-04-09 and verified in both the stale-dot and new-or-updated-scope paths.
- `jszip@3.10.1` installed as a direct dep
- [DownloadApprovedModal.jsx](src/components/DownloadApprovedModal.jsx) — dialog with scope radio (new-or-updated vs all-approved, counts inline) + manifest checkbox (default on). Gated `Download` button when the selected scope is empty. Scope filter uses the shared `needsExport(item)` helper from [useSvgs.js](src/hooks/useSvgs.js).
- `useSvgs.markExported(uuids)` — calls the `mark_svgs_exported` RPC so `updated_at` and `last_exported_at` end up equal within one server transaction.
- JSZip-based zip build in `handleConfirmDownload` (App.jsx). Zip filename `physics-sim-svgs-YYYY-MM-DD.zip`. Manifest shape is `{ manifest_version: 1, exported_at, exported_by, export_mode, items: [...] }` emitting `physical_properties` for each item.
- Grid stale-export dot in [SvgCard.jsx](src/components/SvgCard.jsx) (amber 8px, bottom-right) driven by the shared `isStale(item)` helper.
- Exported-as line in [DetailModal.jsx](src/components/DetailModal.jsx) reading `Exported as v3 · 2026-04-09 · Bill` with `(changes since)` in amber when `isStale(item)` is true.
- [FilterBar.jsx](src/components/FilterBar.jsx) gained a `Downloaded (N)` toggle that intersects with the status filter.
- All five `physics_svgs`-touching mutations in `useSvgs.js` now chain `.select("version, updated_at").single()` and flow the server values back into local state via the `optimisticUpdate` post-patch contract.

**Stale-detection fix (2026-04-09, verified working):** the initial v1 used `version > lastExportedVersion` as the stale predicate. Two bugs surfaced during Bill's first real export:
1. Uploading a replacement SVG bumped version in the DB via the archive trigger, but the optimistic update in `updateSvgContent` didn't propagate the new version back to local state — so the dot and dialog were wrong until the next browser refresh.
2. Color-tag changes don't bump version at all (the archive trigger only fires on content/status). But `color_tag` IS in the manifest, so those changes should re-export.

Fix (shipped and verified by Bill): switched the stale predicate to `updatedAt > lastExportedAt` via the shared `isStale(item)` / `needsExport(item)` helpers; added migration 11b so `updated_at` and `last_exported_at` get set to the same transaction-local `now()` inside the server-side RPC (a client-supplied ISO string would diverge from moddatetime's server timestamp by the round-trip latency and falsely mark just-exported items as stale); refactored all `physics_svgs` mutations to chain `.select("version, updated_at").single()` and return those values via the new `optimisticUpdate` post-patch path so the client reflects the real server values immediately. Both the upload-content-revision case and the color-change case now correctly mark items stale without a browser refresh, and just-exported items correctly do NOT appear stale.

**Remaining scope (deferred until Task 9 deploy)**
- Walk through a full session against the **production URL** (not just localhost): log in, generate, revise, approve, download. Verifies Vercel prod env vars, Supabase RLS from a non-localhost origin, and the real-world cold-start feel of Modal.
- Consider whether we want a `feedback-log.json` in the zip too, like the original artifact's design. Not obviously useful since the physics pipeline doesn't consume feedback, so let's punt unless Duncan asks.

**Out of scope**
- Per-status export, per-color export — backlog
- Server-side zip generation — pointless for ~50 small SVGs

**Acceptance (local)**
- ✓ Zip downloads from localhost
- ✓ Contains valid SVG files named with snake_case from `physics_svgs.name`
- ✓ manifest.json present when the checkbox is on and carries `physical_properties`
- ✓ `last_exported_*` columns stamp correctly via RPC
- ✓ Stale dot / changes-since line appear after a post-export content revision (upload path) without a browser refresh
- ✓ Stale dot / changes-since line appear after a post-export color-tag change without a browser refresh
- ✓ Just-exported items do NOT immediately flag as stale
- ☐ Same, from production URL (waits on Task 9)

---

### 11. Migrate Modal service-role key to the new `sb_secret_` format `[~]`

**Status 2026-12-09: swapped and verified; only the legacy-key deletion is left.**
Bill replaced the value of `SUPABASE_SERVICE_ROLE_KEY` in the `supabase_for_svg_gen`
Modal secret with a new `sb_secret_…` key (dashboard edit, variable name kept, no code
change), redeployed `generate_svg.py` and `keep_alive.py`, ran `modal run
modal_functions/keep_alive.py` with no 401, and generated a ball through Flow A on
`vercel dev` (which reads library names and writes the `generation_sessions` audit row
on the key). The schema's `pg_cron` heartbeat is plain SQL and holds no key; nothing in
`api/` or `src/` uses a server key. **Remaining:** delete the legacy `service_role` key
in the Supabase dashboard after the scheduled 06:00 UTC keep-alive has run on its own.
The local scripts (`seed.js`, `clean-collinear.js`, `collider-lever-probe.js --from-db`)
take the key inline per run, so pass the `sb_secret_` key there from now on.

Supabase has deprecated the legacy JWT-based API keys (`anon`, `service_role`). The
browser side already uses the new `sb_publishable_…` publishable key, but the
**server side still holds the legacy `service_role` JWT** in the `supabase_for_svg_gen`
Modal secret. Researched against the Supabase docs on 2026-06-24.

**Why this matters (the real wins, not just deprecation):**
- **Hard deadline:** legacy `anon`/`service_role` keys are deleted **late 2026 (exact month TBC)**. After removal, anything still using them breaks. ~6 months out.
- **Independent rotation:** rotating a leaked legacy `service_role` key required rotating the project JWT secret, which logged out *every* signed-in user. The new `sb_secret_…` key rotates on its own in seconds with zero session impact — meaningful for a shared Bill+Duncan tool.
- **Misuse guardrails:** a secret key returns 401 if used from a browser (User-Agent match); you can mint multiple secret keys and revoke them individually.

**Prerequisite already done:** `supabase` pinned to `2.28.3` in both
[generate_svg.py](modal_functions/generate_svg.py) and [keep_alive.py](modal_functions/keep_alive.py)
(2.9.1's regex rejected non-JWT keys). The new secret keys aren't JWTs — they must be
sent on the `apikey` header, not `Authorization: Bearer`; the modern client handles this.

**Scope (low-risk — both key types work simultaneously):**
- In the Supabase dashboard → Settings → API Keys, create a new **secret key** (`sb_secret_…`)
- Update the **value** of the `supabase_for_svg_gen` Modal secret's `SUPABASE_SERVICE_ROLE_KEY` to the new key (env var **name** stays the same — three callers read it: both Modal apps + `scripts/seed.js`)
- `modal deploy modal_functions/generate_svg.py` **and** `modal deploy modal_functions/keep_alive.py` (two separate Modal apps share the secret)
- Test: trigger a generation (Flow A) and run `modal run modal_functions/keep_alive.py`
- Check for any other server-side caller that embeds the key: the schema's `pg_cron` heartbeat job, `pg_net` / Database Webhooks (send the secret on the `apikey` header)
- Once everything is verified on the new key, **delete the legacy `service_role` key** in the dashboard

**Out of scope (separate track):**
- Migrating Supabase **JWT signing keys** to asymmetric (JWKS) so [api/generate.ts](api/generate.ts) can verify user JWTs with a public key locally. Related modernization, NOT required for the API-key swap. Backlog.

**Acceptance**
- Generation flows + keep_alive cron both work on the new `sb_secret_…` key
- Legacy `service_role` key deleted from the Supabase dashboard with nothing broken

---

### 12. Concave collider generation — outer-boundary outline `[ ]`

New initiative driven by the downstream gist repo's concave-collider refactor.
Source of truth for the *why*: [../gist/Notes_on_Concave_Colliders_Refactor.md](../gist/Notes_on_Concave_Colliders_Refactor.md)
(read the Phase 0 + 2026-06-25 "four-option generator" Findings entries).

**Why now.** GIST's physics curriculum needs genuinely concave colliders — open
containers (cup/bucket "catch the marble") and open-top vehicles (wagon, Newton's
1st law). gist **Phase 0 is SHIPPED**: it proved a hand-authored concave outline
decomposes into a dynamic `compound` body that catches and tips, with **zero
engine changes**. The decomposition path (`poly-decomp`'s `makeCCW` + `quickDecomp`)
already exists in gist and is **engine-agnostic** (Rapier *and* Planck parity tested).
So the engine was never the gap — **content + the generator (this repo) are.**

**The decision: decompose DOWNSTREAM; this repo emits the raw concave outline.**
The generator outputs the true concave silhouette as a `type:"convex"` collider
(the accepted-concave misnomer), and gist decomposes it at load — identical to the
Phase 0 hand-authored cup. Chosen over decomposing upstream so `poly-decomp` stays
single-sourced in gist (no second copy here; stored geometry == authored outline).
**We do NOT add `poly-decomp` to this repo.** → **REVISED 2026-07-17 (bird
finding, Task 15):** `poly-decomp@0.3.0` is now a dependency, exact-pinned to
gist's version (frozen upstream since 2018, no install scripts), **verdict-only**
— `planckReadiness` decomposes concave outlines for an exact per-part Planck
check; parts are discarded, never stored/exported. Decomposition *for physics*
stays single-sourced in gist. The original rule's intent (no version drift, no
second physics path) is preserved; only the "never run it here at all" letter
changed, because the runner/bird specimens proved outline-level heuristics
cannot separate safe from harmful concave outlines.

**Keep-in-sync / cross-repo contract (load-bearing):**
- **UPDATE 2026-07-16 — rename greenlit + shipped at the manifest boundary.** gist
  confirmed its loader now reads `type:"polygon"`, so **manifest v2 emits
  `"polygon"`** via `toManifestCollider()` in [App.jsx](src/App.jsx) (incl. inside
  `compound` parts). **Boundary-only by decision (Bill, 2026-07-16):** DB rows,
  `colliderSchema`/`colliderGenerator`, UI, and the LLM contract all still say
  `"convex"` internally — only the export translates. A full internal rename was
  considered and deferred (6+ files + stored-jsonb migration; not worth it while
  only gist consumes the name). The paragraph below records the pre-rename state.
- *(Historical, superseded above)* gist's `ManifestCollider` was `convex | box |
  circle` — no `polygon` type; a `type:"polygon"` entry resolved to `undefined`
  downstream and the body built with **no collider**. That's why this repo emitted
  `type:"convex"` until gist landed its Phase 4 rename. Our `convex`-named outline
  IS the polygon path downstream.
- This is a browser-only generator change. It does **not** touch
  [shared/system_prompt.json](shared/system_prompt.json), so **no `modal deploy`
  is owed** — the LLM still only picks a type intent; the client computes geometry.

**The structural blocker — outer-boundary extraction.** `extractFilledVertices` in
[colliderGenerator.js](src/lib/colliderGenerator.js) returns an *unordered point
cloud* and both entry points `convexHull` it immediately (filling the cup's mouth).
Decomposition downstream needs an **ordered, simple, closed ring** (a single outline
traversal).

**APPROACH — SHIPPED 2026-06-29 (supersedes the 2026-06-25 "vector union" plan).**
Built as a **two-tool auto-fit series** (Bill's framing: try a tool per shape class),
both client-side in [colliderGenerator.js](src/lib/colliderGenerator.js), zero new deps:
- **Single dominant filled path** → `computeConcaveOutline` — native
  `SVGGeometryElement.getTotalLength()` + `getPointAtLength()`, SVG mounted offscreen in
  the live DOM, `getCTM()` → viewBox units. Best for single-path concave shapes (cup).
  Bill tested: no-go for multi-shape (picks only the largest element = the cactus trunk).
- **Multiple filled shapes** → `computeSilhouetteOutline` — render to offscreen canvas
  (4× supersample) → alpha threshold → largest connected component → **Moore-neighbor
  boundary trace** → RDP. Zero dep, structure-agnostic. Bill tested on the cactus:
  "works VERY well."

> **SUPERSEDED:** the original plan was single-path native **+ `polygon-clipping`
> boolean union** for multi-shape, with "bitmap/OpenCV trace rejected (8 MB WASM,
> AA-fuzzy)." *Why we changed our minds:* the raster route is a **~120-line hand-rolled
> Moore-neighbor trace** (NOT OpenCV) — it's dependency-free, captures arms-and-all
> regardless of how the art is built (N shapes, group transforms, rounded corners,
> stroke-only elements), and for axis-aligned art the steps land on real edges. So
> raster won for multi-shape and `polygon-clipping` was never added. (Vector union
> remains a viable alt if we ever need crisper vector edges and accept the dep.)

**Concrete change set in this repo:**
1. **✓ SHIPPED 2026-06-29 (different route than originally specced).**
   [colliderGenerator.js](src/lib/colliderGenerator.js) — instead of
   `extractFilledRings()`+union, added `extractOrderedOutline`/`computeConcaveOutline`
   (single-path native) and `traceSilhouetteRaster`/`computeSilhouetteOutline` (raster).
   Both emit `type:"convex"` with the raw ordered ring, **no hull**; the existing
   point-cloud convex-hull path is untouched (still used for convex blobs).
2. **✓ SHIPPED 2026-06-25** (alongside Collider Lab Phase 2).
   [colliderSchema.js](src/lib/colliderSchema.js) — `validateConvex` now applies the
   `≤ MAX_CONVEX_VERTICES` (8) cap **only to genuinely-convex polygons** (detected via
   `isConvexPolygon` — the shapes Planck consumes directly). A concave outline stored as
   `convex` bypasses the cap and is instead validated as a **simple, non-self-intersecting
   closed ring** via the new exported `isSimplePolygon()` helper (O(n²) proper-crossing
   test). We do NOT pre-guarantee CCW — gist's `makeCCW` normalizes winding; the
   requirement is "ordered simple closed ring." File header comment corrected: the cap
   exists **solely for Planck** (matter.js removed from gist 2026-05-11; Rapier re-hulls,
   no limit). Verified: box4→valid, convex-9→reject (cap), cup-8/cup-12 concave→valid,
   bow-tie→reject (self-intersect).
3. Editor UX — **✓ RESOLVED BY REMOVAL 2026-07-02.** The plan was to flip DetailModal's
   stale amber warning (*"…the engine will use the convex hull"*) to "concave → decomposed
   downstream (allowed)." Instead the entire DetailModal collider section (incl.
   `ColliderEditor`) was removed (Task 13 decision) — so there's no warning left to flip.
   The Collider Lab's own editor already shows the correct "concave → decomposed
   downstream (allowed)" message. [ColliderEditor.jsx](src/components/ColliderEditor.jsx)
   is now orphaned (deletion noted in CLAUDE.md → Known minor issues). Compounds still
   need to become editable in the Lab (`colliderToEditableVertices` returns null for
   `compound` today).

**Four-option generator plan (box / circle / pill / polygon) — verdicts from gist:**
- Emit a **closed polygon, not a "polyline."** An open polyline is a one-sided edge
  chain with no interior volume — invalid on dynamic bodies (the exact failure this
  whole refactor avoids).
- **"Pill" is not a free primitive.** Planck/Box2D has no capsule (only Rapier does),
  and gist's `ShapeDescriptor` is `circle | rectangle | polygon | compound`. Emit a
  pill as a **2-circle + rectangle `compound`** — rides the existing compound path,
  zero adapter change. Collapses four options to three primitives + compound.

**Open questions (UNRESOLVED — UI design is the next conversation):**
- **Outline-selection rule.** When a sprite has several filled shapes (umbrella =
  filled canopy + stroke-only ribs), which is "the outline"? Largest filled path?
  Author-tagged element? Auto-union of all filled shapes? Strokes contribute zero fill
  area, so a fill-union ignores thin ribs — the **Tier-2 umbrella case gist explicitly
  deferred** (fix would be stroke-offsetting, not a rewrite).
- **Type-selection UX.** Does the generator auto-detect polygon-vs-convex, or does the
  four-option choice become an explicit author control (matching the LLM-type-intent
  model)? **← the UI thread Bill wants to open next.**
- **Validation timing.** Add winding/self-intersection rejection here now, or defer to
  gist's Phase-4 build-time validator?

**Scope gate (gist side).** gist's agent-side dev is **paused** pending Bill's
canonical "Tier 1" defined-sim list (cup + open-top wagon confirmed; rest TBC). This
generator work is the "getting ahead" track; the resumed downstream dev is gated on
*lock Tier 1 → implement this change set → gist Phase 4 landing*.

**Acceptance**
- Generator emits an ordered, simple, closed concave outline labeled `type:"convex"`
  for a cup-like SVG (≤8 verts for the first test, matching the Phase 0 recipe)
- A hand-test cup outline round-trips into gist's `manifest.json` and decomposes to a
  3-part compound (verify in gist with `?simdebug=1`)
- Editor no longer tells the user concave is forbidden

---

### 13. Collider Lab — dedicated collider view `[~]`

**Phases 1–2 SHIPPED 2026-06-25** (audit/triage surface + in-place polygon editing +
single-item download). Two Phase-2 sub-items deferred (numeric vertex table, OOB filter);
Phases 3–4 (polygon generation, pill editor) ahead.


Pull all collider review/editing **out of DetailModal** into a separate top-level
**Collider Lab** view: a triage + ground-truth surface where you see "like" SVGs
grouped by collider shape, select one for a large grid-backed view, and confirm/edit
its collider. Consumes the generator work in **Task 12**. Decisions settled 2026-06-25.

**Architecture (low-risk, no schema change, no new deps):**
- **Navigation:** in-app Header view toggle `Grid ⇄ Collider Lab` backed by a `view`
  state in [App.jsx](src/App.jsx). The app has no router — do NOT add one.
- **Data:** new view over existing `useSvgs` items; writes via the existing
  `updatePhysicalProperties` (already targets the parent for children). No schema change.
- **Reuse:** `ColliderPreview` + `ColliderEditor` port in. **Fix the non-square-viewBox
  bug here:** `ColliderEditor` hardcodes a 64×64 canvas, so a rescaled e.g. 35×64 icon
  edits misaligned. The Lab's grid forces honoring real viewBox dims — fixes it properly.

**Grouping (settled):**
- Groups by collider shape: **circle / box / polygon (`convex`) / compound / none**.
  Concave containers are NOT compound here — they're single `convex` rings (gist
  decomposes downstream). Add a **"concave" badge** within the polygon group (detect via
  `isConvexPolygon`) so containers are spottable. The "none" bucket is the triage target.
- **Make grouping EXTENSIBLE:** Bill will define **physics-perspective facets** later
  (richer than shape type). Build the grouping as a pluggable facet, not a hardcoded
  shape switch, so physics facets slot in without a rewrite.

**Ground-truth grid view (the heart):** large render of the unit space (~480px on the
longer viewBox axis), drawing the **viewBox boundary** (correct when non-square), a
**coordinate grid** (lines/labels every 8 units), the SVG content beneath, the collider
overlaid, and a **numerically-editable vertex table** beside the canvas (type `(x,y)`,
not just drag — that's the "ground-truth the coordinates" ask).

**Decisions settled:**
- **DetailModal loses its collider section** → shrinks to read-only thumbnail +
  "Edit in Collider Lab" link. **✓ SHIPPED 2026-07-02.** Generate/edit/save + the
  `ColliderEditor` overlay removed from [DetailModal.jsx](src/components/DetailModal.jsx);
  now a read-only collider overlay + summary + "Edit in Collider Lab ↗" button that
  jumps via `onEditInColliderLab` → App `handleEditInColliderLab` (targets the parent
  for children) → `ColliderLab initialSelectedId`. Rescale-to-fit (which transforms the
  collider) stays in DetailModal. This also retired Task 12 #3's stale concave warning.
- **Children do NOT appear in the Lab** (they inherit; editing writes to the parent).
  Show parents + standalones only.
- **Decomposition = Option A:** edit the raw concave ring, trust gist; do NOT add
  `poly-decomp` here (avoids version-drift with gist's decomposer). Polygons stay
  labeled `type:"convex"` in the manifest **for now** — gist is on dev-hold pending
  Bill's Tier 1 sim list, and Phase 0 tests `convex`-named polygons with zero downstream
  refactor.
- **Polygon generation = single-path native route** (`SVGGeometryElement.getTotalLength()`
  + `getPointAtLength()` on the dominant filled path; zero dependency).

**🔔 Cross-repo reminder (Bill's TODO in gist):** add a **debug switch in gist that
renders the decomposed collider** (how `poly-decomp` actually splits an outline), so we
can ground-truth decomposition downstream *without* importing `poly-decomp` here. This is
the sanctioned substitute for local decomposition preview (Option B, rejected).

**Phasing:**
1. **✓ SHIPPED 2026-06-25.** Lab shell + grouping (extensible facet) + read-only
   ground-truth grid. What landed:
   - [TabStrip.jsx](src/components/TabStrip.jsx) third tab `Collider Lab`;
     [App.jsx](src/App.jsx) `needsLibrary` guard + render branch.
   - [ColliderLab.jsx](src/components/ColliderLab.jsx) — `SHAPE_FACET` grouping (extensible
     `{groups[], bucketOf()}`), triage list, concave badge via `isConvexPolygon`. Excludes
     children + `idea_only`.
   - [ColliderGroundTruth.jsx](src/components/ColliderGroundTruth.jsx) — aspect-correct
     3-layer canvas (icon/grid/collider), reuses `ColliderPreview` + `GeometryInfo`,
     monospace coord readout. Non-square viewBox aligns by construction (sidesteps the
     `ColliderEditor` 64×64-hardcode bug).
   - **Out-of-bounds reveal:** expands the coord space with a gutter when a collider spills
     past 0–W/0–H — extended grid, drawn viewBox boundary, red off-canvas vertex markers,
     amber per-edge overflow warning, `⚠` flags in the readout. Added optional
     `viewBoxMinX/MinY` props to [ColliderPreview.jsx](src/components/ColliderPreview.jsx)
     (default 0,0 — DetailModal unaffected) + `overflow: visible`.
   - **Data-quality finding:** several seeded colliders have vertices below the viewBox
     (confirmed: `dynamics_cart`, `fire_truck`, `flat_asteroid`). Pre-existing defect the
     Lab now surfaces; the fix path is Phase 2 editing.
2. **◐ CORE SHIPPED 2026-06-25.** Editing in the grid — built **directly into
   [ColliderGroundTruth.jsx](src/components/ColliderGroundTruth.jsx)'s expandable
   coordinate space** rather than porting `ColliderEditor` (a better call — sidesteps its
   64×64-hardcode bug entirely, and the fixed-on-entry edit canvas is the only way to reach
   far-off-canvas vertices). What landed: drag/add/remove vertices (`getScreenCTM` in any
   viewBox), **"Pull in-bounds"** (clamp all verts to 0–W/0–H), Save via
   `updatePhysicalProperties` (raw, not `wrapMutation`, so failures report accurately),
   remount-on-`key` reset, convexity-aware validation (convex ≤8 hard gate / concave =
   simple-ring, see Task 12 #2), OOB warning moved **below** the canvas so it never reflows
   the handles, and a **single-item zip download** (`{name}.zip` = SVG + manifest entry via
   shared `buildManifestEntry`; no `markExported`). **Still deferred from this phase:** the
   **numerically-editable vertex table** (type `(x,y)`, not just drag) and the
   **"⚠ N out-of-bounds" filter/sort** so the broken seeded colliders are one click away.
   Editing is **convex-polygon only** so far (circle/box/compound stay read-only).
   **Editor UX redesign 2026-07-02** (prompted by the 33-vert `runner` silhouette being
   unreadable): `PolygonEditLayer` now shows state by **dot color only** (blue idle / white
   hover / red clicked-dragging / red ring = OOB), **no** per-vertex numbers, ×'s, or
   per-edge + ghosts. Hit-testing is geometric (nearest vertex / nearest edge). **Add** =
   click an edge (cursor → `copy` "+" arrow when an edge can accept one); **delete** =
   `Delete`/`Backspace` on the hovered/selected vertex (window listener, ignores text
   fields). The Planck verdict moved **below** the grid so it never shifts the icon/grid
   mid-edit. Still tunable (edge-hit distance) but called good for now.
3. **◐ CORE SHIPPED 2026-06-29.** Polygon generation — TWO auto-fit tools
   (single-path native `computeConcaveOutline` + raster silhouette
   `computeSilhouetteOutline`; see Task 12) wired as ground-truth buttons that drop into
   the Phase-2 edit draft, **plus Planck-readiness warnings** (verdict line + triage
   badges + wrong-tool nudge; see Task 15). **Still ahead:** flip the **DetailModal
   `ColliderEditor`** concave warning ("forbidden" → "decomposed downstream") — Task 12
   #3, still unflipped (the Lab's own editor messaging is already correct).
4. Pill parametric editor (the only "compound" we need near-term — drag two end-circles,
   set radius).

**Acceptance**
- Collider Lab reachable from the Header; groups items by collider shape with a triage
  "none" bucket and a concave badge
- Selecting an item shows the grid view with correct viewBox (incl. non-square),
  coordinate grid, SVG + collider overlay, and an editable vertex table
- Editing writes through `updatePhysicalProperties` (parent for children) — no schema change
- ✓ DetailModal collider section removed in favor of an "Edit in Collider Lab" link (2026-07-02)

---

### 14. Manifest declares its collider coordinate space (Option B) — cross-repo `[✓]` DONE 2026-07-16 (both halves; dynamics_cart round-trip verified)

Cross-repo note from a 2026-06-25 gist session. Source of truth for the *why*:
[../gist/Notes_on_Concave_Colliders_Refactor.md](../gist/Notes_on_Concave_Colliders_Refactor.md)
→ Findings **2026-06-25 "manifest collider viewBox mis-scaling FIXED"** and
**2026-07-16 "manifest-readiness race CLOSED"** (the race entry moved there
from gist's parking lot when it was fixed).

**What just landed in gist (context — Option A, SHIPPED + visually verified).**
gist had a **library-wide** collider bug: its loader
(`scaleManifestColliderToShape`) assumed every collider lived in a **64×64**
viewBox. But our rescaled sprites are **non-square** — **172 of 208** (e.g.
`dynamics_cart` 64×27.43, `frisbee` 64×18.29, `sled` 64×12). For those, gist
squished the collider onto the off-64 axis and mis-centered it, so the object
**sank into surfaces it landed on** (wheels/rim ended up *below* the collider).

This was the **downstream half of the SAME non-square-viewBox problem we fixed
upstream** in `ColliderGroundTruth` (the aspect-correct view that sidesteps the
`ColliderEditor` 64×64-hardcode). Our re-authored colliders looked right **here**
but sank **there**. gist's Option A fix maps **per-axis** from each sprite's true
viewBox (square sprites unchanged; all 172 non-square corrected; cart + frisbee
spot-checked). **Net: colliders authored in this repo's true-viewBox space now map
correctly downstream — the Collider Lab is validated as the spot-check / rebuild
surface (Task 13).**

**Status update (gist session 2026-07-16): the race is CLOSED — independently
of Option B.** gist now gates its sim mount (`adapterReady` in `BaseSimulation`)
on `Promise.all([adapter, loadManifest()])`, so bodies can no longer build
against an unpopulated manifest. Drive-verified by Bill on throttled Slow 4G.
**Consequence for this task:** "dissolves gist's race" is no longer part of
Option B's payoff. What the throttle drive *did* show is that the per-sprite
viewBox fetch pass is the **mount-latency long pole on slow networks** — one
round-trip per approved manifest entry (~0.7 kB each, pure latency, capped by
the browser's per-host connection limit), and gist's sim mount now *waits* for
all of them. Time-to-first-sim on slow connections scales with library size.
So Option B's remaining payoff is: (a) eliminate that N-fetch startup pass,
(b) the self-describing-contract robustness. Still fold into Task 12/13 work;
urgency rises if the library grows much past ~200 sprites.

**What's still open — Option B (the durable contract).** Option A has gist
*infer* the coordinate space by **fetching + parsing every SVG at load** (a
startup fetch pass that gist's mount gate now waits on). Option B makes
the manifest **self-describing**: this repo emits each collider's authoring viewBox
in the export, and gist reads it instead of inferring.

- **This repo's half — ✓ SHIPPED 2026-07-16:** `buildManifestEntry` in
  [App.jsx](src/App.jsx) now emits `view_box: [x, y, w, h]` (parsed from the
  item's own SVG via `parseViewBox`; `null` if unparseable → gist falls back to
  fetch-and-infer for that sprite), and `manifest_version` bumped **1 → 2**.
  Shipped together with the `convex → polygon` boundary rename (Task 12) so v2
  gates both shape changes at once. Covers both consumers automatically (zip
  export + Collider Lab single-item download share the builder).
- **gist's half — ✓ DONE 2026-07-16 (gist-side session, confirmed by Bill):**
  reads `view_box` from the v2 manifest. Verified same day with the export half
  (see acceptance below).
- **Joint decision — ✓ DECIDED 2026-07-16 (gist session):** field is
  **`view_box: [x, y, width, height]`**, a **sibling of `name`/`status`** on the
  entry (NOT inside `physical_properties`). Full 4-tuple matches SVG semantics
  even though our convention pins origin at (0,0). Same "manifest is the
  cross-repo contract" theme as the `convex → polygon` rename (Task 12, also
  greenlit + shipped at the boundary the same day).

**Division of labor (agreed 2026-06-25).** The Collider Lab authors/corrects
colliders and owns the **export half** + the **overshoot cleanup** (below); gist
owns the **loader half** + its own race. Only the field name/shape is joint.

**Adjacent cleanup (this repo, low priority).** The gist audit found **54
colliders that overshoot their sprite viewBox by 1–5 units** (benign silhouette
imprecision — e.g. `drum` +3.7, `hamburger` +5). These are exactly what the
Collider Lab's **out-of-bounds reveal already flags** (Task 13 Phase 1 finding).
Triage in the Lab during Phase 2 editing; not a gist concern.

**Priority: NOT urgent.** Option A already makes gist correct. Option B's payoff is
robustness (if collider-space ever diverges from the SVG viewBox) + dropping gist's
startup fetch + dissolving its race. **Fold into Task 12/13 work** when next
touching export/authoring rather than doing it standalone.

**Acceptance**
- ✓ Manifest export carries each collider's authoring viewBox under the agreed
  field (`view_box: [x,y,w,h]`, entry-level sibling); `manifest_version` bumped
  to 2 (documented in CLAUDE.md → Download approved).
- ✓ gist reads it (loader half landed gist-side 2026-07-16; the race was already
  closed — this bought mount latency, not correctness). Confirm on the gist side
  that the per-SVG viewBox fetch pass is actually removed, not just bypassed —
  that's where the latency win lives.
- ✓ A non-square asset round-trips Lab → manifest → gist: **dynamics_cart**
  (`view_box: [0, 0, 64, 27.4286]`, concave/`polygon` collider) rendered and
  collided correctly — Bill + gist-side session, 2026-07-16.

---

### 15. Planck-readiness warnings (authoring + gist dev build) — cross-repo `[x]` done 2026-08-06

**Strategy (Bill, 2026-06-29):** GIST keeps a **two-engine adapter** (Planck +
Rapier) with **no default** — deliberately, for the learning and to keep the
adapter seam clean for later 3D / better-2D / cross-domain numerical engines
(chem, bio, earth-space). So **we develop to Planck because it's the strictest
constraint** — anything looser comes for free. This repo's job stays: (a) great
SVGs, (b) manifests with the info GIST needs. New: surface **Planck warnings**
so we can make good adapter decisions — **dev-build only, never production**.

**Confirmed gist behavior (agent code-read 2026-06-29, cited):**
`decomposePolygonShape` (gist `src/physics/shapeHelpers.ts:13-22`) runs
`makeCCW` + `quickDecomp` on **every** `type:"convex"` collider (convex→1 part;
concave→compound). **There is NO per-part ≤8 vertex cap anywhere in gist** — a
documented-but-unimplemented gap. Live example: `dynamics_cart` decomposes to
parts `[3,4,4,5,3,9]` — the **9-vertex part already trips it today**. Adapters:
**Rapier** (`RapierAdapter.ts:119`) `ColliderDesc.convexHull` re-hulls every
part → safe at any count; **Planck** (`PlanckAdapter.ts:77`)
`new planck.Polygon(verts)` directly — **silently accepts >8 (no throw),
undefined Box2D behavior** (a quiet correctness bug, not a crash).

**The poly-decomp boundary decides where each warning can live.** This repo
never runs poly-decomp (single-sourced in gist by design), so it only sees the
raw outline. But `quickDecomp` (Bayazit) adds **no Steiner points** — every
decomposed part's vertices are a subset of the outline's — which makes most of
the verdict exactly knowable at authoring time:

| Collider | Verdict (knowable here) |
|---|---|
| circle / box | ok |
| convex ≤8 | ok |
| convex >8 | **fail** — decomposition can't reduce it |
| concave ≤8 | ok — every part is a subset ⇒ all ≤8 |
| concave >8 | **warn** — a part *might* exceed 8; only gist dev build can confirm |

**This repo's half — SHIPPED 2026-06-29:**
- `planckReadiness(collider)` in [colliderSchema.js](src/lib/colliderSchema.js)
  — the ruleset above, `{ level: "ok"|"warn"|"fail", message }`.
- Collider Lab ground-truth: a colored **Planck verdict line**
  ([ColliderGroundTruth.jsx](src/components/ColliderGroundTruth.jsx),
  `PlanckVerdict`), live during edit (reads the draft).
- Lab triage list: **`⚠P` / `✖P` badges** on cards
  ([ColliderLab.jsx](src/components/ColliderLab.jsx), `planckLevel`).
- **Wrong-tool nudge:** both auto-fit trace buttons toast a redirect when their
  output is convex >8 ("silhouette/path is the wrong tool for a convex blob —
  try circle or ≤8 hull").

**gist's half — TODO (gist owns; resumes when gist dev does):** the
AUTHORITATIVE post-decomposition check — only gist can compute it. In
`decomposePolygonShape`, after `quickDecomp`, for each part with
`length > 8`, `console.warn` **gated to dev builds** (`import.meta.env.DEV` or
gist's equivalent) with `{ renderableName, partIndex, vertexCount }`. Resolves
exactly the **concave >8** case this repo can only flag as `warn`. Belongs to
gist's already-deferred "post-decomp part-vertex check" (its Notes ≈315-320).
Do NOT add it to production builds — it's adapter-decision tooling.

**Manifest: no new field (decided, against stamping).** gist already has the
vertices, so its dev build computes the authoritative check itself — stamping a
heuristic `planck_ready` into the manifest would only duplicate it and risk
staleness. Keep the manifest lean. (Unrelated pending manifest change is Task
14's authoring-viewBox.)

**⚠ Cross-repo correction (gist session 2026-07-02) — the cap is 12, not 8.**
Code-read of gist's pinned Planck: `Settings.maxPolygonVertices = 12` (not the
Box2D-classic 8 this task assumed), and `PolygonShape._set` **silently truncates** to
the first 12 verts then convex-hulls them (no throw) — so the real silent-break is a
decomposed part **>12**, not >8. The `planckReadiness` ruleset here (`convex >8 = fail`,
`concave >8 = warn`) is therefore *conservative*, not exact. **Bill's decision: leave
the heuristic as-is for now and DON'T re-tune the threshold yet** — gist is adding a
**collider observation overlay** (renders the actual decomposed geometry + per-part vert
counts, flags parts >12) as an *observation instrument*; the 8-vs-12 portability target
gets decided once we have data on real objects, here and upstream. Concrete data point:
the updated **`runner`** (34-vert concave outline) decomposes to **12 parts, max 7 verts
— safe** — yet this repo's heuristic flags it `warn` (concave >8). That false-alarm gap
is exactly why the authoritative call lives downstream. Source of truth:
[../gist/Notes_on_Concave_Colliders_Refactor.md](../gist/Notes_on_Concave_Colliders_Refactor.md)
→ Findings 2026-07-02 + "Collider debug / observation mode".

**⚠ Cross-repo data (gist session 2026-07-16) — first confirmed HARMFUL
specimen: `bird`. The 2026-07-02 "decide once we have data" gate is answered.**

`bird` (39-vert concave outline, `view_box` 64×53.2573, approved in the v2
library) decomposes (gist `quickDecomp`) to **10 parts, vert counts
`[3,3,10,4,5,4,4,4,4,16]`** — the torso oval is a **16-vertex part, over the
real Planck cap of 12**. Engine-truth diff (a real `planck.Polygon` built from
that part and compared to the authored geometry): Planck keeps the first 12
verts and re-hulls, dropping the four **underbelly** vertices (viewBox
x 15–38, y 34–41) — the belly arc becomes a flat chord, max deviation
**≈6.5% of sprite height**. **Drive-confirmed by Bill same day** (Planck,
`?colliders=1`): the dynamics cart wedged visibly *inside* the drawn
underbelly outline; correct contact on Rapier. Crucially, gist's observation
overlay draws the *authored* decomposition (engine-actual fixture readback is
deferred), so the wrong fixture is **invisible in every tool both repos
currently have** — only behavior reveals it. Exhibit (screenshot + sim JSON):
`../gist/user_exhibits_for_dev_and_debugging/`. Full analysis:
[../gist/Notes_on_Concave_Colliders_Refactor.md](../gist/Notes_on_Concave_Colliders_Refactor.md)
→ Findings 2026-07-16 (asset finding under the manifest-v2 entry).

**What the two specimens decide.** `runner` (34-vert concave → 12 parts,
max 7 — SAFE) and `bird` (39-vert concave → 16-vert part — HARMFUL) both land
in the heuristic's identical `concave >8 ⇒ warn` bucket. No outline-level
threshold re-tune (8 vs 12) can separate them — the verdict is a property of
the *decomposition*, not the outline. So:

- **Recommendation (this repo): make the concave verdict EXACT at authoring
  time.** Run the same decomposition (`poly-decomp`'s `makeCCW` +
  `quickDecomp`, pinned to gist's version) inside `planckReadiness` /
  the Lab, verdict-only — decomposed parts are NOT exported and the manifest
  contract is unchanged (gist still single-sources decomposition for
  physics; this is the same check, run early, on the same deterministic
  algorithm). Result: `bird` → `✖P` with facts ("part 9: 16 verts > 12"),
  `runner` → `ok` (kills its false alarm). The `convex >8` branch can also
  correct to the true cap (≤12 ok).
- **Asset fix:** re-trace / coarsen `bird`'s torso arc so no decomposed part
  exceeds 12 — first entry in the over-cap triage queue (the Lab's exact
  verdict then becomes the regression check at approval).
- **gist's half (unchanged, still pending there):** the dev-build
  post-decompose warn — now with cap **12** (not this task's original 8) and
  a motivating exhibit. Tracked gist-side as roadmap item CC2.

**Acceptance**
- ✓ Lab shows a Planck verdict per collider and badges risky ones in the list.
- ✓ Tracing a convex >8 shape (asteroid) nudges toward circle/hull.
- ✓ Concave verdicts are exact (authoring-time decomposition) — SHIPPED
  2026-07-17: `planckReadiness` runs pinned `poly-decomp@0.3.0`
  (`makeCCW`+`quickDecomp`, mirroring gist's `decomposePolygonShape`) and
  fails with part facts. Convex cap corrected to 12 (`MAX_CONVEX_VERTICES`),
  which also moves the save-gate, editor add-vertex cap, and hull-tool target
  (Bill's call: 12 everywhere). Lab spot-check CONFIRMED by Bill 2026-07-17:
  over-cap SVGs show `✖P`.
- ☑ `bird` re-traced so all decomposed parts ≤12; verified in the Lab —
  2026-08-06, via the auto-coarsen silhouette trace (Task 16 part 1's
  coarsenUntilPlanckSafe), the pilot specimen for that tool.
- ☑ gist dev build warns on any decomposed part >12 (authoritative check)
  and is silent in production — gist-side CC2, confirmed by Bill 2026-08-06.

---

### 16. Over-cap triage: fix options + a "Fix" status for Planck-failing SVGs — `[◐]` part 2 shipped 2026-07-18 (16b); part 1 (fix options) open

Planned by Bill 2026-07-17, immediately after the exact Planck verdict (Task 15)
shipped and his Lab check confirmed over-cap SVGs badge `✖P`. Two parts:

**(1) Think through fix options for colliders that fail the >12 test.** The
verdict now *identifies* failures exactly; this decides how to *repair* them.
Candidate approaches to evaluate (per shape, extending the "auto-fit tool
series" framing — likely no single universal answer):
- **Re-trace coarser** — silhouette trace with a larger RDP epsilon so smooth
  arcs land fewer vertices per convex run. **SHIPPED 2026-08-06** as a
  **Coarseness slider** in the ground-truth view: both trace tools return their
  raw ring, and while a trace draft is active the slider re-runs
  `ringToCollider(ring, ε)` live (verdict recomputes as you slide). Hand-editing
  a vertex or Pull-in-bounds detaches the slider so it can't discard hand work.
- **Manual vertex deletion** in the Lab editor on the offending arc — the
  verdict recomputes live during edit, so "delete until green" already works.
- **Wrong-tool cases** — near-convex blobs should be circle / ≤12-hull, not
  silhouette (the existing nudge). **SHIPPED 2026-07-18:** `◯ Fit circle` /
  `▭ Fit box` buttons in the ground-truth view (`fitPrimitive` →
  `computeColliderForType`) — fit a Planck-safe primitive to the content,
  staged as a draft for review then Save. The direct fix for round/rectangular
  ✖P items (a primitive is always under the cap → verdict goes green). See
  [CLAUDE.md → Collider Lab Phase 3](CLAUDE.md#collider-lab).
- **Compound/pill authoring** for shapes that inherently decompose badly.
- **Possible new tool:** "auto-coarsen until Planck-safe" — iterate RDP epsilon
  until all decomposed parts ≤12. Evaluate whether it earns its complexity vs.
  manual deletion. **SHIPPED 2026-08-06 — and not as a separate tool but as the
  DEFAULT inside both trace tools** (Bill's call: build it into the trace so
  colliders are born safe and never need the fix queue).
  `coarsenUntilPlanckSafe(ring)` in
  [colliderGenerator.js](src/lib/colliderGenerator.js) escalates epsilon
  (×1.4/pass, ≤12 passes, bail at ≤4 verts), re-running the exact
  `planckReadiness` verdict each pass until `ok`; `computeSilhouetteOutline`
  and `computeConcaveOutline` use it by default (`autoCoarsen:false` opts out)
  and report `epsilon`/`coarsenAttempts`/`planckSafe` in debug + the toast.
  Side effect: a trace on a convex blob now coarsens to a Planck-safe ≤12
  convex ring instead of stranding an over-cap polygon, so the old
  "wrong tool" nudge only fires when even the coarsest pass fails.

`bird` (16-vert torso part) is the pilot specimen — its re-trace is Task 15's
remaining ☐ and should exercise whichever option wins.

**(2) New status `fix` + bulk move of failing items — SHIPPED 2026-07-18 (Task 16b; enum migration 11e run + verified same day).** Intent: an
SVG whose collider fails Planck must not sit in the export set
looking shippable. **Scope decision (2026-07-18): the bulk-move sweeps ALL ✖P
items regardless of stage (draft/revised/approved), not just approved.** `fix`
is thus a "broken-collider repair queue" label, not only an approved-quarantine
— the `Fix` filter becomes the complete repair worklist. Consequence: because
`fix` overwrites the prior status, the return path is **manual** (set status
back via DetailModal once the Lab verdict is green — a repaired draft returns to
draft, NOT silently to approved), and the bulk confirm shows a **status
breakdown** so sweeping in-progress items is never a surprise. Status is a
**multi-runtime contract** — the full keep-in-sync map:

- **DB (migration owed):** `svg_status` is a Postgres enum
  ([gist-supabase-schema.sql](gist-supabase-schema.sql) line 24, used by BOTH
  `physics_svgs.status` and `svg_versions.status` — one ALTER covers both).
  Migration: `alter type svg_status add value 'fix';` run in the Supabase SQL
  editor (note: `ADD VALUE` must run outside a transaction block) AND recorded
  in the schema file (migration 11e) so the file doesn't drift from the live DB.
- **Browser:** `STATUSES` + `STATUS_CONFIG` in
  [constants.js](src/lib/constants.js) (new chip color), which FilterBar/
  SvgCard/DetailModal render from. Check the filter "solo" behavior and the
  status dropdown pick it up automatically from `STATUSES`.
- **Export scope:** "Download approved" filters `status === "approved"`, so
  `fix` items drop out of exports automatically — that's the point. No
  manifest shape change (`manifest_version` stays 2; entries already carry
  `status` and `fix` never appears in an export since exports are
  approved-only).
- **NOT in the LLM contract:** statuses aren't in
  [shared/system_prompt.json](shared/system_prompt.json) → no `modal deploy`
  owed.
- **Archive trigger:** each approved→fix move archives the old row + bumps
  `version` (status changes always do). Expected, harmless.
- **Workflow design Qs — RESOLVED:** `fix` → prior status is **manual** via the
  DetailModal status control (renders from `STATUSES`, so `fix` appears
  automatically). Auto-promote logic only touches `draft`; a `fix` item won't
  auto-promote — no change needed. Confirmed.
- **Bulk-move mechanics — SHIPPED:** a Lab triage action, since the failing set
  is computed **client-side** (`planckReadiness` needs the decomposition) so
  plain SQL can't find it. [ColliderLab.jsx](src/components/ColliderLab.jsx)
  `handleBulkMoveToFix` — **"Move all ✖P → Fix (N)"** button that targets
  `planckLevel === "fail"` AND `status !== "fix"` (so re-running is a no-op),
  computed from the FULL lab set (not the filtered view, so nothing hidden is
  missed), with a status-breakdown `window.confirm`, looping `updateStatus`
  (passed as `onSetStatus`). Also added: **status filter buttons** in the Lab
  (mirror FilterBar's solo behavior; idea_only excluded).
- **Second fix-worthy issue: out-of-bounds (OOB) — SHIPPED 2026-07-24.** `fix`
  now has two entry issues, not one: the Planck ✖P verdict AND a collider that
  spills past its icon's viewBox (the data-quality problem the ground-truth
  inspector's expanded grid revealed — `dynamics_cart`, `fire_truck`,
  `flat_asteroid`). The OOB predicate is a **new single-source helper**,
  `colliderOverflow(collider, W, H)` in
  [svgGeometry.js](src/lib/svgGeometry.js) (per-edge overflow vs the 0–W/0–H
  rect, all collider types via `getColliderBounds`), used by ALL THREE
  consumers — the inspector's expanded-space warning (refactored to it), the
  Lab's amber `OOB` card badge, and the Lab's **"Move all OOB → Fix (N)"**
  button — same discipline as `isStale()`, so they can never disagree. The
  sweep shares `bulkMoveToFix(set, reason)` with the ✖P button (full-set
  computation, `status !== "fix"` exclusion, status-breakdown confirm). The
  predicate is deliberately **strict** (any spill counts, matching the
  inspector's red markers — no epsilon); if trivial overflows over-catch, add
  a tolerance later. An item can be both ✖P and OOB — first sweep wins, the
  other button's count drops. Repair = "Pull in-bounds" / vertex-drag /
  primitive resize in the Lab, then the usual manual status return.

**Acceptance**
- ◐ Fix options (part 1): defaults per shape class are now in place — round/
  rectangular → ◯/▭ Fit primitive; traced outlines → auto-coarsen (default in
  both trace tools, 2026-08-06) + Coarseness slider for manual override; last
  resort → manual vertex deletion (verdict recomputes live). `bird` re-traced
  and verified green as the pilot — 2026-08-06 (closed Task 15's ☐).
  **Remaining:** only the call on whether compound/pill authoring is still
  needed for shapes that inherently decompose badly.
- ☑ `fix` exists end-to-end: schema file updated (migration 11e) + `STATUSES`/
  `STATUS_CONFIG` chip (red/rose) + FilterBar button (auto) + Lab status filters.
  Live enum migration run + verified 2026-07-18 (the earlier "Bill still owes
  the migration" note here was stale — CLAUDE.md had it right).
- ☑ Bulk-move sweeps all `✖P` items to `fix`; export scope (`status ===
  "approved"`) verifiably excludes them.
- ☑ OOB sweep (2026-07-24): out-of-bounds items badge `OOB` and bulk-move to
  `fix` via the second sweep button; predicate shared with the inspector.

---

### 17. Cross-repo collider parity: the SG packet from gist `[◐]` SG1 + SG2 shipped 2026-12-07, **confirmed from gist 2026-12-08, and in production by a browser drive the same day**; SG5 closed 2026-12-08 (gist now cuts over-cap parts itself)

**Our response back to gist:** [SG_Response_for_GIST.md](SG_Response_for_GIST.md)
— the doc Bill carried into the gist repo, answering the OPEN HANDOFF block gist
added in `7a0dfcf`. It holds the library-parity proof, both repos' numbers side
by side, the falsifiable 439 → 0 prediction, and five questions for gist.
**Delivered and answered — gist closed the handoff in `60c6987` (2026-12-08) and
its own instrument confirmed the 439 → 0.** That doc is now a historical record:
it is written against the 264-item export, it still says the generator-side code
is "uncommitted pending Bill's review" (it is committed — `73020f4`, `1411ad2`,
`5abe377`, `397f9d6`), and its `cup` name-check was wrong on one point (SG7
below). **Left as-written on purpose** — gist has already read and replied to it,
so editing it now would desync the record from the reply. For current state read
this task; for gist's answers read the handoff block in its doc.

**Source:** [../gist/SVG_Generator_Open_Items.md](../gist/SVG_Generator_Open_Items.md) —
the rationale packet Bill carried over from gist's 2026-12-06 sprite-facing
validation drive. Everything in it was found from the gist side and cannot be
verified from gist, which is why it needs a task here. Standing goal, in Bill's
words: *"the two products — SVG Generator and GIST — talk the same language and
use the same core algorithms where colliders are concerned."*

#### SG1 — the gate was measuring the wrong ring `[x]` done 2026-12-07

**The export invariant held; it just guarded a ring gist never builds.**
`planckReadiness` decomposed the **raw SVG ring**. gist decomposes the ring its
`mapCanonical` produces (`shapeHelpers.ts`), which centres the outline, **flips
y** into physics-Y-up, and scales per axis. `quickDecomp` branches on vertex
order and a y-flip reverses a ring's handedness, so our verdict corresponded to
gist's **mirrored** collider — never the unmirrored one it actually builds.
Before the facing feature there was only the unmirrored path, so the gate had
never measured it. Both sides reported "zero over-cap" while disagreeing with
each other, which is why it survived the library's whole history.

Fixed by one y-flip in the ring copy ([colliderSchema.js](src/lib/colliderSchema.js),
`planckReadiness`). Verified from this side with a read-only harness over all
175 polygon entries of the shipped manifest:

| ring the gate decomposes | disagreements with gist |
|---|---|
| raw SVG coords (before) | **28 of 175** |
| y-flipped (after) | **1** — `box`, and only because of its collinear vertex |
| y-flipped + SG2 clean | **0** at every aspect-preserving scale |

**Centring and scale are deliberately not reproduced.** Decomposition is
invariant under translation and uniform scale, and we cannot know gist's
authored size. Verified identical at 1×, 0.05× and 0.02×.

**Census (the deliverable):** exactly **one** item flips from green to `✖P` —
`wooden_bucket` (`approved`), which reproduces gist's `10 parts / max 13` number
exactly, down to the offending part index. Statuses left untouched per Bill's
call. Whole-manifest verdict through the patched gate: **245 ok / 0 warn / 1 fail**.

**Sequencing note:** gist's card A6 **landed first** (`c883b43`, `mirrorShapeX` +
`mapCanonical`) — gist now decomposes ONCE unmirrored and reflects the *parts*,
so there is only one ring to match and SG5's "measure in both orientations"
clause is moot before it was ever built.

**Found en route — hand back to gist.** A sprite instantiated **off its native
aspect ratio** has gist decomposing an *anisotropically distorted* ring, which
no transform on this side can predict: divergence jumps to **24 of 175** at a
square 1×1 instantiation of non-square sprites (and SG2 barely dents it, 24→23).
Affine distortion preserves convexity and collinearity but not the distances
`quickDecomp` picks diagonals by. Not fixable here.

#### SG2 — drop exactly-collinear vertices `[x]` done 2026-12-07

A collinear vertex carries no shape, but in exact arithmetic its cross product
is 0; once gist scales the ring the value lands on ±ε, `quickDecomp` branches on
the sign and returns an **empty part array** — a body with **no collider**.
Planck drops it through the floor (y = −74.64 m at t = 4 s), Rapier pins it
motionless at spawn, neither warns. gist measured 68 such results over 175
sprites × 113 widths × both orientations.

**The census here is 10 sprites, not the 2 gist found.** gist found the two that
*detonate*; ten carry the trigger, all `approved`, one collinear vertex each:
`box`, `city`, `fishing_boat`, `folding_chair`, `hanging_mass`, `raft`, `sled`,
`soccer_goal_side_wireframe`, `spike_prime_car`, `tractor`. Removal is lossless
or better — part structure unchanged on seven, largest part **shrank** on three
(`box` 7→6, `soccer_goal_side_wireframe` 5→4, `spike_prime_car` 9→8).

**The tolerance is not a tuning knob.** Across the 3,425 vertices of the 175
polygon colliders, exactly 10 sit at *precisely* zero and the next-smallest
cross product is **0.0166**. Any tolerance in that gap selects the identical
ten. `COLLINEAR_EPSILON = 1e-6` sits well below it and exists only to absorb
float noise from `round2()`/RDP.

Three placements, by Bill's call ("auto-clean on save + trace, AND a diagnostic
at export"):
- **`normalizeCollider()`** in [colliderSchema.js](src/lib/colliderSchema.js) —
  the shared transform (recurses into compound parts; primitives untouched).
- **Trace side:** called inside `ringToCollider`
  ([colliderGenerator.js](src/lib/colliderGenerator.js)), the single funnel for
  both trace tools, auto-coarsen and the coarseness slider. Runs **after**
  `round2` on purpose — rounding to 2dp is itself a way to *create* exact
  collinearity.
- **DB write boundary:** `normalizePhysicalProperties` wraps both
  `insertSvg` and `updatePhysicalProperties` ([useSvgs.js](src/hooks/useSvgs.js)).
  Broader than "the Lab's save" deliberately: all ten offenders were authored by
  **Claude** (45° chamfers drawn as two segments), not by the trace tools, so
  filtering only the Lab's generators would leave the LLM minting more.
- **Export diagnostic:** `findCollinearInExport` in [App.jsx](src/App.jsx)
  console-warns during the zip export. Reports, never mutates — an export must
  ship the bytes the library actually holds, so a silent clean there would hide
  drift between Lab, DB and gist. Should never fire now; that is the point.

**Back-catalogue, two paths.** A **"Clean collinear (N)" button in the Collider
Lab** (added 2026-12-07 at Bill's request — he works in the GUI, and the script
needs the service-role key). It mirrors the ✖P/OOB sweeps' shape but writes
geometry instead of status, is not status-filtered (cleaning is a repair, so a
`fix` item qualifies too), and is styled neutrally to mark the difference.
Needed because `normalizeCollider` guards new writes while nothing in the UI
re-saves an untouched collider — `saveDisabled = !dirty || saving || blocked`
blocks a no-op save, so the back-catalogue had no GUI route at all. Verified
against the 2026-12-08 export: targets 11 items / 11 vertices, re-run targets 0,
changes 0 statuses. The script [scripts/clean-collinear.js](scripts/clean-collinear.js) remains the scriptable path,
dry-run by default, `--apply` to write. Needed because all ten are `approved`,
so nothing would ever re-save them and the auto-clean would never fire. The dry
run's printout **is** the audit record: a `physical_properties`-only UPDATE does
not fire `archive_svg_version` (that only snapshots on `svg_content`/`status`
changes), so nothing lands in `svg_versions`. Each write bumps `updated_at` but
not `version`, so the rows become **export-stale** — correct, the geometry
really changed.

**The two fixes meet on `box`:** SG1 made the gate *detect* the zero-part defect
(`warn` — "decomposition produced no parts"), and SG2 removes it (`ok`). Neither
alone would have.

#### gist answered back — handoff CLOSED 2026-12-08 (gist commit `60c6987`)

gist updated [../gist/SVG_Generator_Open_Items.md](../gist/SVG_Generator_Open_Items.md)
after reading our response and ran its own instrument. **Read that doc's top
block for anything in this section**; the numbers below are gist's, not ours.

`scripts/facing/mirror_stability.ts` over the swapped library: **0** over the
12-cap (was 1), **0** zero-part entries, **0** of 201,020 `--sweep` hazard cells
(was **439** of 185,150), and 0 mirror part-count / largest-part / area /
CW-part deltas. **The 439 → 0 prediction landed.** SG1 and SG2 are done on both
sides; `scripts/facing/verify.ts` is 47/47 and `validate.ts` holds its baseline,
so the swap disturbed neither seam.

Our open questions came back answered:

- **Q1 — `view_box` / aspect: YES, gist distorts aspect routinely.** Not a stress
  grid: **17 of 33** sprite instantiations in gist's hand-authored fixtures are
  distorted, and **11 of the 15** on a polygon collider (`dynamics_cart` ×1.167,
  `truck` ×1.153, `box` ×1.10–1.14). Worse in LLM-authored sims *by
  construction* — the objects prompt says "keep the svg's natural aspect ratio"
  while `manifest_names_block()` sends names and display names only, so **the
  model is told to preserve a ratio it is never shown**. gist's conclusion:
  *"the generator's gate is exact for almost nothing in production"*, through no
  fault of ours, because no authoring-time transform can predict a
  non-similarity scale. **This is why SG5 was re-opened** — the answer is
  headroom, not a transform. See the matching correction in
  [CLAUDE.md](CLAUDE.md) → Known minor issues (it used to call this a rare
  residual; it is the normal case).
  - gist also settled its own side: **`view_box` stays in the manifest and the
    mapper** (invariant #8 — colliders are authored in each SVG's true viewBox
    and mapped per-axis; absent it, the mapper defaults to 64×64 and every
    non-square sprite mis-maps). Only the *prompt instruction* was in question,
    and gist's recommendation is reword-not-delete. **Nothing for us to change.**
- **Q3 — the `wooden_bucket` repair is accepted.** 28 → 9 verts, 10 parts
  (max 13) → 2 parts (max 8), area +2.4%, unobservable (it appears in no fixture
  or source). ⚠ **Do NOT restore the original 28-vertex outline from
  `svg_versions`** — Bill confirmed the simplification was deliberate authoring,
  not an automated coarsen. Keeping the authored outline and letting the engine
  cope was rejected: Planck truncates silently while Rapier re-hulls, so the two
  engines would disagree.
- **Q5 — ratified: stays at EXACT-ZERO.** `COLLINEAR_EPSILON = 1e-6` is right as
  shipped; no minimum-cross-product rule. A margin rule would delete real
  geometry, and the number would have to come from a sweep of *post-scaling*
  cross products that nobody has run. A8's hull fallback stays as gist's backstop
  for anything landing on ±ε after scaling.
- **Q4a — the 16 hairline OOB readings are accepted as non-defects.** ≤0.06% of
  64 units, and gist seats by the sprite's bbox, not the collider's, so none of
  it reaches the sim. Recorded so a future exact comparison doesn't read them as
  a regression.

**SG7 (gist-side, and our one factual miss).** Our response read the `cup` grep
hits as substring noise from the container-synthesis path. They were real:
`ballIntoCupArc.json` and `ballIntoCupDrop.json` carried a literal
`"svg": "cup"`, so deleting `cup` silently gave two concave-regression fixtures a
plain rectangle collider. **Resolved by gist, not by us** — both fixtures were
Phase-0 relics and are now re-authored to the `container` form, which synthesizes
the U profile. **`cup` stays deleted** and the 1:1 library is intact. No action
here; noted because it is the kind of miss a name-check can make from this side.

**The `dress_shoe` loose end is already closed.** The packet warns that the next
export would orphan `dress_shoe.svg`. It didn't — a later export already shipped.
Verified 2026-12-07 against what gist serves: **263 items**, `exported_at
2026-12-08T03:16:21.773Z` (newer than the 264-item 01:32:35 export the packet
describes), `dress_shoe` gone from the manifest **and** off disk, re-traced
`pumpkin` v10 (15 verts) and `cactus` v2 (14 verts) both carried, **263 entries /
263 files, zero orphans either direction, all 263 `approved`.**

- **SG6 — re-confirm the approved-only export path** `[x]` **done 2026-12-08 —
  nothing has ever reached a manifest with `status !== "approved"`.** Performed as
  step 1 of the post-SG1 re-triage: the library was re-triaged in the Collider Lab
  through the **corrected** ring — the first time it had ever been measured by a
  right gate — and **0 items dropped out of `approved`** (the one green → ✖P flip,
  `wooden_bucket`, was repaired rather than quarantined). Independently re-checked
  2026-12-07 against the served manifest: 263 of 263 entries `approved`,
  `export_mode: all_approved`. The export invariant (✖P/OOB → `fix`; "Download
  approved" filters `status === "approved"`) held even while the verdict feeding
  it was computed on the wrong ring.

#### Confirmed in production — VM browser drive, 2026-12-08

GIST `b98c2bf` went live at https://gist-bill-dev.vercel.app serving our
2026-12-08T03:16Z export (263 entries: 189 polygon, 42 box, 32 circle). A VM
agent drove the **live site in a real browser** (Playwright/Chromium), plus a
local copy and GIST's seam harnesses. Report:
`../../VM_Agent_Testing_of_GIST/2026-12-08-facing-recheck/findings.md`. What it
settles for this repo:

- **SG1 and SG2 hold in production, not only by instrument.** `box` and
  `spike_prime_car` have a collider at every size tried (Dec 6 fixture size,
  native at 1.5 m and 4.0 m, one off-aspect), both facings, both engines, and
  rest on the floor. On Dec 6 they had none when unmirrored. No diagnostic
  fires: the shipped outlines no longer trigger an empty decomposition at all,
  which is SG2's collinear filter doing its job.
- **All 263 sprites mirror as an exact part-for-part reflection** (max vertex
  error 0.1 mm), on the live site and the local build.
- **`wooden_bucket`** (re-traced 28 → 9 vertices) renders in all 14 variants on
  both engines: 2 parts, 3 and 8 vertices. On Dec 6 it blanked the page.
- **Library-wide seam sweep** (199,962 cells): 0 empty decompositions, largest
  part 12, 0 over cap; `overcap_split` hash `0d81875d80b49297`, unchanged.
- **GIST's split works in the browser.** With the pre-swap library at the old
  `dress_shoe` / `cactus` / `pumpkin` crossings (×1.34 / ×1.41 / ×2.08), the
  largest part is 8 and the outline is unchanged (IoU ≥ 0.9999).

Nothing in the drive reopens SG5 or Task 18. It also re-reported `exported_by`
in the live manifest (see the 2026-12-08 status block at the top of this file).

#### Still open from the packet

- **SG3 — `mirrorable: false` as a manifest field** `[◐]` *approved by Bill
  2026-12-06; built and exported 2026-12-09. GIST's reader is its follow-up.* A **hard override** that beats an explicit authored
  `facing` and reports on gist's diagnostics bus, because a backwards clock face
  is never what an author meant. Replaces gist's hardcoded `NON_FLIPPING_SPRITES`
  list, which conflates two different reasons: `alarm_clock` and
  `large_analog_clock_face` must never mirror (numerals reverse), while `arrow`
  merely has no motion to infer from — so **`arrow` must NOT carry the flag**.
  Needs a schema migration (11f), a DetailModal toggle, the manifest field, and
  a `manifest_version` bump for gist to key off.
  - **Built 2026-12-09, with one change to that shape, agreed by Bill: no
    migration.** The flag lives **inside `physical_properties`** as
    `mirrorable: false`. Colour variants inherit it with the collider (a
    recoloured clock has the same numerals); every write path merges, so it
    survives collider saves, rescales and Claude revisions; nothing to run in the
    SQL editor and no `modal deploy` (Claude never sees or writes it). A column
    would have needed a migration, a `svgs_with_details` rebuild, its own child
    inheritance and a new mutation, for one boolean on 2 of 263 sprites.
  - **UI:** a "Never mirror" checkbox under the collider row in DetailModal
    (`handleSetMirrorable` in App.jsx writes to the parent; read-only on
    variants, hidden for idea_only). Un-ticking writes `mirrorable: true`.
  - **Manifest v3:** `buildManifestEntry` lifts the flag out to a top-level
    `mirrorable` boolean on **every** entry, beside `view_box`; anything but an
    explicit `false` exports as `true`. Checked by running the real function:
    collider-only entries (all 263 today) export unchanged apart from
    `mirrorable: true`.
  - ✅ **Flagged and exported 2026-12-09** (Download approved → All approved,
    `exported_at 2026-12-09T16:56:53Z`, dropped into `../gist/public/renderables/`,
    not yet committed there). **18 sprites carry `mirrorable: false`:**
    `alarm_clock`, `large_analog_clock_face`, `milk_carton` (printed label) and
    `billiard_ball_1`–`15` (numerals); none has colour variants. `arrow` and
    `cue_ball` stay `true` on purpose. Checked against GIST's committed manifest:
    263 entries, 1:1 with the SVGs, every entry identical apart from the new
    field, no `exported_by` and no `@` in the file, `overcap_split` hash
    unchanged at `0d81875d80b49297`. Bill picked the set beyond the two clocks;
    a first export had missed `large_analog_clock_face` and `billiard_ball_7`,
    caught by that check and re-exported before GIST used it.
  - **For the GIST session**, which keeps `NON_FLIPPING_SPRITES` until this
    export arrives: *treat a missing `mirrorable` as `true`; only an explicit
    `mirrorable: false` blocks mirroring, and it beats an authored `facing`, with
    a report on the diagnostics bus.* Two code facts as of `b98c2bf`:
    `resolveMirrored` checks explicit `facing` BEFORE the list, so the manifest
    check must move above it; and once the list is gone, `arrow` will auto-mirror
    under leftward motion (intended per A2). `verify.ts:58` asserts the list.
    Land the reader and the new manifest in one commit, so the clocks are never
    unprotected in between.
- **SG4 — flush, flat footprint** `[ ]` *accepted 2026-12-06.* gist seats by
  **bounding box, not collider** (its invariant #1), so a collider floating
  inside its bbox is dropped at t=0 and bounces at the e=0.8 default. Drop median
  11 mm, max 557 mm; seating flush recovers the resting-contact census **36% →
  60%**. Rule: collider's lowest point at the bbox bottom, footprint a flat
  segment ≥30% of width. ⚠ Does **not** fix the resting-contact instability
  itself — that is gist's Rapier core bump. Do not oversell it.
- **SG5 — per-part vertex budget** `[x]` **CLOSED 2026-12-08 — superseded by
  gist's own fix; read the last bullet of this item first. Everything between
  here and there is history.** Earlier the same day it was DECIDED as a RATCHET,
  with the correctness half shipped and the code half not. The 2026-12-07
  deferral was right — the measurement changed the rule's shape from a sweep into
  a ratchet. **Bill's call: "I'll manually retrace the 3 and we'll adopt ≤8 for
  newly authored."**
  - **What forced it: a new hazard class, the scale twin of the mirror bug.**
    gist's A6 made the census orientation-invariant but **not scale-invariant**.
    Swept `w` × `h` independently (201,020 cells), exactly **3 of 190** entries
    crossed the 12-cap, and *only under distortion* — `dress_shoe` first fails at
    ×1.34, `cactus` at ×1.41, `pumpkin` at ×2.08. All three read clean at native
    aspect, which is how they hid. Per Q1 above, ×1.34 is not a grid artifact.
  - **The distribution is gate-shaped, and that is the real finding.** Largest
    decomposed part over 190 polygon entries at native aspect: 69 at 4–8, 38 at
    9–10, **83 at exactly 11–12**, and **0 over 12**. The library has been
    coarsened until it *just* passed a 12-vertex gate, so it currently has almost
    no headroom by construction.
  - ✅ **Correctness goal MET (verified by gist 2026-12-08).** Bill re-traced
    `pumpkin` (28 → 15 verts) and `cactus` (30 → 14) and deleted `dress_shoe`
    outright. Over-cap cells **262 → 0** and **374 → 0**; under the cap at every
    aspect swept. Neither new outline carries a collinear vertex, so SG2 stays
    clean. **The silent-truncation exposure is gone.**
  - ⚠️ **The ≤8 target was NOT met, and coarsening cannot reach it — read this
    before writing the code.** Largest parts are **11** (`pumpkin`) and **10**
    (`cactus`), and two readings got *worse*: `pumpkin`'s native-aspect largest
    part went **9 → 11**, and `cactus`'s first over-8 failure moved **earlier**,
    ×1.41 → ×1.23. **Mechanism — a genuine non-monotonicity:** coarsening removes
    vertices but also removes the places `quickDecomp` can cut, so part count
    collapses (`pumpkin` 8 → 4, `cactus` 6 → 4) and each surviving part absorbs
    more vertices. gist's verdict: **"outline coarseness is the wrong lever for a
    per-part budget"** — same family as the resting-contact and `box`-scale
    findings, the knob is not a quality dial.
  - **Therefore the shipped assignment needs a design call first, not a
    straight implementation.** gist's written ask is "target ≤8 in auto-coarsen
    and the coarseness slider's default landing spot" — but auto-coarsen's only
    lever is RDP epsilon, the exact knob just measured as non-monotonic against
    max-verts-per-part. Wiring ≤8 into `coarsenUntilPlanckSafe` could make the
    metric worse, as it did on `pumpkin`.
  - ✅ **LEVER QUESTION RESOLVED 2026-12-07 — measured, and the answer is "enumerate,
    don't climb."** Bill's framing: *"what if it's more of a 1D or 2D space where
    you predict values for which ≤8 is true and the knob traverses that space to
    the locations where ≤8 is met?"* That is the right structure, and a probe over
    all 189 polygon entries through gist's exact `mapCanonical` confirms it. The
    space is **(vertex count) × (rotation phase)**, with aspect ratio as a
    **dimension to take the worst case over, not a third knob** — conflating those
    is how the three sprites hid. Findings, in full in
    [Collider_Geometry_Notes.md](Collider_Geometry_Notes.md):
    - **RDP is the wrong axis; Visvalingam–Whyatt is the right one.** RDP is a
      *threshold* that drops an unpredictable count per nudge; Visvalingam ranks
      vertices by effective area and yields a **nested ladder, one ring per vertex
      count** — an integer axis you can walk while evaluating the true objective
      per rung. Non-monotonicity stops mattering once you enumerate.
    - **Invert the objective:** keep the **most** vertices subject to ≤8, not
      "coarsen until it passes" (escalation stops at the first feasible point going
      coarser, which can skip a better one).
    - **≤8 is reachable for 189 of 189** — but at a **median 37% of vertices
      discarded** (`cherry_blossom_tree` 29→10, `monkey` 35→13, `duck` 34→14).
      That is the measured price tag on the library-wide sweep gist declined, and
      it independently justifies the declining.
    - **38 entries sit at exactly 12** under distortion — "no headroom by
      construction", now with names (`bird`, `apple`, `asteroid`,
      `acoustic_guitar`, …). The probe also independently reproduces gist's
      **0 over the 12-cap**, which validates the transform replication.
    - **Rotation is a new, free lever** → promoted to its own task, **Task 18**.
    - ⚠️ **And the search cannot be made a guarantee, which confirms gist's call
      from this side.** A rotation chosen on a 0.5-step (w,h) grid was re-tested
      on 2× and 4× finer grids: 8 of 10 hold, but `bar_stool` leaks 8→9 and
      `barrelwithhoops` **8→11**. The objective is a *discontinuous* function of a
      *continuous* parameter (chosen diagonals jump where two candidate distances
      cross), so sampling can never certify it. **Authoring-time search buys
      margin, never a guarantee** — the real per-part guarantee has to run at the
      instantiated size, i.e. in gist's `decomposePolygonShape`. This is the same
      failure shape as SG1, one level up.
  - **So the ≤8 ratchet ships as a WARNING plus new tools, not as a gate** — see
    **Task 18**, which carries the implementation. The 12-cap stays the hard line.
  - **What we still owe, with strengths as gist stated them:** adopt ≤8 as a
    **target for new and re-traced colliders only**, as a **warn at 9–12, never a
    block** (83 of 190 entries live there legitimately and must not start
    failing); measure **per decomposed part, never the raw outline** (128
    outlines exceed 12 verts with zero parts over); and **do NOT mass re-trace**
    or let a bulk tool quietly coarsen the 11–12 pile — the art is Bill's, and
    118 of those 121 are implicated by no measurement. The "both orientations"
    clause stays dead (A6 landed).
  - **≤8 is a heuristic here and cannot be made a guarantee** — for Q1's reason:
    this repo cannot know the authored `w`/`h`, so no authoring-time budget
    survives an arbitrary non-similarity scale. **A real per-part guarantee
    belongs in gist**, splitting any over-budget part *after* scaling in
    `decomposePolygonShape` (lossless, where re-tracing is not). gist records
    that as the only place it can live, and explicitly **not** as proposed work.
  - **Enforcement is gist's card A10** — a build-time census sweeping `w` × `h`
    independently, failing on any part over 12 in ANY cell. Until it lands,
    ≤8-for-new-work is a convention, not a guarantee, and a green census is a
    dated spot-check rather than a property.
  - ✅ **SUPERSEDED 2026-12-08 (later the same day): gist built the guarantee.**
    The two bullets above are history. gist's `decomposePolygonShape` now cuts
    any convex part over 12 vertices into under-cap convex pieces after scaling
    (lossless; 13 → 7 + 8), and its hull fallback goes through the same cut.
    gist measured its shipped library byte-identical across 199,962 cells and
    the pre-swap library at 2,178 over-cap cells → 0. For this repo:
    - the 12-vertex gate and `fix` quarantine **stay**, as authoring hygiene; a
      miss no longer produces a wrong collider downstream;
    - **≤8 has no correctness role left**, and gist's A10 over-cap census is not
      coming (nothing for it to catch);
    - **SG5 is closed** with nothing further owed from this side;
    - **Task 18 is parked** (Bill, 2026-12-08) — see the note at its head.

---

### 18. Collider Lab toolkit: rotation, the Visvalingam ladder, and compound authoring `[ ]` — ⏸ PARKED 2026-12-08 (Bill)

> **⚠️ Read before starting any of 18a–18d (2026-12-08).** This task exists to
> buy headroom under Planck's 12-vertex cap. gist now cuts over-cap parts itself
> at load (Task 17 → SG5, last bullet), so that headroom protects nothing.
>
> | sub-task | still worth doing? |
> |---|---|
> | 18a rotate ring | no safety value; cosmetic (fewer, tidier parts) |
> | 18b Visvalingam ladder | a nicer coarseness slider, independent of the cap; optional |
> | 18c compound authoring | still closes Task 16's compound/pill thread, for shapes one outline cannot describe; optional |
> | 18d ≤8 swept warn | **drop** — it warns about a condition gist now handles |
>
> **⏸ PARKED by Bill, 2026-12-08** (*"Let's park Task 18"*), all four
> sub-tasks, until after the GIST MVP. Do not start any of them without Bill
> reopening the task. The measurements and reasoning below are unchanged and
> still correct as geometry.

**Framing (Bill's, and it is the organizing principle):** the Lab already gives
one author — Bill, the generator's only user — **a set of tools to choose between**
rather than one universal extractor: ◯ Fit circle, ▭ Fit box, ⬡ Trace path,
▦ Trace silhouette. This task **adds three more tools to that bench** and makes
≤8 a warning rather than a gate, so there is always something to reach for when a
shape fights the cap — whether authoring a new object for GIST or repairing an
existing one.

**Why these three and not others:** they came out of the SG5 lever measurement
(Task 17 → SG5, and [Collider_Geometry_Notes.md](Collider_Geometry_Notes.md) for
the geometry). Each occupies a different point on the art-cost axis, which is what
makes them a *bench* and not a pile.

| tool | art cost | buys | reach for it when |
|---|---|---|---|
| ◯ / ▭ primitives *(shipped)* | replaces silhouette | always under cap | the object *is* round or boxy |
| **⟳ Rotate ring** *(18a)* | **none** | 54/189 improve; 10 cross >8 → ≤8 | always — free, try first |
| **Visvalingam ladder** *(18b)* | chosen per rung | enumerable search, honest verdict | the shape needs real simplification |
| **Compound authoring** *(18c)* | **none** | per-part budget by construction | detailed art you refuse to coarsen |
| **≤8 warn** *(18d)* | — | margin against aspect distortion | new + re-traced work |

#### 18a. ⟳ Rotate ring — the free lever `[ ]` highest value per unit of work

**Mechanism, verified from source, not inferred.** `quickDecomp`
([node_modules/poly-decomp/src/index.js:478-589](node_modules/poly-decomp/src/index.js#L478-L589))
resolves the **first reflex vertex in index order**, splits there, recurses on both
halves, and `return`s — it never considers a later reflex vertex at that level. So
**which vertex is stored at index 0 selects the root of the entire cut tree.**
Same vertices, same silhouette, different decomposition.

- **Measured:** over 189 polygon colliders, **54 improve** their worst-case
  largest part from a pure reorder; **10 cross from >8 to ≤8 outright**
  (`open_umbrella` 11→8, `bar_stool` 11→8, `alarm_clock` 9→8, `hippo` 9→8,
  `barrelwithhoops` 9→8, `cfl_bulb`/`halogen_bulb` 9→8, `cypress_tree` 9→6,
  `watermelon_slice` 9→6, `hamburger` 9→8). `pumpkin` 11→9.
- **It persists through the manifest.** gist decomposes the ring in manifest
  order, and `makeCCW` only *reverses* (index 0 survives a reversal), so storing a
  rotated ring ships the benefit downstream with no gist-side change.
- **Scope:** a Lab button that searches k = 0…n−1, scores each by worst-case
  max-part over a (w,h) grid, and stages the best as an edit draft like the other
  tools. Zero schema change — it rewrites `points` order only.
- ⚠️ **Validate the chosen k on a FINE grid, and say so in the UI.** On a
  0.5-step grid 8 of 10 winners hold at 2× and 4× finer, but `bar_stool` leaks
  8→9 and `barrelwithhoops` **8→11**. Pick k against the finest grid that is
  affordable, report the grid used, and treat the result as margin rather than a
  guarantee (Task 17 → SG5 for why this is structural).
- **Teachable, and worth surfacing in the tooltip:** this is a *relabeling* that
  changes a greedy algorithm's output. Nothing about the shape changed.

#### 18b. Visvalingam ladder — replace RDP as the coarseness axis `[ ]`

Today both trace tools and the Coarseness slider drive **RDP epsilon**, a distance
*threshold* whose output vertex count is an unpredictable step function of ε. And
max-verts-per-part is **non-monotonic** in coarseness — re-tracing `pumpkin`
28 → 15 verts moved its native-aspect largest part **9 → 11**, because removing a
vertex also removes a place `quickDecomp` may cut *to*, so parts merge and fatten.

- **Replace the axis with Visvalingam–Whyatt:** rank vertices by effective area,
  remove smallest-first. That gives a **nested ladder with exactly one ring per
  vertex count** — an integer axis where the slider position *is* the vertex
  count, and the Planck verdict can be evaluated per rung.
- **Invert the objective** in `coarsenUntilPlanckSafe`: keep the **most** vertices
  subject to the verdict passing, instead of escalating until it first passes.
  Enumeration makes non-monotonicity irrelevant — the function needn't be
  well-behaved, only cheap, and each rung is one `quickDecomp` call.
- **Keep RDP available** for the raw trace ring (it is what turns a 400-point
  raster trace into something tractable); the ladder governs the *authoring*
  range the slider exposes. Don't delete a working path.
- **UI consequence, a genuine improvement:** the slider becomes "how many
  vertices do you want", with the verdict and part count live beside it — instead
  of an opaque ε. Preserve the existing detach-on-hand-edit behavior.

#### 18c. Compound authoring — the structural, art-free lever `[ ]` also closes Task 16's last thread

**This answers the open compound/pill question in Task 16 part 1 in the
affirmative, and now for a measured reason.** If the metric is *max vertices per
part*, authoring a sprite as 2–3 deliberate pieces satisfies it **by
construction** — you choose the parts, so no part is oversized — and **no
silhouette detail is lost**. It is the only lever that is both free of art cost
and genuinely structural.

- **Why it matters now:** reaching ≤8 by simplification costs a **median 37% of
  vertices** across the 118 sprites that need it. Compound is the alternative for
  art Bill won't coarsen.
- `compound` already exists in the schema, validation recurses per-part, and the
  manifest/export path carries it (the `convex → polygon` rename applies inside
  parts). **What's missing is authoring:** `compound` is the one collider type the
  Lab still treats as read-only.
- **Scope:** add/remove parts, edit each part with the existing `PolygonEditLayer`
  / `PrimitiveEditLayer`, per-part Planck verdicts plus a worst-part roll-up. A
  pill (capsule) is the common special case — two circles plus a box — and is
  worth a preset.

#### 18d. ≤8 as a WARNING on the SWEPT reading, never a block `[ ]`

- Warn at 9–12, block only over 12. **83 of 190 entries legitimately live at
  11–12** and must not start failing — the library was coarsened until it just
  passed a 12-gate, so it has almost no headroom by construction.
- Surface it where the verdict already lives (`PlanckVerdict` + the Lab's
  `⚠P`/`✖P` badges) as a third, softer state. Target new and re-traced colliders;
  **do not** sweep the library, and **do not** let any bulk tool quietly coarsen
  the 11–12 pile. The art is Bill's.
- ⚠️ **The warn must read the SWEPT worst case, not the stored-ring verdict
  (amended 2026-12-08).** `planckReadiness` measures the collider as stored, at
  native aspect — and that is the reading **all three over-cap sprites passed**
  while failing under distortion (`dress_shoe` ×1.34, `cactus` ×1.41, `pumpkin`
  ×2.08). Warning on it would warn on a number we have measured to be optimistic,
  which is precisely how those three hid. The warn therefore needs `max verts per
  decomposed part, worst case over an independently swept (w,h) grid` — the
  quantity [scripts/collider-lever-probe.js](scripts/collider-lever-probe.js)
  reports.
- ✅ **And it can run LIVE — measured 2026-12-08, this is the part that makes 18d
  worth doing.** One 144-cell sweep costs **0.3–1.9 ms** (`wooden_bucket` 0.3,
  `pumpkin` 0.6, `bird` 1.6, `monkey` 1.9); a 529-cell sweep is still 0.6–7.0 ms.
  All inside one 16 ms frame, so the swept reading can recompute on every edit
  alongside the existing verdict. **That makes our half of gist's card A10
  authoring-time rather than build-time** — a sweep that runs on every edit is
  never "a thing someone remembers to run", so a green reading stops being a
  dated claim. gist cannot do this (it only sees colliders at load); we can.
- **Keep the hard 12-block on the STORED ring**, and add the swept worst case as
  the warning line beside it. Rationale: the stored-ring reading is what gist
  decomposes at native aspect, so leaving the block there changes no existing save
  behavior, and nothing in the library would start failing (the sweep reports
  0 over cap). Blocking on the swept figure instead would be a policy change —
  Bill's call, not a default.
- **Why a warning and not a gate, even swept:** no authoring-time budget survives
  an arbitrary non-similarity scale, because this repo cannot know gist's authored
  `w`/`h`, and a swept reading is still a *sampled* one (a rotation chosen on one
  grid can leak on a finer one — `barrelwithhoops` 8→11). The real guarantee
  belongs in gist's `decomposePolygonShape`, after scaling. Full reasoning in
  Task 17 → SG5 and [Collider_Geometry_Notes.md](Collider_Geometry_Notes.md) §7.

**Suggested order:** 18a (free, immediate, no art decisions) → 18d (cheap, makes
the other tools legible) → 18b (touches the trace path, so do it with care) →
18c (largest build).

**The measurement is committed: [scripts/collider-lever-probe.js](scripts/collider-lever-probe.js)**
(2026-12-08), alongside [scripts/clean-collinear.js](scripts/clean-collinear.js).
**Read-only** — no `--apply`, no Supabase client, no secrets — so re-running it is
free. Three modes: `--mode=feasibility` (default, library-wide), `--mode=rotation`
(is a chosen `k` robust across grids), `--mode=oracle` (greedy vs optimal). It
reads gist's **served** manifest by default and prints the path + `exported_at`,
because the library runs ahead of the last export and the two can diverge. Every
number in this task and in [Collider_Geometry_Notes.md](Collider_Geometry_Notes.md)
is reproducible from it — re-run before trusting any of them, since the library
moves.

---

## Completed off-task-list work

### Trash (soft delete) + rename (2026-06-24) `[x]`

QoL: cull and redo objects, and fix slugs, without losing data or names.

What landed:
- **Schema migration 11d** (run by Bill 2026-06-24): `deleted_at`/`deleted_by` columns on `physics_svgs`; the global `unique (name)` constraint replaced with a partial unique index `physics_svgs_name_active_key on (name) where deleted_at is null`; `svgs_with_details` view recreated to expose `deleted_at`/`deleted_by`/`deleted_by_name`. Verified: trash → name freed → new object with the same name inserts → restore prompts for a new name.
- **Filesystem name semantics:** names are unique only among ACTIVE items. Trashing frees the name; trashed rows can share names. Collision checks (create/rename/restore) compare against active names only.
- **[useSvgs.js](src/hooks/useSvgs.js):** `items` excludes trashed; new `trashedItems` list; mutations `renameSvg` (DB-first + `onRenamed` callback), `trashSvg` (cascade via one `.or()` UPDATE), `restoreSvg` (keyed by `_uuid`, optional rename-on-collision), `deleteSvgPermanently` (owner-only cascade hard delete). Shape gained `deletedAt`/`deletedByName`.
- **[DetailModal.jsx](src/components/DetailModal.jsx):** inline rename (slug primary + autofocused, display label auto-follows underscores→spaces until edited) and a Trash button (cascade-count confirm for parents).
- **[TrashPanel.jsx](src/components/TrashPanel.jsx)** (new) + Header `Trash (N)` button: per-row Restore (blank rename field on collision — never auto-suffixed, because the slug is semantic LLM input) and owner-only Delete.
- **RLS:** no new policies — trash/restore are UPDATEs (editor), permanent delete is a DELETE (owner).

See [CLAUDE.md → Trash (soft delete) and rename](CLAUDE.md#trash-soft-delete-and-rename).

**Backlog spun off:** none required. Possible future polish — replace the `window.confirm` trash/delete dialogs with styled modals; surface "(N variants)" cascade scope in the grid not just the modal.

### Collider system (2026-04-12) `[x]`

What landed:
- **Collider schema** (`src/lib/colliderSchema.js`): types (circle, box, convex ≤8 verts, compound), validation, `colliderToEditableVertices()`, `isConvexPolygon()`
- **Programmatic generator** (`src/lib/colliderGenerator.js`): SVG → collider via DOMParser + convex hull (Andrew's monotone chain) + RDP simplification. Zero dependencies. Detects circles/boxes, falls back to convex polygon.
- **ColliderPreview** (`src/components/ColliderPreview.jsx`): static blue dashed SVG overlay for all collider types
- **ColliderEditor** (`src/components/ColliderEditor.jsx`): interactive polygon editor — drag vertices, click + to add on edges, click × to remove. Live convexity warning. Pointer capture for smooth drag. Coordinate mapping via `SVGSVGElement.getScreenCTM()`.
- **DetailModal collider section**: Generate/Edit/Save/Remove/Show/Hide controls. Edit mode swaps preview for editor. Inheritance display for children ("inherited from {parent}"). Saves target the parent item for children.
- **LLM-generated colliders**: system prompt includes `colliderRules`. Flows A/B/C return `{"svg", "collider"}` from Claude. Flow D skipped (inherits from parent). `extract_svg_and_collider()` in Python with graceful fallback.
- **`useSvgs.updatePhysicalProperties`** mutation with optimistic update that propagates to children's `effectivePhysicalProperties`. `insertSvg` accepts optional `physicalProperties` for atomic insert+collider in Flows A/C.

### Parent-child parenting for color variants (2026-04-12) `[x]`

What landed:
- **Schema migration 11c**: `parent_id uuid REFERENCES physics_svgs(id)` self-referencing FK + index. View updated with `parent_name` join.
- **useSvgs item shape**: new fields `parentId`, `_parentUuid`, `variants[]`, `effectivePhysicalProperties`. `addVariantInfo()` computes inheritance after loading.
- **Flow D**: `insertSvg` sets `parent_id` on color variant insert. One-level-only rule enforced (if source is itself a child, uses its parent).
- **SvgCard**: color dots (from COLOR_RAMPS) on parent cards bottom-left. `↑ parent_name` text on variant cards.
- **Manifest export**: uses `effectivePhysicalProperties` (inherited) + `parent` field per item.
- **Manual backfill**: SQL template in migration 11c-backfill.

---

## Runbook: onboarding a tester / collaborator

When someone new (e.g. Duncan, or a colleague helping test) signs up via the app
but **sees no icons**, it's RLS: they're a valid `auth.users` row but have no
`project_members` entry, so every data read returns zero rows (no error, just
empty). Add them as a member in the **Supabase SQL editor** (runs as service
role, bypasses the owner-only insert policy):

```sql
-- 1. Find their user ID (or use Authentication → Users in the dashboard)
select id, email from auth.users where email = 'their@email.com';

-- 2. Add the membership row
insert into public.project_members (user_id, display_name, role)
values ('<their-auth-user-id>', 'Their Name', 'editor');
```

- `role`: `editor` (review/annotate/revise, can't manage members), `owner`
  (can add/remove members), or `viewer` (read-only).
- `display_name` shows up in attribution lines ("Exported as v3 · … · Their Name").
- They just **refresh the browser** afterward — no re-login needed.

Other gotchas seen during local-test onboarding:

- **`vercel dev` env vars come from their linked Vercel project, not `.env.local`.**
  Each collaborator uses their own free Vercel account, links a new project, and
  sets the four vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
  `MODAL_ENDPOINT_URL`, `MODAL_BATCH_ENDPOINT_URL`) via `vercel env add ... development`.
  The Modal URLs point at Bill's `billc2013` workspace (shared backend).
- This is the manual version of Task 4 (Duncan in `project_members`) — replace
  with a self-serve invite flow if onboarding becomes frequent.

## Backlog / nice-to-have (not yet scheduled)

- **Restore-previous-version UI** built on `svg_versions`. Replaces the in-memory undo we dropped in Task 3.
- **Diff viewer** between `svg_versions` entries (visual side-by-side or text diff of the SVG markup).
- **Realtime presence** ("Duncan is viewing wooden_block right now").
- **Author attribution on feedback** — switch `useSvgs` from raw `svg_feedback` reads to the `feedback_with_author` view and surface "Duncan said..." in the feedback history block. (Currently we don't because the view drops `author_id`.)
- **Tailwind migration** if/when inline styles become painful.
- **Keyboard shortcut overlay** (`?` to view bindings).
- **Bulk approve / bulk re-tag color.**
- **Per-user "favorites" or "needs my review" filter.**
- **Export to Planck.js-compatible JSON manifest** (different shape than the raw zip — feeds the simulation pipeline directly).
- **ESLint + Prettier config standardization** (current config is Vite default + Bill's tweaks).
- **Vitest test setup** once the surface is stable.
- **Move the system prompt to a single source of truth** (shared `.txt` file or Supabase config table) once it starts changing frequently. Currently duplicated in JS and Python with a comment reminder.
- **Streaming generation responses** (Modal SSE → Vercel SSE → React EventSource). Cooler UX than the current 5–15s spinner. Deferred from Task 7.
- **Delete the `GeneratePanel.jsx` stub** left over from Task 2 (Flow A is in `GenerateNewModal.jsx` instead).
- **Delete `gist-svg-manager.jsx`** once it's no longer useful as reference.
- **Queue persistence across page refreshes.** Currently the generation queue lives in React state — refreshing the browser clears all pending/ready jobs. The Claude call still happened (audit row in `generation_sessions`), but the result preview is lost. Two possible fixes: (a) persist the queue to localStorage and rehydrate on load, (b) build a "pending results" view that reads `generation_sessions` rows with `status = 'completed'` and no corresponding `physics_svgs` update. Either works; (a) is simpler for the common "I accidentally refreshed" case, (b) is more robust for "I closed the tab and came back tomorrow." Low priority — the queue processes fast and Bill typically reviews results within minutes.
- **Review: "Pick" color variant sets both SVG content AND color tag.** Currently, picking a color variant in Flow D updates the SVG content and also sets the color tag to match. This keeps the manifest's `color_tag` field accurate, but couples two operations that might warrant separate control. If Bill/Duncan find cases where they want to apply a color-variant SVG but NOT change the tag metadata, we can decouple the two writes behind a checkbox or a separate "Apply SVG only" button. Low priority — watch for friction signals.
- **Physical-properties editor in DetailModal (non-collider fields).** The collider UI is done (generate, edit, save). The remaining `physical_properties` fields (`mass_kg`, `length_m`, `width_m`, `notes`) still need a small form in DetailModal. The `useSvgs.updatePhysicalProperties` mutation already exists — just needs UI inputs wired to it.
- **Modal-side defense in depth:** add `requires_proxy_auth=True` to `generate_svg_http` and rotate Modal API tokens through Vercel. Currently relies on URL secrecy.
- **Sanitize Claude-generated SVGs through DOMPurify too.** Manual uploads in DetailModal already get sanitized via DOMPurify (`USE_PROFILES: { svg: true, svgFilters: true }`) before being staged in `pendingUpload`. Claude output still flows directly into `dangerouslySetInnerHTML` without sanitization, which is inconsistent. The fix is small: pipe `useGeneration` results through the same sanitizer before exposing them on the preview, OR sanitize at render time inside the Card/Modal components. Either is fine; pick one place. Claude is unlikely to inject XSS into an SVG, but "trust no input at the boundary" is the right default.
- **Inkscape namespace handling on upload.** Inkscape adds `inkscape:` and `sodipodi:` namespaced elements/attributes to its saved SVGs (editor metadata, not graphics). DOMPurify in default SVG mode may strip these as non-standard, which would fire the "something was removed" warning on every Inkscape upload — even though the visible drawing is unaffected. If this turns out to be noisy in practice, allow-list those namespaces via DOMPurify's `ADD_TAGS` / `ADD_ATTR` or a custom hook so the warning only fires for actual security strips. Don't pre-optimize: ship the simple version, see whether real Inkscape uploads trigger the warning routinely, and only then add the allow-list.
