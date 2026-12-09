import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import JSZip from "jszip";
import { STATUSES, buildSystemPrompt } from "./lib/constants.js";
import { useAuth } from "./hooks/useAuth.js";
import { useSvgs } from "./hooks/useSvgs.js";
import { useGeneration } from "./hooks/useGeneration.js";
import { useGenerationQueue } from "./hooks/useGenerationQueue.js";
import { generateCollider } from "./lib/colliderGenerator.js";
import { validateCollider, findCollinearVertices } from "./lib/colliderSchema.js";
import {
  applyTransformToSvg,
  normalizeForInsert,
  normalizeSvgOnly,
  parseViewBox,
} from "./lib/svgGeometry.js";
import LoginPage from "./components/LoginPage.jsx";
import ResetPasswordPage from "./components/ResetPasswordPage.jsx";
import Header from "./components/Header.jsx";
import TabStrip from "./components/TabStrip.jsx";
import Toast from "./components/Toast.jsx";
import FilterBar from "./components/FilterBar.jsx";
import SvgGrid from "./components/SvgGrid.jsx";
import DetailModal from "./components/DetailModal.jsx";
import SystemPrompt from "./components/SystemPrompt.jsx";
import GenerateNewModal from "./components/GenerateNewModal.jsx";
import BatchGenerateModal from "./components/BatchGenerateModal.jsx";
import ImportSvgModal from "./components/ImportSvgModal.jsx";
import DuplicateSvgModal from "./components/DuplicateSvgModal.jsx";
import DownloadApprovedModal from "./components/DownloadApprovedModal.jsx";
import QueuePanel from "./components/QueuePanel.jsx";
import TrashPanel from "./components/TrashPanel.jsx";
import ColliderLab from "./components/ColliderLab.jsx";
import DataTransformPage from "./components/data/DataTransformPage.jsx";

// Manifest v2 emits the stored collider type "convex" (this repo's accepted
// misnomer — the ring may be concave) as "polygon", the name gist's loader
// reads (joint rename agreed 2026-07-16). Boundary-only: DB rows, validation,
// and the LLM contract all still say "convex". Returns a copy, never mutates
// the in-state collider.
function toManifestCollider(collider) {
  if (!collider) return collider;
  if (collider.type === "convex") return { ...collider, type: "polygon" };
  if (collider.type === "compound") {
    return { ...collider, parts: (collider.parts || []).map(toManifestCollider) };
  }
  return collider;
}

// A single item's entry in the export manifest. Shared by the zip "Download
// approved" flow and the Collider Lab single-item download so the two can't
// drift — the manifest shape is a contract the gist pipeline reads. Uses
// effectivePhysicalProperties so children carry their parent's props.
//
// SG3 (manifest_version 3): `mirrorable` is STORED inside physical_properties,
// so colour variants inherit it like the collider, but EXPORTED as a top-level
// entry field beside view_box, the shape gist asked for. It is emitted on every
// entry as a boolean (absent or anything but `false` → true), so in a v3
// manifest a missing field can only mean an older manifest. It is stripped from
// the exported physical_properties; if nothing else is left there, that exports
// as null, exactly as an item with no physical properties did before.
function buildManifestEntry(item) {
  const vb = parseViewBox(item.svg);
  const stored = item.effectivePhysicalProperties;
  const { mirrorable, ...rest } = stored ?? {};
  const props = stored == null ? stored : Object.keys(rest).length ? rest : null;
  return {
    name: item.id,
    display_name: item.label,
    status: item.status,
    version: item.version,
    color_tag: item.colorTag,
    parent: item.parentId ?? null,
    // The collider's authoring coordinate space, so gist can skip its
    // per-sprite fetch-and-parse pass at sim mount. null → gist falls back
    // to inferring from the SVG, as it did for manifest_version 1.
    view_box: vb ? [vb.x, vb.y, vb.width, vb.height] : null,
    // false only for sprites that must never mirror (numerals, text). gist
    // treats it as a hard override that beats an authored `facing`.
    mirrorable: mirrorable !== false,
    physical_properties: props
      ? { ...props, collider: toManifestCollider(props.collider) }
      : props,
  };
}

