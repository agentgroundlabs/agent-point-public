"use client";

import { useState } from "react";

export function PersonFields({
  prefix,
  legend,
}: {
  prefix: string;
  legend: string;
}) {
  const [unknownTime, setUnknownTime] = useState(false);
  const headingId = `${prefix}-heading`;

  return (
    <section className="person-fields" role="group" aria-labelledby={headingId}>
      <div className="person-fields-heading">
        <h2 id={headingId}>{legend}</h2>
      </div>
      <label className="field">
        <span>생년월일 (양력)</span>
        <input name={`${prefix}.birthDate`} type="date" required />
      </label>
      <div className="field">
        <span>출생시간</span>
        <input
          aria-label={`${legend} 출생시간`}
          disabled={unknownTime}
          name={`${prefix}.birthTime`}
          type="time"
          required={!unknownTime}
        />
        {unknownTime && (
          <input name={`${prefix}.birthTime`} type="hidden" value="unknown" />
        )}
        <label className="unknown-check">
          <input
            checked={unknownTime}
            onChange={(event) => setUnknownTime(event.target.checked)}
            type="checkbox"
          />
          <span>출생시간을 몰라요</span>
        </label>
      </div>
      <div className="field gender-field">
        <span>성별</span>
        <div className="gender-options">
          {[
            ["woman", "여성"],
            ["man", "남성"],
          ].map(([value, label]) => (
            <label key={value}>
              <input name={`${prefix}.gender`} type="radio" value={value} required />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>
      <details className="optional-field">
        <summary>닉네임도 알려줄래요? <small>선택</small></summary>
        <label className="field">
          <span className="sr-only">닉네임</span>
          <input
            name={`${prefix}.nickname`}
            maxLength={20}
            placeholder="결과에서 불러드릴 이름"
            autoComplete="off"
          />
        </label>
      </details>
    </section>
  );
}
