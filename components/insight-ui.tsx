"use client";
import Link from "next/link";
import type { CharacterRecommendation } from "@/lib/characters";

export type InsightEndpoint = {
  id: string;
  publicId: string;
  displayName: string;
  siteName: string;
  capabilityId: string;
};

export function InsightTopbar({ endpoint }: { endpoint: InsightEndpoint }) {
  return (
    <header className="topbar insight-topbar">
      <Link className="back-link" href={`/e/${endpoint.publicId}`} aria-label="돌아가기">
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M19 12H5m6-6-6 6 6 6" />
        </svg>
      </Link>
      <p className="brand">POINT</p>
      <p className="place">{endpoint.displayName}</p>
    </header>
  );
}

export function PrivacyNote({ includeWorkStatus = false }: { includeWorkStatus?: boolean }) {
  return (
    <section className="consent-panel" aria-labelledby="privacy-title">
      <div className="privacy-note">
        <span aria-hidden="true">◇</span>
        <p id="privacy-title">
          생년월일과 출생시간{includeWorkStatus ? ", 선택한 현재 상태는" : "은"} 결과를 만드는 데만 써요.<br />
          입력한 내용과 결과는 저장하지 않아요.
        </p>
      </div>
      <details className="privacy-details">
        <summary>개인정보 처리 안내</summary>
        <dl>
          <div><dt>처리 항목</dt><dd>닉네임(선택), 생년월일, 출생시간, 성별{includeWorkStatus ? ", 직장, 공부 상태" : ""}</dd></div>
          <div><dt>이용 목적</dt><dd>생년월일과 오늘 날짜를 바탕으로 결과 계산</dd></div>
          <div><dt>POINT 보유</dt><dd>요청 처리 중에만 사용하며 DB에 저장하지 않음</dd></div>
          <div><dt>외부 AI 전송</dt><dd>운세, 궁합 생성에는 LLM이나 외부 AI API를 사용하지 않음</dd></div>
          <div><dt>선택권</dt><dd>입력하지 않으면 결과 생성은 이용할 수 없음</dd></div>
        </dl>
      </details>
    </section>
  );
}

export function ProcessingNotice() {
  return (
    <p className="processing-notice">
      버튼을 누르면 결과를 만드는 데 필요한 정보 처리에 동의하게 돼요.
      광고 연락에는 쓰지 않아요. 만 14세 이상만 이용할 수 있어요.
    </p>
  );
}

export function ScoreRing({ score, label }: { score: number; label: string }) {
  const signal = getScoreSignal(score);
  return (
    <div className={`score-ring ${signal.tone}`} style={{ "--score": score } as React.CSSProperties}>
      <strong>{score}</strong>
      <span>{label}</span>
      <em><i className="signal-dot" aria-hidden="true" />{signal.label}</em>
    </div>
  );
}

function getScoreSignal(score: number) {
  if (score >= 80) return { tone: "green", label: "오늘 찬스" };
  if (score >= 65) return { tone: "yellow", label: "흐름 탔어요" };
  return { tone: "red", label: "조심 신호" };
}

export function MetricCard({
  icon,
  title,
  score,
  text,
  tone,
}: {
  icon: string;
  title: string;
  score: number;
  text: string;
  tone?: "love" | "study" | "work" | "money" | "social" | "energy";
}) {
  const signal = getScoreSignal(score);
  const separator = tone ? text.indexOf(": ") : -1;
  const hook = separator > 0 ? text.slice(0, separator) : "";
  const detail = separator > 0 ? text.slice(separator + 2) : text;
  return (
    <article className={`metric-card signal-${signal.tone}${tone ? ` metric-${tone}` : ""}`}>
      <div className="metric-heading">
        <span aria-hidden="true">{icon}</span>
        <h3>{title}</h3>
        <strong><i className="signal-dot" aria-hidden="true" />{signal.label}, {score}</strong>
      </div>
      <div className="metric-bar"><i style={{ width: `${score}%` }} /></div>
      <p>
        {hook && <strong className="metric-hook">{hook}</strong>}
        <span>{detail}</span>
      </p>
    </article>
  );
}

export function CharacterCard({
  character,
  publicId,
  context,
}: {
  context?: string;
  character: CharacterRecommendation;
  publicId: string;
}) {
  const emoji = { luna: "☾", leo: "☀", moss: "✦" }[character.key];
  return (
    <section className={`character-card ${character.key}`}>
      <div className="character-avatar" aria-hidden="true">
        <span>{emoji}</span>
      </div>
      <div>
        <span className="beta-badge">캐릭터 챗, BETA</span>
        <h2>{character.name}</h2>
        <strong>{character.line}</strong>
        <p>{character.reason}</p>
        <Link className="character-card-link" href={`/e/${publicId}/character?guide=${character.key}`} onClick={() => { if (context) try { sessionStorage.setItem("point_insight_context", JSON.stringify({ at: Date.now(), text: context.slice(0,500) })); } catch { /* optional handoff */ } }}>
          이 결과로 이야기하기 →
        </Link>
      </div>
    </section>
  );
}

export function LoadingInsight({ kind }: { kind: "fortune" | "compatibility" }) {
  return (
    <div className={`loading-insight ${kind}`} role="status">
      <div className="loading-orbit"><i /><i /></div>
      <h2>{kind === "fortune" ? "오늘의 흐름을 읽고 있어요" : "두 사람의 에너지를 맞춰보고 있어요"}</h2>
      <p>생년월일과 오늘 날짜를 맞춰보고 있어요.</p>
    </div>
  );
}
