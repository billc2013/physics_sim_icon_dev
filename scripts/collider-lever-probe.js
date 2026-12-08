// Measurement harness for the collider "levers" — the probe behind Task 18 and
// the numbers quoted in Collider_Geometry_Notes.md.
//
// WHY THIS EXISTS AS A SCRIPT. `planckReadiness` answers "is this collider
// Planck-safe as stored" — one ring, one verdict. It deliberately does NOT model
// gist's per-axis SCALE (decomposition is invariant under translation and
// uniform scale, and we cannot know gist's authored width/height). But every
// interesting question about the vertex budget is a question about scale:
//
//   - Three sprites crossed Planck's 12-cap ONLY under aspect distortion
//     (dress_shoe x1.34, cactus x1.41, pumpkin x2.08) while reading clean at
//     native aspect. A single-ring verdict cannot see that.
//   - gist distorts aspect ROUTINELY (17 of 33 fixture instantiations; 11 of the
//     15 on a polygon collider), so "clean at native aspect" is a weak claim.
//
// So this script models gist's transform on purpose, sweeps (w,h) INDEPENDENTLY,
// and reports the WORST case. It is the only place in this repo that reproduces
// gist's scaling, and it does so for measurement only — never for a stored
// verdict. See Dev_Tasks.md Task 17 (SG1/SG5) and Task 18.
//
// READ-ONLY, AND THAT IS THE POINT. Unlike scripts/clean-collinear.js this
// script has no --apply and no Supabase client: it needs no secrets, writes
// nothing, and touches no database. It reads a manifest JSON off disk and
// prints. Safe to re-run at any time; output is deterministic.
//
// WHAT IT MEASURES (one objective, three questions)
//   objective = max vertices in any DECOMPOSED PART, worst case over a (w,h)
//   grid. That is the quantity Planck's cap applies to. The outline's own vertex
//   count is NOT the metric: 128 outlines in the library exceed 12 verts with
//   zero parts over 12, because a smooth arc is nearly all convex vertices.
//
//   --mode=feasibility  (default) Library-wide: how many entries already meet
//                       the target, how many reach it by rotation alone, how
//                       many need real simplification and at what cost in
//                       vertices. Also reports entries over the hard 12-cap.
//   --mode=rotation     Is a chosen start index ROBUST? Picks the best rotation
//                       on the coarse grid, then re-scores it on 2x and 4x finer
//                       grids. Leaks mean the choice was grid-optimal, not safe.
//   --mode=oracle       Greedy (what gist runs) vs the package's OPTIMAL
//                       decomposer, as a "what is the greedy choice costing me"
//                       reading. NB optimal minimizes CUTS, not part size, so it
//                       is sometimes WORSE on this objective. O(N^4) — see the
//                       vertex guard below.
//
// WHY ROTATION IS A LEVER AT ALL. poly-decomp's `quickDecomp` resolves the FIRST
// reflex vertex in index order, splits there, recurses on both halves, and
// returns — it never considers a later reflex vertex at that level
// (node_modules/poly-decomp/src/index.js:478-589). So which vertex sits at index
// 0 selects the root of the entire cut tree: same vertices, same silhouette,
// different decomposition. It persists through the manifest because `makeCCW`
// only reverses, and index 0 survives a reversal.
//
// TWO INPUTS, AND THE DIFFERENCE MATTERS
//
//   (default) a manifest.json — gist's served one unless you pass a path. These
//   numbers describe what is actually DEPLOYED.
//
//   --from-db — the live Supabase library (the `svgs_with_details` view). These
//   numbers describe what you have AUTHORED, including work that has not been
//   exported yet.
//
// The two diverge routinely, because the library runs ahead of the last export.
// Which one you want depends on the question:
//
//   "is what gist serves clean?"        -> manifest mode
//   "did the lever I just used work?"   -> --from-db
//
// **--from-db is what makes this usable as a tinker-then-verify loop.** Without
// it, checking a collider you just saved in the Lab means export -> swap into
// gist -> re-run, which is too slow to iterate against. The header always prints
// which source was read, so a number can never be mistaken for the other one.
//
//   node scripts/collider-lever-probe.js                       # what's deployed
//   node scripts/collider-lever-probe.js --mode=rotation
//   node scripts/collider-lever-probe.js --mode=oracle --names=pumpkin,cactus
//   node scripts/collider-lever-probe.js ../other/manifest.json --grid=0.25
//
//   # what you've authored — read-only, but still needs the service role key
//   SUPABASE_URL=https://xxxxx.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=eyJ... \
//   node scripts/collider-lever-probe.js --from-db
//
//   ...same env... node scripts/collider-lever-probe.js --from-db --names=pumpkin
//
// FLAGS
//   --mode=<feasibility|rotation|oracle>   default feasibility
//   --from-db          read the live Supabase library instead of a manifest
//   --status=a,b       --from-db only: restrict to these statuses (default: all
//                      active rows, with a breakdown printed). `approved` alone
//                      approximates what the next export would ship.
//   --target=<n>       per-part budget to test against (default 8, the ratchet)
//   --grid=<step>      (w,h) sweep step in metres, 0.5-6.0 range (default 0.5)
//   --names=a,b,c      restrict to these sprites (rotation/oracle default to a
//                      curated set; feasibility defaults to the whole library)
//   --max-verts=<n>    oracle only: skip rings above this (default 20). The
//                      optimal decomposer is O(N^4) and WILL hang past ~25.

