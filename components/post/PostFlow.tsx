"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Timer } from "lucide-react";
import { finishPostTimer, publishFoundPost } from "@/app/found/new/actions";
import { countLostNear } from "@/app/lost/actions";
import { useSignInSheet } from "@/components/auth/useSignInSheet";
import { nearestDesk } from "@/lib/desks";
import type { Block, Desk, PostingCategory } from "@/lib/found/data";
import { clearDraft, loadDraft, saveDraft } from "@/lib/found/draft-store";
import { getRecentBlocks, hasPostedBefore, markPosted, rememberBlock } from "@/lib/found/local-prefs";
import { canPost, isIdCard, missingForPost, type Handover } from "@/lib/found/post-rules";
import { cleanItemName, guessCategorySlug } from "@/lib/found/item-name";
import { itemTitle, shareTitle, whatsappShareUrl } from "@/lib/found/present";
import { lookingHint, toldLine } from "@/lib/lost/present";
import type { ProcessedPhoto } from "@/lib/photo/process";
import {
  clockLabel,
  elapsedMs,
  pausedTimer,
  pauseTimer,
  resumeTimer,
  secondsToPost,
  startTimer,
  type PostTimer,
} from "@/lib/rules/post-timer";
import { createClient } from "@/lib/supabase/client";
import { CameraStep } from "./CameraStep";
import { DetailsStep, type DetailValues, type PublishPhase } from "./DetailsStep";
import { PostedScreen } from "./PostedScreen";

// Bucket names (lib/found/data.ts is server-only).
const PUBLIC_BUCKET = "found-photos";
const PRIVATE_BUCKET = "found-photos-private";

type Photo = ProcessedPhoto & { postId: string; thumbUrl: string };
type Values = DetailValues & { photo: Photo | null };
/** What the sign-in sheet carries across the Google redirect (the rest is in IndexedDB). */
type SheetDraft = { draftId: string; accumulatedMs: number };
type Posted = {
  shortId: string;
  firstName: string;
  seconds: number;
  signedInDuringPost: boolean;
  status: Handover;
  deskName: string | null;
  blockName: string;
  itemTitle: string;
  toldLine: string | null;
};
type Step = "starting" | "photo" | "details" | "posted";

const emptyDetails: DetailValues = {
  blockId: null,
  roomSpot: "",
  categoryId: null,
  categoryPicked: false,
  itemName: "",
  status: null,
  question: "",
  answer: "",
  idInitial: "",
};

/** A v4 UUID; crypto.randomUUID is missing on plain-http pages (a phone on the dev laptop's IP). */
function newUuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const clock = () => performance.now();

type UploadResult = "ok" | "offline" | "failed";

async function uploadPhoto(bucket: string, path: string, blob: Blob): Promise<UploadResult> {
  const { error } = await createClient()
    .storage.from(bucket)
    .upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (!error) return "ok";
  const e = error as { name?: string; code?: string; statusCode?: string; status?: number };
  // A retry after a lost response: the same processed photo is already there.
  if (e.code === "ResourceAlreadyExists" || e.statusCode === "409" || e.status === 409) return "ok";
  if (!navigator.onLine || e.name === "StorageUnknownError") return "offline";
  return "failed";
}

