# SG1 + SG2 — the generator's response

**Carry this into the gist repo.** It answers the OPEN HANDOFF block at the top of
`SVG_Generator_Open_Items.md` (added in gist commit `7a0dfcf`), which asked gist
not to assume SG1/SG2 were done *or* undone until the generator reported back.

- **Written from:** `physics_sim_icon_dev` (the generator), session 2026-12-07.
- **Answering:** SG1 and SG2. SG6 is answered as a side effect (§7). SG3/SG4 are
  accepted-not-started; SG5 is deferred — see the last section.
- **Generator-side record:** `Dev_Tasks.md` → **Task 17**.
- **✅ ALREADY DEPLOYED.** Bill replaced `public/renderables/` wholesale on
  2026-12-08 from `physics-sim-svgs-2026-12-08_colinear_fix.zip`. **gist now
  serves 264 items, `exported_at: 2026-12-08T01:32:35.046Z`** — verified
  byte-identical to that zip, 264 SVGs, 264 manifest entries, no orphans.
  **Nothing is pending on the generator side.** The one open action is gist's:
  run `mirror_stability.ts` to confirm from its end (§5).
- **The headline:** the zero-part hazard went **439 → 0**, measured, not
  predicted (§2). Generator-side code is still uncommitted pending Bill's review;
  that does not affect the deployed export.

---

## 0. First: we are looking at the same library (verified, not assumed)

Bill flagged that the generator's Supabase library was **ahead** of what gist
served, so before trusting any number here the two sides were pinned together.
**Read this section knowing there are two baselines**, because this document
spans the changeover:

| | | |
|---|---|---|
| **BASELINE A** (what every "before" number measures) | `exported_at 2026-08-07T19:52:33.649Z` | **246 items** |
| **BASELINE B** (what gist serves NOW, since 2026-12-08) | `exported_at 2026-12-08T01:32:35.046Z` | **264 items** |