import { readFileSync } from "node:fs";
import polyDecomp from "poly-decomp";
import {
  MAX_CONVEX_VERTICES,
  normalizeCollider,
} from "../src/lib/colliderSchema.js";

// ---------------------------------------------------------------- args

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const positional = argv.filter((a) => !a.startsWith("--"));

const MANIFEST_PATH =
  positional[0] ?? "../gist/public/renderables/manifest.json";
const FROM_DB = argv.includes("--from-db");
const STATUS_FILTER = flag("status", null)
  ?.split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const MODE = flag("mode", "feasibility");
const TARGET = Number(flag("target", 8));
const GRID_STEP = Number(flag("grid", 0.5));
const MAX_VERTS_ORACLE = Number(flag("max-verts", 20));
const ONLY = flag("names", null)
  ?.split(",")
  .map((s) => s.trim())
  .filter(Boolean);

// Sprites worth looking at by hand: the two re-traced for the cap, the two
// known rotation leaks, and a few from the 11-12 "no headroom" pile.
const CURATED = [
  "pumpkin",
  "cactus",
  "bird",
  "wooden_bucket",
  "open_umbrella",
  "bar_stool",
  "barrelwithhoops",
  "alarm_clock",
];

// ------------------------------------------------- gist's transform

// gist's `mapCanonical` (src/physics/shapeHelpers.ts): centre on the viewBox,
// FLIP Y into physics-Y-up, scale per axis. The y-flip is load-bearing —
// `quickDecomp` branches on vertex order and a flip reverses handedness, so
// decomposing the raw SVG ring measures gist's MIRRORED collider instead of the
// one it builds (SG1: 28 of 175 disagreements). The mirror itself is applied to
// the PARTS downstream, not the ring, so it is correctly absent here.
function mapCanonical(ring, viewBox, w, h) {
  const [, , srcW, srcH] = viewBox;
  const sx = w / srcW;
  const sy = h / srcH;
  const halfX = srcW / 2;
  const halfY = srcH / 2;
  return ring.map(([vx, vy]) => [(vx - halfX) * sx, (halfY - vy) * sy]);
}

// gist's `decomposePolygonShape`, reduced to the objective. A zero-part result
// is NOT "no parts" — it is a body with NO COLLIDER, so it scores as Infinity
// rather than 0. gist guards it with a hull fallback (its card A8); here it must
// stay visible.
function maxPartVerts(ring) {
  const poly = ring.map((v) => v.slice());
  polyDecomp.makeCCW(poly);
  const parts = polyDecomp.quickDecomp(poly);
  if (!parts || parts.length === 0) return { max: Infinity, parts: 0 };
  return {
    max: Math.max(...parts.map((p) => p.length)),
    parts: parts.length,
  };
}

