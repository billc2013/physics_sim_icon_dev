// Collider schema definition and validation for physics engine integration.
//
// All coordinates are in SVG viewBox space (0–64). The downstream physics
// engine scales to meters at load time.
//
// Two engines are targeted downstream: Planck.js and Rapier 2D. (matter.js was
// removed from gist on 2026-05-11; legacy configs coerce to Rapier.) The
// vertex cap exists SOLELY for Planck: gist's pinned Planck has
// Settings.maxPolygonVertices = 12, and PolygonShape silently truncates to the
// first 12 vertices then convex-hulls them — no throw, just a distorted
// fixture (the `bird` underbelly exhibit, 2026-07-16). Rapier re-hulls each
// part and has no such limit.
//
// CRUCIAL LAYERING: the 12-vertex limit is a per-convex-polygon, *post-
// decomposition* property. It applies to convex/box/circle shapes Planck eats
// directly — NOT to concave outlines, which gist decomposes into convex parts
// at load. Concave outlines (stored as type:"convex" — the accepted misnomer)
// are validated as simple closed rings; whether their DECOMPOSED parts fit the
// cap is answered exactly by planckReadiness below, which runs the same
// poly-decomp (makeCCW + quickDecomp) gist runs — pinned to gist's exact
// version (0.3.0), VERDICT-ONLY: decomposed parts are never stored or
// exported, and gist remains the single source of decomposition for physics.
// See Dev_Tasks.md → Task 12 / 15.
//
// Collider data is stored in physics_svgs.physical_properties.collider.

import polyDecomp from "poly-decomp";

// --- Collider types ---
//
// "circle"   — { type, center: [x,y], radius }
// "box"      — { type, center: [x,y], width, height, angle? }
// "convex"   — { type, vertices: [[x,y], ...] }  (≤ 8 vertices)
// "compound" — { type, parts: [convex_collider, ...] }

export const COLLIDER_TYPES = ["circle", "box", "convex", "compound"];

// Planck.js hard limit per convex polygon (gist's pinned Planck:
// Settings.maxPolygonVertices = 12; over-cap shapes are silently
// truncated-then-hulled, not rejected). Was 8 (Box2D-classic assumption)
// until 2026-07-17 — the bird/runner specimens settled the true cap.
export const MAX_CONVEX_VERTICES = 12;

// Default SVG viewBox size for this project.
export const VIEWBOX_SIZE = 64;

/**
 * Validate a collider object. Returns { valid: true } or
 * { valid: false, error: string }.
 */
export function validateCollider(collider) {
  if (!collider || typeof collider !== "object") {
    return { valid: false, error: "Collider must be a non-null object." };
  }

  if (!COLLIDER_TYPES.includes(collider.type)) {
    return {
      valid: false,
      error: `Unknown collider type "${collider.type}". Expected: ${COLLIDER_TYPES.join(", ")}.`,
    };
  }

  switch (collider.type) {
    case "circle":
      return validateCircle(collider);
    case "box":
      return validateBox(collider);
    case "convex":
      return validateConvex(collider);
    case "compound":
      return validateCompound(collider);
    default:
      return { valid: false, error: `Unhandled type "${collider.type}".` };
  }
}

function validateCircle(c) {
  if (!isPoint(c.center)) return { valid: false, error: "Circle needs center: [x, y]." };
  if (typeof c.radius !== "number" || c.radius <= 0) {
    return { valid: false, error: "Circle needs a positive radius." };
  }
  return { valid: true };
}

function validateBox(c) {
  if (!isPoint(c.center)) return { valid: false, error: "Box needs center: [x, y]." };
  if (typeof c.width !== "number" || c.width <= 0) {
    return { valid: false, error: "Box needs a positive width." };
  }
  if (typeof c.height !== "number" || c.height <= 0) {
    return { valid: false, error: "Box needs a positive height." };
  }
  if (c.angle !== undefined && typeof c.angle !== "number") {
    return { valid: false, error: "Box angle must be a number (radians)." };
  }
  return { valid: true };
}