// SG2 export diagnostic (2026-12-07). Reports any exported collider still
// carrying an exactly-collinear vertex — the defect that can make gist's
// quickDecomp return ZERO parts, leaving a body with no collider at all
// (Planck drops it through the floor; Rapier pins it in midair; neither warns).
//
// This is a BACKSTOP, not the fix. The fix is normalizeCollider at the two DB
// write paths in useSvgs, so nothing dirty can be stored in the first place,
// plus the one-time scripts/clean-collinear.js pass over the back-catalogue.
// If this ever fires, one of those two was bypassed — which is exactly what
// makes it worth keeping. Reports, never mutates: an export must ship the
// bytes the library actually holds, so a silent clean here would hide drift
// between what the Lab shows, what the DB stores, and what gist loads.
function findCollinearInExport(items) {
  const offenders = [];
  for (const item of items) {
    const collider = item.effectivePhysicalProperties?.collider;
    if (!collider) continue;
    const rings =
      collider.type === "convex"
        ? [collider.vertices]
        : collider.type === "compound"
          ? (collider.parts || [])
              .filter((p) => p?.type === "convex")
              .map((p) => p.vertices)
          : [];
    const hits = rings.reduce(
      (n, ring) => n + findCollinearVertices(ring ?? []).length,
      0
    );
    if (hits) offenders.push({ name: item.id, hits });
  }
  return offenders;
}

// Trigger a browser download of a blob under the given filename.
function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function App() {
  const auth = useAuth();

  // Auth gate. While Supabase is restoring the session we render nothing
  // (rather than flashing the login screen at users who are already in).
  if (auth.loading) {
    return <CenteredMessage>Loading...</CenteredMessage>;
  }
  // Arrived via a password-recovery email link: Supabase signed the user in
  // with a temporary session — make them set a new password before entering.
  if (auth.passwordRecovery && auth.user) {
    return <ResetPasswordPage onUpdatePassword={auth.updatePassword} />;
  }
  if (!auth.user) {
    return (
      <LoginPage
        onSignIn={auth.signIn}
        onSignUp={auth.signUp}
        onResetPassword={auth.resetPassword}
      />
    );
  }

  return <SignedInApp user={auth.user} onSignOut={auth.signOut} />;
}