**Baseline A was pinned before any work started.** gist's then-served
`public/renderables/manifest.json` and the generator's census input
(`Input_docs_.../2026-12-06-facing/manifest-live.json`) were **byte-identical** —
same name set, same versions, same `physical_properties`. That is what makes the
28-disagreement and 439-hazard figures directly comparable to gist's own
instrument rather than measurements of two different libraries. Parity on A was
otherwise clean: 246 of 246 entries had their SVG, and 246 of 246 `view_box`
values matched their file exactly (so gist's invariant-#8 bake was sound).

**Baseline B is what gist serves today**, verified after Bill's swap: 264 SVG
files, 264 manifest entries, **1:1 with zero orphans in either direction**, and
byte-identical to the audited zip.

**One side effect of replacing the directory wholesale, worth knowing:** Baseline
A's disk carried **15 orphan SVGs** — files present with no manifest entry, hence
no collider and no `view_box`. Three (`drum`, `hamburger`,
`slide_of_pepperoni_pizza`) became approved and now have real entries. The other
twelve — `cup`, `barrel`, `autumn_leaf`, `striped_ball` and the eight `*_cat`
variants — were **deleted from disk by the wholesale replace**, because they were
never approved and so are not in the new export. None was referenced by name
anywhere in gist (checked: the apparent `cup` and `barrel` hits were substring
noise from the `ball-into-cup` routes, the runtime container-synthesis path which
derives its own collider, and the unrelated sprite `barrelwithhoops`), so nothing
should break. But if anyone was using `cup.svg` as a local concave test fixture,
**it is gone from `public/renderables/` and will need re-approving in the
generator to come back.** See §6 Q4.

---

## 1. SG1 — accepted, fixed, and gist's own instrument now agrees with ours

**The diagnosis in SG1 was correct in full.** `planckReadiness` decomposed the
**raw SVG ring**; gist decomposes the ring `mapCanonical` builds — centred,
**y-flipped** into physics-Y-up, per-axis scaled. `quickDecomp` branches on
vertex order and a y-flip reverses handedness, so the generator's verdict
corresponded to gist's *mirrored* collider and never the unmirrored one it
builds. Both repos reported "zero over-cap" while disagreeing with each other.

**Fix:** one y-flip in the ring copy, in `planckReadiness`
(`src/lib/colliderSchema.js`). Card A6 had already landed (`c883b43`), so — as
SG1 predicted — this collapsed to "match the unmirrored ring" and no transform
pipeline had to be reproduced.

**Verified from the generator side** with a read-only harness over all 175
polygon entries of **Baseline A**, using the same pinned `poly-decomp@0.3.0`:

| ring the gate decomposes | disagreements with gist on part count / largest part |
|---|---|
| raw SVG coords (**before**) | **28 of 175** |
| y-flipped (**after**) | **1** — `box`, and only because of its collinear vertex |
| y-flipped **+ SG2 clean** | **0**, at every aspect-preserving scale tested (1×, 0.05×, 0.02×) |

### The census SG1 asked for

> *Done when: running `planckReadiness`'s decomposition over the shipped
> manifest reproduces gist's numbers for all 175 entries.*

Met, with one genuine over-cap item exposed — and **it is the one SG1 predicted**:

```
wooden_bucket   [approved]   10 parts, part 10: 13 verts   → over Planck's cap of 12
```

Whole-manifest verdict through the patched gate: **245 ok / 0 warn / 1 fail.**

**This is now a two-sided measurement, which is the point of the whole exercise.**
Running gist's own shipped instrument, unmodified, against **Baseline A**:

```
$ npx tsx scripts/facing/mirror_stability.ts

  part count differs mirrored vs unmirrored : 0   (expect 0)
  largest part differs                      : 0   (expect 0)
  total area not preserved by the mirror     : 0   (expect 0)
  mirrored entries with a CW part            : 0   (expect 0)
  entries decomposing to ZERO parts          : 0   (expect 0)
  over Planck's 12-vertex cap                : 1   wooden_bucket (13/13)
```

Two independent implementations, in two repos, reading the same manifest, now
name **the same single sprite and the same vertex count**. Before the fix they
disagreed on 28 entries while both reporting clean. That is SG1's "same
language, same core algorithms" goal demonstrated rather than asserted.

### Deliberately NOT reproduced, and why

Centring and uniform scale are **not** replicated in the generator's gate.
Decomposition is invariant under translation and uniform scale, and the
generator cannot know a sim's authored size. Verified identical to gist's
canonical ring at 1×, 0.05× and 0.02× aspect-preserving scales.

### Found en route — a residual that belongs to gist, not to us

**A sprite instantiated off its native aspect ratio cannot be gated from the
authoring side.** When `width/srcW ≠ height/srcH`, gist hands `quickDecomp` an
**anisotropically distorted** ring. Affine distortion preserves convexity and
collinearity, but *not* the distances `quickDecomp` picks its diagonals by, so
the decomposition genuinely differs:

| instantiation | generator-vs-gist divergence |
|---|---|
| aspect-preserving (any scale) | **0 of 175** |
| square 1×1 on non-square sprites | **24 of 175** (SG2 only moves this to 23) |

No transform on the generator side can predict this without knowing the authored
width and height. This is **not** a defect in either repo's code — it is a
consequence of decomposing after a non-similarity transform. It matters because
gist's own `--sweep` varies `w` and `h` **independently** (0.5–6 m, step 0.25,
23 × 23), so the large majority of its 185,150 cells are off-native-aspect. See
§6, Q1 — this is our most important question for gist.

---

## 2. SG2 — accepted, root-cause confirmed, and the census is five times larger than gist's

**SG2's mechanism was correct in full**, including the detail that does the
damage: in exact arithmetic the cross product is 0, gist's scaling puts it on
±ε, `quickDecomp` branches on the sign and returns an empty part array — a body
with no collider, which Planck drops through the floor and Rapier pins in
midair, neither warning.

**gist found the two sprites that detonate. Ten carry the trigger.** All are
`approved`, all have exactly one collinear vertex, and — the part gist could not
see — **all ten were authored by Claude**, as 45° chamfers drawn as two segments
where one would do:

