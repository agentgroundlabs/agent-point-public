"use client";

import { track, requestHeaders } from "@/lib/telemetry-client";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ensureCharacterAuth } from "@/lib/character/browser-auth";
import {AdvancedProducts,type BundleView} from "./advanced-products";
import { OpenTrialSettings } from "./open-trial-settings";
import { TRIAL_NOTICE } from "@/lib/commerce/catalog";
import { IntentSurvey } from "./intent-survey";
import { SwipeConversation } from "./swipe-conversation";
import { isExplicitSceneImageRequest } from "@/lib/character/image-intent";
import { replyHints } from "@/lib/character/reply-suggestions";

type FeedItem = {
  characterVersionId?: string;
  photoProduct?: "scene_illustration" | "scene_photo";
  photoPrice?: number;
  photoAvailable?: boolean;
  priceVersion?: string;
  worldId: string;
  familyKey: string;
  worldVersionId: string;
  title: string;
  hook: string;
  firstLine: string;
  firstScene: string;
  premise?: string;
  playerRole?: string;
  firstChoices: string[];
  characterName: string;
  variantId: string | null;
  cardAssetId: string | null;
  cardImageUrl?: string | null;
  introAssetId?: string | null;
  trendingCount?: number;
  trendingViews?: number;
  trendingScore?: number;
  presetImages?: string[];
  recommendationReason?: string;
  tags?: Record<string, string>;
};

type ReplyMode = "everyday" | "comfort" | "flirt" | "tease" | "story_reveal";
type ChatMessage = { id?: string; role: "assistant" | "user"; content: string; replyMode?: ReplyMode; replySuggestions?: string[]; requestId?: string; turnId?: string };
type SceneImage = { sceneMessageId: string; assetUrl: string; createdAt?: string };
type RelationshipState = { trust?: number; tension?: number; openThreads?: string[] };
type RecentConversation = {
  id: string;
  worldVersionId: string;
  summary: string;
  lastMessageAt: string;
  relationship?: RelationshipState;
  sceneIndex?: number;
  cardAssetId: string | null;
  worldVersion: { title: string };
  characterVersion: { name: string };
};

