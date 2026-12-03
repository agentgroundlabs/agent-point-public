"use client";

import { useEffect, useState } from "react";
import { PersonFields } from "@/components/person-fields";
import { CharacterCard, InsightTopbar, LoadingInsight, MetricCard, PrivacyNote, ProcessingNotice, ScoreRing, type InsightEndpoint } from "@/components/insight-ui";
import type { CharacterRecommendation } from "@/lib/characters";
import { requestHeaders, track } from "@/lib/telemetry-client";
import { logEvent } from "@/lib/client-events";
import type { CompatibilityResult, PersonInput } from "@/lib/insight-schemas";

type CompatibilityResponse = { result: CompatibilityResult; character: CharacterRecommendation };

function readPerson(form: FormData, prefix: string): PersonInput {
  return { nickname: String(form.get(`${prefix}.nickname`) || ""), birthDate: String(form.get(`${prefix}.birthDate`) || ""), birthTime: String(form.get(`${prefix}.birthTime`) || ""), gender: String(form.get(`${prefix}.gender`) || "") as PersonInput["gender"] };
}

export function CompatibilityExperience({ endpoint }: { endpoint: InsightEndpoint }) {
  const [response, setResponse] = useState<CompatibilityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { logEvent({ endpointId: endpoint.id, capabilityId: endpoint.capabilityId, eventName: "compatibility_form_viewed" }); }, [endpoint.capabilityId, endpoint.id]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoading(true); setError("");
    const form = new FormData(event.currentTarget);
    try {
      await track("form_viewed", "compatibility");
      const result = await fetch("/api/compatibility", {
        method: "POST",
        headers: requestHeaders(),
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          publicId: endpoint.publicId,
          personA: readPerson(form, "personA"),
          personB: readPerson(form, "personB"),
        }),
      });
      if (!result.ok) throw new Error("request_failed");
      setResponse((await result.json()) as CompatibilityResponse);
      logEvent({ endpointId: endpoint.id, capabilityId: endpoint.capabilityId, eventName: "compatibility_generated" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("결과를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
      logEvent({ endpointId: endpoint.id, capabilityId: endpoint.capabilityId, eventName: "compatibility_generation_failed" });
    } finally { setLoading(false); }
  }

  if (loading) return <main className="insight-page compatibility-theme"><section className="insight-shell"><InsightTopbar endpoint={endpoint} /><LoadingInsight kind="compatibility" /></section></main>;
  if (response) return <CompatibilityResultView endpoint={endpoint} response={response} onReset={() => setResponse(null)} />;

  return (
    <main className="insight-page compatibility-theme">
      <section className="insight-shell">
        <InsightTopbar endpoint={endpoint} />
        <div className="form-hero compatibility-visual">
          <div className="energy-orbs" aria-hidden="true"><i /><i /><b /></div>
          <p className="eyebrow">OUR CHEMISTRY</p>
          <h1>우리 사이의<br />에너지 읽기</h1>
          <p>두 사람의 생년월일을 맞춰, 잘 맞는 점과 조심할 점을 쉽게 보여드려요. 무료예요.</p>
        </div>
        <form className="insight-form compatibility-form" onSubmit={submit}>
          <PersonFields prefix="personA" legend="첫 번째 사람" />
          <div className="between-mark" aria-hidden="true">×</div>
          <PersonFields prefix="personB" legend="두 번째 사람" />
          <PrivacyNote />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-cta" type="submit">우리 둘 궁합 보기 <span>→</span></button>
          <ProcessingNotice />
        </form>
      </section>
    </main>
  );
}

function CompatibilityResultView({ endpoint, response, onReset }: { endpoint: InsightEndpoint; response: CompatibilityResponse; onReset: () => void }) {
  const { result } = response;
  return (
    <main className="insight-page compatibility-theme result-page"><section className="insight-shell">
      <InsightTopbar endpoint={endpoint} />
      <section className="result-hero compatibility-result-visual">
        <div className="energy-orbs large" aria-hidden="true"><i /><i /><b /></div>
        <p className="eyebrow">{result.dateLabel}</p><h1>{result.archetype}</h1><p className="result-headline">{result.headline}</p><ScoreRing score={result.score} label="궁합 지수" />
      </section>
      <section className="summary-card insight-quick-read"><span>✅ 먼저 이것만</span><h2>{result.headline}</h2><p>{result.summary}</p><strong>👉 {result.oneLine}</strong></section>
      <details className="insight-details">
        <summary>궁합 자세히 보기</summary>
        <div className="insight-details-body">
      <div className="metric-grid"><MetricCard icon="✦" title="끌림" {...result.attraction} /><MetricCard icon="◌" title="대화" {...result.communication} /><MetricCard icon="≈" title="생활 리듬" {...result.rhythm} /><MetricCard icon="◇" title="신뢰" {...result.trust} /><MetricCard icon="☼" title="오늘의 두 사람" {...result.today} /></div>
      <section className="why-card"><span>♡ 왜 끌릴까?</span><h2>{result.whyAttracted}</h2></section>
      <section className="relation-list relationship-styles"><p className="eyebrow">연애 스타일</p><h2>우리는 사랑할 때 이래요</h2><ol><li><span>A</span><p>{result.relationshipStyles.personA}</p></li><li><span>B</span><p>{result.relationshipStyles.personB}</p></li></ol></section>
      <section className="relation-list strengths"><p className="eyebrow">좋은 신호</p><h2><i className="heading-signal green" aria-hidden="true" />잘 맞는 점 3가지</h2><ol>{result.strengths.map((item, index) => <li key={item}><span>0{index + 1}</span><p>{item}</p></li>)}</ol></section>
      <section className="relation-list frictions"><p className="eyebrow">주의 신호</p><h2><i className="heading-signal yellow" aria-hidden="true" />조심하면 좋은 점</h2><ol>{result.frictions.map((item, index) => <li key={item}><span>0{index + 1}</span><p>{item}</p></li>)}</ol></section>
      <section className="action-stack"><article className="good"><span>◇ 대화할 때</span><p>{result.conversationTip}</p></article><article className="avoid"><span>↺ 다툰 뒤에는</span><p>{result.repairTip}</p></article><article className="today-together"><span>✦ 오늘 같이 할 것</span><p>{result.todayTogether}</p></article><article className="today-together"><span>⌖ 데이트 추천</span><p>{result.dateIdea}</p></article><article className="one-action"><span>한 줄 결론</span><h2>{result.oneLine}</h2></article></section>
        </div>
      </details>
      <CharacterCard character={response.character} publicId={endpoint.publicId} context={`궁합 결과(${result.dateLabel}): ${result.headline}. ${result.summary} 이 결과를 바탕으로 오늘 실천할 일을 같이 이야기해 줘.`} />
      <button className="secondary-cta" type="button" onClick={onReset}>다른 정보로 다시 보기</button>
    </section></main>
  );
}