function buildGrid(step, lo = 0.5, hi = 6.0) {
  const g = [];
  for (let w = lo; w <= hi + 1e-9; w += step)
    for (let h = lo; h <= hi + 1e-9; h += step) g.push([w, h]);
  return g;
}

function worstOverGrid(ring, viewBox, grid) {
  let worst = -1;
  for (const [w, h] of grid) {
    const { max } = maxPartVerts(mapCanonical(ring, viewBox, w, h));
    if (max > worst) worst = max;
    if (worst === Infinity) break;
  }
  return worst;
}

// ----------------------------------------------------------- levers

const rotate = (ring, k) => ring.slice(k).concat(ring.slice(0, k));

// Lever 1: start-index rotation. Zero art cost — a relabeling.
function bestRotation(ring, viewBox, grid, stopAt = TARGET) {
  let best = { worst: Infinity, k: 0 };
  for (let k = 0; k < ring.length; k++) {
    const worst = worstOverGrid(rotate(ring, k), viewBox, grid);
    if (worst < best.worst) best = { worst, k };
    if (best.worst <= stopAt) break; // good enough; don't burn the rest
  }
  return best;
}

// Lever 2: Visvalingam-Whyatt. Rank vertices by effective area and drop the
// smallest, which gives a NESTED ladder with exactly one ring per vertex count.
// That is the whole reason to prefer it over RDP here: RDP takes a distance
// THRESHOLD whose output count is an unpredictable step function, so it cannot
// be enumerated. The objective is non-monotonic in coarseness (removing a vertex
// also removes a place quickDecomp may cut TO, so parts merge and fatten), and
// enumeration is what makes that stop mattering.
function triangleArea2(a, b, c) {
  return Math.abs(
    (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
  );
}

function dropLeastSignificant(ring) {
  let bestIdx = -1;
  let bestArea = Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const area = triangleArea2(ring[(i - 1 + n) % n], ring[i], ring[(i + 1) % n]);
    if (area < bestArea) {
      bestArea = area;
      bestIdx = i;
    }
  }
  return ring.filter((_, i) => i !== bestIdx);
}

// ------------------------------------------------------------ input

function loadEntries() {
  let raw;
  try {
    raw = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  } catch (e) {
    console.error(`Could not read manifest at ${MANIFEST_PATH}\n  ${e.message}`);
    console.error(
      "Pass a path as the first argument, e.g.\n" +
        "  node scripts/collider-lever-probe.js ../gist/public/renderables/manifest.json"
    );
    process.exit(1);
  }

  const out = [];
  for (const item of raw.items ?? []) {
    const collider = item.physical_properties?.collider;
    // manifest_version 2 emits "polygon" where the DB stores "convex"
    if (!collider || (collider.type !== "polygon" && collider.type !== "convex"))
      continue;
    const ring = collider.points ?? collider.vertices;
    if (!Array.isArray(ring) || ring.length < 4) continue;
    if (!Array.isArray(item.view_box) || item.view_box.length !== 4) continue;
    if (ONLY && !ONLY.includes(item.name)) continue;
    out.push({ name: item.name, ring, viewBox: item.view_box, collider });
  }
  return { meta: raw, entries: out };
}

