"use client";

import { track } from "@/lib/telemetry-client";
import Link from "next/link";
import { useEffect, useMemo } from "react";
import { logEvent } from "@/lib/client-events";
import { MoodCheckin } from "@/components/mood-checkin";

type Capability = {
  priority: number;
  capability: {
    id: string;
    key: string;
    name: string;
    description: string;
  };
};

type EndpointLanding = {
  id: string;
  publicId: string;
  code: string;
  displayName: string;
  metadata: unknown;
  site: {
    code: string;
    name: string;
  };
  endpointCapabilities: Capability[];
};

type Promotion = {
  badge: string;
  title: string;
  description: string;
  ctaLabel?: string;
  href?: string;
};

const promotionPlaceholder: Promotion = {
  badge: "COMING SOON",
  title: "No25에서 만나는 작은 혜택",
  description: "머무는 동안 가볍게 즐길 프로모션을 준비하고 있어요.",
};

const capabilityIcons: Record<string, string> = {
  couple_match: "♡",
  daily_fortune: "✦",
  local_food: "⌖",
};

const capabilityRoutes: Record<string, string> = {
  couple_match: "compatibility",
  daily_fortune: "fortune",
};

export function LandingExperience({
  endpoint,
}: {
  endpoint: EndpointLanding;
}) {
  const primaryCapabilities = useMemo(
    () =>
      endpoint.endpointCapabilities.filter(
        ({ capability }) => capability.key in capabilityRoutes,
      ),
    [endpoint.endpointCapabilities],
  );
  const promotion = promotionPlaceholder;
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting && e.intersectionRatio >= 0.5) {
        void track("feature_exposed", (e.target as HTMLElement).dataset.feature as "fortune" | "compatibility" | "character"); observer.unobserve(e.target);
      }
    }, { threshold: 0.5 });
    document.querySelectorAll("[data-feature]").forEach(e => observer.observe(e));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    logEvent({
      endpointId: endpoint.id,
      eventName: "endpoint_viewed",
    });
  }, [endpoint.id]);

  function selectCapability(capability: Capability["capability"]) {
    void track("feature_selected", capability.key === "daily_fortune" ? "fortune" : "compatibility");
    logEvent({
      endpointId: endpoint.id,
      capabilityId: capability.id,
      eventName: "capability_selected",
    });
  }

  function selectCharacterTeaser() {
    void track("feature_selected", "character");
    logEvent({ endpointId: endpoint.id, eventName: "character_teaser_selected" });
  }

  return (
    <main className="shell">
      <section className="card landing-card">
        <header className="topbar">
          <p className="brand">POINT</p>
        </header>

        <div className="hero">
          <p className="room-label">{endpoint.site.name}</p>
          <h1>지금 뭐 해볼까요?</h1>
          <p className="lead">바로 해보고 싶은 걸 골라보세요.</p>
          <p className="available-now"><i aria-hidden="true" /> 지금 바로 되는 것</p>
        </div>

        <div className="capability-list" aria-label="할 수 있는 것">
          {primaryCapabilities.map((item) => (
            <Link
              data-feature={item.capability.key === "daily_fortune" ? "fortune" : "compatibility"}
              className={`capability-button primary-capability ${item.capability.key}`}
              key={item.capability.key}
              href={`/e/${endpoint.publicId}/${capabilityRoutes[item.capability.key]}`}
              onClick={() => selectCapability(item.capability)}
            >
              <span className="capability-icon" aria-hidden="true">
                {capabilityIcons[item.capability.key] ?? "✦"}
              </span>
              <span>
                <strong>{item.capability.name}</strong>
                <small>{item.capability.description}</small>
              </span>
              <span className="arrow" aria-hidden="true">
                →
              </span>
              <span className="live-pill">LIVE</span>
            </Link>
          ))}
        </div>

        <section className="character-teaser character-spotlight" aria-labelledby="character-live">
          <div className="character-art" aria-hidden="true" />
          <div className="character-copy">
            <span className="card-status beta">무료 베타</span>
            <p className="character-kicker">CHARACTER CHAT</p>
            <h2 id="character-live">오늘 밤, 내가 주인공인 이야기</h2>
            <p>파혼, 해고, 계약결혼. 첫 장면부터 사건이 터지는 캐릭터와 직접 이야기를 바꿔 보세요.</p>
            <p className="character-continuity">같은 브라우저라면 체크아웃 후에도 계속할 수 있어요.</p>
          </div>
          <Link data-feature="character" className="character-coming" href={`/e/${endpoint.publicId}/character?guide=luna`} onClick={selectCharacterTeaser}>
            캐릭터와 대화하기 <b aria-hidden="true">→</b>
          </Link>
          <small className="character-disclosure">등장인물과 이미지는 AI로 만든 가상 콘텐츠입니다.</small>
        </section>

        <div className="secondary-heading">
          <p className="eyebrow">MORE AT NO25</p>
          <h2>가볍게 더 즐겨보세요</h2>
        </div>

        <div className="engagement-grid">
        <MoodCheckin endpointId={endpoint.id} />

        <section className="engagement-card promotion-slot" aria-labelledby="promotion-title">
          <div className="promotion-mark" aria-hidden="true">%</div>
          <div>
            <span className="card-status">{promotion.badge}</span>
            <p className="engagement-kicker">NO25 SPECIAL</p>
            <h2 id="promotion-title">{promotion.title}</h2>
            <p>{promotion.description}</p>
          </div>
          {promotion.href && promotion.ctaLabel && (
            <a href={promotion.href} onClick={() => logEvent({ endpointId: endpoint.id, eventName: "promotion_selected" })}>{promotion.ctaLabel} <span aria-hidden="true">→</span></a>
          )}
        </section>

        </div>

      </section>
    </main>
  );
}