```
box, city, fishing_boat, folding_chair, hanging_mass,
raft, sled, soccer_goal_side_wireframe, spike_prime_car, tractor
```

`box` and `spike_prime_car` are simply the two whose geometry makes the ±ε
branch reachable at plausible sizes; the other eight are the same latent defect
that had not been triggered yet. (**Eleven** by the time the fix shipped — an
eleventh, `stool_side`, arrived among the newly-approved objects while this was
in flight. See the ✅ block below; it is the reason the filter was placed at the
DB write boundary.)

### The tolerance is not a tuning knob — the data makes the choice

Across the **3,425 vertices** of the 175 polygon colliders:

| |  |
|---|---|
| vertices with cross product **exactly 0** | **10** |
| next-smallest cross product in the library | **0.0166** |

Any tolerance inside that gap selects the identical ten.
`COLLINEAR_EPSILON = 1e-6` sits well below it and exists only to absorb float
noise from `round2()`/RDP. Removing an exactly-zero vertex is **free** — it
changes the polygon not at all. (That distinction matters for Q5 in §6.)

### Removal is lossless or better — the per-entry diff

Measured at gist's census width (w = 2.6 m, height from the sprite's own aspect).
**Part count is unchanged in all ten, and the largest part never grows:**

| sprite | verts | parts before → after |
|---|---|---|
| `box` | 7→6 | `[7]` → `[6]` |
| `city` | 23→22 | `[5,4,4,4,4,4,6,6]` → `[4,4,4,4,4,4,6,6]` |
| `fishing_boat` | 32→31 | `[5,4,5,8,4,8,5,3,7]` → `[4,4,5,8,4,8,5,3,7]` |
| `folding_chair` | 18→17 | `[5,5,7,4,5]` → `[5,5,4,4,7]` |
| `hanging_mass` | 13→12 | `[5,10]` → `[4,10]` |
| `raft` | 10→9 | `[6,6]` → `[5,6]` |
| `sled` | 15→14 | `[4,4,4,5,6]` → `[4,4,4,4,6]` |
| `soccer_goal_side_wireframe` | 5→4 | `[5]` → `[4]` |
| `spike_prime_car` | 29→28 | `[7,7,3,7,6,9]` → `[7,7,3,7,6,8]` |
| `tractor` | 37→36 | `[5,3,6,4,11,9,11]` → `[4,3,6,4,11,9,11]` |

Every other entry in the manifest is byte-identical. **No sprite's silhouette
changes** — these are collinear points, so the drawn outline is the same polygon.

### The number gist measures — predicted, then confirmed

gist's sweep is the right instrument, so it was run as the **before** baseline,
then replicated on cleaned geometry to predict the **after**. Before, against
**Baseline A**:

```
$ npx tsx scripts/facing/mirror_stability.ts --sweep

  cells examined                     : 185150
  quickDecomp returned EMPTY (guard) : 439  (0.237%) — the hazard, still real
    box                  271 cell(s)
    spike_prime_car      168 cell(s)
```

A replication of that sweep (same `mapCanonical`, same pinned `poly-decomp`,
same 0.5–6 m × 0.25 grid) reproduces gist's 439 / 271 / 168 **exactly**, which is
what licensed a falsifiable prediction: after the fix, 0.

### ✅ CONFIRMED — the fix was applied and the sweep is now 0

Run against the finished export (`..._colinear_fix.zip`, 264 items):

```
ZERO-PART SWEEP (gist's --sweep, replicated) : 0 hazard cell(s) of 100510
COLLINEAR vertices remaining                 : 0 sprite(s)
PLANCK (patched gate)                        : ok 264 | warn 0 | fail 0
```

**439 → 0.** `box` and `spike_prime_car` no longer need the hull fallback at any
size in the grid, and `box`'s Planck verdict went `warn` ("decomposition
produced no parts") → `ok`.

