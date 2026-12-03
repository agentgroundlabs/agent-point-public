"use client";

import { useEffect, useState } from "react";
import { recordEvent } from "@/lib/client-events";
import type { moodKeys } from "@/lib/event-schema";
import { getOrCreateSessionId } from "@/lib/session";

type Mood = (typeof moodKeys)[number];

const moods: Array<{ key: Mood; symbol: string; label: string }> = [
  { key: "calm", symbol: "◡", label: "편안해요" },
  { key: "excited", symbol: "✦", label: "설레요" },
  { key: "happy", symbol: "☀", label: "신나요" },
  { key: "tired", symbol: "☾", label: "피곤해요" },
  { key: "neutral", symbol: "○", label: "그냥 그래요" },
];

export function MoodCheckin({ endpointId }: { endpointId: string }) {
  const [selectedMood, setSelectedMood] = useState<Mood | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const query = new URLSearchParams({ endpointId, sessionId: getOrCreateSessionId() });
    void fetch(`/api/events?${query}`)
      .then((response) => response.ok ? response.json() : null)
      .then((data: { mood?: Mood | null } | null) => {
        if (data?.mood && moods.some(({ key }) => key === data.mood)) setSelectedMood(data.mood);
      })
      .catch(() => undefined);
  }, [endpointId]);

  async function chooseMood(mood: Mood) {
    if (saving) return;
    const previous = selectedMood;
    const next = selectedMood === mood ? null : mood;
    setSelectedMood(next);
    setSaving(true);
    try {
      await recordEvent({ endpointId, eventName: "mood_checked", metadata: { mood: next } });
    } catch {
      setSelectedMood(previous);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="engagement-card mood-pulse" aria-labelledby="mood-pulse-title">
      <div className="pulse-glow" aria-hidden="true" />
      <div className="pulse-heading">
        <div>
          <span className="card-status live">LIVE</span>
          <p className="eyebrow">TODAY MOOD</p>
          <h2 id="mood-pulse-title">지금 기분은 어떤가요?</h2>
          <p>오늘의 기분 하나만 가볍게 남겨주세요.</p>
        </div>
        <span aria-hidden="true">✦</span>
      </div>

      <div className="mood-checkin" aria-label="오늘의 기분 체크인">
        {moods.map((mood) => (
          <button
            aria-pressed={selectedMood === mood.key}
            aria-label={`${mood.label}${selectedMood === mood.key ? " 선택 해제" : " 선택"}`}
            className={selectedMood === mood.key ? "selected" : ""}
            disabled={saving}
            key={mood.key}
            onClick={() => chooseMood(mood.key)}
            type="button"
          >
            <span aria-hidden="true">{mood.symbol}</span>
            <small>{mood.label}</small>
          </button>
        ))}
      </div>
      <p className="pulse-confirmation" role="status">
        {saving
          ? "저장하고 있어요…"
          : selectedMood
            ? "저장 완료, 같은 기분을 다시 누르면 선택이 해제돼요."
            : "하나를 골라주세요. 이름 없이 익명으로만 기록돼요."}
      </p>
    </section>
  );
}
