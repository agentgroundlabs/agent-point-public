"use client";
import { requestHeaders } from "@/lib/telemetry-client";
import { useEffect, useRef, useState } from "react";
import { chatOptions, photoOptions, surveyComplete, type SurveyState } from "@/lib/character/survey-contract";

type Action = { action: "shown" | "answer" | "dismiss"; chatOption?: string | null; photoOption?: string | null };
function SurveyCard({ state, endpoint, characterName, onChange }: { state: SurveyState; endpoint: string; characterName: string; onChange: (s: SurveyState) => void }) {
  const node = useRef<HTMLElement>(null);
  const pending = useRef<(Action & { requestId: string; expectedRevision: number; kind: SurveyState["kind"] }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  async function save(action?: Action) {
    if (saving) return;
    if (action) pending.current = { ...action, kind: state.kind, requestId: crypto.randomUUID(), expectedRevision: state.revision };
    if (!pending.current) return;
    setSaving(true); setError(false);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: requestHeaders(), body: JSON.stringify(pending.current), signal: AbortSignal.timeout(10000) });
      if (!response.ok) {
        if (response.status === 409) {
          const refreshed = await fetch(endpoint, { cache: "no-store" });
          if (refreshed.ok) { const data = await refreshed.json(); onChange(data.surveys.find((s: SurveyState) => s.kind === state.kind)); }
          pending.current = null;
        }
        throw new Error("not_saved");
      }
      const data = await response.json(); onChange(data.survey); pending.current = null;
    } catch { setError(true); }
    finally { setSaving(false); }
  }
  useEffect(() => {
    if (state.shown || !node.current) return;
    const scroll = node.current.closest(".character-chat-scroll");
    if (scroll && scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < node.current.offsetHeight + 100) node.current.scrollIntoView({ block: "nearest" });
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= 0.5)) {
        observer.disconnect(); void save({ action: "shown" });
      }
    }, { threshold: 0.5 });
    observer.observe(node.current);
    return () => observer.disconnect();
    // Exposure belongs to this mounted survey, not every answer revision.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.shown]);
  if (state.dismissed && !editing) return <button type="button" className="character-survey-reopen" onClick={() => setEditing(true)}>이용 의향 설문 다시 보기</button>;
  if (surveyComplete(state) && !editing && !error) return <div className="character-survey-saved">의견을 저장했어요 <button type="button" onClick={() => setEditing(true)}>답변 수정</button></div>;
  return <section ref={node} className="character-pricing-intent" aria-label={state.kind === "photo_3" ? "사진과 대화 이용 의향" : "대화 이용 의향"}>
    <small>선택 설문, 가격 가설이며 실제 결제는 없어요</small>
    {<fieldset><legend>정식 서비스에서 이 가격이라면 사진을 이용할까요?</legend><div>{photoOptions.map(([value, label]) => <button type="button" key={value} disabled={saving || !state.shown || error} aria-pressed={state.photoOption === value} onClick={() => void save({ action: "answer", photoOption: state.photoOption === value ? null : value })}>{label}</button>)}</div></fieldset>}
    <fieldset><legend>{characterName}와 대화를 계속한다면?</legend><div>{chatOptions.map(([value, label]) => <button type="button" key={value} disabled={saving || !state.shown || error} aria-pressed={state.chatOption === value} onClick={() => void save({ action: "answer", chatOption: state.chatOption === value ? null : value })}>{label}</button>)}</div></fieldset>
    <footer><button type="button" disabled={saving || !state.shown} onClick={() => { setEditing(false); void save({ action: "dismiss" }); }}>{surveyComplete(state) ? "닫기" : "건너뛰고 대화 계속"}</button>{saving && <small role="status">저장 중…</small>}</footer>
    {error && <p role="alert">저장하지 못했어요. <button type="button" onClick={() => pending.current ? void save() : (setError(false), setEditing(true))}>다시 시도</button></p>}
  </section>;
}

export function IntentSurvey({ conversationId, characterName, turns, imageRemaining, deliveredPhotos, busy }: { conversationId: string; characterName: string; turns: number; imageRemaining?: number; deliveredPhotos: number; busy: boolean }) {
  const [states, setStates] = useState<SurveyState[]>([]);
  const endpoint = `/api/character/conversations/${conversationId}/surveys`;
  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("unavailable");
        const data = await response.json(); if (!controller.signal.aborted) setStates(data.surveys);
      } catch { if (!controller.signal.aborted) timer = setTimeout(() => void load(), 15000); }
    };
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [endpoint, turns, imageRemaining, deliveredPhotos, busy]);
  // Photo exhaustion includes a separate chat question. Present one card at a time.
  const eligible = states.filter(s => s.eligible);
  const state = eligible.find(s => s.kind === "photo_3" && !s.dismissed && !surveyComplete(s))
    ?? eligible.find(s => !s.dismissed && !surveyComplete(s)) ?? eligible.at(-1);
  if (!state || busy) return null;
  return <SurveyCard key={state.kind} state={state} endpoint={endpoint} characterName={characterName} onChange={next => setStates(current => current.map(s => s.kind === next.kind ? next : s))} />;
}