function validateConvex(c) {
  if (!Array.isArray(c.vertices) || c.vertices.length < 3) {
    return { valid: false, error: "Convex needs at least 3 vertices." };
  }
  for (let i = 0; i < c.vertices.length; i++) {
    if (!isPoint(c.vertices[i])) {
      return { valid: false, error: `Vertex ${i} is not a valid [x, y] pair.` };
    }
  }

  // The 8-vertex cap is the wrong layer for concave outlines (gist decomposes
  // those downstream into ≤8-vertex parts), so apply it only to genuinely-
  // convex polygons — the shapes Planck consumes directly. Concave outlines
  // just have to be a simple (non-self-intersecting) closed ring; the per-part
  // limit is gist's to enforce after decomposition. See the file header.
  if (isConvexPolygon(c.vertices)) {
    if (c.vertices.length > MAX_CONVEX_VERTICES) {
      return {
        valid: false,
        error: `Convex polygon has ${c.vertices.length} vertices; max is ${MAX_CONVEX_VERTICES} (Planck.js limit). Reshape into a concave outline to decompose downstream, or remove vertices.`,
      };
    }
  } else if (!isSimplePolygon(c.vertices)) {
    return {
      valid: false,
      error: "Concave outline self-intersects; it must be a simple closed ring for gist to decompose it.",
    };
  }

  return { valid: true };
}

function validateCompound(c) {
  if (!Array.isArray(c.parts) || c.parts.length < 1) {
    return { valid: false, error: "Compound needs at least 1 part." };
  }
  for (let i = 0; i < c.parts.length; i++) {
    const partResult = validateCollider(c.parts[i]);
    if (!partResult.valid) {
      return { valid: false, error: `Part ${i}: ${partResult.error}` };
    }
  }
  return { valid: true };
}

function isPoint(p) {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    typeof p[0] === "number" &&
    typeof p[1] === "number"
  );
}

// ---- Editing helpers ----

/**
 * Convert any collider type to an editable vertex array. The editor works
 * on polygon vertices uniformly; this converts circle/box to polygons first.
 *
 * Returns [[x,y], ...] or null if the collider can't be edited (e.g.,
 * compound — not yet supported in the vertex editor).
 */
export function colliderToEditableVertices(collider) {
  if (!collider) return null;

  switch (collider.type) {
    case "circle": {
      // Sample 8 points around the circle (Planck.js max).
      const [cx, cy] = collider.center;
      const r = collider.radius;
      const pts = [];
      for (let i = 0; i < MAX_CONVEX_VERTICES; i++) {
        const angle = (2 * Math.PI * i) / MAX_CONVEX_VERTICES;
        pts.push([round(cx + r * Math.cos(angle)), round(cy + r * Math.sin(angle))]);
      }
      return pts;
    }

    case "box": {
      const [cx, cy] = collider.center;
      const hw = collider.width / 2;
      const hh = collider.height / 2;
      const corners = [
        [cx - hw, cy - hh],
        [cx + hw, cy - hh],
        [cx + hw, cy + hh],
        [cx - hw, cy + hh],
      ];
      if (collider.angle) {
        const cos = Math.cos(collider.angle);
        const sin = Math.sin(collider.angle);
        return corners.map(([x, y]) => {
          const dx = x - cx;
          const dy = y - cy;
          return [round(cx + dx * cos - dy * sin), round(cy + dx * sin + dy * cos)];
        });
      }
      return corners.map(([x, y]) => [round(x), round(y)]);
    }

    case "convex":
      return collider.vertices.map(([x, y]) => [x, y]); // clone

    case "compound":
      return null; // not yet editable as a single polygon

    default:
      return null;
  }
}

/**
 * Check whether a polygon (vertex array) is convex.
 * All three target physics engines require convex polygons — a concave
 * result after editing needs decomposition or manual correction.
 */
export function isConvexPolygon(vertices) {
  const n = vertices.length;
  if (n < 3) return false;
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % n];
    const c = vertices[(i + 2) % n];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cross !== 0) {
      if (sign === 0) sign = Math.sign(cross);
      else if (Math.sign(cross) !== sign) return false;
    }
  }
  return true;
}

/**
 * Check whether a polygon (vertex array) is "simple" — a closed ring whose
 * non-adjacent edges don't cross. This is the validity condition that matters
 * for concave outlines: poly-decomp (downstream in gist) can only decompose a
 * simple polygon. Convex polygons are always simple; this is the meaningful
 * gate for the concave outlines that bypass the 8-vertex cap.
 *
 * O(n²) proper-crossing test — fine for our ≤ ~30-vertex outlines. Shared
 * vertices between adjacent edges are not crossings, so adjacency is skipped.
 */