export function PostFlow({
  blocks,
  categories,
  desks,
  preBlockId,
  siteUrl,
}: {
  blocks: Block[];
  categories: PostingCategory[];
  desks: Desk[];
  preBlockId: string | null;
  siteUrl: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("starting");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [details, setDetails] = useState<DetailValues>({ ...emptyDetails, blockId: preBlockId });
  const [phase, setPhase] = useState<PublishPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [posted, setPosted] = useState<Posted | null>(null);
  const [firstTime, setFirstTime] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [clockMs, setClockMs] = useState(0);
  /** Rule L4: people looking for this kind of thing near the chosen block (a count only). */
  const [looking, setLooking] = useState<{ key: string; count: number } | null>(null);

  const timer = useRef<PostTimer | null>(null);
  const stopped = useRef(false);
  const inFlight = useRef(false);
  /** Which bucket each post id's photos went to, so a category change never leaves a copy behind. */
  const uploadedTo = useRef(new Map<string, string>());
  const sheetSeen = useRef(false);
  const draftId = useRef("");
  const restoring = useRef<Promise<Values | null> | null>(null);
  const latest = useRef<Values>({ ...details, photo });
  useEffect(() => {
    latest.current = { ...details, photo };
  }, [details, photo]);

  const elapsed = () => (timer.current ? elapsedMs(timer.current, clock()) : 0);
  const pause = () => {
    if (timer.current) timer.current = pauseTimer(timer.current, clock());
  };
  const resume = () => {
    if (timer.current && !stopped.current) timer.current = resumeTimer(timer.current, clock());
  };

  // ---------------------------------------------------------------------------
  // Sign-in: only when Post is tapped (rule S1). The sheet pauses the timer.
  // ---------------------------------------------------------------------------
  const { requireAccount, sheet } = useSignInSheet<SheetDraft>({
    id: "post-found",
    onRestore: (draft) => {
      restoring.current = restore(draft);
    },
    onResume: (draft) => void resumeAndPublish(draft),
  });

  /** Back from Google: the page reloaded, so the draft comes back from IndexedDB, paused. */
  async function restore(draft: SheetDraft): Promise<Values | null> {
    sheetSeen.current = true;
    draftId.current = draft.draftId;
    const stored = await loadDraft(draft.draftId);
    timer.current = pausedTimer(Math.max(stored?.accumulatedMs ?? 0, draft.accumulatedMs));
    if (!stored) {
      setError("We couldn't keep your photo. Take it again.");
      setStep("photo");
      return null;
    }
    const restoredPhoto: Photo = {
      postId: stored.postId,
      full: stored.full,
      thumb: stored.thumb,
      thumbUrl: URL.createObjectURL(stored.thumb),
    };
    const values: Values = {
      blockId: stored.blockId,
      roomSpot: stored.roomSpot,
      categoryId: stored.categoryId,
      categoryPicked: stored.categoryPicked ?? false,
      itemName: stored.itemName ?? "",
      status: stored.status,
      question: stored.question,
      answer: stored.answer,
      idInitial: stored.idInitial,
      photo: restoredPhoto,
    };
    setPhoto(restoredPhoto);
    setDetails(values);
    setStep("details");
    return values;
  }

  async function resumeAndPublish(_draft: SheetDraft) {
    let values = latest.current;
    if (restoring.current) {
      const restored = await restoring.current;
      restoring.current = null;
      if (!restored) return;
      values = restored;
    }
    resume();
    await publish(values);
  }

  const sheetOpen = Boolean(sheet);
  const sheetWasOpen = useRef(false);
  useEffect(() => {
    if (sheetOpen) {
      pause();
      sheetSeen.current = true;
      // The draft goes to IndexedDB now, in case the person picks Google (the page reloads).
      const v = latest.current;
      if (v.photo) {
        void saveDraft({
          draftId: draftId.current,
          postId: v.photo.postId,
          full: v.photo.full,
          thumb: v.photo.thumb,
          blockId: v.blockId,
          roomSpot: v.roomSpot,
          categoryId: v.categoryId,
          categoryPicked: v.categoryPicked,
          itemName: v.itemName,
          status: v.status,
          question: v.question,
          answer: v.answer,
          idInitial: v.idInitial,
          accumulatedMs: elapsed(),
        });
      }
    } else {
      resume();
      // The sheet just closed: the in-memory draft carries on, and nothing (the hidden
      // answer included) stays on the phone. Not on first mount, when a draft may be restoring.
      if (sheetWasOpen.current) void clearDraft();
    }
    sheetWasOpen.current = sheetOpen;
  }, [sheetOpen]);

  // First render after mount: unless a draft is coming back from Google, open the camera.
  useEffect(() => {
    draftId.current ||= newUuid();
    // Reading localStorage needs the browser, so these are set after mount.
    /* eslint-disable react-hooks/set-state-in-effect */
    setFirstTime(!hasPostedBefore());
    setRecent(getRecentBlocks());
    if (!restoring.current) setStep("photo");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // The live clock on screen reads the same timer that is stored.
  useEffect(() => {
    if (step === "posted") return;
    const id = window.setInterval(() => setClockMs(timer.current ? elapsedMs(timer.current, clock()) : 0), 250);
    return () => window.clearInterval(id);
  }, [step]);

  // Free the thumbnail's blob URL when it's replaced or the page closes.
  useEffect(() => {
    const url = photo?.thumbUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo]);

  // ---------------------------------------------------------------------------
  // Derived from the choices
  // ---------------------------------------------------------------------------
  const block = blocks.find((b) => b.id === details.blockId) ?? null;
  const category = categories.find((c) => c.id === details.categoryId) ?? null;
  const idCardCategory = categories.find((c) => isIdCard(c.slug)) ?? null;
  const handoverDesk = block ? nearestDesk(block, blocks, desks) : null;
  const securityDesk = block ? nearestDesk(block, blocks, desks, "security") : null;
  const recentSlugs = useMemo(() => {
    const pre = blocks.find((b) => b.id === preBlockId)?.slug;
    return pre ? [pre, ...recent.filter((s) => s !== pre)] : recent;
  }, [blocks, preBlockId, recent]);

  const fieldsFor = useCallback(
    (v: Values) => {
      const b = blocks.find((x) => x.id === v.blockId) ?? null;
      const desk = b ? nearestDesk(b, blocks, desks) : null;
      // "Left at a desk" only counts while the chosen block still has a desk to name.
      const status = v.status === "at_desk" && !desk ? null : v.status;
      return {
        hasPhoto: Boolean(v.photo),
        blockId: v.blockId,
        categorySlug: categories.find((c) => c.id === v.categoryId)?.slug ?? null,
        status,
        deskId: status === "at_desk" ? (desk?.id ?? null) : null,
        question: v.question,
        answer: v.answer,
        idInitial: v.idInitial,
        roomSpot: v.roomSpot,
        blockSlug: b?.slug ?? null,
        itemName: v.itemName,
      };
    },
    [blocks, categories, desks],
  );
  const missing = missingForPost(fieldsFor({ ...details, photo }));

  // The live hint: once a category and block are picked, ask how many people are looking.
  const lookingKey = details.categoryId && details.blockId ? `${details.categoryId}:${details.blockId}` : null;
  useEffect(() => {
    if (!details.categoryId || !details.blockId) return;
    const key = `${details.categoryId}:${details.blockId}`;
    let live = true;
    countLostNear(details.categoryId, details.blockId)
      .then((count) => {
        if (live) setLooking({ key, count });
      })
      .catch(() => {
        // Offline: no hint. It's a nice-to-have, never in the way of posting.
      });
    return () => {
      live = false;
    };
  }, [details.categoryId, details.blockId]);
  const hint =
    looking && looking.key === lookingKey && category && block ? lookingHint(looking.count, category, block.name) : null;

  // ---------------------------------------------------------------------------
  // Actions
  // ---------------------------------------------------------------------------
  function onReady() {
    if (timer.current) resume();
    else timer.current = startTimer(clock());
  }

  function onPhoto(processed: ProcessedPhoto) {
    // A new photo gets a new post id, so a retry never mixes it up with an earlier upload.
    setPhoto({ ...processed, postId: newUuid(), thumbUrl: URL.createObjectURL(processed.thumb) });
    setError(null);
    setStep("details");
  }

  function onToggleIdCard() {
    if (!idCardCategory) return;
    setDetails((d) => {
      if (d.categoryId !== idCardCategory.id) return { ...d, categoryId: idCardCategory.id, categoryPicked: true };
      // Off again: back to what the typed words say, if anything.
      const slug = d.itemName.trim() ? (guessCategorySlug(d.itemName) ?? "other") : null;
      return { ...d, categoryId: categories.find((c) => c.slug === slug)?.id ?? null, categoryPicked: false };
    });
  }

  function onChange(patch: Partial<DetailValues>) {
    setDetails((d) => ({ ...d, ...patch }));
    if (phase === "error") setPhase("idle");
  }

  function onPost() {
    if (inFlight.current || !canPost(fieldsFor(latest.current))) return;
    // Offline, the account check can't run either: keep the draft and say so.
    if (!navigator.onLine) {
      setPhase("offline");
      return;
    }
    void requireAccount({ reason: "to post this", draft: { draftId: draftId.current, accumulatedMs: elapsed() } });
  }

  async function publish(v: Values) {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      await publishOnce(v);
    } finally {
      inFlight.current = false;
    }
  }

  async function publishOnce(v: Values) {
    const fields = fieldsFor(v);
    if (!v.photo || !canPost(fields)) {
      setPhase("idle");
      setStep(v.photo ? "details" : "photo");
      return;
    }
    setPhase("publishing");
    setError(null);

    const supabase = createClient();
    let userId: string | undefined;
    try {
      userId = (await supabase.auth.getClaims()).data?.claims?.sub;
    } catch {
      // Treated as offline below.
    }
    if (!userId) {
      // Signed out since the check (or offline): ask again, keeping everything.
      setPhase(navigator.onLine ? "idle" : "offline");
      if (navigator.onLine) queueMicrotask(onPost);
      return;
    }

    const photoNow = v.photo;
    const bucket = isIdCard(fields.categorySlug) ? PRIVATE_BUCKET : PUBLIC_BUCKET;
    const paths = [`${userId}/${photoNow.postId}.jpg`, `${userId}/${photoNow.postId}-thumb.jpg`];
    try {
      // Uploaded on an earlier try to the other bucket (the category changed, e.g. to ID card):
      // remove that copy first, so an ID-card photo never stays in the public bucket.
      const earlier = uploadedTo.current.get(photoNow.postId);
      if (earlier && earlier !== bucket) {
        const { error: removeError } = await createClient().storage.from(earlier).remove(paths);
        if (removeError) {
          setPhase("offline");
          return;
        }
        uploadedTo.current.delete(photoNow.postId);
      }
      const uploads = await Promise.all([
        uploadPhoto(bucket, paths[0], photoNow.full),
        uploadPhoto(bucket, paths[1], photoNow.thumb),
      ]);
      if (uploads.includes("ok")) uploadedTo.current.set(photoNow.postId, bucket);
      if (uploads.includes("offline")) {
        setPhase("offline");
        return;
      }
      if (uploads.includes("failed")) {
        setPhase("error");
        setError("The photo didn't upload. Try again.");
        return;
      }

      const sentSeconds = secondsToPost(elapsed());
      const result = await publishFoundPost({
        postId: photoNow.postId,
        categoryId: v.categoryId!,
        blockId: v.blockId!,
        roomSpot: v.roomSpot,
        itemName: isIdCard(fields.categorySlug) ? "" : cleanItemName(v.itemName),
        status: fields.status!,
        deskId: fields.deskId,
        question: fields.status === "with_finder" ? v.question : "",
        answer: fields.status === "with_finder" ? v.answer : "",
        idInitial: v.idInitial,
        secondsToPost: sentSeconds,
      });
      if (!result.ok) {
        if (result.reason === "banned") {
          router.push("/banned");
          return;
        }
        if (result.reason === "signed_out") {
          setPhase("idle");
          queueMicrotask(onPost);
          return;
        }
        setPhase("error");
        setError(result.error);
        return;
      }

      // The server confirmed: the timer stops here.
      pause();
      stopped.current = true;
      const seconds = secondsToPost(elapsed());
      // Store the final time too (never leave a lower number than the screen shows).
      for (let attempt = 0; seconds > sentSeconds && attempt < 3; attempt++) {
        try {
          if (await finishPostTimer(photoNow.postId, seconds)) break;
        } catch {
          // Network blip: try again shortly.
        }
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
      }

      const b = blocks.find((x) => x.id === v.blockId)!;
      const desk = fields.status === "at_desk" ? (desks.find((d) => d.id === fields.deskId) ?? null) : null;
      setPosted({
        shortId: result.shortId,
        firstName: result.firstName,
        seconds,
        signedInDuringPost: sheetSeen.current,
        status: fields.status!,
        deskName: desk?.name ?? null,
        blockName: b.name,
        itemTitle: itemTitle(
          { item_name: cleanItemName(v.itemName) || null },
          categories.find((c) => c.id === v.categoryId) ?? { slug: "other", name: "Item" },
        ),
        toldLine: toldLine(result.toldPeople, { slug: fields.categorySlug ?? "other" }),
      });
      setStep("posted");
      setPhase("idle");
      markPosted();
      rememberBlock(b.slug);
      void clearDraft();
    } catch {
      // The server action or an upload couldn't reach the network. The draft stays here.
      setPhase("offline");
    }
  }

  // ---------------------------------------------------------------------------
  // Screens
  // ---------------------------------------------------------------------------
  if (step === "posted" && posted) {
    return (
      <PostedScreen
        seconds={posted.seconds}
        firstName={posted.firstName}
        signedInDuringPost={posted.signedInDuringPost}
        status={posted.status}
        deskName={posted.deskName}
        blockName={posted.blockName}
        shareUrl={whatsappShareUrl(
          shareTitle(posted.itemTitle, { name: posted.blockName }),
          `${siteUrl}/item/${posted.shortId}`,
        )}
        itemPath={`/item/${posted.shortId}`}
        toldLine={posted.toldLine}
      />
    );
  }

  return (
    <section className="px-side pt-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-h1 font-bold text-ink">I found something</h1>
          {firstTime && <p className="mt-1 text-stone">Takes about a minute.</p>}
        </div>
        <span
          role="timer"
          aria-label={`Time so far ${clockLabel(clockMs)}`}
          className="mt-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-pill border border-line bg-white px-3 font-display font-bold tabular-nums text-ink"
        >
          <Timer className="size-4 text-teal" strokeWidth={1.75} aria-hidden="true" />
          {clockLabel(clockMs)}
        </span>
      </div>

      {error && step === "photo" && (
        <p role="alert" className="mt-3 text-small text-alert">
          {error}
        </p>
      )}

      {step === "starting" && <div className="mt-3 aspect-[4/5] rounded-card bg-ink" aria-hidden="true" />}
      {step === "photo" && (
        <CameraStep
          idCard={isIdCard(category?.slug ?? null)}
          canGoBack={Boolean(photo)}
          onReady={onReady}
          onPhoto={onPhoto}
          onToggleIdCard={onToggleIdCard}
          onBack={() => setStep("details")}
        />
      )}
      {step === "details" && (
        <DetailsStep
          values={details}
          onChange={onChange}
          blocks={blocks}
          recentSlugs={recentSlugs}
          categories={categories}
          handoverDesk={handoverDesk}
          securityDesk={securityDesk}
          thumbUrl={photo?.thumbUrl ?? null}
          missing={missing}
          lookingHint={hint}
          phase={phase}
          error={error}
          onRetake={() => setStep("photo")}
          onPost={onPost}
        />
      )}
      {sheet}
    </section>
  );
}