**An intermediate export caught a new offender, which is worth recording.** The
first post-triage export (01:10Z, before the collinear clean) measured **552**
hazard cells — *higher* than gist's 439 — because one of the 18 newly-approved
objects, **`stool_side`**, arrived carrying the identical defect and contributed
113 cells. It was pre-fix LLM output, authored before the write-path guard
existed. That is the concrete vindication of filtering at the DB write boundary
rather than only in the generator's own geometry tools (§"Where the filter
lives"): the defect was still actively arriving.

**The removal was geometrically lossless, verified by area.** Shoelace area of
all 11 changed colliders, before vs after:

| | |
|---|---|
| entries changed | **11** (each −1 vertex) |
| max area change across all 11 | **4.5 × 10⁻¹³** (float noise; 4 of 11 are exactly 0) |
| statuses changed | **0** |
| `mass` / `length` / `width` / `notes` altered | **none** — the merge preserved them |
| SVG files differing | **0** — collider-only change |

### Where the filter lives (and why it is broader than SG2 asked)

SG2 proposed a filter "at export". It was placed at **three** boundaries
instead, on Bill's call — *auto-clean on save and trace, plus a diagnostic at
export*:

| site | file | behavior |
|---|---|---|
| shared transform | `src/lib/colliderSchema.js` → `normalizeCollider()` | drops collinear vertices; recurses into `compound` parts; primitives untouched |
| trace tools | `src/lib/colliderGenerator.js` → `ringToCollider()` | the single funnel for both trace tools, auto-coarsen and the coarseness slider. Runs **after** `round2` — rounding to 2 dp is itself a way to *create* exact collinearity |
| **DB write boundary** | `src/hooks/useSvgs.js` → `normalizePhysicalProperties()` wrapping `insertSvg` + `updatePhysicalProperties` | nothing dirty can be stored by **any** flow |
| export | `src/App.jsx` → `findCollinearInExport()` | **reports only, never mutates** |

**Why the DB boundary and not just the Lab's save:** all ten offenders came from
the LLM, not from the trace tools. Filtering only the generator's own geometry
tools would have left Claude free to keep minting chamfers forever. This is the
change that makes SG2 *permanent* rather than a one-time sweep.

**Why export reports instead of cleaning:** an export must ship the bytes the
library actually holds. A silent clean at the export boundary would hide drift
between what the Collider Lab shows, what the database stores, and what gist
loads — the exact class of invisible disagreement SG1 was.

### Back-catalogue

`scripts/clean-collinear.js` (new, dry-run by default, `--apply` to write) sweeps
every stored collider. It was necessary because all the offenders are `approved`,
so nothing would ever re-save them and the auto-clean would never fire.

A **"Clean collinear (N)" button** was then added to the Collider Lab (Bill
works in the GUI, and the script needs the service-role key). It mirrors the
✖P/OOB sweeps but writes geometry instead of status, is not status-filtered
(cleaning is a repair, so a `fix` item qualifies too), and excludes no-ops so
re-running is harmless. **Bill ran it on 2026-12-08** — it reported 11 items /
11 vertices, and the audit above is of the export that followed.

> **Status: DONE.** The database is clean; `scripts/clean-collinear.js` remains
> as the scriptable/auditable path and should now report zero rows to change.

Two generator-side notes that matter to gist only via the export: a
`physical_properties`-only UPDATE does not fire `archive_svg_version`, so the
script's dry-run printout **is** the audit record; and the writes bump
`updated_at` but not `version`, so the eleven rows became export-stale — correct,
since their geometry really did change. (The export diff in the ✅ block above
served as the audit record in the end, since Bill used the GUI button.)

### The two fixes meet on `box`

Worth recording because neither fix alone would have found it: SG1's y-flip made
the generator's gate **detect** the zero-part defect for the first time (`warn` —
"decomposition produced no parts"), and SG2's filter **removed** it (`ok`). `box`
was the single residual disagreement after SG1, and it was residual *because* of
the SG2 defect. The two items are more tightly coupled than the packet assumed:
**SG1's acceptance criterion is not reachable without SG2.**

---

## 3. Confirmations of gist's findings, from the other side

Things gist measured that the generator now independently confirms:

