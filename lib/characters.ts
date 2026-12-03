export type CharacterKey = "luna" | "leo" | "moss";
export type AgeBand = "under20" | "20s" | "30s" | "40s" | "50s" | "60plus";

export type CharacterRecommendation = {
  key: CharacterKey;
  name: "루나" | "레오" | "모스";
  line: string;
  reason: string;
};

const characters: Record<CharacterKey, Omit<CharacterRecommendation, "reason">> = {
  luna: {
    key: "luna",
    name: "루나",
    line: "결혼식 날 사라졌다가 호텔 지배인으로 돌아온 전 약혼녀",
  },
  leo: {
    key: "leo",
    name: "레오",
    line: "나를 해고하러 왔다가 과거의 은인을 알아본 새 CEO",
  },
  moss: {
    key: "moss",
    name: "모스",
    line: "독살 스캔들 속 계약결혼을 제안한 재벌가 식물학자",
  },
};

export function getAgeBand(birthDate: string, now = new Date()): AgeBand {
  const [year, month, day] = birthDate.split("-").map(Number);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  const currentMonth = value("month");
  const currentDay = value("day");
  const age = value("year") - year - (currentMonth < month || (currentMonth === month && currentDay < day) ? 1 : 0);
  if (age < 20) return "under20";
  if (age < 30) return "20s";
  if (age < 40) return "30s";
  if (age < 50) return "40s";
  if (age < 60) return "50s";
  return "60plus";
}

export function recommendCharacter(input: {
  ageBand: string;
  archetype: string;
  selectedCapability: "daily_fortune" | "couple_match";
}): CharacterRecommendation {
  const signal = input.archetype.toLocaleLowerCase("ko-KR");
  let key: CharacterKey = "moss";

  if (/달|별|밤|물|감성|고요|공감|luna|moon/.test(signal)) {
    key = "luna";
  } else if (/태양|불|빛|용기|도전|활력|leo|sun/.test(signal)) {
    key = "leo";
  } else if (
    input.selectedCapability === "daily_fortune" &&
    ["under20", "20s"].includes(input.ageBand)
  ) {
    key = "leo";
  }

  const character = characters[key];
  return {
    ...character,
    reason:
      input.selectedCapability === "couple_match"
        ? "둘 사이의 비밀과 질투를 이 이야기 안에서 솔직하게 꺼내보세요."
        : "오늘의 기분을 가장 드라마틱한 세계관에서 이어가 보세요.",
  };
}

export const characterTeasers = Object.values(characters);