export function isSimplePolygon(vertices) {
  const n = vertices.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a1 = vertices[i];
    const a2 = vertices[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      // Skip edges that share a vertex with edge i (adjacent, incl. wrap).
      if (j === i) continue;
      if ((i + 1) % n === j || (j + 1) % n === i) continue;
      const b1 = vertices[j];
      const b2 = vertices[(j + 1) % n];
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) return false;
    }
  }
  return true;
}

/**
 * Tolerance for "this vertex is collinear with its neighbours", as an absolute
 * cross product in viewBox units.
 *
 * NOT a tuning knob, and the measurement says it barely matters: across the
 * 3,425 vertices of the 175 polygon colliders in the shipped manifest, exactly
 * 10 have a cross product of PRECISELY zero and the next-smallest is 0.0166.
 * Any tolerance inside that gap selects the identical ten, so this sits well
 * below it and exists only to absorb float noise from round2()/RDP. Raising it
 * past ~0.016 would start deleting vertices that carry real shape.
 */
export const COLLINEAR_EPSILON = 1e-6;

/**
 * Indices of vertices that lie (within COLLINEAR_EPSILON) on the straight line
 * between their two neighbours. Used by dropCollinearVertices and by the export
 * diagnostic in App.jsx.
 */
export function findCollinearVertices(vertices, eps = COLLINEAR_EPSILON) {
  const n = Array.isArray(vertices) ? vertices.length : 0;
  const hits = [];
  if (n < 4) return hits; // a triangle has no removable vertex
  for (let i = 0; i < n; i++) {
    const [ax, ay] = vertices[(i - 1 + n) % n];
    const [bx, by] = vertices[i];
    const [cx, cy] = vertices[(i + 1) % n];
    const cross = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(cross) <= eps) hits.push(i);
  }
  return hits;
}

/**
 * Remove exactly-collinear vertices from a polygon ring.
 *
 * WHY THIS IS A CORRECTNESS FIX, NOT A TIDY-UP (SG2, 2026-12-07). A collinear
 * vertex carries no shape — deleting it changes the polygon not at all — but it
 * can make gist hand an engine a body with NO COLLIDER. In exact arithmetic its
 * cross product is 0; once gist's `mapCanonical` scales the ring, the value
 * lands on ±ε and `quickDecomp` branches on that sign, returning an EMPTY part
 * array. gist measured 68 zero-part results over 175 sprites × 113 widths ×
 * both orientations, confined to `box` and `spike_prime_car` but hitting about
 * a third of plausible authoring widths for each. On Planck the body falls
 * through the floor (y = −74.64 m at t = 4 s); on Rapier it hangs motionless at
 * spawn. No error, no warning. gist now falls back to a convex hull when that
 * happens (its card A8), but that is a backstop for a defect authored HERE.
 *
 * The scale-dependence is the load-bearing detail: a sprite verified at one
 * size can still detonate at another, so no single-size census retires this.
 *
 * Removal is lossless or better. Over the 10 affected sprites in the shipped
 * manifest, part structure was unchanged on seven and the largest part SHRANK
 * on three (`box` 7→6 verts, `soccer_goal_side_wireframe` 5→4,
 * `spike_prime_car` 9→8).
 *
 * Iterative: deleting one vertex can expose another (three points authored
 * along one edge). Never reduces below a triangle.
 */
export function dropCollinearVertices(vertices, eps = COLLINEAR_EPSILON) {
  if (!Array.isArray(vertices)) return vertices;
  let ring = vertices;
  // Bounded by the vertex count — each pass removes at most one vertex.
  for (let pass = 0; pass < vertices.length; pass++) {
    if (ring.length <= 3) break;
    const hits = findCollinearVertices(ring, eps);
    if (!hits.length) break;
    const drop = hits[0];
    ring = ring.filter((_, i) => i !== drop);
  }
  return ring;
}

/**
 * Canonicalize a collider for storage: strip collinear vertices from polygon
 * rings (recursing into compound parts) and leave primitives untouched.
 *
 * Called at every boundary where a collider is created or persisted — the trace
 * tools (`ringToCollider`), and the two DB write paths in useSvgs
 * (`insertSvg`, `updatePhysicalProperties`). The DB-write placement is what
 * makes this durable: all ten collinear colliders in the library came from
 * Claude's own authored 45° chamfers (two segments where one would do), not
 * from the trace tools, so filtering only the Lab's generators would leave the
 * LLM free to keep minting them.
 *
 * Returns the input unchanged (same reference) when there is nothing to drop,
 * so it is cheap to call on every write.
 */