- **`wooden_bucket` is genuinely over cap** (10 parts, part 10 = 13 verts), and
  the mechanism by which it shipped green was exactly the mis-measured ring.
- **The hazard is scale-dependent**, so no single-size census retires it: on
  Baseline A, gist's own census at w = 2.6 m reported `box` → `1 part [7] ok`
  and zero empties, while the sweep found 439 hazard cells. Both were true. This
  is the detail that makes the write-boundary filter (rather than a one-off
  audit) the right shape of fix.
- **Card A6 was the right sequencing call.** With one ring to match, SG1 was a
  one-line change. Had it landed the other way round, the generator would have
  had to reproduce gist's mirror logic to gate anything.
- **SG5's "measure in both orientations" clause is already dead** — A6 makes part
  count and per-part vertex counts mirror-invariant by construction, so it can be
  deleted rather than maintained, as SG5 anticipated.

---

## 4. What changed in the generator (file-level, for review)

| file | change |
|---|---|
| `src/lib/colliderSchema.js` | SG1 y-flip in `planckReadiness`; new `COLLINEAR_EPSILON`, `findCollinearVertices()`, `dropCollinearVertices()`, `normalizeCollider()` |
| `src/lib/colliderGenerator.js` | `ringToCollider()` normalizes after `round2` |
| `src/hooks/useSvgs.js` | `normalizePhysicalProperties()` on both DB write paths |
| `src/App.jsx` | `findCollinearInExport()` export diagnostic (report-only) |
| `src/components/ColliderLab.jsx` | **"Clean collinear (N)"** bulk sweep — repair, not quarantine: writes geometry, leaves status alone, not status-filtered |
| `src/lib/svgGeometry.js` | comment only — documents `colliderOverflow`'s incidental ~0.05-unit tolerance (see Q4a) |
| `scripts/clean-collinear.js` | **new** — scriptable back-catalogue sweep |
| `CLAUDE.md`, `Dev_Tasks.md` | rationale recorded; Task 17 opened |

`npm run lint` and `npm run build` both clean. The internal type name is still
`convex`; the manifest boundary still emits `polygon`. **No change to the
manifest shape, so `manifest_version` stays 2** — SG2 changes vertex *values*
only, and SG1 changes nothing on the wire at all.

---

## 5. What is already live in gist, and the one step left

**All six steps below are done except the last, and the last is gist's.**

| # | step | status |
|---|---|---|
| 1 | Library re-triaged in the Collider Lab with the **corrected ring** — the first time it had ever been measured by a right gate (this is SG6's check, performed) | ✅ 2026-12-08 |
| 2 | `wooden_bucket` re-traced: 28 → 9 verts, `2 parts, max 8`, **+2.4% area**. Nothing needed quarantining — **0 items dropped out of `approved`** | ✅ |
| 3 | Collinear clean swept library-wide: **11 items, 11 vertices**, areas unchanged to float precision | ✅ |
| 4 | `all_approved` export → `physics-sim-svgs-2026-12-08_colinear_fix.zip` (264 items), audited clean on every gate the generator can apply | ✅ |
| 5 | `public/renderables/` **replaced wholesale** — gist now serves the 264-item manifest, verified byte-identical, 1:1 with its SVGs, no orphans | ✅ Bill, 2026-12-08 |
| 6 | **Run `npx tsx scripts/facing/mirror_stability.ts` and `--sweep`** | ⬜ **open — gist's step** |

**Step 6 is the only thing outstanding in SG1/SG2, and it is confirmation rather
than work.** Expect:

```
  entries decomposing to ZERO parts : 0
  over Planck's 12-vertex cap       : 0        ← was 1 (wooden_bucket 13/13)
  --sweep: quickDecomp returned EMPTY : 0      ← was 439
```

That single run closes SG1 and SG2 from both sides. Two things to expect in the
output so neither reads as a surprise:

- **The census's "175 polygon/convex entries" line will rise** (190 polygon
  colliders in the new library), so part-profile counts are **not** comparable
  across the changeover. The hazard count and the over-cap count are.