// The app's parseViewBox (src/lib/svgGeometry.js) needs DOMParser, which Node
// does not have — so this is a deliberate Node-side duplicate rather than an
// import. Keep it in step with the real one if that ever gains a case: same two
// sources, same precedence (viewBox attribute, then width/height).
function parseViewBoxNode(svgMarkup) {
  if (!svgMarkup) return null;
  const vb = svgMarkup.match(/\bviewBox\s*=\s*["']([^"']+)["']/);
  if (vb) {
    const parts = vb[1].trim().split(/[\s,]+/).map(Number);
    if (parts.length >= 4 && parts.every((n) => !Number.isNaN(n)))
      return parts.slice(0, 4);
  }
  const w = svgMarkup.match(/\bwidth\s*=\s*["']([\d.]+)/);
  const h = svgMarkup.match(/\bheight\s*=\s*["']([\d.]+)/);
  if (w && h) {
    const ww = parseFloat(w[1]);
    const hh = parseFloat(h[1]);
    if (ww && hh) return [0, 0, ww, hh];
  }
  return null;
}

async function loadFromDb() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error(
      "--from-db needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the env.\n" +
        "Pass them inline so the key never lives on disk:\n\n" +
        "  SUPABASE_URL=https://xxxxx.supabase.co \\\n" +
        "  SUPABASE_SERVICE_ROLE_KEY=eyJ... \\\n" +
        "  node scripts/collider-lever-probe.js --from-db\n"
    );
    process.exit(1);
  }

  const { createClient } = await import("@supabase/supabase-js");
  const supabase = createClient(url, key, {
    auth: { persistSession: false },
  });

  const { data, error } = await supabase
    .from("svgs_with_details")
    .select("name, status, version, physical_properties, svg_content, parent_id, deleted_at")
    .is("deleted_at", null) // trashed rows ship nowhere
    .is("parent_id", null) // children INHERIT their collider; only parents own one
    .order("name");

  if (error) {
    console.error(`Supabase read failed: ${error.message}`);
    process.exit(1);
  }

  const entries = [];
  const statuses = {};
  const skipped = { noCollider: 0, notPolygon: 0, noViewBox: 0, tooSmall: 0 };

  for (const row of data ?? []) {
    if (ONLY && !ONLY.includes(row.name)) continue;
    if (STATUS_FILTER && !STATUS_FILTER.includes(row.status)) continue;

    const collider = row.physical_properties?.collider;
    if (!collider) {
      skipped.noCollider++;
      continue;
    }
    if (collider.type !== "convex" && collider.type !== "polygon") {
      skipped.notPolygon++;
      continue;
    }
    const ring = collider.points ?? collider.vertices;
    if (!Array.isArray(ring) || ring.length < 4) {
      skipped.tooSmall++;
      continue;
    }
    const viewBox = parseViewBoxNode(row.svg_content);
    if (!viewBox) {
      skipped.noViewBox++;
      continue;
    }

    statuses[row.status] = (statuses[row.status] ?? 0) + 1;
    entries.push({ name: row.name, ring, viewBox, collider, status: row.status });
  }

  return {
    meta: { source: "db", statuses, skipped, rows: data?.length ?? 0 },
    entries,
  };
}

function header(meta, grid) {
  if (meta.source === "db") {
    console.log(`source     : LIVE SUPABASE LIBRARY (svgs_with_details)`);
    console.log(
      `             active, parent-owned colliders — what you have AUTHORED,\n` +
        `             which may be ahead of what gist serves.`
    );
    const st = Object.entries(meta.statuses)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${v}`)
      .join(", ");
    console.log(`statuses   : ${st || "(none)"}`);
    const sk = Object.entries(meta.skipped).filter(([, v]) => v > 0);
    if (sk.length)
      console.log(
        `skipped    : ${sk.map(([k, v]) => `${k} ${v}`).join(", ")}  (of ${meta.rows} active parent rows)`
      );
    console.log(
      `grid       : ${grid.length} (w,h) cells, w and h swept INDEPENDENTLY, step ${GRID_STEP} over 0.5-6.0 m`
    );
    console.log(
      `target     : <=${TARGET} verts per decomposed part (hard cap ${MAX_CONVEX_VERTICES})\n`
    );
    return;
  }
  console.log(`source     : MANIFEST (what is DEPLOYED)`);
  console.log(`manifest   : ${MANIFEST_PATH}`);
  console.log(
    `exported_at: ${meta.exported_at ?? "(none)"}   entries: ${
      meta.items?.length ?? "?"
    }   manifest_version: ${meta.manifest_version ?? "?"}`
  );
  console.log(
    `grid       : ${grid.length} (w,h) cells, w and h swept INDEPENDENTLY, step ${GRID_STEP} over 0.5-6.0 m`
  );
  console.log(
    `target     : <=${TARGET} verts per decomposed part (hard cap ${MAX_CONVEX_VERTICES})\n`
  );
}

// ------------------------------------------------------- mode: feasibility

function runFeasibility(entries, grid) {
  const rows = [];
  for (const e of entries) {
    const shipped = worstOverGrid(e.ring, e.viewBox, grid);
    const rot = bestRotation(e.ring, e.viewBox, grid);

    let feasVerts = null;
    let via = null;
    if (shipped <= TARGET) {
      feasVerts = e.ring.length;
      via = "as-shipped";
    } else if (rot.worst <= TARGET) {
      feasVerts = e.ring.length;
      via = "rotation";
    } else {
      let cur = e.ring;
      while (cur.length > 5) {
        cur = dropLeastSignificant(cur);
        if (worstOverGrid(cur, e.viewBox, grid) <= TARGET) {
          feasVerts = cur.length;
          via = "simplify";
          break;
        }
        if (bestRotation(cur, e.viewBox, grid).worst <= TARGET) {
          feasVerts = cur.length;
          via = "simplify+rotate";
          break;
        }
      }
    }
    rows.push({ name: e.name, n: e.ring.length, shipped, rot: rot.worst, feasVerts, via });
  }

  const total = rows.length;
  const already = rows.filter((r) => r.via === "as-shipped");
  const byRotation = rows.filter((r) => r.via === "rotation");
  const needSimplify = rows.filter((r) => r.via?.startsWith("simplify"));
  const unreachable = rows.filter((r) => r.feasVerts === null);
  const overCap = rows.filter((r) => r.shipped > MAX_CONVEX_VERTICES);
  const atCap = rows.filter((r) => r.shipped === MAX_CONVEX_VERTICES);
  const rotHelps = rows.filter((r) => r.rot < r.shipped);

  console.log(`polygon colliders measured: ${total}\n`);
  console.log(`--- against the <=${TARGET} target (worst case over the grid) ---`);
  const pct = (n) => `${((100 * n) / total).toFixed(0)}%`;
  console.log(`  already <=${TARGET} as shipped       : ${already.length}  (${pct(already.length)})`);
  console.log(`  reach it by ROTATION alone     : ${byRotation.length}   <-- zero art cost`);
  console.log(`  need real simplification       : ${needSimplify.length}`);
  console.log(`  cannot reach it above 6 verts  : ${unreachable.length}`);
  console.log(`\n  rotation improves the worst part at all: ${rotHelps.length} of ${total}`);

  console.log(`\n--- the hard ${MAX_CONVEX_VERTICES}-cap (correctness, not headroom) ---`);
  if (overCap.length === 0) {
    console.log(`  over cap: 0   <-- library is cap-clean at every (w,h) sampled`);
  } else {
    console.log(
      `  over cap: ${overCap.length}   ${overCap
        .map((r) => `${r.name}(${r.shipped})`)
        .join(", ")}`
    );
    console.log(
      "  ^ these would be SILENTLY TRUNCATED by Planck. Re-trace or author as compound."
    );
  }
  console.log(
    `  sitting at exactly ${MAX_CONVEX_VERTICES}          : ${atCap.length}` +
      (atCap.length
        ? `  (no headroom: ${atCap.slice(0, 8).map((r) => r.name).join(", ")}${
            atCap.length > 8 ? ", ..." : ""
          })`
        : "")
  );

  if (byRotation.length) {
    console.log(`\n--- rotation-only winners (free) ---`);
    for (const r of byRotation)
      console.log(`  ${r.name.padEnd(30)} ${r.shipped} -> ${r.rot}`);
    console.log(
      `  ^ verify any chosen k on a FINER grid before trusting it: --mode=rotation`
    );
  }

  if (needSimplify.length) {
    console.log(`\n--- art cost where simplification is needed ---`);
    needSimplify.sort((a, b) => a.feasVerts / a.n - b.feasVerts / b.n);
    for (const r of needSimplify.slice(0, 12))
      console.log(
        `  ${r.name.padEnd(30)} ${String(r.n).padStart(3)} -> ${String(
          r.feasVerts
        ).padStart(3)} verts  (keep ${((100 * r.feasVerts) / r.n).toFixed(
          0
        )}%)  shipped ${r.shipped}`
      );
    if (needSimplify.length > 12)
      console.log(`  ... and ${needSimplify.length - 12} more`);
    const keeps = needSimplify.map((r) => r.feasVerts / r.n).sort((a, b) => a - b);
    console.log(
      `  median fidelity retained: ${(
        100 * keeps[Math.floor(keeps.length / 2)]
      ).toFixed(0)}%`
    );
    console.log(
      `  ^ this is the measured price of a library-wide <=${TARGET} sweep. Compound\n` +
        "    authoring (Task 18c) reaches the same budget at ZERO art cost."
    );
  }
}

// ---------------------------------------------------------- mode: rotation

function runRotation(entries, grid) {
  const fine = buildGrid(GRID_STEP / 2);
  const xfine = buildGrid(GRID_STEP / 4);
  console.log(
    `Picking the best start index on the coarse grid, then re-scoring THAT CHOICE\n` +
      `on 2x and 4x finer grids. A leak means the choice was grid-optimal, not safe.\n`
  );
  console.log(
    `sprite                     k*   coarse   2x fine   4x fine   unrotated   verdict`
  );
  for (const e of entries) {
    const best = bestRotation(e.ring, e.viewBox, grid, -1); // -1 = never early-exit
    const chosen = rotate(e.ring, best.k);
    const a = best.worst;
    const b = worstOverGrid(chosen, e.viewBox, fine);
    const c = worstOverGrid(chosen, e.viewBox, xfine);
    const base = worstOverGrid(e.ring, e.viewBox, xfine);
    // Three distinct outcomes, and conflating them is misleading:
    //   - never feasible : the coarse grid already said > target, so there is
    //                      nothing to leak. Rotation simply isn't enough here.
    //   - LEAK           : met the target on the coarse grid and misses it on a
    //                      finer one. This is the dangerous case — a tool would
    //                      have shipped the choice as safe.
    //   - robust / holds : met it on every grid.
    const verdict =
      a > TARGET
        ? `not feasible by rotation (best ${c})`
        : c <= TARGET
          ? c <= a
            ? "robust"
            : "holds"
          : `** LEAK ** coarse said ${a}, finer says ${c}`;
    console.log(
      `${e.name.padEnd(26)} ${String(best.k).padStart(2)}   ${String(a).padStart(
        6
      )}   ${String(b).padStart(7)}   ${String(c).padStart(7)}   ${String(
        base
      ).padStart(9)}   ${verdict}`
    );
  }
  console.log(
    `\nWhy leaks are STRUCTURAL, not a bug in the search: the objective is a\n` +
      `DISCONTINUOUS function of a CONTINUOUS parameter — as w and h scale smoothly\n` +
      `the chosen diagonals jump wherever two candidate distances cross. Sampling\n` +
      `cannot certify that. Authoring-time search buys MARGIN, never a guarantee;\n` +
      `the real per-part guarantee has to run at the instantiated size, in gist's\n` +
      `decomposePolygonShape. See Collider_Geometry_Notes.md section 7.`
  );
}

// ------------------------------------------------------------ mode: oracle

function runOracle(entries) {
  console.log(
    `Greedy (quickDecomp — what gist runs) vs the package's OPTIMAL decomposer,\n` +
      `both at native aspect. Reflex count r bounds parts: ceil(r/2)+1 <= parts <= r+1.\n`
  );
  console.log(
    `sprite                   verts  reflex   greedy          optimal         note`
  );
  for (const e of entries) {
    if (e.ring.length > MAX_VERTS_ORACLE) {
      console.log(
        `${e.name.padEnd(24)} ${String(e.ring.length).padStart(5)}      -   ` +
          `skipped (over --max-verts=${MAX_VERTS_ORACLE}; optimal is O(N^4) and will hang)`
      );
      continue;
    }
    const [, , vbW, vbH] = e.viewBox;
    const ring = mapCanonical(e.ring, e.viewBox, 2.6, 2.6 * (vbH / vbW));
    const ccw = ring.map((v) => v.slice());
    polyDecomp.makeCCW(ccw);

    const greedy = maxPartVerts(ccw.map((v) => v.slice()));
    let optimal;
    try {
      const parts = polyDecomp.decomp(ccw.map((v) => v.slice()));
      optimal =
        parts && parts.length
          ? { parts: parts.length, max: Math.max(...parts.map((p) => p.length)) }
          : { parts: 0, max: Infinity };
    } catch {
      optimal = { parts: "err", max: "err" };
    }

    let reflex = 0;
    const n = ccw.length;
    for (let i = 0; i < n; i++) {
      const p = ccw[(i - 1 + n) % n];
      const q = ccw[i];
      const s = ccw[(i + 1) % n];
      const cross =
        (q[0] - p[0]) * (s[1] - q[1]) - (q[1] - p[1]) * (s[0] - q[0]);
      if (cross < 0) reflex++;
    }

    const note =
      typeof optimal.max === "number"
        ? optimal.max < greedy.max
          ? `optimal better by ${greedy.max - optimal.max}`
          : optimal.max > greedy.max
            ? `optimal WORSE by ${optimal.max - greedy.max}`
            : "tie"
        : "";
    console.log(
      `${e.name.padEnd(24)} ${String(e.ring.length).padStart(5)}  ${String(
        reflex
      ).padStart(6)}   ${String(greedy.parts).padStart(2)} parts max ${String(
        greedy.max
      ).padStart(2)}   ${String(optimal.parts).padStart(2)} parts max ${String(
        optimal.max
      ).padStart(2)}   ${note}`
    );
  }
  console.log(
    `\n"Optimal" minimizes the number of CUTS, not the size of the largest part —\n` +
      `fewer parts means fatter parts, so it is sometimes WORSE on this objective.\n` +
      `It is an oracle for "what is the greedy choice costing me here", never a\n` +
      `substitute: gist runs quickDecomp, so an exact verdict must run quickDecomp.`
  );
}

// -------------------------------------------------------------- main

async function main() {
  const grid = buildGrid(GRID_STEP);
  const { meta, entries } = FROM_DB ? await loadFromDb() : loadEntries();

  if (!FROM_DB && STATUS_FILTER)
    console.log(
      "note: --status only applies with --from-db (a manifest is approved-only).\n"
    );

  // Normalize through the app's own filter so a collinear vertex in an older
  // manifest cannot skew a measurement. One filter, same as clean-collinear.js.
  let normalized = 0;
  for (const e of entries) {
    const clean = normalizeCollider(e.collider);
    const ring = clean.points ?? clean.vertices;
    if (Array.isArray(ring) && ring.length >= 4 && ring.length !== e.ring.length) {
      e.ring = ring;
      normalized++;
    }
  }

  header(meta, grid);
  if (normalized)
    console.log(
      `note: ${normalized} ring(s) had collinear vertices stripped by ` +
        `normalizeCollider before measuring (an un-swept manifest).\n`
    );

  const selected =
    MODE === "feasibility"
      ? entries
      : entries.filter((e) => (ONLY ?? CURATED).includes(e.name));

  if (!selected.length) {
    console.log("No matching polygon colliders. Check --names.");
    return;
  }

  if (MODE === "feasibility") runFeasibility(selected, grid);
  else if (MODE === "rotation") runRotation(selected, grid);
  else if (MODE === "oracle") runOracle(selected);
  else {
    console.error(`Unknown --mode=${MODE}. Use feasibility, rotation or oracle.`);
    process.exit(1);
  }

  if (!FROM_DB)
    console.log(
      `\n(measured the DEPLOYED manifest. To check colliders you have just` +
        ` authored\n but not exported, re-run with --from-db.)`
    );
}

main().catch((e) => {
  console.error("Unexpected error:", e);
  process.exit(1);
});