export function CharacterExperience({
  endpoint,
  initialFeed,
  initialGuide,
  initialWorld,
}: {
  endpoint: { id: string; publicId: string; displayName: string; site: { name: string } };
  initialFeed: FeedItem[];
  initialGuide?: string;
  initialWorld?: string;
}) {
  const router = useRouter();
  const [feed, setFeed] = useState(initialFeed);
  const [pinnedWorld, setPinnedWorld] = useState<FeedItem>();
  const [selected, setSelected] = useState(() => {
    const match = initialWorld ? initialFeed.findIndex(item=>item.worldVersionId===initialWorld) : initialGuide ? initialFeed.findIndex((item) => item.tags?.guide === initialGuide) : -1;
    return match >= 0 ? match : 0;
  });
  const [authReady, setAuthReady] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountNotice, setAccountNotice] = useState<string>();
  const [memoryText, setMemoryText] = useState("");
  const [memories, setMemories] = useState<{ id: string; content: string }[]>([]);
  const [supportTickets, setSupportTickets] = useState<{ ticketCode: string; status: string; messages: { actorType: string; content: string }[] }[]>([]);
  const [supportCategory, setSupportCategory] = useState("photo");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportResult, setSupportResult] = useState<{ ticketCode: string; status: string; answer?: string }>();
  const [conversationId, setConversationId] = useState<string>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [replySuggestions, setReplySuggestions] = useState<string[]>(replyHints([], initialFeed[selected]?.firstChoices));
  const [selectedBundle,setSelectedBundle]=useState<BundleView>();
  const [chatMode, setChatMode] = useState<"basic" | "immersive">("basic");
  const [photoOffer, setPhotoOffer] = useState<{assistantMessage: ChatMessage; conversationId: string}>();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [failedSend, setFailedSend] = useState<{ content: string; requestId: string; mode: "basic" | "immersive"; bundleId?:string }>();
  const [notice, setNotice] = useState<string>();
  const [recent, setRecent] = useState<RecentConversation[]>([]);
  const [preferences, setPreferences] = useState<Record<string, string>>({});
  const [imageRemaining, setImageRemaining] = useState<number>();
  const [sceneImages, setSceneImages] = useState<SceneImage[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<{ id: string; sceneMessageId: string }[]>([]);
  const [imageSubmitting, setImageSubmitting] = useState(false);
  const [imageStep, setImageStep] = useState(0);
  const [expandedImage, setExpandedImage] = useState<string>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const photoSubmittingRef = useRef(false);
  const [inputFocused, setInputFocused] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [relationship, setRelationship] = useState<RelationshipState>({});
  const [sceneIndex, setSceneIndex] = useState(0);
  const [introRead, setIntroRead] = useState(false);
  const [showDiscovery, setShowDiscovery] = useState(false);
  const [replyDirections, setReplyDirections] = useState<Record<string, string>>({});
  const [revealedDeleteId, setRevealedDeleteId] = useState<string>();

  const discoveryRailRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const creationRequestRef = useRef<string | undefined>(undefined);
  const conversationIdRef = useRef<string | undefined>(undefined);
  const introEventPendingRef = useRef(false);
  const supportRequestIdRef = useRef<string | undefined>(undefined);
  const world = pinnedWorld ?? feed[selected];
  const visibleReplySuggestions = messages.length ? replySuggestions : replyHints([], world.firstChoices);
  const imageBusy = imageSubmitting || pendingPhotos.length > 0;
  const hasStarted = Boolean(conversationId) || messages.length > 1;
  const showChat = (hasStarted || introRead) && !showDiscovery;
  useEffect(() => {
    try { const raw = sessionStorage.getItem("point_insight_context"); if (!raw) return;
      sessionStorage.removeItem("point_insight_context"); const value = JSON.parse(raw);
      if (typeof value.text === "string" && Date.now() - value.at < 600000) queueMicrotask(() => setDraft(value.text.slice(0,500)));
    } catch { /* Storage can be disabled; ordinary chat remains available. */ }
  }, []);
  useEffect(() => {
    if (!showChat) return;
    const previousOverflow = document.body.style.overflow; document.body.style.overflow = "hidden";
    const viewport = window.visualViewport;
    const resize = () => {
      const panel = document.querySelector<HTMLElement>(".character-chat-room");
      if (panel) { panel.style.height = `${viewport?.height ?? window.innerHeight}px`; panel.style.top = `${viewport?.offsetTop ?? 0}px`; }
      if (document.activeElement === inputRef.current) chatEndRef.current?.scrollIntoView({ block: "nearest" });
    };
    resize(); viewport?.addEventListener("resize",resize); viewport?.addEventListener("scroll",resize);
    return () => { document.body.style.overflow = previousOverflow; viewport?.removeEventListener("resize",resize); viewport?.removeEventListener("scroll",resize); };
  }, [showChat]);
  const characterSubject = useMemo(() => {
    const last = world.characterName.at(-1);
    const code = last?.charCodeAt(0) ?? 0;
    const hasFinalConsonant = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
    return `${world.characterName}${hasFinalConsonant ? "이" : "가"}`;
  }, [world.characterName]);
  const userTurnCount = messages.filter((message) => message.role === "user" && !message.id?.startsWith("pending:")).length;
  const cardImage = world.cardImageUrl ?? (world.cardAssetId ? `/api/character/assets/${world.cardAssetId}` : undefined);
  const introImage = world.introAssetId ? `/api/character/assets/${world.introAssetId}` : cardImage;
  const lastPhotoMessage = [...messages].reverse().find(message => message.role === "assistant" && message.id && !message.id.startsWith("stream:"));
  const receivedSceneImage = sceneImages.find(image => image.sceneMessageId === lastPhotoMessage?.id)?.assetUrl;
  const currentPreset = world.presetImages?.[Math.min(sceneIndex, (world.presetImages?.length ?? 1) - 1)];
  const trending = useMemo(() => [...feed].sort((a, b) => (b.trendingCount ?? 0) - (a.trendingCount ?? 0) || (b.trendingViews ?? 0) - (a.trendingViews ?? 0) || a.worldVersionId.localeCompare(b.worldVersionId)), [feed]);

  function logPilotEvent(eventName: string, metadata: Record<string, string | number> = {}, target = world) {
    void fetch("/api/character/events", {
      method: "POST",
      headers: requestHeaders(),
      body: JSON.stringify({
        eventId: crypto.randomUUID(),
        occurredAt: new Date().toISOString(),
        eventName,
        worldId: target.worldId,
        worldVersionId: target.worldVersionId,
        variantId: target.variantId ?? undefined,
        metadata,
      }),
    }).catch(() => undefined);
  }

  async function loadMemories() {
    if (!conversationId) return;
    const response = await fetch(`/api/character/memory?conversationId=${conversationId}`);
    if (response.ok) setMemories((await response.json()).facts);
  }
  async function saveMemory() {
    if (!conversationId || !memoryText.trim()) return;
    const response = await fetch("/api/character/memory", { method: "POST", headers: requestHeaders(), body: JSON.stringify({ conversationId, content: memoryText }) });
    if (response.ok) { setMemoryText(""); await loadMemories(); }
  }
  async function loadSupport() {
    const response = await fetch("/api/character/support?read=1", { cache: "no-store", signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (response?.ok) setSupportTickets((await response.json()).tickets);
    void track("support_viewed", "support");
  }

  async function submitSupport() {
    if (supportBusy || supportMessage.trim().length < 5) return;
    setSupportBusy(true);
    try {
      supportRequestIdRef.current ??= crypto.randomUUID();
      const response = await fetch("/api/character/support", {
        method: "POST", headers: requestHeaders(), signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ category: supportCategory, message: supportMessage.trim(), clientRequestId: supportRequestIdRef.current }),
      });
      if (!response.ok) throw new Error("support_failed");
      const ticket = await response.json() as { ticketCode: string; status: string; messages: { actorType: string; content: string }[] };
      setSupportResult({ ticketCode: ticket.ticketCode, status: ticket.status, answer: ticket.messages.find((item) => item.actorType !== "user")?.content });
      supportRequestIdRef.current = undefined;
      setSupportMessage("");
      await loadSupport();
    } catch { setSupportResult({ ticketCode: "", status: "error" }); }
    finally { setSupportBusy(false); }
  }

  async function deleteAccount() {
    if (accountBusy || !window.confirm("이 계정의 대화, 개인 사진, 문의, 복구 수단을 삭제할까요? 되돌릴 수 없습니다.")) return;
    setAccountBusy(true);
    const response = await fetch("/api/character/account", { method: "DELETE" }).catch(() => null);
    if (response?.status === 204) {
      router.push(`/e/${endpoint.publicId}`);
      return;
    }
    setAccountNotice(response?.status === 409 ? "진행 중인 답장이나 사진이 끝난 뒤 다시 시도해 주세요." : "계정을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.");
    setAccountBusy(false);
  }

  useEffect(() => {
    let active = true;
    ensureCharacterAuth(endpoint.publicId)
      .then(async () => {
        if (!active) return;
        setAuthReady(true);
        const response = await fetch("/api/character/feed");
        if (response.ok) {
          const data = (await response.json()) as { feed: FeedItem[] };
          if (active && data.feed.length) {
            setFeed(data.feed);
            if (initialGuide || initialWorld) {
              const match = data.feed.findIndex((item) => initialWorld ? item.worldVersionId===initialWorld : item.tags?.guide === initialGuide);
              if (match >= 0) setSelected(match);
            }
          }
        }
        const conversations = await fetch("/api/character/conversations", { headers: requestHeaders() });
        if (conversations.ok && active) {
          const data = (await conversations.json()) as { conversations: RecentConversation[] };
          setRecent(data.conversations);
        }
        const preferenceResponse = await fetch("/api/character/preferences");
        if (preferenceResponse.ok && active) {
          const data = (await preferenceResponse.json()) as { preferences: Record<string, string> };
          setPreferences(data.preferences);
        }
        const usageResponse = await fetch("/api/character/usage");
        if (usageResponse.ok && active) {
          const data = await usageResponse.json();
          setImageRemaining(data.images.remaining ?? Math.max(0, data.images.limit - data.images.used));
        }
      })
      .catch(() => active && setNotice("이 브라우저에서는 이어하기를 저장하기 어려워요."));
    return () => { active = false; };
  }, [endpoint.publicId, initialGuide, initialWorld]);

  useEffect(() => {
    if (!authReady || showChat) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
        const element = entry.target as HTMLElement;
        void track("world_impression", "character", { worldVersionId: element.dataset.worldVersion, metadata: { position: Number(element.dataset.position ?? 0) } });
        observer.unobserve(element);
      }
    }, { threshold: 0.5 });
    document.querySelectorAll("[data-world-version]").forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [authReady, feed, showChat]);

  useEffect(() => {
    if (!hasStarted) return;
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, replySuggestions, busy, hasStarted]);

  useEffect(() => {
    const rail = discoveryRailRef.current;
    const active = rail?.querySelector<HTMLElement>("button.active");
    if (rail && active) rail.scrollLeft = active.offsetLeft - rail.offsetLeft;
  }, [selected, feed]);

  useEffect(() => {
    if (!imageBusy) return;
    const timer = window.setInterval(() => setImageStep((value) => value + 1), 900);
    return () => window.clearInterval(timer);
  }, [imageBusy]);

  useEffect(() => {
    if (!pendingPhotos.length) return;
    let active = true;
    let checking = false;
    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        for (const pending of pendingPhotos) {
          const response = await fetch(`/api/character/photo-requests/${pending.id}`).catch(() => null);
          if (!active || !response?.ok) continue;
          const result = await response.json() as { status: string; assetUrl?: string | null };
          if (!active) return;
          if (result.status === "succeeded" && result.assetUrl) {
            setSceneImages((current) => current.some((item) => item.assetUrl === result.assetUrl) ? current : [...current, { sceneMessageId: pending.sceneMessageId, assetUrl: result.assetUrl! }]);
            void fetch("/api/character/usage", { cache: "no-store" }).then(r => r.json()).then(data => setImageRemaining(data.images.remaining)).catch(() => undefined);
            setNotice("사진을 받았어요. 사용 내역은 체험P 화면에서 확인할 수 있어요.");
            setPendingPhotos((current) => current.filter((item) => item.id !== pending.id));
          } else if (["failed", "reconciliation_required", "cancelled"].includes(result.status)) {
            setNotice("사진을 준비하지 못했어요. 사용되지 않은 체험P는 돌려드렸어요.");
            setPendingPhotos((current) => current.filter((item) => item.id !== pending.id));
          }
        }
      } catch { /* Retry on the next poll. */ }
      finally { checking = false; }
    };
    void check();
    const timer = window.setInterval(() => void check(), 5_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [pendingPhotos]);

  useEffect(() => {
    if (currentPreset && hasStarted) logPilotEvent("preset_image_viewed", { imageIndex: Math.min(sceneIndex, 9) + 1, source: "story" });
    // Log only when the visible story still changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPreset, hasStarted]);

  const visibleMessages = useMemo(
    () => messages.length ? messages : [{
      role: "assistant" as const,
      content: world.firstLine,
    }],
    [messages, world.firstLine],
  );

  async function startConversation() {
    if (conversationId) return conversationId;
    if (!authReady) await ensureCharacterAuth(endpoint.publicId).then(() => setAuthReady(true));
    creationRequestRef.current ??= crypto.randomUUID();
    const response = await fetch("/api/character/conversations", {
      method: "POST",
      headers: requestHeaders(),
      body: JSON.stringify({ worldVersionId: world.worldVersionId, clientRequestId: creationRequestRef.current }),
    });
    if (!response.ok) throw new Error("conversation_failed");
    const data = await response.json();
    if (data.display) setPinnedWorld(data.display);
    const conversation = data.conversation as { id: string; messages: ChatMessage[] };
    creationRequestRef.current = undefined;
    setConversationId(conversation.id);
    conversationIdRef.current = conversation.id;
    setMessages(conversation.messages);
    setReplySuggestions(replyHints(conversation.messages, world.firstChoices));
    setRelationship((data.conversation.relationship as RelationshipState | undefined) ?? {});
    setSceneIndex(data.conversation.sceneIndex ?? 0);
    if (introEventPendingRef.current) {
      introEventPendingRef.current = false;
      logPilotEvent("episode_zero_completed");
    }
    return conversation.id;
  }

  async function deliverMessage(value: string, clientRequestId: string, selectedMode: "basic" | "immersive", bundleId?:string) {
    const id = await startConversation();
    setMessages((current) => current.some((message) => message.requestId === clientRequestId)
      ? current : [...current, { id: `pending:${clientRequestId}`, role: "user", content: value, requestId: clientRequestId }]);
    setDraft("");
    if (inputRef.current) inputRef.current.style.height = "40px";
    const response = await fetch(`/api/character/conversations/${id}/messages`, {
      method: "POST",
      headers: { ...requestHeaders(), "x-point-request-id": clientRequestId, accept: "text/event-stream" },
      signal: AbortSignal.timeout(100_000),
      body: JSON.stringify({ content: value, clientRequestId, mode: selectedMode, ...(bundleId?{bundleUsageId:bundleId}:{}) }),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error ?? "message_failed");
    }
    let data: {
      userMessage: ChatMessage;
      assistantMessage: ChatMessage;
      replyMode?: ReplyMode;
      replySuggestions?: string[];
      relationshipState?: RelationshipState;
      sceneIndex?: number;
    };
    if (response.headers.get("content-type")?.includes("text/event-stream") && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let completed: typeof data | undefined;
      const provisionalId = `stream:${clientRequestId}`;
      try {
        while (true) {
          const { done, value: chunk } = await reader.read();
          buffer += decoder.decode(chunk, { stream: !done });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";
          for (const event of events) {
            const line = event.split("\n").find((part) => part.startsWith("data: "));
            if (!line) continue;
            const payload = JSON.parse(line.slice(6)) as { type: string; reply?: string; result?: typeof data; error?: string };
            if (payload.type === "partial" && payload.reply) {
              setMessages((current) => {
                const withoutProvisional = current.filter((message) => message.id !== provisionalId);
                return [...withoutProvisional, { id: provisionalId, role: "assistant", content: payload.reply! }];
              });
            } else if (payload.type === "reset") {
              setMessages((current) => current.filter((message) => message.id !== provisionalId));
            } else if (payload.type === "done") {
              completed = payload.result;
            } else if (payload.type === "error") {
              throw new Error(payload.error ?? "message_failed");
            }
          }
          if (done) break;
        }
      } finally {
        reader.releaseLock();
        setMessages((current) => current.filter((message) => message.id !== provisionalId));
      }
      if (!completed) throw new Error("stream_interrupted");
      data = completed;
    } else {
      data = await response.json();
    }
    const assistantMessage = { ...(data.assistantMessage as ChatMessage), replyMode: data.replyMode as ReplyMode | undefined };
    setMessages((current) => [
      ...current.map((message) => message.requestId === clientRequestId && message.role === "user" ? data.userMessage as ChatMessage : message),
      ...(current.some((message) => message.id === assistantMessage.id) ? [] : [assistantMessage]),
    ]);
    setReplySuggestions(replyHints([{ ...assistantMessage, replySuggestions: data.replySuggestions ?? assistantMessage.replySuggestions }, { role: "user" }]));
    setRelationship((data.relationshipState as RelationshipState | undefined) ?? {});
    setSceneIndex(data.sceneIndex ?? sceneIndex);
    return { assistantMessage, conversationId: id };
  }

  async function send(content: string, retryRequestId?: string, retryMode?: "basic" | "immersive", retryBundleId?:string) {
    const value = content.trim();
    if (!value || busy) return;
    const requestId = retryRequestId ?? crypto.randomUUID();
    const selectedMode = retryMode ?? chatMode;
    const bundleId = retryRequestId ? retryBundleId : selectedMode === "immersive" ? selectedBundle?.id : undefined;
    setFailedSend(undefined);
    setBusy(true);
    setNotice(undefined);
    try {
      const delivered = await deliverMessage(value, requestId, selectedMode, bundleId);
      if(bundleId){const b=await(await fetch(`/api/character/bundles?conversationId=${delivered.conversationId}`)).json();const remaining=b.bundles?.find((x:BundleView)=>x.id===bundleId);setSelectedBundle(remaining?.remainingReplies>0?remaining:undefined);if(!remaining?.remainingReplies){setChatMode("basic");setNotice("포함된 몰입대화를 모두 이용했어요. 추가 몰입대화는 50P를 확인하고 선택해 주세요.");}}
      if (world.photoAvailable !== false && isExplicitSceneImageRequest(value)) setPhotoOffer(delivered);
    } catch (error) {
      let restored = false;
      const activeId = conversationIdRef.current ?? conversationId;
      if (activeId) {
        const response = await fetch(`/api/character/conversations/${activeId}`).catch(() => null);
        if (response?.ok) {
          const data = await response.json().catch(() => null) as { conversation: { messages: ChatMessage[] } } | null;
          const user = data?.conversation.messages.find((message) => message.requestId === requestId && message.role === "user");
          if (user && data?.conversation.messages.some((message) => message.turnId === user.turnId && message.role === "assistant")) {
            setMessages(data.conversation.messages);
            setReplySuggestions(replyHints(data.conversation.messages, world.firstChoices));
            restored = true;
          }
        }
      }
      if (!restored) {
        setFailedSend({ content: value, requestId, mode: selectedMode, bundleId });
        const code = error instanceof Error ? error.message : "";
        if(code === "bundle_exhausted"){setSelectedBundle(undefined);setChatMode("basic");}
        setNotice(["insufficient_points", "session_points_limit"].includes(code) ? "체험P 또는 선택한 세션 한도에 도달했어요. 일상대화로 바꾸면 무료로 계속할 수 있어요." : code === "user_quota_reached" ? "오늘의 무료 대화 한도를 모두 사용했어요. 한국 시간 자정에 다시 이용할 수 있어요." : /budget|paused/.test(code) ? "지금은 새 답장을 잠시 쉬고 있어요. 기존 대화는 계속 볼 수 있고 문의도 남길 수 있어요." : code === "reply_in_progress" ? "앞서 보낸 답장을 만들고 있어요. 잠시 후 같은 메시지로 확인해 주세요." : "답장 확인이 필요해요. 같은 메시지를 안전하게 다시 시도할 수 있어요.");
      }
    } finally {
      setBusy(false);
    }
  }

  function chooseWorld(index: number) {
    if (busy || !feed[index]) return;
    const nextWorld = feed[index];
    if (nextWorld) logPilotEvent("world_selected", { source: "story" }, nextWorld);
    setSelected(index);
    setPinnedWorld(nextWorld);
    setConversationId(undefined);
    conversationIdRef.current = undefined;
    creationRequestRef.current = undefined;
    setFailedSend(undefined);
    setMessages([]);
    setReplySuggestions(replyHints([], feed[index]?.firstChoices));
    setRelationship({});
    setSceneIndex(0);
    setSceneImages([]);
    setPendingPhotos([]);
    setSelectedBundle(undefined);
    setPhotoOffer(undefined);
    setImageSubmitting(false);
    setIntroRead(false);
    setShowDiscovery(false);
    setReplyDirections({});
    setDraft(""); setMemories([]); setMemoryText(""); setNotice(undefined); setMenuOpen(false); setSuggestionsOpen(false); setExpandedImage(undefined); photoSubmittingRef.current = false;
  }

  async function resumeConversation(item: RecentConversation) {
    if (busy) return;
    const response = await fetch(`/api/character/conversations/${item.id}`);
    if (!response.ok) return;
    const data = await response.json();
    if (data.display) setPinnedWorld(data.display);
    const conversation = data.conversation as { id: string; worldVersionId: string; messages: ChatMessage[]; relationship?: RelationshipState; sceneIndex?: number };
    const index = feed.findIndex((candidate) => candidate.worldVersionId === conversation.worldVersionId);
    if (index >= 0) setSelected(index);
    setConversationId(conversation.id);
    setShowDiscovery(false);
    conversationIdRef.current = conversation.id;
    setFailedSend(undefined);
    setMessages(conversation.messages);
    setReplySuggestions(replyHints(conversation.messages, data.display?.firstChoices));
    setSceneImages((data.sceneImages as SceneImage[] | undefined) ?? []);
    setSelectedBundle(undefined);
    setPendingPhotos((data.pendingPhotos as { id: string; sceneMessageId: string }[] | undefined) ?? []);
    setImageSubmitting(false);
    setRelationship(conversation.relationship ?? {});
    setSceneIndex(conversation.sceneIndex ?? 0);
    setIntroRead(true);
    setDraft(""); setMemories([]); setMemoryText(""); setReplyDirections({}); setMenuOpen(false); setSuggestionsOpen(false); setExpandedImage(undefined); photoSubmittingRef.current = false;
    setNotice(undefined);
  }

  async function directReply(message: ChatMessage, direction: "like" | "bright" | "calm" | "tense") {
    if (!message.id) return;
    if (direction !== "like") {
      const response = await fetch("/api/character/preferences", {
        method: "PATCH",
        headers: requestHeaders(),
        body: JSON.stringify({ mood: direction }),
      }).catch(() => null);
      if (!response?.ok) {
        setNotice("대화 분위기를 저장하지 못했어요. 다시 시도해 주세요.");
        return;
      }
      const data = await response.json() as { preferences: Record<string, string> };
      setPreferences(data.preferences);
    }
    setReplyDirections((current) => ({ ...current, [message.id!]: direction }));
    if (direction === "like") {
      logPilotEvent("character_reply_reacted", { replyMode: message.replyMode ?? "everyday", reaction: "like" });
    }
    setNotice(direction === "like" ? "좋아요를 남겼어요. 다음 답장도 이 분위기로 이어갈게요." : "다음 답장부터 선택한 분위기를 반영할게요.");
  }

  function startNewStory() {
    if (busy) return;
    // Keep the pinned character version; reset only this conversation state.
    setDraft(""); setMemories([]); setMemoryText(""); setFailedSend(undefined); setReplyDirections({}); setMenuOpen(false); setSuggestionsOpen(false); setExpandedImage(undefined); photoSubmittingRef.current = false;
    setConversationId(undefined);
    conversationIdRef.current = undefined;
    creationRequestRef.current = undefined;
    setMessages([]);
    setReplySuggestions(replyHints([], world.firstChoices));
    setRelationship({});
    setSceneIndex(0);
    setSceneImages([]);
    setPendingPhotos([]);
    setSelectedBundle(undefined);
    setPhotoOffer(undefined);
    setImageSubmitting(false);
    setNotice("새 진행으로 시작합니다. 기존 이야기는 이어하기에 남아 있어요.");
  }

  async function deleteStory(targetId = conversationId) {
    if (!targetId || busy || !window.confirm("이 대화와 연결된 개인 사진을 삭제할까요? 삭제 후에는 되돌릴 수 없습니다.")) return;
    setBusy(true);
    const response = await fetch(`/api/character/conversations/${targetId}`, { method: "DELETE", headers: requestHeaders() });
    setBusy(false);
    if (!response.ok) {
      setNotice("기록을 삭제하지 못했어요.");
      return;
    }
    setRecent((items) => items.filter((item) => item.id !== targetId));
    setRevealedDeleteId(undefined);
    if (targetId !== conversationId) {
      setNotice("대화 기록을 삭제했어요.");
      return;
    }
    setPinnedWorld(undefined);
    setConversationId(undefined);
    conversationIdRef.current = undefined;
    creationRequestRef.current = undefined;
    setMessages([]);
    setReplySuggestions(replyHints([], world.firstChoices));
    setRelationship({});
    setSceneIndex(0);
    setSceneImages([]);
    setPendingPhotos([]);
    setSelectedBundle(undefined);
    setPhotoOffer(undefined);
    setImageSubmitting(false);
    setIntroRead(false); setShowDiscovery(true); setMenuOpen(false); setDraft(""); setMemories([]); setMemoryText(""); setFailedSend(undefined);
    setNotice("이 대화와 개인 사진을 삭제했어요.");
  }

  async function requestSceneImage(requestedMessage?: ChatMessage, requestedConversationId = conversationId) {
    if (world.photoAvailable === false) {setNotice("새 장면 사진은 준비 중이에요. 이미 받은 사진과 첫 사진은 무료로 볼 수 있어요.");return;}
    const sceneMessage = requestedMessage ?? [...messages].reverse().find((message) => message.role === "assistant" && message.id && !message.id.startsWith("stream:"));
    if (!requestedConversationId || !sceneMessage?.id || imageBusy || photoSubmittingRef.current) return;
    const received = sceneImages.find(image => image.sceneMessageId === sceneMessage.id);
    if (received) { setExpandedImage(received.assetUrl); return; }
    setPhotoOffer(undefined);
    photoSubmittingRef.current = true;
    setImageStep(0);
    setImageSubmitting(true);
    logPilotEvent("photo_action_clicked", { source: "photo_action" });
    const response = await fetch("/api/character/images", {
      method: "POST",
      headers: requestHeaders(),
      body: JSON.stringify({
        conversationId: requestedConversationId,
        sceneMessageId: sceneMessage.id,
        clientRequestId: crypto.randomUUID(),
        requestKind: requestedMessage ? "inline" : "button",
        productCode: world.photoProduct, priceVersion: world.priceVersion,
      }),
      signal: AbortSignal.timeout(20000),
    }).catch(() => null);
    if (conversationIdRef.current !== requestedConversationId) return;
    if (!response?.ok) {
      photoSubmittingRef.current = false;
      setImageSubmitting(false);
      setNotice(response?.status === 429 || response?.status === 409 ? "남은 체험P와 오늘 사진 한도를 확인해 주세요. 매일 새 체험P가 지급되며 일상대화, 운세, 궁합은 무료예요." : "이미지는 잠시 쉬고, 이야기는 계속할 수 있어요.");
      return;
    }
    const initial = await response.json().catch(() => null) as { requestId: string; status: string; assetUrl?: string | null } | null;
    if (conversationIdRef.current !== requestedConversationId) return;
    photoSubmittingRef.current = false;
    if (!initial) { setImageSubmitting(false); setNotice("사진 상태를 확인하지 못했어요. 잠시 후 다시 눌러 주세요."); return; }
    if (initial.status === "succeeded" && initial.assetUrl) {
      setSceneImages((current) => current.some(item => item.assetUrl === initial.assetUrl) ? current : [...current, { sceneMessageId: sceneMessage.id!, assetUrl: initial.assetUrl! }]);
      void fetch("/api/character/usage", { cache: "no-store" }).then(r => r.json()).then(data => setImageRemaining(data.images.remaining)).catch(() => undefined);
      setImageSubmitting(false);
      setNotice("사진을 받았어요. 사용 내역은 체험P 화면에서 확인할 수 있어요.");
      return;
    }
    setPendingPhotos((current) => [...current, { id: initial.requestId, sceneMessageId: sceneMessage.id! }]);
    setImageSubmitting(false);
    setNotice("사진을 준비하고 있어요. 화면을 닫아도 이어하기에서 확인할 수 있어요.");
  }

  const relationshipLabel = relationship.trust && relationship.trust >= 3
    ? "서로를 믿기 시작했어요"
    : relationship.tension && relationship.tension >= 3
      ? "긴장감이 높아졌어요"
      : relationship.trust && relationship.trust > 0
        ? "조금 가까워졌어요"
        : relationship.tension && relationship.tension > 0
          ? "서로를 살피는 중"
          : "첫 장면";

  return (
    <main className="character-shell">
      <header className="character-nav">
        <Link href={`/e/${endpoint.publicId}`} aria-label="NO25 홈으로">←</Link>
        <div><b>CHARACTER</b><small>{endpoint.site.name}</small></div>
        <span>오픈 체험, 실제 결제 없음</span>
      </header>

      {recent.length > 0 && !showChat && (
        <section className="character-continue">
          <p className="character-stage-kicker">CONTINUE</p>
          <h2>그 사람과 계속 이야기하기</h2>
          <div className="character-continue-list">
            {recent.map((item) => (
              <SwipeConversation key={item.id} name={item.characterVersion.name} disabled={busy}
                revealed={revealedDeleteId === item.id} onReveal={open => setRevealedDeleteId(open ? item.id : undefined)}
                onOpen={() => void resumeConversation(item)} onDelete={() => void deleteStory(item.id)}>
                {item.cardAssetId && <Image src={`/api/character/assets/${item.cardAssetId}`} alt="" width={96} height={128} unoptimized />}
                <span><b>{item.characterVersion.name}와 이어가기</b><small>{item.worldVersion.title}</small><em>{item.summary}</em></span>
              </SwipeConversation>
            ))}
          </div>
          <p className="character-swipe-hint">왼쪽으로 밀거나 ⋯ 버튼을 눌러 삭제할 수 있어요.</p>
        </section>
      )}

      {!showChat && (
        <section className="character-discovery" aria-label="대화할 캐릭터 선택">
          <div className="character-discovery-heading">
            <span><b>누구와 이야기할까요?</b><small>강렬한 첫 이야기 뒤, 일상은 계속됩니다</small></span>
            <a href="#other-stories">모두 보기</a>
          </div>
          <div className="character-discovery-rail" ref={discoveryRailRef}>
            {feed.map((item, index) => (
              <button
                type="button"
                className={index === selected ? "active" : ""}
                onClick={() => chooseWorld(index)}
                data-world-version={item.worldVersionId}
                data-position={index}
                aria-label={`${item.characterName} 선택`}
                key={item.worldVersionId}
              >
                {item.cardImageUrl || item.cardAssetId
                  ? <Image src={item.cardImageUrl ?? `/api/character/assets/${item.cardAssetId}`} alt="" width={180} height={240} unoptimized />
                  : <span className="character-discovery-placeholder" aria-hidden="true">{{ luna: "☾", leo: "☀", moss: "✦" }[item.tags?.guide ?? ""] ?? "✦"}</span>}
                <span><b>{item.characterName}</b><small>{item.title}</small></span>
              </button>
            ))}
          </div>
        </section>
      )}

      {!showChat && <button type="button" className="character-story-cover" onClick={() => { if (hasStarted) setShowDiscovery(false); else { introEventPendingRef.current = true; setIntroRead(true); } }} aria-label={`${world.characterName}의 이야기 열고 대화 시작`}>
        <div className={`character-stage-art ${cardImage ? "has-image" : ""}`} aria-hidden="true">
          {cardImage ? (
            <Image
              className="character-stage-image"
              src={currentPreset ?? cardImage}
              alt=""
              fill
              sizes="(max-width: 760px) 100vw, 760px"
              priority
              unoptimized
            />
          ) : <><i /><i /><i /><b className="character-guide-symbol">{{ luna: "☾", leo: "☀", moss: "✦" }[world.tags?.guide ?? ""] ?? "✦"}</b></>}
        </div>
        <div className="character-story-cover-copy">
          <p>{world.characterName}의 이야기</p>
          <h1>{world.title}</h1>
          <span>{world.firstScene}</span>
          <strong>{hasStarted ? "대화 이어가기" : `${world.characterName}와 대화 시작`} →</strong>
        </div>
      </button>}

      {showChat && <section className={`character-chat character-chat-room ${hasStarted ? "active" : ""} ${inputFocused ? "input-focused" : ""}`} aria-label={`${world.characterName}와 대화`}>
        <div className="character-chat-ambient" aria-hidden="true">
          {cardImage && <Image src={currentPreset ?? cardImage} alt="" fill sizes="(max-width: 720px) 100vw, 720px" unoptimized />}
        </div>
        <header className="character-chat-header">
          <button type="button" disabled={busy} onClick={() => { setShowDiscovery(true); setMenuOpen(false); void fetch("/api/character/conversations", { headers: requestHeaders() }).then(r => r.json()).then(data => setRecent(data.conversations)).catch(() => undefined); }} aria-label="다른 이야기 둘러보기">←</button>
          {cardImage && <Image src={cardImage} alt="" width={40} height={40} unoptimized />}
          <span><b>{world.characterName}</b><small>{relationshipLabel}</small></span>
          <button type="button" className="character-chat-menu" onClick={() => setMenuOpen(true)} aria-label="대화 메뉴" aria-expanded={menuOpen}>⋯</button>
        </header>
        <div className="character-chat-scroll" aria-live="polite">
          <div className="character-chat-scene"><span>{world.title}</span><p>{world.firstScene}</p>{world.premise && world.premise !== world.firstScene && <p>{world.premise}</p>}{world.playerRole && <p className="character-player-role">당신은 {world.playerRole.replace(/[.。]$/, "")}.</p>}</div>
        {visibleMessages.map((message, index) => {
          return (
          <div className="character-message" key={`${message.id ?? index}-${message.role}`}>
            <div className={`character-message-row ${message.role}`}>
              {message.role === "assistant" && cardImage && <Image className="character-message-avatar" src={cardImage} alt="" width={42} height={42} unoptimized />}
              <div className={`character-bubble ${message.role}`}>
                {message.role === "assistant" && <small>{world.characterName}</small>}
                {message.content.split("\n").map((line, lineIndex) => <p key={lineIndex}>{line || " "}</p>)}
                {message.role === "user" && (
                  <span className="character-delivery-status">
                    {visibleMessages.slice(index + 1).some((item) => item.role === "assistant") ? "✓✓ 읽음" : "✓ 전송됨"}
                  </span>
                )}
              </div>
            </div>
            {index === 0 && message.role === "assistant" && introImage && <div className="character-intro-photo">
              <button type="button" className="character-story-still" onClick={() => setExpandedImage(introImage)} aria-label="첫 사진 크게 보기"><Image className="character-scene-image" src={introImage} alt={`${world.characterName}의 첫 사진`} width={480} height={600} unoptimized /><span>첫 사진, 무료 ↗</span></button>
              <p>{world.photoAvailable === false ? "준비된 첫 사진이에요. 언제든 무료로 다시 볼 수 있어요." : "준비된 첫 사진이에요. 아래 사진 아이콘으로 새 장면도 받아보세요."}</p>
            </div>}
            {message.role === "assistant" && message.id && index === visibleMessages.length - 1 && !busy && (
              <div className="character-reactions"><button type="button" aria-label="답장 좋아요" aria-pressed={replyDirections[message.id] === "like"} onClick={() => void directReply(message, "like")}>♡</button></div>
            )}
            {message.id && sceneImages.filter((item) => item.sceneMessageId === message.id).map((item) => (
              <button type="button" className="character-story-still" onClick={() => setExpandedImage(item.assetUrl)} key={item.assetUrl}><Image className="character-scene-image" src={item.assetUrl} alt={`${world.characterName}가 대화 중 보여준 장면`} width={1024} height={1280} unoptimized /><span>사진 크게 보기 ↗</span></button>
            ))}
          </div>
        )})}
        {busy && <p className="character-typing">{characterSubject} 답장하고 있어요…</p>}
        {photoOffer && <button type="button" className="character-survey-reopen" onClick={() => void requestSceneImage(photoOffer.assistantMessage, photoOffer.conversationId)}>이 장면 보기, {world.photoPrice ?? "-"} 체험P</button>}
        {notice && <p className="character-notice">{notice}</p>}
        {failedSend && <button type="button" onClick={() => void send(failedSend.content, failedSend.requestId, failedSend.mode, failedSend.bundleId)} disabled={busy}>같은 메시지 다시 확인하기</button>}
        {userTurnCount >= 10 && userTurnCount < 21 && <Link className="character-survey-reopen" href="/character/points">다음에도 이어가려면, 계정 복구 등록</Link>}
        {conversationId && <IntentSurvey key={conversationId} conversationId={conversationId} characterName={world.characterName} turns={userTurnCount} imageRemaining={imageRemaining} deliveredPhotos={sceneImages.length} busy={busy} />}
        <div ref={chatEndRef} />
        </div>
        <div className="character-chat-dock">
          {suggestionsOpen && !inputFocused && visibleReplySuggestions.length > 0 && <div className="character-reply-suggestions" aria-label="이어서 말해보기"><div>{visibleReplySuggestions.map((suggestion) => <button type="button" onPointerDown={event => event.preventDefault()} onClick={() => { logPilotEvent("reply_suggestion_used"); void send(suggestion); }} disabled={busy} key={suggestion}>{suggestion}</button>)}</div></div>}
          <form className="character-input" onSubmit={(event) => { event.preventDefault(); void send(draft); inputRef.current?.focus(); }}>
            <button className="character-photo-button" onPointerDown={event => event.preventDefault()} type="button" aria-label={`지금 ${world.characterName}의 모습 보기, ${userTurnCount === 0 ? "첫 사진 무료" : `사진 ${imageRemaining ?? "-"}장 남음`}`} title={userTurnCount === 0 || world.photoAvailable === false ? "첫 사진 무료로 보기" : `지금 대화의 사진 받기, ${world.photoPrice ?? "-"} 체험P`} onClick={() => { if ((userTurnCount === 0 || world.photoAvailable === false) && introImage) setExpandedImage(introImage); else if (receivedSceneImage) setExpandedImage(receivedSceneImage); else void requestSceneImage(); }} disabled={busy || imageBusy || (world.photoAvailable !== false && userTurnCount > 0 && imageRemaining === 0 && !receivedSceneImage)}>
              <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M4 6h4l2-2h4l2 2h4v14H4Z" fill="none" stroke="currentColor" strokeWidth="1.6"/><circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.6"/></svg>
            </button>
            <textarea ref={inputRef} aria-label="메시지" value={draft} onFocus={() => setInputFocused(true)} onBlur={() => setInputFocused(false)} onChange={(event) => { setDraft(event.target.value); event.target.style.height = "auto"; event.target.style.height = `${Math.min(event.target.scrollHeight, 86)}px`; }} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(draft); } }} placeholder={`${world.characterName}에게 메시지 보내기`} maxLength={500} rows={1} />
            <button className="character-send-button" onPointerDown={event => event.preventDefault()} disabled={!draft.trim() || busy} aria-label="메시지 보내기" title={chatMode === "immersive" ? (selectedBundle ? `외전에 포함, ${selectedBundle.remainingReplies}회 남음` : "몰입대화, 답변당 50 체험P") : "일상대화, 무료"}>{chatMode === "immersive" ? <span className="character-send-price">↑<small>{selectedBundle?"포함":"50P"}</small></span> : "↑"}</button>
          </form>
          {!inputFocused && <div className="character-dock-meta"><button type="button" aria-label="대화 모드 변경" onClick={() => {const mode=chatMode === "basic" ? "immersive" : "basic";setChatMode(mode);logPilotEvent("chat_mode_selected",{chatMode:mode});}}>{chatMode === "basic" ? "일상, 무료" : selectedBundle ? `몰입, 포함 ${selectedBundle.remainingReplies}회` : "몰입, 50P"}</button><span role="status">{imageBusy ? ["사진을 준비하고 있어요…", "대화를 이어가도 괜찮아요"][imageStep % 2] : world.photoAvailable === false ? "첫 사진 무료, 새 장면 준비 중" : userTurnCount === 0 ? "사진 아이콘: 첫 사진 무료, 대화 후 새 장면" : `사진 ${world.photoPrice ?? "-"} 체험P, ${imageRemaining ?? "-"}장 남음`}</span><button type="button" onPointerDown={event => event.preventDefault()} aria-expanded={suggestionsOpen} onClick={() => setSuggestionsOpen(v => !v)}>답장 힌트</button></div>}

        </div>
      </section>}

      {menuOpen && showChat && <div className="character-menu-overlay" onClick={() => setMenuOpen(false)}>
        <section className="character-menu-sheet" role="dialog" aria-modal="true" aria-label="대화 설정" onClick={event => event.stopPropagation()} onKeyDown={event => { if (event.key === "Escape") setMenuOpen(false); }}>
          <header><b>대화 설정</b><button type="button" autoFocus onClick={() => setMenuOpen(false)} aria-label="대화 설정 닫기">×</button></header>
          <p>현재 {chatMode === "basic" ? "일상대화, 무료" : selectedBundle ? `외전에 포함된 몰입대화, ${selectedBundle.remainingReplies}회 남음` : `몰입대화 50 체험P, 사진과 함께 ${50 + (world.photoPrice ?? 0)} 체험P`}예요.</p>
          <Link href="/character/points">체험P와 구매 준비, 알림 설정</Link>
          <AdvancedProducts conversationId={conversationId} sceneMessageId={[...messages].reverse().find(m=>m.role==="assistant"&&!m.id?.startsWith("stream:"))?.id} onBundle={bundle=>{setSelectedBundle(bundle);setChatMode("immersive");setMenuOpen(false);setNotice(`외전에 포함된 몰입대화 ${bundle.remainingReplies}회, 추가 차감 없이 이용해요.`);}} />
          <fieldset><legend>대화 분위기</legend><div className="character-menu-moods">{[["bright", "더 다정하게"], ["tense", "더 긴장감 있게"], ["calm", "차분하게"]].map(([value,label]) => <button type="button" key={value} aria-pressed={preferences.mood === value} onClick={() => { const last = [...messages].reverse().find(m => m.role === "assistant" && m.id); if (last) void directReply(last, value as "bright" | "calm" | "tense"); }}>{label}</button>)}</div></fieldset>
          <details className="character-memory-actions" onToggle={event => { if (event.currentTarget.open) void loadMemories(); }}><summary>이 대화에서 기억할 내용</summary>
            <p>이 대화의 맥락은 자동으로 이어져요. 꼭 기억할 내용만 추가하세요. 새 대화와는 섞이지 않아요.</p>
            <label>기억해 둘 말<input value={memoryText} onChange={e => setMemoryText(e.target.value)} maxLength={180} placeholder="예: 커피보다 차를 좋아해" /></label>
            <button type="button" disabled={!conversationId || !memoryText.trim()} onClick={() => void saveMemory()}>기억 저장</button>
            {memories.map(m => <p key={m.id}>{m.content} <button type="button" onClick={async () => { await fetch(`/api/character/memory?id=${m.id}`, { method: "DELETE" }); await loadMemories(); }}>삭제</button></p>)}
          </details>
          <button type="button" disabled={busy} onClick={startNewStory}>새 대화 시작</button>
          <button type="button" disabled={!conversationId || busy} className="danger" onClick={() => void deleteStory()}>이 대화 삭제</button>
          <button type="button" onClick={() => { setMenuOpen(false); setShowDiscovery(true); window.setTimeout(() => { const support = document.querySelector<HTMLDetailsElement>(".character-support"); if (support) { support.open = true; support.scrollIntoView({ block: "center" }); } }, 50); }}>도움말과 문의</button>
        </section>
      </div>}

      <aside className="character-privacy-notice">
        <p>{TRIAL_NOTICE}</p><p>일상대화, 운세, 궁합은 무료예요. 새로운 사진은 하루 최대 3장입니다.</p><Link href="/character/points">체험P와 이용 내역</Link>
        <Link href="/character/privacy">데이터와 삭제 안내 자세히 보기 →</Link>
      </aside>

      <details className="character-controls character-account">
        <summary>내 계정과 기록</summary>
        <p>이 브라우저에서는 자동으로 이어집니다. 패스키나 복구코드를 등록하면 다른 브라우저에서도 같은 계정을 복원할 수 있어요.</p><OpenTrialSettings characterVersionId={world.characterVersionId} conversationId={conversationId} photoProduct={world.photoProduct} photoPrice={world.photoPrice} priceVersion={world.priceVersion} />
        <button type="button" className="danger" disabled={!authReady || accountBusy} onClick={() => void deleteAccount()}>계정과 저장된 기록 삭제</button>
        {accountNotice && <p role="status">{accountNotice}</p>}
      </details>

      <details className="character-controls character-support" onToggle={(event) => { if (event.currentTarget.open && authReady) void loadSupport(); }}>
        <summary>POINT-CS, 문의</summary>
        <p>사진이 늦거나 계정에 문제가 있나요? 남긴 문의와 답변은 이 화면에서 다시 확인할 수 있어요. AI가 먼저 답할 수 있어요. 복구코드, 비밀번호, 결제정보는 적지 마세요.</p>
        <form onSubmit={(event) => { event.preventDefault(); void submitSupport(); }}>
          <label htmlFor="character-support-category">문의 종류</label>
          <select id="character-support-category" value={supportCategory} onChange={(event) => setSupportCategory(event.target.value)}>
            <option value="photo">사진</option><option value="account">계정</option><option value="usage">체험 한도</option><option value="safety">안전</option><option value="privacy">개인정보</option><option value="other">기타</option>
          </select>
          <label htmlFor="character-support-message">문의 내용</label>
          <textarea id="character-support-message" value={supportMessage} onChange={(event) => { supportRequestIdRef.current = undefined; setSupportMessage(event.target.value); }} maxLength={1000} rows={3} />
          <button type="submit" disabled={!authReady || supportBusy || supportMessage.trim().length < 5}>{supportBusy ? "문의 접수 중…" : "문의 보내기"}</button>
        </form>
        <button type="button" onClick={() => void loadSupport()} disabled={!authReady}>문의 내역과 답변 새로 확인</button>
        {supportTickets.map(ticket => <article key={ticket.ticketCode} className="character-ticket"><strong>문의번호 {ticket.ticketCode}</strong><p>{({ open: "접수", needs_human: "확인 중", answered: "답변 완료", resolved: "처리 완료" } as Record<string, string>)[ticket.status] ?? "확인 중"}</p>{ticket.messages.map((m, i) => <p key={i}><b>{m.actorType === "user" ? "내 문의" : "POINT 답변"}</b><br />{m.content}</p>)}</article>)}
        {supportResult?.status === "error" && <p role="status">문의를 보내지 못했어요. 잠시 후 다시 시도해 주세요.</p>}
        {supportResult?.ticketCode && <p role="status">문의번호 {supportResult.ticketCode}, 접수됐어요. POINT-CS 담당자가 확인할게요. {supportResult.answer}</p>}
      </details>

      <section className="character-more character-trending" id="other-stories">
        <header><p>TRENDING</p><h2>지금 인기 있는 대화</h2></header>
        <div>
          {trending.map((item, index) => (
            <button type="button" data-trending-world={item.familyKey} className={item.worldVersionId === world.worldVersionId ? "active" : ""} onClick={() => { chooseWorld(feed.findIndex((candidate) => candidate.worldVersionId === item.worldVersionId)); introEventPendingRef.current = true; setIntroRead(true); }} key={item.worldVersionId}>
              {(item.cardImageUrl || item.cardAssetId) && <Image src={item.cardImageUrl ?? `/api/character/assets/${item.cardAssetId}`} alt="" width={128} height={160} unoptimized />}
              <span><small>{index + 1}위, {item.trendingCount ? `${item.trendingCount}명 대화` : "새 이야기"}</small><b>{item.title}</b><em>{item.hook}</em></span>
            </button>
          ))}
        </div>
      </section>

      <p className="character-fiction-note">등장인물과 이야기는 AI가 만든 허구이며 실제 인물과 관계없어요.</p>


      {expandedImage && <div className="character-image-lightbox" role="dialog" aria-modal="true" aria-label="장면 크게 보기" onClick={() => setExpandedImage(undefined)}><button type="button" onClick={() => setExpandedImage(undefined)} aria-label="닫기">×</button><Image src={expandedImage} alt="받은 캐릭터 사진" width={1024} height={1280} unoptimized /></div>}
    </main>
  );
}