- **`--sweep`'s cell total changes with the entry count** for the same reason.
  The number that matters is the hazard, and it should be 0.

**One thing gist still cannot see directly:** SG1's gate fix is an authoring-time
gate in the other repo. gist only ever experiences it as "exports no longer carry
over-cap colliders." The engine-side backstop for that remains gist's own
`warnOnOverCapParts` — still DEV-gated, so a production build warns about
nothing. gist's card **A10** (a build-time census instead) is what would make the
guarantee durable rather than a dated spot-check.

---

## 6. Questions for gist — and two items that resolved themselves

Q1 and Q5 are live questions and only gist can answer them. Q3 asks gist to
sanity-check a repair already shipped. Q2 and Q4 **resolved during the work** and
are kept because their reasoning will recur.

**Q1 — Does gist ever instantiate a sprite off its native aspect ratio?** *(the
one that changes the contract)*

The generator's gate is exact for aspect-preserving instantiation and
**structurally cannot be** otherwise (§1). gist's sweep varies `w` and `h`
independently, so most of its cells are distorted — but a stress-test grid is not
evidence of real usage. Which is it?

- If sims preserve the sprite's `view_box` aspect in practice, the generator's
  gate is exact for everything real, and the 24-entry divergence is an artifact
  of the sweep's grid. Worth saying so in the sweep's output so it stops looking
  like an open defect.
- If sims genuinely stretch sprites, then **no authoring-time gate can be exact**,
  and the vertex budget has to be a contract with headroom rather than a
  measurement — which is an argument *for* SG5's ≤8, and a better one than the
  mirror argument it was originally built on (A6 having retired that).

**Q2 — RESOLVED, recorded for the reasoning only: why the library jumped 246 → 264.**

An earlier draft recommended a *targeted* patch of the ~11 changed entries, to
test the 439 → 0 prediction in isolation. That was withdrawn in favour of a full
`all_approved` export, and the reasoning is worth keeping because it will recur:

1. **The 18 extra objects were pre-fix LLM output**, authored before
   `normalizeCollider` existed and never measured by a correct Planck gate. A
   targeted patch would not have avoided that exposure, only deferred it — and
   **this was not hypothetical**: `stool_side`, one of the 18, carried the exact
   SG2 defect and would have shipped in a later export unmeasured.
2. **"Targeted" is not an available scope.** The generator exports
   `new_or_updated` or `all_approved`; the former would have emitted the cleaned
   entries *plus* all never-exported objects *plus* anything touched since August.
3. **The full export is what gave the three recoverable orphans real entries**
   (§0).

What kept the prediction falsifiable was not a small diff but a **recorded
pre-state**: the intermediate 01:10Z export was measured at 552 hazard cells
*before* the clean, so the 0 afterwards is attributable rather than merely
observed.

**Q3 — `wooden_bucket` has been repaired. Does gist accept the repair?**

SG2 did not rescue it — no collinear vertices; its part 10 was genuinely 13
verts. It was **re-traced with auto-coarsen** and is live in the deployed
manifest:

```
28 verts → 9    |    10 parts (max 13) → 2 parts (max 8)    |    area +2.4%
```

So it is Planck-safe with real headroom, and the silhouette moved very little.
Two things only gist can check:

- **Is `wooden_bucket` used in any benchmark sim whose recorded results would
  shift?** A 2.4% area change is small but not nothing, and B-IDs are frozen.
- **Would gist have preferred to keep the authored outline** and let the engine
  deal with it (Planck truncates silently and invisibly; Rapier re-hulls and is
  unaffected)? The generator chose authoring-time safety on the principle that a
  silently distorted fixture is worse than a slightly coarse one — but that is a
  judgement call, and if gist disagrees the original 28-vertex outline is still
  recoverable from `svg_versions`.

**Q4 — RESOLVED by the wholesale replace, but it deleted 12 files. Was any of
them wanted?**

Baseline A's disk held 15 SVGs with no manifest entry. `public/renderables/` is
now **1:1 — 264 files, 264 entries, no orphans in either direction**, which is a
cleaner state than before. But the replace got there partly by *deletion*: three
orphans (`drum`, `hamburger`, `slide_of_pepperoni_pizza`) became approved and
gained real entries; the other twelve were removed —

