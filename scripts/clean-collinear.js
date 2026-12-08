// One-time back-catalogue pass for SG2: strip exactly-collinear vertices from
// every collider already stored in physics_svgs.
//
// WHY THIS EXISTS AS A SCRIPT. From 2026-12-07 `normalizeCollider` runs at both
// DB write paths in useSvgs, so no NEW collider can be stored with a collinear
// vertex. That does nothing for the ones already there: all ten offenders in
// the library are `approved`, so nothing will ever re-save them and the
// auto-clean would never fire. The export diagnostic in App.jsx would just
// re-report the same ten on every export, forever. Hence a one-shot sweep.
//
// WHAT A COLLINEAR VERTEX COSTS. It carries no shape — removing it changes the
// polygon not at all — but in exact arithmetic its cross product is 0, and once
// gist scales the ring for the sim that value lands on ±ε and `quickDecomp`
// branches on the sign, returning an EMPTY part array: a body with NO COLLIDER.
// Planck drops it through the floor (y = -74.64 m at t = 4 s), Rapier pins it
// motionless at spawn, and neither warns. gist measured 68 such results over
// 175 sprites x 113 widths x both orientations. See normalizeCollider in
// src/lib/colliderSchema.js and gist's SVG_Generator_Open_Items.md (SG2).
//
// SAFETY / IDEMPOTENCE
//   - Dry-run by DEFAULT. Pass --apply to write.
//   - The dry run prints the full before/after vertex list for every row it
//     would touch. That printout IS the audit record, because a
//     physical_properties-only UPDATE does not fire archive_svg_version (it
//     only snapshots on svg_content/status changes) — so nothing lands in
//     svg_versions. Redirect it to a file before applying:
//       node scripts/clean-collinear.js > /tmp/collinear-before.txt
//   - Re-running after --apply reports zero rows to change.
//   - Only rows whose collider actually changes are written.
//   - Trashed rows are included on purpose: a dirty collider restored later
//     would reintroduce the defect. Trash state is printed per row.
//
// SIDE EFFECT WORTH KNOWING. Each write bumps `updated_at` (moddatetime) but
// NOT `version`. So every row touched becomes export-stale by `isStale()`, and
// the next "Download approved" in `new_or_updated` scope will re-include it.
// That is correct — the manifest's collider geometry really did change.
//
// Run from the project root with the service role key inline so it never lives
// on disk:
//
//   SUPABASE_URL=https://xxxxx.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=eyJ... \
//   BILL_USER_ID=00000000-0000-0000-0000-000000000000 \
//   node scripts/clean-collinear.js            # dry run
//
//   ...same env... node scripts/clean-collinear.js --apply

import { createClient } from "@supabase/supabase-js";
import {
  COLLINEAR_EPSILON,
  findCollinearVertices,
  normalizeCollider,
  planckReadiness,
} from "../src/lib/colliderSchema.js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BILL_USER_ID = process.env.BILL_USER_ID;
const APPLY = process.argv.includes("--apply");

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !BILL_USER_ID) {
  console.error(
    "Missing required env vars. Run with:\n" +
      "  SUPABASE_URL=... \\\n" +
      "  SUPABASE_SERVICE_ROLE_KEY=... \\\n" +
      "  BILL_USER_ID=... \\\n" +
      "  node scripts/clean-collinear.js [--apply]"
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Every polygon ring inside a collider, flattened (compound parts included).
function ringsOf(collider) {
  if (!collider) return [];
  if (collider.type === "convex") return [collider.vertices ?? []];
  if (collider.type === "compound") {
    return (collider.parts ?? []).flatMap(ringsOf);
  }
  return []; // circle / box — no ring
}

const countCollinear = (collider) =>
  ringsOf(collider).reduce(
    (n, ring) => n + findCollinearVertices(ring, COLLINEAR_EPSILON).length,
    0
  );

const vertexTotal = (collider) =>
  ringsOf(collider).reduce((n, ring) => n + ring.length, 0);

async function main() {
  console.log(
    `SG2 collinear-vertex sweep — ${APPLY ? "APPLY (writes)" : "DRY RUN (no writes)"}\n` +
      `tolerance: ${COLLINEAR_EPSILON} (viewBox units of absolute cross product)\n`
  );

  const { data: rows, error } = await supabase
    .from("physics_svgs")
    .select("id, name, status, version, deleted_at, physical_properties")
    .not("physical_properties", "is", null)
    .order("name");

  if (error) {
    console.error("Query failed:", error.message);
    process.exit(1);
  }

  const candidates = [];
  for (const row of rows) {
    const collider = row.physical_properties?.collider;
    if (!collider) continue;
    const hits = countCollinear(collider);
    if (!hits) continue;

    const cleaned = normalizeCollider(collider, COLLINEAR_EPSILON);
    if (cleaned === collider) continue; // nothing actually removable

    candidates.push({ row, collider, cleaned, hits });
  }

  console.log(
    `${rows.length} rows carry physical_properties; ` +
      `${candidates.length} have a removable collinear vertex.\n`
  );

  if (!candidates.length) {
    console.log("Nothing to do — the library is clean.");
    return;
  }

  for (const { row, collider, cleaned, hits } of candidates) {
    const before = planckReadiness(collider);
    const after = planckReadiness(cleaned);
    const trash = row.deleted_at ? " TRASHED" : "";
    console.log(`── ${row.name}  [${row.status} v${row.version}${trash}]`);
    console.log(
      `   ${hits} collinear vertex(es); ` +
        `${vertexTotal(collider)} → ${vertexTotal(cleaned)} vertices`
    );
    console.log(`   planck before: ${before.level}  ${before.message}`);
    console.log(`   planck after : ${after.level}  ${after.message}`);
    console.log(`   BEFORE ${JSON.stringify(collider)}`);
    console.log(`   AFTER  ${JSON.stringify(cleaned)}`);

    if (after.level === "fail" && before.level !== "fail") {
      // Not expected — removing a collinear vertex cannot add shape. Refuse
      // rather than make a collider worse on a bulk pass.
      console.log("   !! SKIPPED — cleaning made the Planck verdict WORSE.");
      continue;
    }

    if (!APPLY) {
      console.log("   (dry run — not written)\n");
      continue;
    }

    const { error: writeError } = await supabase
      .from("physics_svgs")
      .update({
        physical_properties: { ...row.physical_properties, collider: cleaned },
        updated_by: BILL_USER_ID,
      })
      .eq("id", row.id);

    if (writeError) {
      console.log(`   !! WRITE FAILED: ${writeError.message}\n`);
      continue;
    }
    console.log("   ✓ written\n");
  }

  if (!APPLY) {
    console.log(
      `Dry run complete — ${candidates.length} row(s) would change. ` +
        "Re-run with --apply to write."
    );
  } else {
    console.log(
      `Done. Re-run without --apply to confirm the library reports clean.\n` +
        "Heads up: the rows written are now export-stale, so the next " +
        '"Download approved" (new_or_updated scope) will re-include them.'
    );
  }
}

main().catch((e) => {
  console.error("Unexpected error:", e);
  process.exit(1);
});
