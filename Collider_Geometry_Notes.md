# Collider geometry — the math behind the Lab's tools

Working notes on *why* the collider tools behave the way they do. Written for
Bill: physics/ME background, learning computational geometry as it comes up.
Every number here is measured from this project's own library, not quoted from a
textbook — the sprite names are yours, and you can re-run any of it.

Companion to [CLAUDE.md](CLAUDE.md) (how to work in the repo) and
[Dev_Tasks.md](Dev_Tasks.md) (what's planned). This file is the "why does the
geometry do that" layer underneath both.

---

## 1. Why engines insist on convex shapes

A physics engine's innermost loop asks "are these two bodies touching, and if so,
along what normal?" For **convex** shapes there's a clean answer: the
**separating axis theorem**. If two convex shapes don't overlap, there exists a
line you can draw between them — and you only have to test a *finite* set of
candidate directions, namely the face normals of both shapes. Miss on all of
them and they're definitely touching.

That's the whole reason convexity matters. It's the same logic as asking whether
a force can be resolved along a basis: for convex bodies the candidate set is
finite and small, so the test is O(n+m) and runs thousands of times a frame.

**Concave shapes break it.** There's no finite axis set that certifies
separation — a cup's interior means "between the two shapes" stops being a single
direction. So engines don't handle concave shapes directly. They **decompose**
them into convex pieces first and treat the body as a rigid union.

**That's where the vertex cap comes from.** Planck stores polygon fixtures in
fixed-size arrays (`Settings.maxPolygonVertices`, 12 here) and does O(n) SAT work
per contact. Hand it 13 vertices and it doesn't error — it **silently truncates
to the first 12 and re-hulls**, so you get a fixture that isn't the shape you
authored and nothing tells you. That silent-wrong-answer property is why this
repo gates at authoring time rather than trusting the engine.

> **Rapier, for contrast, re-hulls every part with no limit.** So authoring to
> Planck's cap makes Rapier correct for free. That's the deliberate choice
> recorded in CLAUDE.md: develop to the strictest engine.

---

## 2. Reflex vertices are the whole story (not vertex count)

Walk a polygon's boundary. At each vertex, take the cross product of the incoming
and outgoing edge vectors:

```
cross = (qₓ-pₓ)(sᵥ-qᵥ) - (qᵥ-pᵥ)(sₓ-qₓ)        for vertices p → q → s
```

Sign tells you the turn direction. On a counter-clockwise ring, **positive =
convex vertex, negative = reflex** (a "dent"). A polygon is convex exactly when
it has zero reflex vertices.

**Decomposition cost is governed by reflex count, not vertex count.** Each reflex
vertex is a dent that has to be resolved by a cut; convex vertices come along for
free. The classical bound is:

```
⌈r/2⌉ + 1  ≤  number of convex parts  ≤  r + 1          (r = reflex vertices)
```

Measured on your own sprites, at native aspect:

| sprite | outline verts | **reflex** | bound says | greedy got |
|---|---|---|---|---|
| `pumpkin` | 15 | **3** | 3 – 4 parts | 4 |
| `cactus` | 14 | **4** | 3 – 5 parts | 4 |

Both inside the bound — a nice confirmation the theory describes the tool you're
actually running.

**This explains a finding that otherwise looks paradoxical:** 128 outlines in the
library exceed 12 vertices, yet **zero** have a decomposed part over 12. A smooth
30-vertex arc — a balloon, an apple — is almost entirely *convex* vertices, so it
decomposes into few, small parts. A 9-vertex zigzag with 5 dents is the expensive
one. **Vertex count on the outline is not the metric; it never was.**

---

## 3. Decomposition is a *choice*, not a computation

This is the key idea, and three separate bugs in this project all trace back to
it.

The library is `poly-decomp@0.3.0` (Stefan Hedman's port of Mark Penner's C++
port of **Bayazit's** algorithm). It ships two decomposers:

- **`quickDecomp`** — fast, *approximate*. This is what GIST runs at load.
- **`decomp`** — optimal, O(N⁴). Not used in the pipeline.

Here's `quickDecomp`'s actual logic, from
[node_modules/poly-decomp/src/index.js:478-589](node_modules/poly-decomp/src/index.js#L478-L589):

```js
for (var i = 0; i < polygon.length; ++i) {
    if (polygonIsReflex(poly, i)) {          // FIRST reflex vertex in index order
        ...
        d = sqdist(poly[i], p);              // pick the cut by SQUARED DISTANCE
        if (d < lowerDist) { ... }           // keep the closest
        ...
        polygonQuickDecomp(lowerPoly, ...);  // recurse on both halves
        polygonQuickDecomp(upperPoly, ...);
        return result;                       // ← never looks at later reflex vertices
    }
}
```

Three properties fall out, and each one bit us:

### 3a. It's order-dependent → the **rotation lever**

It resolves the **first reflex vertex in index order**, then returns. So *which
vertex you store as index 0* selects the root of the entire recursive cut tree.
Same vertices, same silhouette, different decomposition.

This is free margin nobody had noticed. Measured over 189 polygon colliders:
**54 improve** their worst-case largest part from a pure reorder, and **10 cross
from >8 to ≤8 outright** (`open_umbrella` 11→8, `bar_stool` 11→8, `alarm_clock`
9→8). Zero art cost — it's a relabeling.

### 3b. It picks cuts by **distance** → anisotropic scaling breaks it

`sqdist` is the selection criterion. Now recall which quantities survive an
affine map (GIST scales each sprite per-axis to its authored width and height):

| preserved by an affine map | **not** preserved |
|---|---|
| straight lines, parallelism | distances |
| collinearity | angles |
| convexity / reflexivity | circles staying circular |
| ratios along a line | **which point is nearest** |

So the *validity* of a decomposition is affine-invariant, but the **choice** of
cut is not. Stretch a sprite off its native aspect and `quickDecomp` picks
different diagonals — different parts, different vertex counts.

That's the whole SG1 residual, and it's why three sprites (`dress_shoe`,
`cactus`, `pumpkin`) read clean at native aspect while crossing Planck's cap at
×1.34, ×1.41 and ×2.08 distortion. **A census is only a claim about the aspect
ratios it sampled.**

### 3c. It branches on **sign** → handedness and exact zeros matter

`polygonIsReflex` is a sign test, and `makeCCW` normalizes winding using the
**signed area** (the shoelace formula):

```
2A = Σ (xᵢ·yᵢ₊₁ - xᵢ₊₁·yᵢ)        sign = orientation
```

A y-flip negates that sum, reversing handedness — which is how this repo's gate
spent its entire history measuring GIST's *mirrored* collider instead of the one
it builds (**SG1**: 28 of 175 disagreements, fixed by one y-flip).

And a vertex whose cross product is **exactly zero** — three points in a straight
line — sits on the knife edge of that sign test. In exact arithmetic it's 0; once
GIST scales the ring it lands on ±ε; `quickDecomp` branches on the sign and can
return an **empty part array**. A body with no collider at all: Planck drops it
through the floor, Rapier pins it motionless, neither warns (**SG2**).

> **This is the classic robustness problem in computational geometry.** The
> algorithm is correct over the reals and fragile over floats, because it makes
> *discrete* decisions from *continuous* inputs. Your library had exactly 10
> vertices at precisely zero, and the next-smallest cross product anywhere was
> **0.0166** — a gap of four orders of magnitude. That gap is why the fix needed
> no tuning: any threshold in it selects the same ten vertices.

---

## 4. Why coarsening isn't a quality dial

Intuition says a simpler outline gives simpler parts. Measured, it doesn't.

Re-tracing `pumpkin` 28 → 15 vertices made its native-aspect largest part go
**9 → 11**. `cactus`'s first over-8 failure moved *earlier*, ×1.41 → ×1.23.

**The mechanism:** removing a vertex removes a dent, but it also removes a place
`quickDecomp` is *allowed to cut to*. Part count collapses (`pumpkin` 8 parts →
4, `cactus` 6 → 4) and each surviving part absorbs more vertices. Fewer, fatter
parts.

So "max vertices per part" is a **non-monotonic** function of coarseness. In
physics terms: it's a non-convex potential. You cannot gradient-descend it, and
`coarsenUntilPlanckSafe`'s escalate-until-it-passes loop is exactly a gradient
descent. It terminates at the first feasible point going coarser, which may not
be the best one — and against a per-part budget it can walk *uphill*.

**The fix is to stop climbing and start enumerating.** Which requires a
parameterization you can enumerate…

---

## 5. RDP vs Visvalingam — picking an axis you can search

Two ways to simplify a polyline:

- **Ramer–Douglas–Peucker** (what the trace tools use today) takes a *distance
  threshold* ε and recursively keeps any vertex farther than ε from the chord.
  Output vertex count is an unpredictable step function of ε: nudge ε and you may
  drop 0 vertices or 6.
- **Visvalingam–Whyatt** assigns each vertex an **effective area** (the triangle
  it forms with its neighbours), then repeatedly removes the smallest. That
  yields a **total order** on vertices and therefore a *nested ladder*: exactly
  one ring per vertex count, each contained in the last.

For searching, Visvalingam is strictly better: the ladder is an **integer axis**
with one rung per vertex count, so you can walk it rung by rung and evaluate the
real objective at each. Non-monotonicity stops mattering the moment you enumerate
instead of climb — you don't need the function to be well-behaved, only cheap.

And the objective should be **inverted** from today's: *keep the most vertices
subject to ≤8*, rather than *coarsen until it passes*. Maximize fidelity subject
to feasibility.

**What that costs, measured over all 189 polygon colliders:**

| | |
|---|---|
| already ≤8 as shipped | 61 (32%) |
| reach ≤8 by rotation alone (free) | 10 |
| need real simplification | 118 |
| cannot reach ≤8 at all | **0** |

So ≤8 is reachable library-wide — at a **median 37% of vertices discarded**. On
silhouette-heavy art it's severe: `cherry_blossom_tree` 29→10, `monkey` 35→13,
`duck` 34→14. That is the measured price of a library-wide ≤8 sweep, and it's a
good reason not to do one.

---

## 6. "Optimal" is only optimal for its own objective

Tempting idea: skip the greedy algorithm, run the O(N⁴) optimal one, get better
parts. Measured, it cuts **both ways**:

| sprite | greedy (`quickDecomp`) | optimal (`decomp`) |
|---|---|---|
| `pumpkin` | 4 parts, max **11** | 3 parts, max **8** ✅ better |
| `cactus` | 4 parts, max **6** | 3 parts, max **10** ❌ *worse* |

Because the "optimal" decomposer minimizes the **number of cuts**, not the
**size of the largest part**. Fewer parts means bigger parts. It is optimal for a
different objective than the one Planck's cap cares about.

> Worth internalizing generally: an algorithm labeled "optimal" is optimal for
> the cost function its author chose. Always check that it's your cost function.
> Here, the greedy algorithm beats the optimal one on `cactus` by 4 vertices.

It's also moot for shipping — GIST runs `quickDecomp`, so our verdict has to run
`quickDecomp` to be exact. The optimal version is only ever an *oracle* for
"how much is the greedy choice costing me here?"

---

## 7. Why none of this can be a guarantee from the authoring side

The sharpest lesson, and it arrived by surprise.

Rotation looked like a clean win. But the best start index has to be *chosen*
against some set of sampled aspect ratios — and when a choice made on a
0.5-step (w,h) grid was re-tested on grids 2× and 4× finer:

| sprite | chosen on coarse grid | finer grid | |
|---|---|---|---|
| `alarm_clock`, `cfl_bulb`, `hippo`, `open_umbrella`, +4 | 8 | **8** | holds |
| `bar_stool` | 8 | **9** | leaks |
| `barrelwithhoops` | 8 | **11** | **leaks badly** |

8 of 10 hold; two leak between grid cells.

**Why this is structural, not a bug in the search:** the objective is a
*discontinuous* function of a *continuous* parameter. As you scale w and h
smoothly, the chosen diagonals jump at the instants where two candidate distances
cross. Sampling a continuous parameter can never certify a discontinuous
function — you can only ever say "clean at the sizes I checked." Exactly the
shape of SG1's original failure, one level up.

So authoring-time search buys **margin**, never a **guarantee**. A real
per-part guarantee has to run at the actual instantiated size — which means it
belongs in GIST's `decomposePolygonShape`, splitting any over-budget part after
scaling. (That's GIST's own conclusion too; this repo arrived at it independently
from the other direction, which is reassuring.)

**Practical consequence:** ≤8 is a *warning*, not a gate. The 12-cap stays the
hard line because that's where correctness actually lives.

> **Update, 2026-12-08: GIST built it.** `decomposePolygonShape` now cuts any
> convex part over 12 vertices into smaller convex pieces, after scaling.
>
> The geometry is the easy case from §1: a convex polygon cut along a diagonal
> gives two convex polygons, so no decomposition algorithm is needed, only a
> choice of diagonals. GIST fans from one vertex and shares the fan's triangles
> evenly, so a 13-gon becomes a 7-gon and an 8-gon. Silhouette, area and mass
> are unchanged, which is what no amount of re-tracing could offer.
>
> Measured on the old library that still had over-cap sprites: 2,178 over-cap
> cells → 0. On the shipped library every collider is byte-identical, because
> nothing in it was over cap.
>
> **What this does to the rest of these notes.** Everything in §3–§7 is still
> true as geometry. What changed is the stakes: a part over 12 can no longer
> reach Planck, so the levers in §8 buy tidier decompositions, not correctness.
> ≤8 has no safety role left.

---

## 8. The toolkit, and which lever to reach for

> **Read §7's update first.** Since GIST splits over-cap parts itself, the three
> unbuilt levers below (rotate, ladder, compound) are optional polish. Compound
> authoring still has a separate use: shapes a single outline cannot describe.

Collider authoring is deliberately a **set of tools you choose between**, not one
universal extractor — same philosophy as ◯ Fit circle / ▭ Fit box / ⬡ Trace path
/ ▦ Trace silhouette today. Here's what each new lever is *for*:

| lever | art cost | what it buys | reach for it when |
|---|---|---|---|
| **◯ / ▭ primitives** | replaces silhouette | always under cap | the object *is* round or boxy |
| **⟳ Rotate ring** | **none** | 54/189 improve, 10 cross to ≤8 | always — it's free, try it first |
| **Visvalingam ladder** | you choose, per rung | enumerable search, honest verdict | the shape needs real simplification |
| **Compound authoring** | **none** | per-part budget by construction | detailed art you refuse to coarsen |
| ≤8 warn | — | margin against distortion | new and re-traced work |

**Compound is the quietly important one.** If the metric is *max vertices per
part*, then authoring a sprite as 2–3 deliberate pieces satisfies it structurally
— you chose the parts, so no part is oversized, and **no silhouette detail is
lost**. It's the only lever that's both free of art cost and genuinely
structural. For the 118 sprites where reaching ≤8 by simplification would cost a
third of their detail, it's the right answer.

---

## Re-running any of this

Every number above comes from [scripts/collider-lever-probe.js](scripts/collider-lever-probe.js).
It is **read-only** — no `--apply`, no Supabase client, no secrets — so it is safe
to run any time, and the output is deterministic.

```bash
node scripts/collider-lever-probe.js                      # library-wide feasibility (§2, §5)
node scripts/collider-lever-probe.js --mode=rotation      # is a chosen k robust? (§7)
node scripts/collider-lever-probe.js --mode=oracle        # greedy vs optimal (§6)

# useful variations
node scripts/collider-lever-probe.js --mode=oracle --names=pumpkin,cactus
node scripts/collider-lever-probe.js --grid=0.25          # finer sweep, ~4x slower
node scripts/collider-lever-probe.js --target=10          # try a looser budget

# what you have AUTHORED but not yet exported — the tinker-then-verify loop
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
  node scripts/collider-lever-probe.js --from-db
```

**Pick your input by the question you're asking.** Default is the manifest — what
is *deployed*. `--from-db` reads the live Supabase library — what you have
*authored*, including unexported work. The two diverge routinely because the
library runs ahead of the last export, so the header always prints which it read:

| question | input |
|---|---|
| "is what GIST serves clean?" | manifest (default) |
| "did the lever I just used work?" | `--from-db` |

**It reads GIST's served manifest by default** (`../gist/public/renderables/manifest.json`),
not Supabase — so the numbers describe what is actually **deployed**. Those two
can diverge, because the library runs ahead of the last export; the script prints
the path and `exported_at` so you always know which you measured. Pass a
different manifest as the first argument.

Two things to preserve if you ever rewrite it:

- **Replicate GIST's transform exactly** — `mapCanonical`: centre, **y-flip**,
  per-axis scale. Get the y-flip wrong and you are measuring the mirrored
  collider, which is SG1 all over again. Note our own gate
  ([src/lib/colliderSchema.js](src/lib/colliderSchema.js) `planckReadiness`)
  deliberately does *not* model scale — this script is the only place that does,
  and only for measurement, never for a stored verdict.
- **A zero-part decomposition scores as `Infinity`, not 0.** Zero parts is a body
  with *no collider*, which is strictly worse than a bad one. Score it as 0 and it
  sorts as the best possible result.
