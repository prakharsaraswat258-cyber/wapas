"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RotateCw, SendHorizontal, ShieldCheck, X } from "lucide-react";
import { pushNewAlerts } from "@/app/alerts/actions";
import { ReportButton } from "@/components/safety/ReportButton";
import { createClient } from "@/lib/supabase/client";
import {
  COUNTER_FROM,
  MESSAGE_MAX,
  POLL_MS,
  canSend,
  cleanBody,
  hasUnreadFromOther,
  looksLikePhoneNumber,
  mergeMessages,
  messageFromBroadcast,
  seenMessageId,
  type ChatMessage,
} from "@/lib/chat/rules";
import { messageTime } from "@/lib/format/time";
import { RETURN_COLUMNS, handoverKey as keyOf } from "@/lib/returns/rules";

const COLUMNS = "id, sender_id, body, created_at, read_at";
const JOIN_TRIES = 3;
const JOIN_RETRY_MS = 3_000;

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Private mode: the tip just shows again next time.
  }
}

type SendState = "idle" | "sending" | "failed";

/**
 * B-1 messages and composer. New messages arrive over Realtime Broadcast on
 * the private topic chat:<claimId>; when that isn't connected, the chat
 * refreshes every 10 seconds while it's open.
 */
export function ChatRoom({
  claimId,
  myId,
  otherName,
  handoverKey,
  initialMessages,
  quickReplies,
}: {
  claimId: string;
  myId: string;
  otherName: string;
  /** The handover as the page was drawn. When the database has moved on, the page is redrawn. */
  handoverKey: string;
  initialMessages: ChatMessage[];
  quickReplies: string[];
}) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");
  const [sendState, setSendState] = useState<SendState>("idle");
  const [live, setLive] = useState(false);
  const [tipHidden, setTipHidden] = useState(true);
  const [phoneTip, setPhoneTip] = useState<"unseen" | "showing" | "seen">("unseen");
  // A6: messages I reported as abusive vanish for me at once (the database
  // stops returning them too; this covers ones already on screen).
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const listEnd = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const markingRead = useRef(false);
  // A ref, so a redraw with a new handover doesn't rejoin the Realtime channel.
  const shownHandover = useRef(handoverKey);
  useEffect(() => {
    shownHandover.current = handoverKey;
  }, [handoverKey]);

  const safetyKey = `wapas:chat-safety-dismissed:${claimId}`;
  const phoneKey = `wapas:chat-phone-tip:${claimId}`;

  useEffect(() => {
    // localStorage is only readable in the browser, after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTipHidden(readFlag(safetyKey));
    if (readFlag(phoneKey)) setPhoneTip("seen");
  }, [safetyKey, phoneKey]);

  const merge = useCallback((incoming: ChatMessage[]) => {
    if (incoming.length > 0) setMessages((current) => mergeMessages(current, incoming));
  }, []);

  /** Re-reads the chat. If it has closed (RLS returns nothing), the server page says so. */
  const refresh = useCallback(async () => {
    const { data: chat } = await supabase.rpc("get_chat", { p_claim_id: claimId });
    const row = chat?.[0];
    if (!row || row.claim_status !== "approved" || row.post_status === "hidden" || row.blocked) {
      router.refresh();
      return;
    }
    const [{ data }, { data: handover }] = await Promise.all([
      supabase.from("messages").select(COLUMNS).eq("claim_id", claimId).order("created_at", { ascending: false }).limit(200),
      supabase.from("returns").select(RETURN_COLUMNS).eq("claim_id", claimId).maybeSingle(),
    ]);
    if (data) merge(data);
    // The other side marked it returned, confirmed or said thanks: redraw the handover.
    if (keyOf(handover ?? null) !== shownHandover.current) router.refresh();
  }, [supabase, claimId, merge, router]);

  // Realtime: private channel, so the policy on realtime.messages decides who may listen.
  useEffect(() => {
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let retry: number | undefined;
    let tries = 0;
    const onChange = ({ payload }: { payload: unknown }) => {
      const message = messageFromBroadcast(payload);
      if (message) merge([message]);
      else void refresh();
    };
    const join = async () => {
      tries += 1;
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(`chat:${claimId}`, { config: { private: true } })
        .on("broadcast", { event: "INSERT" }, onChange)
        .on("broadcast", { event: "UPDATE" }, onChange)
        // A change to the handover (returns_broadcast): redraw the page around the chat.
        .on("broadcast", { event: "handover" }, () => router.refresh())
        .subscribe((status) => {
          if (cancelled) return;
          setLive(status === "SUBSCRIBED");
          // Catch up on anything sent while connecting.
          if (status === "SUBSCRIBED") void refresh();
          // A refused or timed-out join: try again a few times, then the 10 s refresh carries on.
          if ((status === "CHANNEL_ERROR" || status === "TIMED_OUT") && tries < JOIN_TRIES && retry === undefined) {
            const failed = channel;
            channel = null;
            if (failed) void supabase.removeChannel(failed);
            retry = window.setTimeout(() => {
              retry = undefined;
              void join();
            }, JOIN_RETRY_MS);
          }
        });
    };
    void join();
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [supabase, claimId, merge, refresh, router]);

  // Fallback: refresh every 10 s while realtime is down and the chat is on screen.
  useEffect(() => {
    if (live) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [live, refresh]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  // The other side's messages are "Seen" once they're on my screen.
  useEffect(() => {
    if (!hasUnreadFromOther(messages, myId) || markingRead.current) return;
    if (document.visibilityState !== "visible") return;
    markingRead.current = true;
    void (async () => {
      try {
        const { error } = await supabase.rpc("mark_chat_read", { p_claim_id: claimId });
        if (!error) {
          const now = new Date().toISOString();
          setMessages((current) => current.map((m) => (m.sender_id !== myId && !m.read_at ? { ...m, read_at: now } : m)));
        }
      } catch {
        // network glitch / aborted request; do not leave markingRead deadlocked
      } finally {
        markingRead.current = false;
      }
    })();
  }, [messages, myId, supabase, claimId]);

  // Newest at the bottom: keep it in view as messages arrive.
  useEffect(() => {
    listEnd.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  function onDraftChange(value: string) {
    setDraft(value);
    if (sendState === "failed") setSendState("idle");
    if (phoneTip === "unseen" && looksLikePhoneNumber(value)) {
      setPhoneTip("showing");
      writeFlag(phoneKey);
    }
  }

  async function send() {
    const body = cleanBody(draft);
    if (!canSend(body) || sendState === "sending") return;
    setSendState("sending");
    const { data, error } = await supabase
      .from("messages")
      .insert({ claim_id: claimId, body })
      .select(COLUMNS)
      .single();
    if (error || !data) {
      // The message stays in the box. A refused insert means the chat has closed.
      setSendState("failed");
      if (error?.code === "42501") void refresh();
      return;
    }
    merge([data]);
    setDraft("");
    setSendState("idle");
    // The database wrote the other person's alert; ask the server to push it now.
    void pushNewAlerts().catch(() => {});
    if (phoneTip === "showing") setPhoneTip("seen");
  }

  function fill(text: string) {
    onDraftChange(text);
    input.current?.focus();
  }

  const now = new Date();
  const shown = hiddenIds.size > 0 ? messages.filter((m) => !hiddenIds.has(m.id)) : messages;
  const seenId = seenMessageId(shown, myId);
  const length = cleanBody(draft).length;
  const tooLong = length > MESSAGE_MAX;
  const empty = shown.length === 0;

  return (
    <div className="flex flex-1 flex-col">
      {!tipHidden && (
        <aside aria-label="Safety tip" className="mt-3 flex items-start gap-2 rounded-card border border-line bg-white py-2 pr-1 pl-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
          <p className="flex-1 py-0.5 text-small text-ink">
            Meet in a public place on campus in daytime, or use a listed desk. You don&apos;t need to share your phone
            number.{" "}
            <Link href="/safety" className="font-bold text-teal underline underline-offset-4">
              Safety tips
            </Link>
          </p>
          <button
            type="button"
            onClick={() => {
              setTipHidden(true);
              writeFlag(safetyKey);
            }}
            className="flex size-11 shrink-0 items-center justify-center rounded-pill text-stone"
            aria-label="Hide safety tip"
          >
            <X className="size-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </aside>
      )}

      <section aria-label="Chat" aria-live="polite" className="flex flex-1 flex-col gap-2 py-4">
        {empty ? (
          <div className="mt-auto flex flex-col gap-3">
            <p className="text-ink">
              Say hi to {otherName} and agree a time and place. Tap one to start:
            </p>
            <ul aria-label="Quick replies" className="flex flex-col gap-2">
              {quickReplies.map((text) => (
                <li key={text}>
                  <button
                    type="button"
                    onClick={() => fill(text)}
                    className="flex min-h-13 w-full items-center rounded-card border-[1.5px] border-dashed border-teal bg-white px-4 text-left font-bold text-teal"
                  >
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol aria-label="Messages" className="mt-auto flex flex-col gap-2">
            {shown.map((m) => {
              const mine = m.sender_id === myId;
              const bubble = `max-w-[82%] rounded-card px-3 py-2 text-left break-words whitespace-pre-wrap ${
                mine ? "rounded-br-[4px] bg-teal text-white" : "rounded-bl-[4px] border border-line bg-white text-ink"
              }`;
              return (
                <li key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                  {mine ? (
                    <p className={bubble}>
                      <span className="sr-only">You: </span>
                      {m.body}
                    </p>
                  ) : (
                    // Tap the other person's message to report it (A1).
                    <button
                      type="button"
                      onClick={() => setSelectedId((id) => (id === m.id ? null : m.id))}
                      aria-expanded={selectedId === m.id}
                      className={bubble}
                    >
                      <span className="sr-only">{otherName}: </span>
                      {m.body}
                    </button>
                  )}
                  <span className="mt-0.5 px-1 text-[13px] text-stone">
                    {messageTime(m.created_at, now)}
                    {m.id === seenId ? ", Seen" : ""}
                  </span>
                  {!mine && selectedId === m.id && (
                    <ReportButton
                      target="message"
                      refId={m.id}
                      label="Report this message"
                      onSent={(reason) => {
                        if (reason === "abusive") setHiddenIds((ids) => new Set(ids).add(m.id));
                        setSelectedId(null);
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        )}
        <div ref={listEnd} />
      </section>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="sticky bottom-[calc(var(--spacing-bar)+env(safe-area-inset-bottom))] -mx-side border-t border-line bg-paper px-side pt-2 pb-3"
      >
        {!empty && (
          <ul aria-label="Quick replies" className="-mx-side mb-2 flex gap-2 overflow-x-auto px-side [scrollbar-width:none]">
            {quickReplies.map((text) => (
              <li key={text} className="shrink-0">
                <button
                  type="button"
                  onClick={() => fill(text)}
                  className="min-h-10 rounded-pill border-[1.5px] border-dashed border-teal bg-white px-3 text-small font-bold text-teal"
                >
                  {text}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <label htmlFor="chat-message" className="sr-only">
            Message {otherName}
          </label>
          <textarea
            id="chat-message"
            ref={input}
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends on a keyboard; Shift+Enter adds a line.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            placeholder={`Message ${otherName}`}
            aria-invalid={tooLong || undefined}
            aria-describedby="chat-hints"
            className="max-h-32 min-h-12 flex-1 resize-none rounded-card border-[1.5px] border-line bg-white px-3 py-2.5 text-ink outline-none [field-sizing:content] placeholder:text-stone focus:border-teal"
          />
          <button
            type="submit"
            disabled={!canSend(draft) || sendState === "sending"}
            className="flex min-h-12 shrink-0 items-center gap-1.5 rounded-pill bg-teal px-4 font-bold text-white disabled:bg-line disabled:text-stone"
          >
            <SendHorizontal className="size-5" strokeWidth={1.75} aria-hidden="true" />
            {sendState === "sending" ? "Sending" : "Send"}
          </button>
        </div>
        <div id="chat-hints" className="flex flex-col gap-1 pt-1 empty:hidden">
          {sendState === "failed" && (
            <button
              type="button"
              onClick={() => void send()}
              className="flex min-h-11 items-center gap-1.5 self-start text-small font-bold text-alert"
            >
              <RotateCw className="size-4" strokeWidth={1.75} aria-hidden="true" />
              Not sent. Tap to retry.
            </button>
          )}
          {phoneTip === "showing" && (
            <p className="text-small text-stone">You don&apos;t need to share your number here.</p>
          )}
          {length >= COUNTER_FROM && (
            <p className={`text-small ${tooLong ? "font-bold text-alert" : "text-stone"}`}>
              {length} / {MESSAGE_MAX}
              {tooLong ? ". Make it a little shorter to send." : ""}
            </p>
          )}
        </div>
      </form>
    </div>
  );
}
