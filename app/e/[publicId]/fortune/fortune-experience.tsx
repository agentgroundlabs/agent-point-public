"use client";

import { useEffect, useState } from "react";
import { PersonFields } from "@/components/person-fields";
import {
  CharacterCard,
  InsightTopbar,
  LoadingInsight,
  MetricCard,
  PrivacyNote,
  ProcessingNotice,
  ScoreRing,
  type InsightEndpoint,
} from "@/components/insight-ui";
import type { CharacterRecommendation } from "@/lib/characters";
import { requestHeaders, track } from "@/lib/telemetry-client";
import { logEvent } from "@/lib/client-events";
import type { FortuneResult, PersonInput } from "@/lib/insight-schemas";

type FortuneResponse = {
  result: FortuneResult;
  character: CharacterRecommendation;
};

function readPerson(form: FormData, prefix: string): PersonInput {
  return {
    nickname: String(form.get(`${prefix}.nickname`) || ""),
    birthDate: String(form.get(`${prefix}.birthDate`) || ""),
    birthTime: String(form.get(`${prefix}.birthTime`) || ""),
    gender: String(form.get(`${prefix}.gender`) || "") as PersonInput["gender"],
  };
}

export function FortuneExperience({ endpoint }: { endpoint: InsightEndpoint }) {
  const [response, setResponse] = useState<FortuneResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    logEvent({ endpointId: endpoint.id, capabilityId: endpoint.capabilityId, eventName: "fortune_form_viewed" });
  }, [endpoint.capabilityId, endpoint.id]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const person = readPerson(form, "person");

    try {
      await track("form_viewed", "fortune");
      const result = await fetch("/api/fortune", {
        method: "POST",
        headers: requestHeaders(),
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          publicId: endpoint.publicId,
          person,
          workStatus: String(form.get("workStatus") || "other"),
        }),
      });
      if (!result.ok) throw new Error("request_failed");
      setResponse((await result.json()) as FortuneResponse);
      logEvent({ endpointId: endpoint.id, capabilityId: endpoint.capabilityId, eventName: "fortune_generated" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("결과를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
      logEvent({ endpointId: endpoint.id, capabilityId: endpoint.capabilityId, eventName: "fortune_generation_failed" });
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return <main className="insight-page fortune-theme"><section className="insight-shell"><InsightTopbar endpoint={endpoint} /><LoadingInsight kind="fortune" /></section></main>;
  }

  if (response) {
    return <FortuneResultView endpoint={endpoint} response={response} onReset={() => setResponse(null)} />;
  }

  return (
    <main className="insight-page fortune-theme">
      <section className="insight-shell">
        <InsightTopbar endpoint={endpoint} />
        <div className="form-hero fortune-visual">
          <div className="moon" aria-hidden="true"><i /><i /><i /></div>
          <p className="eyebrow">DAILY FORTUNE</p>
          <h1>오늘의 나에게<br />필요한 한 가지</h1>
          <p>생년월일과 오늘 날짜를 맞춰, 지금 필요한 말만 쉽게 알려드려요. 무료예요.</p>
        </div>
        <form className="insight-form" onSubmit={submit}>
          <PersonFields prefix="person" legend="내 정보" />
          <section className="person-fields" role="group" aria-labelledby="work-status-heading">
            <div className="person-fields-heading"><h2 id="work-status-heading">지금 나는?</h2></div>
            <div className="field gender-field">
              <span>직장, 공부 상태</span>
              <div className="gender-options work-status-options">
                {[
                  ["employed", "직장 다니는 중"],
                  ["job_seeking", "취업 준비 중"],
                  ["student", "학생"],
                  ["other", "해당 없음"],
                ].map(([value, label]) => (
                  <label key={value}>
                    <input name="workStatus" type="radio" value={value} required />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>
          <PrivacyNote includeWorkStatus />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-cta" type="submit">오늘의 운세 보기 <span>→</span></button>
          <ProcessingNotice />
        </form>
      </section>
    </main>
  );
}

function FortuneResultView({ endpoint, response, onReset }: { endpoint: InsightEndpoint; response: FortuneResponse; onReset: () => void }) {
  const { result } = response;
  const flowLabels = { morning: "아침", afternoon: "오후", evening: "저녁" };
  const primaryFortunes = [
    { key: "love", title: "연애운", icon: "♡", score: result.love.score, copy: "마음이 움직이는 순간을 그냥 흘려보내지 마세요." },
    { key: "study", title: "시험/공부운", icon: "✎", score: result.study.score, copy: "오늘 잡은 집중력이 다음 점수를 바꿀 수 있어요." },
    { key: "work", title: "직장/취업운", icon: "⌁", score: result.work.score, copy: "상사, 동료, 채용 담당자의 시선이 머무는 지점을 노려봐요." },
    { key: "money", title: "금전운", icon: "◇", score: result.money.score, copy: "돈이 들어오는 길보다 새는 구멍부터 잡으면 이득이에요." },
  ] as const;
  const strongest = primaryFortunes.reduce((best, item) => item.score > best.score ? item : best);
  return (
    <main className="insight-page fortune-theme result-page">
      <section className="insight-shell">
        <InsightTopbar endpoint={endpoint} />
        <section className="result-hero fortune-result-visual">
          <div className="aura" aria-hidden="true"><i /><i /><i /></div>
          <p className="eyebrow">{result.dateLabel}</p>
          <h1>{result.archetype}</h1>
          <p className="result-headline">{result.headline}</p>
          <ScoreRing score={result.overallScore} label="오늘의 지수" />
        </section>
        <section className={`fortune-spotlight ${strongest.key}`}>
          <span>오늘 가장 센 운</span>
          <div><i aria-hidden="true">{strongest.icon}</i><strong>{strongest.title}</strong><em>{strongest.score}</em></div>
          <p>{strongest.copy}</p>
        </section>
        <section className="summary-card insight-quick-read"><span>✅ 먼저 이것만</span><h2>{result.headline}</h2><p>{result.summary}</p><strong>👉 {result.todayAction}</strong></section>
        <details className="insight-details">
          <summary>운세 자세히 보기</summary>
          <div className="insight-details-body">
        <section className="summary-card current-guide"><span>◷ 지금은 이렇게</span><p>{result.currentGuide}</p></section>
        <div className="metric-grid">
          <MetricCard icon="♡" title="연애운" tone="love" {...result.love} />
          <MetricCard icon="✎" title="시험/공부운" tone="study" {...result.study} />
          <MetricCard icon="⌁" title="직장/취업운" tone="work" {...result.work} />
          <MetricCard icon="◇" title="금전운" tone="money" {...result.money} />
          <MetricCard icon="◌" title="대인관계" tone="social" {...result.social} />
          <MetricCard icon="◐" title="컨디션/에너지" tone="energy" {...result.energy} />
        </div>
        <section className="flow-section">
          <div className="section-heading"><div><p className="eyebrow">하루 흐름</p><h2>언제 뭘 하면 좋을까?</h2></div></div>
          <div className="timeline">
            {result.timeFlow.map((item) => <article key={item.period}><span>{flowLabels[item.period]}</span><p>{item.text}</p></article>)}
          </div>
        </section>
        <section className="lucky-grid">
          <article><span>● 오늘의 색</span><i className="color-swatch" /><strong>{result.lucky.color}</strong></article>
          <article><span>＃ 오늘의 단어</span><strong>#{result.lucky.keyword}</strong></article>
        </section>
        <section className="action-stack">
          <article className="good"><span>✓ 해보면 좋은 것</span><p>{result.lucky.action}</p></article>
          <article className="avoid"><span>! 잠깐 멈출 것</span><p>{result.avoid}</p></article>
          <article className="one-action"><span>→ 오늘 딱 하나</span><h2>{result.todayAction}</h2></article>
        </section>
          </div>
        </details>
        <CharacterCard character={response.character} publicId={endpoint.publicId} context={`운세 결과(${result.dateLabel}): ${result.headline}. ${result.summary} 이 결과를 바탕으로 오늘 실천할 일을 같이 이야기해 줘.`} />
        <button className="secondary-cta" type="button" onClick={onReset}>다른 정보로 다시 보기</button>
      </section>
    </main>
  );
}