function SignedInApp({ user, onSignOut }) {
  const svgs = useSvgs(user);

  // Flow A (Generate one) stays blocking because you need to name the
  // item. Everything else (Flows B, C, D) is fire-and-forget via the queue.
  const newGeneration = useGeneration();
  const queue = useGenerationQueue();

  // Active top-level tool. "svg" = SVG Manager, "data" = Data Transforms.
  // Both tools share auth and layout but their inner state stays scoped.
  const [activeTab, setActiveTab] = useState("svg");

  // UI state.
  const [modalItemId, setModalItemId] = useState(null);
  // When the user clicks "Edit in Collider Lab" from DetailModal, we switch
  // to the Collider Lab tab and preselect this id (the parent, for children).
  // Read by ColliderLab as its initial selection on mount.
  const [colliderLabFocusId, setColliderLabFocusId] = useState(null);
  const [filters, setFilters] = useState(new Set(STATUSES));
  const [search, setSearch] = useState("");
  const [feedbackText, setFeedbackText] = useState("");
  // Model tier for the revise flow. Lives here (not in DetailModal) so that
  // closeModal/openModalForId can reset it alongside feedbackText and the
  // reviseGeneration state — keeping Advanced from being sticky across items.
  const [reviseModelTier, setReviseModelTier] = useState("standard");
  // Pending manual SVG upload, awaiting Accept/Discard. Shape:
  //   { svg: string, warning: string|null } | null
  // Lives here so navigation/close cleanly clears it like the other
  // per-item state.
  const [pendingUpload, setPendingUpload] = useState(null);
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);
  const [showGenerateNew, setShowGenerateNew] = useState(false);
  const [showBatchGenerate, setShowBatchGenerate] = useState(false);
  const [showImportSvg, setShowImportSvg] = useState(false);
  // When non-null, the DuplicateSvgModal is open over DetailModal and this
  // is the source item we're copying from.
  const [duplicateSource, setDuplicateSource] = useState(null);
  const [showDownloadApproved, setShowDownloadApproved] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  // FilterBar "Downloaded" toggle — when on, further restricts the grid to
  // items that have been exported at least once. Composes with the status
  // filter set (AND, not OR).
  const [downloadedOnly, setDownloadedOnly] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2200);
  }, []);

  // Wire queue completion/error toasts
  useEffect(() => {
    queue.setOnComplete((job) => {
      showToast(`${job.label} ready — open Queue to review`);
    });
    queue.setOnError((job) => {
      showToast(`${job.label} failed`);
    });
  }, [queue, showToast]);

  const closeModal = useCallback(() => {
    setModalItemId(null);
    setFeedbackText("");
    setReviseModelTier("standard");
    setPendingUpload(null);
  }, []);

  const openModalForId = useCallback((id) => {
    setModalItemId(id);
    setFeedbackText("");
    setReviseModelTier("standard");
    setPendingUpload(null);
  }, []);

  // Jump from DetailModal to the Collider Lab, preselecting the item. For a
  // child (color variant) the collider lives on the parent and the Lab only
  // shows parents/standalones, so target the parent's id.
  const handleEditInColliderLab = useCallback(
    (item) => {
      setColliderLabFocusId(item.parentId ?? item.id);
      closeModal();
      setActiveTab("collider");
    },
    [closeModal]
  );

  // Filter + search applied to items, in render order. Memoised against
  // the items array reference so we don't re-filter on unrelated renders.
  const items = svgs.items;
  const getVisibleItems = useCallback(() => {
    if (!items) return [];
    const query = search.toLowerCase();
    return items.filter((item) => {
      if (!filters.has(item.status)) return false;
      if (query && !item.label.toLowerCase().includes(query)) return false;
      if (downloadedOnly && item.lastExportedAt == null) return false;
      return true;
    });
  }, [items, filters, search, downloadedOnly]);

  // Look up the current modal item by id on every render so edits flow
  // through automatically (no need for a separate "syncModalIfMatching"
  // helper as the artifact had).
  const modalItem = modalItemId && items ? items.find((i) => i.id === modalItemId) : null;

  const navigateModal = useCallback(
    (direction) => {
      if (!modalItem) return;
      const visible = getVisibleItems();
      const index = visible.findIndex((x) => x.id === modalItem.id);
      const next = visible[index + direction];
      if (next) {
        openModalForId(next.id);
      }
    },
    [modalItem, getVisibleItems, openModalForId]
  );

  // Keyboard shortcuts. Cmd/Ctrl+Z used to trigger undo; that's gone now.
  useEffect(() => {
    const handleKeydown = (e) => {
      if (e.key === "Escape") {
        if (showSystemPrompt) setShowSystemPrompt(false);
        else if (modalItem) closeModal();
      }
      if (modalItem && !showSystemPrompt && e.key === "ArrowLeft") navigateModal(-1);
      if (modalItem && !showSystemPrompt && e.key === "ArrowRight") navigateModal(1);
    };
    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [modalItem, showSystemPrompt, closeModal, navigateModal]);

  // Mutation handlers. Wrap useSvgs mutations with try/catch so we can
  // surface errors via the toast (the hook already rolls back local state).
  const wrapMutation = (fn) => async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
    }
  };

  const updateStatus = wrapMutation(svgs.updateStatus);
  const updateNotes = wrapMutation(svgs.updateNotes);
  const updateColor = wrapMutation(svgs.updateColor);

  // SG3: `mirrorable: false` marks a sprite that must never mirror (numerals or
  // text would read backwards). It lives inside physical_properties, so it is
  // written to the parent for a colour variant; children always inherit.
  const handleSetMirrorable = async (item, mirrorable) => {
    try {
      await svgs.updatePhysicalProperties(item.parentId ?? item.id, { mirrorable });
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
    }
  };

  const addFeedback = async (id) => {
    if (!feedbackText.trim()) return;
    try {
      await svgs.addFeedback(id, feedbackText);
      setFeedbackText("");
      showToast("Feedback saved");
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
    }
  };

  // ---------- Rename / trash handlers ----------

  // Rename flows through useSvgs.renameSvg with a callback that re-points the
  // open DetailModal at the new id in the same tick (the slug IS item.id).
  // Rethrows so DetailModal keeps its rename form open on failure.
  const handleRename = async (id, fields) => {
    try {
      await svgs.renameSvg(id, fields, (newId) => setModalItemId(newId));
      showToast("Renamed");
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
      throw e;
    }
  };

  // Move to trash. Cascades to color variants — confirm with the count.
  const handleTrash = async (item) => {
    const variantCount = item.variants?.length ?? 0;
    const extra =
      variantCount > 0
        ? ` This also trashes its ${variantCount} color variant${variantCount > 1 ? "s" : ""}.`
        : "";
    if (!window.confirm(`Move "${item.label}" to trash?${extra}`)) return;
    try {
      await svgs.trashSvg(item.id);
      closeModal();
      showToast(`Moved "${item.label}" to trash`);
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
    }
  };

  // Restore a trashed item (optionally under a new name when the original
  // slug is taken by an active item). Rethrows so the TrashPanel row can keep
  // its inline rename field open on a collision/error.
  const handleRestore = async (uuid, newName) => {
    try {
      await svgs.restoreSvg(uuid, newName);
      showToast("Restored");
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
      throw e;
    }
  };

  const handleDeletePermanently = async (uuid) => {
    try {
      await svgs.deleteSvgPermanently(uuid);
      showToast("Permanently deleted");
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
    }
  };

  // Filter solo behavior: clicking a status when all are shown solos that
  // status; clicking the soloed status restores all four. Otherwise toggles.
  const toggleFilter = (status) => {
    setFilters((prev) => {
      if (prev.size === STATUSES.length) return new Set([status]);
      if (prev.size === 1 && prev.has(status)) return new Set(STATUSES);
      const next = new Set(prev);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next.size === 0 ? new Set(STATUSES) : next;
    });
  };

  const handleAllDraftsToIdea = async () => {
    try {
      await svgs.promoteAllDraftsToIdea();
      showToast("All drafts \u2192 idea only");
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
    }
  };

  // ---------- Generation handlers ----------

  // Names already in the library, used by Flow A for collision detection.
  const existingNames = useMemo(
    () => new Set((items ?? []).map((i) => i.id)),
    [items]
  );

  // Flow A: open the "generate new" modal.
  const handleGenerateMore = () => {
    newGeneration.reset();
    setShowGenerateNew(true);
  };
  const handleCloseGenerateNew = () => {
    setShowGenerateNew(false);
    newGeneration.reset();
  };
  const handleNewGenerate = async ({ objectName, colorTag, modelTier }) => {
    await newGeneration.generate({ objectName, colorTag, modelTier });
  };
  const handleNewAccept = async ({ name, displayName, svgContent, collider }) => {
    // Happy-medium normalize: LLM picks the collider TYPE intent; code
    // rescales the SVG to a tight *×64 or 64×* viewBox and computes
    // collider geometry deterministically in that space. Falls back to
    // raw insert (no collider) if the SVG has no measurable content.
    const normalized = normalizeForInsert(svgContent, collider?.type);
    const finalSvg = normalized?.svg ?? svgContent;
    const finalCollider = normalized?.collider ?? null;
    try {
      await svgs.insertSvg({
        name,
        displayName,
        svgContent: finalSvg,
        physicalProperties: finalCollider ? { collider: finalCollider } : null,
      });
      showToast(`Added "${displayName}"`);
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
      throw e; // let GenerateNewModal stay open so the user can retry
    }
  };
  // If the user types a name that already exists, give them a one-click
  // jump to the detail modal so they can revise instead.
  const handleJumpToExisting = (name) => {
    handleCloseGenerateNew();
    openModalForId(name);
  };

  // Import: bring in an SVG from disk and insert as a new draft. Auto-runs
  // the programmatic collider generator so the new item lands with a
  // starter collider — Bill can refine it in the Collider Lab or replace it
  // later via Flow B.
  const handleOpenImportSvg = () => setShowImportSvg(true);
  const handleCloseImportSvg = () => setShowImportSvg(false);
  const handleImportAccept = async ({ name, displayName, svgContent, colorTag }) => {
    let physicalProperties = null;
    try {
      const { collider } = generateCollider(svgContent);
      const check = validateCollider(collider);
      if (check.valid) physicalProperties = { collider };
    } catch {
      // Generator failed (e.g. unparseable SVG). Insert without a collider;
      // the user can add one later in the Collider Lab.
    }
    try {
      await svgs.insertSvg({
        name,
        displayName,
        svgContent,
        colorTag,
        physicalProperties,
      });
      showToast(`Imported "${displayName}"`);
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
      throw e;
    }
  };
  const handleImportJumpToExisting = (name) => {
    setShowImportSvg(false);
    openModalForId(name);
  };

  // Duplicate: copy the current DetailModal item under a new name. Carries
  // svg, effective physical_properties (so children's inherited collider
  // becomes a concrete copy), and color tag. parent_id is intentionally
  // not copied — the duplicate is a new independent root, not a variant.
  const handleOpenDuplicate = (sourceItem) => setDuplicateSource(sourceItem);
  const handleCloseDuplicate = () => setDuplicateSource(null);
  const handleDuplicateAccept = async ({ newName }) => {
    if (!duplicateSource) return;
    try {
      const newId = await svgs.insertSvg({
        name: newName,
        displayName: newName.replace(/_/g, " "),
        svgContent: duplicateSource.svg,
        colorTag: duplicateSource.colorTag,
        physicalProperties: duplicateSource.effectivePhysicalProperties ?? null,
      });
      // Close the duplicate dialog and switch DetailModal to the new item
      // so Bill can immediately Send to Claude on the duplicate.
      setDuplicateSource(null);
      if (newId) openModalForId(newId);
      showToast(`Duplicated as "${newName}"`);
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
      throw e;
    }
  };

  // Batch generate: category mode (Header "Batch generate")
  // Fire-and-forget: adds a job to the queue, closes the modal.
  const handleOpenBatchGenerate = () => {
    setShowBatchGenerate(true);
  };
  const handleCloseBatchGenerate = () => {
    setShowBatchGenerate(false);
  };
  const handleBatchGenerate = ({ category, count, modelTier, referenceIds }) => {
    // Look up the full SVG markup for each selected reference so the
    // Modal function can include it in the prompt. We filter out any ids
    // that no longer exist (defensive — shouldn't happen in normal flow).
    const referenceSvgs = (referenceIds || [])
      .map((id) => {
        const match = items?.find((it) => it.id === id);
        return match ? { name: match.id, svg: match.svg } : null;
      })
      .filter(Boolean);

    queue.addJob({
      type: "batch_category",
      label: `${category} — batch ${count}${referenceSvgs.length ? ` · ${referenceSvgs.length} ref` : ""}`,
      request: {
        mode: "category",
        category,
        count,
        modelTier,
        referenceSvgs,
      },
    });
    showToast("Batch generate queued");
  };

  // Flow B: send the currently-open detail modal item to Claude for revision.
  // Fire-and-forget: adds a job to the queue. The user can close the
  // DetailModal and review the result in QueuePanel when it's ready.
  const handleSendToClaude = (item) => {
    const feedbackHistory = item.feedback.map((f) => f.text);
    if (feedbackText.trim()) feedbackHistory.push(feedbackText.trim());
    queue.addJob({
      type: "revise",
      label: `${item.label} — revise`,
      request: {
        objectName: item.id,
        colorTag: item.colorTag,
        svgId: item._uuid,
        feedbackHistory: feedbackHistory.length ? feedbackHistory : null,
        currentSvg: item.svg,
        modelTier: reviseModelTier,
        itemId: item.id,
      },
    });
    showToast("Revision queued");
  };

  // Manual SVG upload OR rescale accept. Goes through updateSvgContent
  // so versioning and draft→revised promotion work identically to
  // revisions. If pendingUpload carries:
  //   - a `collider`: also save it to parent (or self) via
  //     updatePhysicalProperties (always-inherit rule for variants).
  //   - `scale/tx/ty`: this is a rescale; propagate the same transform
  //     to all family members' SVGs so a parent + variants stay in
  //     lockstep visually.
  const handleAcceptUpload = async (id) => {
    if (!pendingUpload) return;
    const isRescale = typeof pendingUpload.scale === "number";

    try {
      // Resolve the family BEFORE the first await so we read the SVGs as
      // they were when the user clicked Rescale. Subsequent optimistic
      // updates would otherwise change member.svg under us.
      let familyMembers = [];
      if (isRescale && items) {
        const sourceItem = items.find((i) => i.id === id);
        const anchor = sourceItem?._parentUuid ?? sourceItem?._uuid;
        if (anchor) {
          familyMembers = items.filter(
            (it) =>
              (it._uuid === anchor || it._parentUuid === anchor) && it.id !== id
          );
        }
      }

      await svgs.updateSvgContent(id, pendingUpload.svg);

      let propagatedCount = 0;
      for (const member of familyMembers) {
        const memberNewSvg = applyTransformToSvg(
          member.svg,
          pendingUpload.scale,
          pendingUpload.tx,
          pendingUpload.ty,
          pendingUpload.viewBoxWidth,
          pendingUpload.viewBoxHeight
        );
        if (memberNewSvg) {
          await svgs.updateSvgContent(member.id, memberNewSvg);
          propagatedCount += 1;
        }
      }

      if (pendingUpload.collider) {
        const sourceItem = items?.find((i) => i.id === id);
        const colliderTarget = sourceItem?.parentId ?? id;
        await svgs.updatePhysicalProperties(colliderTarget, {
          collider: pendingUpload.collider,
        });
      }

      setPendingUpload(null);

      if (isRescale) {
        const total = 1 + propagatedCount;
        const colliderNote = pendingUpload.collider ? " + collider" : "";
        showToast(
          propagatedCount > 0
            ? `Rescaled ${total} family items${colliderNote}`
            : `Rescaled${colliderNote}`
        );
      } else {
        showToast(pendingUpload.collider ? "Saved (SVG + collider)" : "Saved");
      }
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
    }
  };
  const handleDiscardUpload = () => {
    setPendingUpload(null);
  };

  // Color variant generation: fire-and-forget to queue. Color variants
  // are inserted as NEW items named {color}_{objectName}, not as
  // replacements of the existing item.
  const handleGenerateColorVariants = (item, colorTags, tierForVariants) => {
    const feedbackHistory = item.feedback.map((f) => f.text);
    if (feedbackText.trim()) feedbackHistory.push(feedbackText.trim());
    queue.addJob({
      type: "batch_colors",
      label: `${item.label} — ${colorTags.length} colors`,
      request: {
        mode: "color_variants",
        objectName: item.id,
        svgId: item._uuid,
        currentSvg: item.svg,
        feedbackHistory: feedbackHistory.length ? feedbackHistory : null,
        colorTags,
        modelTier: tierForVariants,
      },
    });
    showToast("Color variants queued");
  };

  // ---------- Queue accept handlers (called from QueuePanel) ----------

  const handleQueueAcceptRevise = async (job) => {
    // Normalize: rescale the LLM-revised SVG to a tight viewBox and
    // recompute collider geometry from the LLM's type intent. Falls back
    // to the raw LLM output if normalize has no measurable content.
    const normalized = normalizeForInsert(job.result.svg, job.result.collider?.type);
    const finalSvg = normalized?.svg ?? job.result.svg;
    const finalCollider = normalized?.collider ?? job.result.collider ?? null;
    try {
      await svgs.updateSvgContent(job.request.itemId, finalSvg);
      if (finalCollider) {
        // Save collider to the parent (or self if no parent). This
        // ensures all color variants inherit the updated collider.
        const item = items?.find((i) => i.id === job.request.itemId);
        const colliderTarget = item?.parentId ?? job.request.itemId;
        await svgs.updatePhysicalProperties(colliderTarget, {
          collider: finalCollider,
        });
      }
      queue.discardJob(job.id);
      showToast("Revision saved");
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
    }
  };

  const handleQueueAcceptBatch = async (job, selectedItems) => {
    try {
      for (const item of selectedItems) {
        // Per-item normalize: rescale + collider from LLM type. Failures
        // (no measurable content) fall back to raw insert so a single bad
        // item doesn't sink the whole batch.
        const normalized = normalizeForInsert(item.svg, item.collider?.type);
        const finalSvg = normalized?.svg ?? item.svg;
        const finalCollider = normalized?.collider ?? null;
        await svgs.insertSvg({
          name: item.name,
          displayName: item.name.replace(/_/g, " "),
          svgContent: finalSvg,
          physicalProperties: finalCollider ? { collider: finalCollider } : null,
        });
      }
      queue.discardJob(job.id);
      showToast(`Added ${selectedItems.length} SVGs`);
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
    }
  };

  const handleQueueAcceptColors = async (job, selectedItems) => {
    try {
      // The source item is the parent. If the source itself is a child,
      // use its parent instead (one-level-only rule).
      const sourceItem = items?.find((i) => i._uuid === job.request.svgId);
      const parentUuid = sourceItem?._parentUuid || job.request.svgId;
      for (const item of selectedItems) {
        // Variants inherit the parent's collider, so we only rescale the
        // SVG here — no collider geometry computed. Falls back to raw
        // insert if normalize can't measure content.
        const normalized = normalizeSvgOnly(item.svg);
        const finalSvg = normalized?.svg ?? item.svg;
        await svgs.insertSvg({
          name: item.name,
          displayName: item.name.replace(/_/g, " "),
          svgContent: finalSvg,
          colorTag: item.color,
          parentUuid,
        });
      }
      queue.discardJob(job.id);
      showToast(`Added ${selectedItems.length} color variants`);
    } catch (e) {
      showToast(`Error: ${e.message ?? e}`);
    }
  };

  // "Download approved" — opens the scope/manifest dialog. The dialog
  // itself calls handleConfirmDownload with the selected items.
  const handleDownloadApproved = () => {
    if (!items) return;
    const approved = items.filter((item) => item.status === "approved");
    if (!approved.length) {
      showToast("No approved SVGs");
      return;
    }
    setShowDownloadApproved(true);
  };

  // Build the zip, trigger download, stamp the DB. Called from
  // DownloadApprovedModal once the user has picked scope + manifest option.
  const handleConfirmDownload = async ({ mode, includeManifest, items: selectedItems }) => {
    if (!selectedItems?.length) return;

    const zip = new JSZip();
    for (const item of selectedItems) {
      zip.file(`${item.id}.svg`, item.svg);
    }

    if (includeManifest) {
      const manifest = {
        // v2: entries carry view_box + the collider type rename convex→polygon.
        // v3 (SG3): every entry carries a top-level boolean `mirrorable`.
        manifest_version: 3,
        exported_at: new Date().toISOString(),
        // No exported_by: GIST serves this file publicly, and an email address
        // must not ride along (removed 2026-12-09). Who exported each item is
        // recorded in the DB (physics_svgs.last_exported_by) instead.
        export_mode: mode,
        items: selectedItems.map(buildManifestEntry),
      };
      zip.file("manifest.json", JSON.stringify(manifest, null, 2));
    }

    // Backstop diagnostic — see findCollinearInExport. Runs before the
    // download so the warning is in the console next to the zip that caused it.
    const collinear = findCollinearInExport(selectedItems);
    if (collinear.length) {
      console.warn(
        `[export] ${collinear.length} exported collider(s) still carry an ` +
          "exactly-collinear vertex, which can make gist's decomposition " +
          "return zero parts (body with NO collider) at some authored sizes. " +
          "Open each in the Collider Lab and re-save to clean it, or run " +
          "scripts/clean-collinear.js --apply:",
        collinear
      );
    }

    const blob = await zip.generateAsync({ type: "blob" });
    const dateStamp = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    const filename = `physics-sim-svgs-${dateStamp}.zip`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    // Stamp the DB. If this throws the user has still downloaded the zip,
    // so we surface the error but don't undo the download.
    try {
      await svgs.markExported(selectedItems.map((item) => item._uuid));
      showToast(`Downloaded ${selectedItems.length} SVGs`);
    } catch (e) {
      showToast(
        `Downloaded, but failed to stamp export: ${e.message ?? e}`
      );
    }
  };

  // Collider Lab single-item download: a zip with the SVG file + a one-item
  // manifest entry, for a quick gist sim test. Intentionally does NOT call
  // markExported — this is a dev-test grab, not a real export, so it must not
  // touch the stale-export tracking that the real "Download approved" flow owns.
  const handleColliderLabDownload = async (item) => {
    const zip = new JSZip();
    zip.file(`${item.id}.svg`, item.svg);
    zip.file(
      `${item.id}.manifest.json`,
      JSON.stringify(buildManifestEntry(item), null, 2)
    );
    const blob = await zip.generateAsync({ type: "blob" });
    downloadBlob(`${item.id}.zip`, blob);
    showToast(`Downloaded ${item.id}.zip (SVG + manifest entry)`);
  };

  const shellWrapperStyle = {
    padding: "1rem",
    fontFamily: "var(--font-sans)",
    maxWidth: 960,
    margin: "0 auto",
  };

  // The SVG Manager and Collider Lab both read the Supabase library; the Data
  // Transforms tool doesn't. Only block on `svgs.loading` when the user is on a
  // library-backed tab.
  const needsLibrary = activeTab === "svg" || activeTab === "collider";
  if (needsLibrary && svgs.loading && !items) {
    return (
      <div style={shellWrapperStyle}>
        <TabStrip
          activeTab={activeTab}
          onChange={setActiveTab}
          userEmail={user.email}
          onSignOut={onSignOut}
        />
        <CenteredMessage>Loading library...</CenteredMessage>
      </div>
    );
  }
  if (needsLibrary && svgs.error && !items) {
    return (
      <div style={shellWrapperStyle}>
        <TabStrip
          activeTab={activeTab}
          onChange={setActiveTab}
          userEmail={user.email}
          onSignOut={onSignOut}
        />
        <CenteredMessage>
          Failed to load: {svgs.error.message ?? String(svgs.error)}
        </CenteredMessage>
      </div>
    );
  }

  if (activeTab === "data") {
    return (
      <div style={shellWrapperStyle}>
        <Toast message={toast} />
        <TabStrip
          activeTab={activeTab}
          onChange={setActiveTab}
          userEmail={user.email}
          onSignOut={onSignOut}
        />
        <DataTransformPage />
      </div>
    );
  }

  if (activeTab === "collider") {
    return (
      <div style={shellWrapperStyle}>
        <Toast message={toast} />
        <TabStrip
          activeTab={activeTab}
          onChange={setActiveTab}
          userEmail={user.email}
          onSignOut={onSignOut}
        />
        <ColliderLab
          items={items ?? []}
          initialSelectedId={colliderLabFocusId}
          onSaveCollider={(id, collider) =>
            svgs.updatePhysicalProperties(id, { collider })
          }
          onSetStatus={svgs.updateStatus}
          onDownload={handleColliderLabDownload}
          showToast={showToast}
        />
      </div>
    );
  }

  // SVG tab — items are loaded.
  if (!items) {
    return (
      <div style={shellWrapperStyle}>
        <TabStrip
          activeTab={activeTab}
          onChange={setActiveTab}
          userEmail={user.email}
          onSignOut={onSignOut}
        />
        <CenteredMessage>No items.</CenteredMessage>
      </div>
    );
  }

  const visibleItems = getVisibleItems();
  const statusCounts = STATUSES.reduce((acc, status) => {
    acc[status] = items.filter((item) => item.status === status).length;
    return acc;
  }, {});
  const approvedItems = items.filter((item) => item.status === "approved");
  const downloadedCount = items.filter((item) => item.lastExportedAt != null).length;
  const systemPromptText = buildSystemPrompt(items);

  return (
    <div style={shellWrapperStyle}>
      <Toast message={toast} />

      <TabStrip
        activeTab={activeTab}
        onChange={setActiveTab}
        userEmail={user.email}
        onSignOut={onSignOut}
      />

      <Header
        itemCount={items.length}
        onGenerateMore={handleGenerateMore}
        onBatchGenerate={handleOpenBatchGenerate}
        onImportSvg={handleOpenImportSvg}
        onShowQueue={() => setShowQueue(true)}
        queueCounts={queue}
        onShowSystemPrompt={() => setShowSystemPrompt(true)}
        onDownloadApproved={handleDownloadApproved}
        trashCount={svgs.trashedItems.length}
        onShowTrash={() => setShowTrash(true)}
      />

      <input
        type="text"
        placeholder="Search objects..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ width: "100%", marginBottom: 10 }}
      />

      <FilterBar
        filters={filters}
        statusCounts={statusCounts}
        onToggleFilter={toggleFilter}
        onAllDraftsToIdea={handleAllDraftsToIdea}
        downloadedOnly={downloadedOnly}
        onToggleDownloadedOnly={() => setDownloadedOnly((v) => !v)}
        downloadedCount={downloadedCount}
      />

      <SvgGrid
        items={visibleItems}
        onItemClick={(item) => openModalForId(item.id)}
      />

      {modalItem && (
        <DetailModal
          key={modalItem.id}
          item={modalItem}
          feedbackText={feedbackText}
          onFeedbackTextChange={setFeedbackText}
          onClose={closeModal}
          onUpdateStatus={updateStatus}
          onUpdateColor={updateColor}
          onUpdateNotes={updateNotes}
          onAddFeedback={addFeedback}
          onPrevious={() => navigateModal(-1)}
          onNext={() => navigateModal(1)}
          onSendToClaude={handleSendToClaude}
          onGenerateColorVariants={handleGenerateColorVariants}
          itemQueueJobs={queue.getJobsForItem(modalItem.id)}
          modelTier={reviseModelTier}
          onModelTierChange={setReviseModelTier}
          pendingUpload={pendingUpload}
          onPendingUploadChange={setPendingUpload}
          onAcceptUpload={handleAcceptUpload}
          onDiscardUpload={handleDiscardUpload}
          onEditInColliderLab={handleEditInColliderLab}
          onSetMirrorable={handleSetMirrorable}
          onDuplicate={handleOpenDuplicate}
          onRename={handleRename}
          onTrash={handleTrash}
          existingNames={existingNames}
        />
      )}

      {showGenerateNew && (
        <GenerateNewModal
          existingNames={existingNames}
          generation={newGeneration}
          onGenerate={handleNewGenerate}
          onAccept={handleNewAccept}
          onClose={handleCloseGenerateNew}
          onJumpToExisting={handleJumpToExisting}
        />
      )}

      {showBatchGenerate && (
        <BatchGenerateModal
          items={items}
          onGenerate={handleBatchGenerate}
          onClose={handleCloseBatchGenerate}
        />
      )}

      {showImportSvg && (
        <ImportSvgModal
          existingNames={existingNames}
          onAccept={handleImportAccept}
          onClose={handleCloseImportSvg}
          onJumpToExisting={handleImportJumpToExisting}
        />
      )}

      {duplicateSource && (
        <DuplicateSvgModal
          sourceItem={duplicateSource}
          existingNames={existingNames}
          onAccept={handleDuplicateAccept}
          onClose={handleCloseDuplicate}
          onJumpToExisting={(name) => {
            setDuplicateSource(null);
            openModalForId(name);
          }}
        />
      )}

      {showQueue && (
        <QueuePanel
          jobs={queue.jobs}
          existingNames={existingNames}
          onAcceptRevise={handleQueueAcceptRevise}
          onAcceptBatch={handleQueueAcceptBatch}
          onAcceptColors={handleQueueAcceptColors}
          onDiscard={queue.discardJob}
          onRetry={queue.retryJob}
          onClose={() => setShowQueue(false)}
        />
      )}

      {showTrash && (
        <TrashPanel
          trashedItems={svgs.trashedItems}
          existingNames={existingNames}
          onRestore={handleRestore}
          onDeletePermanently={handleDeletePermanently}
          onClose={() => setShowTrash(false)}
        />
      )}

      {showDownloadApproved && (
        <DownloadApprovedModal
          approvedItems={approvedItems}
          onClose={() => setShowDownloadApproved(false)}
          onConfirm={handleConfirmDownload}
        />
      )}

      {showSystemPrompt && (
        <SystemPrompt
          promptText={systemPromptText}
          onClose={() => setShowSystemPrompt(false)}
        />
      )}
    </div>
  );
}

function CenteredMessage({ children }) {
  return (
    <div
      style={{
        padding: "2rem",
        textAlign: "center",
        color: "var(--color-text-secondary)",
      }}
    >
      {children}
    </div>
  );
}