```
cup, barrel, autumn_leaf, striped_ball,
amber_cat, blue_cat, gray_cat, green_cat, pink_cat, purple_cat, red_cat, teal_cat
```

None is referenced by name anywhere in gist, so nothing should break. The one
worth a second look is **`cup`**, the canonical concave specimen — if it was
serving as a local test fixture for the concave-collider work, it is gone and
needs re-approving in the generator to return. The eight `*_cat` variants and the
other three are almost certainly just unapproved drafts that were hand-dropped
for a look.

**Standing consequence:** now that the directory is 1:1, any SVG hand-dropped
into `public/renderables/` without a manifest entry is visible as an orphan by a
simple file-vs-manifest diff. That is a cheap invariant to keep.

**Q4a — Expect 16 hairline OOB readings, and know why they are not a defect.**

An audit of the new export finds 16 colliders spilling past their own `view_box`
by **0.00–0.04 units** (of 64) — `alarm_clock`, `basketball`, `concrete_block`,
`train` and 12 others. These are invisible to the generator's own OOB badge and
bulk sweep, and that is correct rather than a miss: the predicate's bounds pass
through a `round1`, giving it an effective ~0.05-unit tolerance. 0.04 of 64 units
is 0.06%, far below anything physical, and gist seats by the **sprite's** bounding
box rather than the collider's, so none of it reaches the simulation. Raised only
so that a gist-side measurement using exact comparison does not read as a
regression. (The generator's docs claimed "no epsilon" until 2026-12-07; that
claim has been corrected, since a comment asserting a property the code lacks is
precisely the SG1 failure mode.)

**Q5 — Exact-zero removal, or a minimum-cross-product rule?**

The generator now removes **exactly-zero** cross products, which is free: the
polygon is unchanged. A **near**-zero vertex is a different proposition — removing
it genuinely alters the shape, and the library's smallest non-zero value is
0.0166, so a threshold anywhere above that starts deleting real geometry.

Does gist want to stay with exact-zero (plus the A8 hull fallback as the backstop
for anything that still lands on ±ε after scaling), or does the certified tier
want a stated minimum cross product as a budget rule? The generator has no way to
know what margin survives gist's scaling — that number has to come from gist.

---

## 7. Status of the rest of the packet

| item | status |
|---|---|
| **SG1** | **done** 2026-12-07. Gate fixed, library re-measured, `wooden_bucket` re-traced. Awaiting only the `public/renderables/` swap (§5). |
| **SG2** | **done** 2026-12-08. Filter at trace + both DB write paths, export diagnostic, Collider Lab sweep button, back-catalogue cleaned (11 items). Hazard count **measured 439 → 0**. |
| **SG3** `mirrorable: false` | accepted 2026-12-06, **not started**. Needs schema migration, a DetailModal control, the manifest field, and a `manifest_version` bump. `arrow` will **not** carry the flag, per A2. |
| **SG4** flush flat footprint | accepted, **not started** |
| **SG5** ≤8 per part | **deferred by Bill 2026-12-07** — pick the number from the measured distribution once SG1+SG2 settle, not from derived headroom. Q1's answer may change the reasoning entirely. |
| **SG6** approved-only export path | **effectively answered 2026-12-08** — the whole library was re-triaged with the corrected gate before the export, and **0 items had to drop out of `approved`**. The one over-cap item (`wooden_bucket`) was repaired rather than quarantined. So nothing had reached a manifest with `status !== "approved"`; the gate held, it was only ever measuring the wrong ring. A standing build-time census (gist's card A10) would make this durable rather than a dated spot-check. |

**One request back:** when gist next touches `SVG_Generator_Open_Items.md`, the
OPEN HANDOFF block at the top can be replaced by a pointer to this document for
SG1/SG2. Leaving it as "has not been reported back" would be the same kind of
stale cross-repo claim that `mirrorShapeX`'s doc comment carried for seven months.