export function normalizeCollider(collider, eps = COLLINEAR_EPSILON) {
  if (!collider || typeof collider !== "object") return collider;

  if (collider.type === "convex") {
    const cleaned = dropCollinearVertices(collider.vertices, eps);
    if (cleaned === collider.vertices || cleaned.length === collider.vertices.length) {
      return collider;
    }
    return { ...collider, vertices: cleaned };
  }

  if (collider.type === "compound") {
    const parts = Array.isArray(collider.parts) ? collider.parts : [];
    const next = parts.map((p) => normalizeCollider(p, eps));
    const changed = next.some((p, i) => p !== parts[i]);
    return changed ? { ...collider, parts: next } : collider;
  }

  return collider; // circle / box — primitives have no ring
}

function segmentsProperlyIntersect(p1, p2, p3, p4) {
  const d1 = Math.sign(orient(p3, p4, p1));
  const d2 = Math.sign(orient(p3, p4, p2));
  const d3 = Math.sign(orient(p1, p2, p3));
  const d4 = Math.sign(orient(p1, p2, p4));
  return d1 !== d2 && d3 !== d4;
}

function orient(p, q, r) {
  return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
}

function round(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Planck-readiness verdict for a collider, computed at AUTHORING time.
 * Returns { level: "ok" | "warn" | "fail", message }.
 *
 * EXACT since 2026-07-17: concave outlines are decomposed right here with the
 * same pinned poly-decomp calls gist runs at load (makeCCW + quickDecomp —
 * mirror of gist's decomposePolygonShape in shapeHelpers.ts), so the verdict
 * reports actual per-part vertex counts instead of guessing from the outline.
 * The runner/bird specimens proved outline-level heuristics can't work: both
 * are "concave >8" yet runner decomposes safe (12 parts, max 7) and bird
 * harmful (a 16-vert torso part). Verdict-only: the decomposed parts are
 * discarded — never stored, never exported; gist stays the single source of
 * decomposition for physics.
 *
 *   - circle / box               → ok   (Planck-native)
 *   - convex, ≤12 verts          → ok
 *   - convex, >12 verts          → fail (decomposition can't reduce a convex
 *                                  polygon; it stays one over-cap part)
 *   - concave, all parts ≤12     → ok   (with part facts)
 *   - concave, any part >12      → fail (with the offending part counts)
 *   - concave, self-intersecting → warn (can't decompose; validateCollider
 *                                  blocks save anyway — mid-edit transient)
 *   - compound                   → worst part wins
 *
 * Planck doesn't reject an over-cap polygon — it silently keeps the first 12
 * verts and re-hulls, distorting the fixture (bird's flattened underbelly,
 * gist exhibit 2026-07-16) invisibly to every overlay. Hence "fail" here at
 * authoring time. See Dev_Tasks.md → Task 15.
 */
export function planckReadiness(collider) {
  if (!collider || typeof collider !== "object") {
    return { level: "warn", message: "No collider." };
  }

  switch (collider.type) {
    case "circle":
    case "box":
      return { level: "ok", message: `Planck-safe (${collider.type}).` };

    case "convex": {
      const verts = Array.isArray(collider.vertices) ? collider.vertices : [];
      const n = verts.length;
      if (isConvexPolygon(verts)) {
        if (n > MAX_CONVEX_VERTICES) {
          return {
            level: "fail",
            message: `Planck: convex ${n}-gon exceeds the ${MAX_CONVEX_VERTICES}-vertex cap — decomposition won't help. Use a circle or a ≤${MAX_CONVEX_VERTICES}-vertex hull.`,
          };
        }
        return { level: "ok", message: `Planck-safe (convex, ${n} verts).` };
      }
      // Concave outline — run gist's exact decomposition here, verdict-only.
      if (!isSimplePolygon(verts)) {
        return {
          level: "warn",
          message: "Planck: outline self-intersects — no verdict until the ring is simple (save is blocked anyway).",
        };
      }
      try {
        // THE Y-FLIP IS LOAD-BEARING — do not "simplify" it away. (SG1, fixed
        // 2026-12-07.) For the whole prior history of this gate we decomposed
        // the RAW SVG ring, and gist decomposes the ring its `mapCanonical`
        // produces (shapeHelpers.ts), which centres the outline, FLIPS Y into
        // physics-Y-up, and scales per axis. `quickDecomp` walks the ring and
        // branches on vertex order, and a y-flip reverses a ring's handedness,
        // so the two sides were decomposing genuinely different polygons: our
        // raw ring matched gist's MIRRORED collider, never the unmirrored one
        // it actually builds. Measured over all 175 polygon entries in the
        // shipped manifest, this one line takes the disagreement count on part
        // count / largest part from 28 to 1 (and the residual, `box`, is closed
        // by the collinearity filter below — see dropCollinearVertices).
        //
        // Centring and scale are deliberately NOT reproduced: decomposition is
        // invariant under translation and uniform scale, and we cannot know
        // gist's authored size anyway. Verified identical to gist's ring at 1×,
        // 0.05× and 0.02× aspect-preserving scales. The one case we still can't
        // predict is a sprite instantiated OFF its native aspect ratio, where
        // gist decomposes an anisotropically distorted ring (divergence jumps
        // to 24 of 175 at a square 1×1 instantiation of non-square sprites).
        // That is gist's to resolve, not ours — flagged in the SG1 hand-back.
        const ring = verts.map(([x, y]) => [x, -y]); // copy + y-flip
        polyDecomp.makeCCW(ring);
        const parts = polyDecomp.quickDecomp(ring);
        if (!parts.length) {
          return {
            level: "warn",
            message: "Planck: decomposition produced no parts — verify in gist's dev build.",
          };
        }
        const counts = parts.map((p) => p.length);
        const over = counts
          .map((c, i) => ({ i, c }))
          .filter(({ c }) => c > MAX_CONVEX_VERTICES);
        if (over.length) {
          const facts = over.map(({ i, c }) => `part ${i + 1}: ${c} verts`).join(", ");
          return {
            level: "fail",
            message: `Planck: decomposes to ${parts.length} parts; over the ${MAX_CONVEX_VERTICES}-vertex cap — ${facts}. Planck silently truncates + re-hulls that part. Re-trace or coarsen the outline there.`,
          };
        }
        return {
          level: "ok",
          message: `Planck-safe (concave, ${n} verts → ${parts.length} parts, max ${Math.max(...counts)} — all ≤${MAX_CONVEX_VERTICES}).`,
        };
      } catch {
        return {
          level: "warn",
          message: "Planck: decomposition failed on this outline — verify in gist's dev build.",
        };
      }
    }

    case "compound": {
      const parts = Array.isArray(collider.parts) ? collider.parts : [];
      const verdicts = parts.map(planckReadiness);
      const worstFail = verdicts.find((v) => v.level === "fail");
      if (worstFail) {
        return { level: "fail", message: `Compound part — ${worstFail.message}` };
      }
      const worstWarn = verdicts.find((v) => v.level === "warn");
      if (worstWarn) {
        return { level: "warn", message: `Compound part — ${worstWarn.message}` };
      }
      return { level: "ok", message: `Planck-safe (compound, ${parts.length} parts).` };
    }

    default:
      return { level: "warn", message: `Unknown collider type "${collider.type}".` };
  }
}

/**
 * Apply a uniform scale + translate to every coordinate in a collider.
 * Used by the SVG rescale-to-fit flow to keep an aligned collider aligned
 * after the SVG's content has been moved/scaled within its viewBox.
 *
 * Math: for any point p, p' = p * scale + (tx, ty). For circles/boxes the
 * size scales but the angle is preserved (uniform scale).
 *
 * Returns a new collider; does not mutate the input. Returns null for an
 * unrecognized type.
 */
export function transformCollider(collider, scale, tx, ty) {
  if (!collider) return null;
  const px = (x) => round(x * scale + tx);
  const py = (y) => round(y * scale + ty);
  const sz = (n) => round(n * scale);

  switch (collider.type) {
    case "circle":
      return {
        ...collider,
        center: [px(collider.center[0]), py(collider.center[1])],
        radius: sz(collider.radius),
      };
    case "box":
      return {
        ...collider,
        center: [px(collider.center[0]), py(collider.center[1])],
        width: sz(collider.width),
        height: sz(collider.height),
      };
    case "convex":
      return {
        ...collider,
        vertices: collider.vertices.map(([x, y]) => [px(x), py(y)]),
      };
    case "compound":
      return {
        ...collider,
        parts: collider.parts
          .map((p) => transformCollider(p, scale, tx, ty))
          .filter(Boolean),
      };
    default:
      return null;
  }
}
