import { Solar } from "lunar-typescript";
import type {
  CompatibilityResult,
  FortuneResult,
  FortuneWorkStatus,
  PersonInput,
} from "@/lib/insight-schemas";

type Element = "wood" | "fire" | "earth" | "metal" | "water";
type Polarity = "yang" | "yin";
type Pillar = { gan: string; zhi: string };
type ElementCounts = Record<Element, number>;

export type SajuChart = {
  pillars: {
    year: Pillar;
    month: Pillar;
    day: Pillar;
    time: Pillar | null;
  };
  dayMaster: { gan: string; element: Element; polarity: Polarity };
  elements: ElementCounts;
  birthTimeKnown: boolean;
};

const STEMS: Record<string, { element: Element; polarity: Polarity }> = {
  甲: { element: "wood", polarity: "yang" },
  乙: { element: "wood", polarity: "yin" },
  丙: { element: "fire", polarity: "yang" },
  丁: { element: "fire", polarity: "yin" },
  戊: { element: "earth", polarity: "yang" },
  己: { element: "earth", polarity: "yin" },
  庚: { element: "metal", polarity: "yang" },
  辛: { element: "metal", polarity: "yin" },
  壬: { element: "water", polarity: "yang" },
  癸: { element: "water", polarity: "yin" },
};

const BRANCH_ELEMENTS: Record<string, Element> = {
  子: "water", 丑: "earth", 寅: "wood", 卯: "wood",
  辰: "earth", 巳: "fire", 午: "fire", 未: "earth",
  申: "metal", 酉: "metal", 戌: "earth", 亥: "water",
};

const ELEMENT_SHORT: Record<Element, string> = {
  wood: "꾸준히 크는 성장파",
  fire: "마음이 뜨거운 열정파",
  earth: "든든하게 챙기는 안정파",
  metal: "기준이 분명한 현실파",
  water: "마음을 깊게 읽는 감성파",
};

const BRANCH_STYLE: Record<string, string> = {
  子: "눈치가 빠른 편", 丑: "꾸준히 해내는 편", 寅: "먼저 움직이는 편", 卯: "부드럽게 다가가는 편",
  辰: "큰 그림을 보는 편", 巳: "집중하면 깊이 파는 편", 午: "표현이 솔직한 편", 未: "주변을 편하게 하는 편",
  申: "상황 판단이 빠른 편", 酉: "깔끔하게 정리하는 편", 戌: "약속을 중요하게 보는 편", 亥: "감정을 깊이 느끼는 편",
};

const GENERATES: Record<Element, Element> = {
  wood: "fire", fire: "earth", earth: "metal", metal: "water", water: "wood",
};

const CONTROLS: Record<Element, Element> = {
  wood: "earth", earth: "water", water: "fire", fire: "metal", metal: "wood",
};

const SIX_HARMONY = new Set(["子丑", "寅亥", "卯戌", "辰酉", "巳申", "午未"]);
const CLASHES = new Set(["子午", "丑未", "寅申", "卯酉", "辰戌", "巳亥"]);
const TRINES = [new Set(["申", "子", "辰"]), new Set(["亥", "卯", "未"]), new Set(["寅", "午", "戌"]), new Set(["巳", "酉", "丑"])];

function clamp(score: number) {
  return Math.max(35, Math.min(92, Math.round(score)));
}

function branchRelation(a: string, b: string) {
  const isPair = (pairs: Set<string>) => pairs.has(`${a}${b}`) || pairs.has(`${b}${a}`);
  if (isPair(SIX_HARMONY)) return { kind: "harmony" as const, score: 12 };
  if (isPair(CLASHES)) return { kind: "clash" as const, score: -10 };
  if (a === b) return { kind: "same" as const, score: 3 };
  if (TRINES.some((group) => group.has(a) && group.has(b))) return { kind: "trine" as const, score: 7 };
  return { kind: "neutral" as const, score: 0 };
}

function stemRelation(from: Element, to: Element) {
  if (from === to) return "same" as const;
  if (GENERATES[from] === to) return "from_generates_to" as const;
  if (GENERATES[to] === from) return "to_generates_from" as const;
  if (CONTROLS[from] === to) return "from_controls_to" as const;
  return "to_controls_from" as const;
}

function tenGod(dayMasterGan: string, targetGan: string) {
  const day = STEMS[dayMasterGan];
  const target = STEMS[targetGan];
  const samePolarity = day.polarity === target.polarity;
  const relation = stemRelation(day.element, target.element);
  if (relation === "same") return samePolarity ? "비견" : "겁재";
  if (relation === "from_generates_to") return samePolarity ? "식신" : "상관";
  if (relation === "from_controls_to") return samePolarity ? "편재" : "정재";
  if (relation === "to_controls_from") return samePolarity ? "편관" : "정관";
  return samePolarity ? "편인" : "정인";
}

function parsePillar(value: string): Pillar {
  return { gan: value.slice(0, 1), zhi: value.slice(1, 2) };
}

function emptyElements(): ElementCounts {
  return { wood: 0, fire: 0, earth: 0, metal: 0, water: 0 };
}

function addPillar(elements: ElementCounts, pillar: Pillar) {
  elements[STEMS[pillar.gan].element] += 1;
  elements[BRANCH_ELEMENTS[pillar.zhi]] += 1;
}

export function calculateSajuChart(person: PersonInput): SajuChart {
  const [year, month, day] = person.birthDate.split("-").map(Number);
  const known = person.birthTime !== "unknown";
  const [hour, minute] = known ? person.birthTime.split(":").map(Number) : [12, 0];
  const eightChar = Solar.fromYmdHms(year, month, day, hour, minute, 0)
    .getLunar()
    .getEightChar();
  const pillars = {
    year: parsePillar(eightChar.getYear()),
    month: parsePillar(eightChar.getMonth()),
    day: parsePillar(eightChar.getDay()),
    time: known ? parsePillar(eightChar.getTime()) : null,
  };
  const elements = emptyElements();
  addPillar(elements, pillars.year);
  addPillar(elements, pillars.month);
  addPillar(elements, pillars.day);
  if (pillars.time) addPillar(elements, pillars.time);
  const dayMaster = STEMS[pillars.day.gan];
  return {
    pillars,
    dayMaster: { gan: pillars.day.gan, ...dayMaster },
    elements,
    birthTimeKnown: known,
  };
}

function kstDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day"), hour: value("hour") };
}

function dailyPillar(date: Date) {
  const { year, month, day } = kstDateParts(date);
  return parsePillar(Solar.fromYmdHms(year, month, day, 12, 0, 0).getLunar().getEightChar().getDay());
}

function weakestElement(elements: ElementCounts) {
  return (Object.entries(elements) as [Element, number][]).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))[0][0];
}

function easySentence(value: string) {
  return value.trim().replace(/[.!?]\s+/g, ", ").replace(/[.!?]$/, "");
}

const TEN_GOD_SCORES: Record<string, { love: number; study: number; work: number; money: number; social: number; energy: number }> = {
  비견: { love: 1, study: 3, work: 4, money: 0, social: 5, energy: 6 }, 겁재: { love: -2, study: 1, work: 2, money: -4, social: 2, energy: 5 },
  식신: { love: 5, study: 4, work: 3, money: 3, social: 6, energy: 5 }, 상관: { love: 2, study: 6, work: 4, money: 2, social: 3, energy: 1 },
  편재: { love: 4, study: 1, work: 3, money: 8, social: 7, energy: 2 }, 정재: { love: 3, study: 4, work: 5, money: 9, social: 3, energy: 1 },
  편관: { love: 0, study: 7, work: 6, money: 1, social: 0, energy: -3 }, 정관: { love: 4, study: 8, work: 8, money: 3, social: 4, energy: -1 },
  편인: { love: 0, study: 8, work: 3, money: 0, social: -1, energy: 4 }, 정인: { love: 2, study: 9, work: 5, money: 1, social: 2, energy: 6 },
};

const TEN_GOD_GUIDES: Record<string, { love: string; study: string; work: string; money: string; social: string }> = {
  비견: { love: "괜히 밀고 당기지 말아요. 보고 싶은 마음을 살짝 먼저 건네면 둘 사이 공기가 포근해져요.", study: "오늘은 핑계 금지. 휴대폰을 뒤집고 혼자 문제 푸는 40분부터 확보하세요.", work: "상사 눈치만 보다 내 공을 놓치지 마세요. 맡은 일부터 끝내고 결과를 또렷하게 남겨요.", money: "남이 샀다고 따라 사지 마세요. 오늘 쓸 한도를 지금 메모하고 그 안에서만 결제해요.", social: "주도권을 잡되 다른 사람의 선택도 한 번 묻는 태도가 관계를 살려요." },
  겁재: { love: "서운함 뒤에는 사실 보고 싶은 마음이 숨어 있어요. 자존심 대신 다정한 한 문장을 보내봐요.", study: "남의 점수 볼 시간에 오답 세 개를 다시 푸세요. 오늘 승부는 어제의 나와 보는 거예요.", work: "동료와 공이 섞이면 내 성과가 흐려져요. 역할과 마감은 말로 넘기지 말고 기록해두세요.", money: "더치페이와 공동 결제는 애매하게 넘기지 마세요. 금액과 담당을 결제 전에 정해요.", social: "상대의 속도를 이기려 하기보다 경계를 분명히 하면 오해가 줄어요." },
  식신: { love: "맛있는 것 하나 같이 먹자는 말이 오늘의 설렘 버튼이에요. 가벼운 칭찬도 살포시 얹어봐요.", study: "읽기만 하면 금방 잊어요. 방금 배운 내용을 소리 내어 설명하고 요약 세 줄을 남기세요.", work: "완벽해질 때까지 숨기면 기회도 늦어요. 작은 결과물부터 보여주고 피드백을 선점하세요.", money: "즐거움에도 예산이 필요해요. 갖고 싶은 것 하나만 고르고 나머지는 장바구니에서 빼세요.", social: "편안한 말과 작은 배려가 모임의 분위기를 부드럽게 만들어요." },
  상관: { love: "톡 한 줄에도 설렘 섞인 텐션이 생기는 날이에요. 재치는 살리고, 상대의 콤플렉스는 건드리지 말아요.", study: "쉬운 문제만 반복하면 실력이 안 늘어요. 기출 한 세트를 시간 재고 끝까지 밀어붙이세요.", work: "상사에게 불만만 던지면 손해예요. 문제를 짚되 대안 하나까지 붙여서 판을 가져오세요.", money: "혹하는 제안일수록 숫자가 답이에요. 수수료·해지 조건·총액 세 가지를 직접 확인하세요.", social: "솔직한 표현 뒤에 질문을 하나 덧붙이면 날카로움을 줄일 수 있어요." },
  편재: { love: "새로운 인연이 스칠 틈이 있어요. 눈이 마주쳤다면 웃어주고, 약속은 흐리지 말고 날짜까지 잡아봐요.", study: "자료만 모으다 하루 끝내지 마세요. 시험 범위에 들어가는 것부터 30분 집중해서 끝내요.", work: "인맥은 명함 수가 아니라 후속 연락에서 갈려요. 오늘 만난 사람에게 먼저 한 줄 보내세요.", money: "돈 될 것 같은 말보다 잃을 수 있는 금액부터 보세요. 오늘은 손실 한도를 먼저 적어요.", social: "새로운 사람에게 먼저 말을 걸면 뜻밖의 정보와 연결이 생길 수 있어요." },
  정재: { love: "화려한 말보다 제시간에 오는 사람이 더 설레는 날이에요. 약속 하나를 예쁘게 지켜줘요.", study: "계획표만 꾸미지 말고 정한 분량을 끝내세요. 기본 문제 실수부터 확실히 잡아요.", work: "상사도 결국 숫자와 마감을 봐요. 한 일을 수치로 정리해 먼저 보고하세요.", money: "통장 잔액을 외면하지 마세요. 자동결제 하나를 점검하고 큰 구매는 24시간 미뤄요.", social: "작은 약속을 지키는 모습이 말보다 빠르게 신뢰를 쌓아줘요." },
  편관: { love: "마음을 빨리 확인받고 싶어도 서두르지 말아요. 상대가 편히 다가올 작은 여백을 남겨줘요.", study: "실전처럼 해야 점수가 움직여요. 타이머를 켜고 한 세트, 채점까지 오늘 끝내세요.", work: "급한 상사의 속도에 끌려가다 번아웃 오기 쉬워요. 우선순위를 되묻고 무리한 마감은 협상하세요.", money: "불안할 때 누르는 결제 버튼이 가장 비싸요. 계약과 큰 지출은 오늘 한 번 더 검토하세요.", social: "단호함은 도움이 되지만 명령처럼 들리지 않도록 이유를 짧게 설명해보세요." },
  정관: { love: "애매한 사이에도 따뜻한 다음 장면이 필요해요. 다음에 만날 날짜를 다정하게 먼저 꺼내봐요.", study: "계획과 실제 공부 시간이 다르면 계획이 틀린 거예요. 오늘 공부 시간을 재고 부족한 만큼 채우세요.", work: "마감 지키는 사람이 결국 신뢰를 가져가요. 중요한 보고부터 끝내고 상사의 확인을 받아요.", money: "고정비는 조용히 돈을 새게 해요. 안 쓰는 구독 하나를 오늘 바로 정리하세요.", social: "예의와 일관성이 강점이지만 상대에게 같은 기준을 강요하지는 마세요." },
  편인: { love: "혼자 상상한 답보다 상대의 한마디가 더 정확해요. 궁금한 마음을 부드럽게 물어봐요.", study: "어려운 문제에 빠지는 건 좋지만 기본을 버리면 점수가 흔들려요. 개념 20분 뒤 고난도로 가세요.", work: "자료만 파다가 타이밍을 놓치지 마세요. 핵심 가설 하나를 뽑아 동료에게 바로 보여줘요.", money: "이해 못 한 상품에는 돈을 넣지 마세요. 설명을 한 문장으로 못 하겠다면 결제를 미뤄요.", social: "혼자 생각할 시간을 확보하되 답을 늦게 주는 이유는 미리 알려주세요." },
  정인: { love: "해결책보다 ‘그랬구나’ 한마디가 사랑스럽게 닿는 날이에요. 오늘은 끝까지 들어줘요.", study: "새 책 펼칠 때가 아니에요. 오답과 핵심 개념을 다시 보고 아는 문제는 절대 틀리지 마세요.", work: "모르는 걸 숨기면 일이 더 커져요. 자료를 정리한 뒤 도움을 정확히 요청하세요.", money: "필요와 위로 소비를 구분해요. 사고 싶은 이유를 적고 생활에 필요한 것부터 결제하세요.", social: "조언보다 공감을 먼저 건네면 믿고 기대는 관계가 자연스럽게 생겨요." },
};

const FORTUNE_COPY: Record<string, { headline: string; summary: string; action: string }> = {
  비견: { headline: "오늘, 내 선택이 판을 바꿔요", summary: "남의 속도에 끌려가지 않는 순간, 복잡했던 선택 하나가 거짓말처럼 단순해져요.", action: "오늘 할 일의 우선순위를 세 개만 적어보세요." },
  겁재: { headline: "사소한 경쟁이 불붙기 전, 선을 그어요", summary: "괜한 비교에 말려들면 내 시간과 돈만 새요. 오늘은 이길 일보다 지킬 것을 먼저 골라요.", action: "즉흥 약속이나 소비 전에 한 번만 멈춰보세요." },
  식신: { headline: "말 한마디가 기회를 끌어당기는 날", summary: "재미있게 던진 한마디, 가볍게 나눈 한 끼가 생각보다 큰 연결로 번질 수 있어요.", action: "좋아하는 사람과 맛있는 한 끼를 나눠보세요." },
  상관: { headline: "참았던 한마디가 흐름을 뒤집는 날", summary: "다들 지나친 문제를 먼저 짚으면 시선이 당신에게 모여요. 단, 독설보다 대안이 더 세요.", action: "떠오른 아이디어를 짧은 메모로 남겨보세요." },
  편재: { headline: "예상 밖 연락에서 기회가 튀어나와요", summary: "스쳐 갈 뻔한 사람과 정보가 오늘의 변수예요. 반갑게 받되, 조건 확인은 냉정하게 해요.", action: "새 제안은 열어두되 조건을 한 줄로 정리해보세요." },
  정재: { headline: "놓친 돈과 기회를 다시 챙기는 날", summary: "대박보다 새는 돈을 막는 쪽이 오늘의 승부예요. 작은 정리가 뜻밖의 여유를 만들어요.", action: "미뤄둔 결제나 정산 하나를 끝내보세요." },
  편관: { headline: "정면승부가 필요한 순간이 와요", summary: "피하고 싶던 일이 오히려 오늘의 무대가 될 수 있어요. 힘은 세게, 속도는 영리하게 써요.", action: "가장 어려운 일을 25분만 집중해보세요." },
  정관: { headline: "오늘의 신뢰가 다음 기회를 예약해요", summary: "화려한 한 방보다 약속을 지키는 사람이 마지막에 웃어요. 중요한 일부터 깔끔하게 끝내요.", action: "오늘 지킬 약속 하나를 먼저 확정하세요." },
  편인: { headline: "뜻밖의 힌트가 판을 바꾸는 날", summary: "남들이 넘긴 단서 하나가 당신 눈에는 걸릴 수 있어요. 깊게 보되, 생각만 하다 타이밍은 놓치지 마요.", action: "새로운 글이나 음악을 십 분만 탐색해보세요." },
  정인: { headline: "오늘은 내 편이 가까워지는 날", summary: "혼자 버티던 일에 뜻밖의 도움 손길이 들어올 수 있어요. 괜찮은 척 말고 필요한 걸 정확히 말해요.", action: "도움이 된 사람에게 짧게 안부를 전해보세요." },
};

const LUCKY: Record<Element, { color: string; keyword: string; action: string }> = {
  wood: { color: "세이지 그린", keyword: "성장", action: "새로운 길로 짧게 걸어보기" },
  fire: { color: "코랄 레드", keyword: "표현", action: "마음을 한 문장으로 먼저 말하기" },
  earth: { color: "샌드 베이지", keyword: "정돈", action: "눈앞의 공간 한 곳 정리하기" },
  metal: { color: "펄 화이트", keyword: "선택", action: "불필요한 알림 하나 끄기" },
  water: { color: "딥 네이비", keyword: "유연함", action: "물 한 잔과 함께 천천히 시작하기" },
};

const DAILY_KEYWORD: Record<ReturnType<typeof stemRelation>, string> = {
  same: "채우기",
  from_generates_to: "표현",
  to_generates_from: "도움받기",
  from_controls_to: "정리",
  to_controls_from: "속도 조절",
};

function workGuideForStatus(base: string, status: FortuneWorkStatus, god: string) {
  if (status === "employed") return base;
  if (status === "job_seeking") {
    const guides: Record<string, string> = {
      비견: "남들 스펙만 보다가 내 강점을 잊지 마세요. 이력서 첫 세 줄에 잘하는 일을 숫자로 써보세요.",
      겁재: "지원자 수에 겁먹지 마세요. 오늘 공고 하나를 골라 요구 조건과 내 경험을 정확히 맞춰 제출해요.",
      식신: "완벽한 공고만 기다리면 기회가 늦어요. 관심 회사 한 곳에 포트폴리오나 이력서를 먼저 보내보세요.",
      상관: "뻔한 자기소개서는 묻혀요. 지원할 회사의 문제를 바꾼 경험 하나를 첫 문장에 세게 꺼내세요.",
      편재: "숨은 채용은 사람을 타고 와요. 아는 사람 한 명에게 구직 중이라고 솔직히 알리고 정보를 물어봐요.",
      정재: "취업운도 지원해야 움직여요. 조건 맞는 공고 하나를 골라 오늘 마감까지 제출하세요.",
      편관: "압박감에 아무 데나 넣지 마세요. 꼭 원하는 조건 세 가지를 정하고 맞는 곳에 집중 지원해요.",
      정관: "기본이 강한 날이에요. 이력서 오탈자와 경력 날짜를 고친 뒤 공고 한 곳에 제대로 지원하세요.",
      편인: "자료 조사만 하다 지원을 미루지 마세요. 업계 질문 하나를 정리해 현직자에게 짧게 물어봐요.",
      정인: "혼자 끙끙대지 마세요. 이력서를 믿을 만한 사람 한 명에게 보여주고 냉정한 피드백을 받아요.",
    };
    return guides[god];
  }
  if (status === "student") {
    return "학교 안에서만 기다리지 마세요. 관심 직무의 인턴, 대외활동, 아르바이트 공고 하나를 직접 찾아 저장해요.";
  }
  return "새 일을 원한다면 막연히 기다리지 마세요. 하고 싶은 일 세 가지와 가능한 조건을 적고 공고 하나를 직접 찾아봐요.";
}

function scoreHook(kind: "love" | "study" | "money" | "social" | "energy", score: number) {
  const level = score >= 80 ? "high" : score >= 65 ? "mid" : "low";
  const hooks = {
    love: {
      high: "오늘 연애 쪽에 초록불이 켜졌어요",
      mid: "은근한 호감 신호가 숨어 있어요",
      low: "괜한 밀당이 마음을 엇갈리게 할 수 있어요",
    },
    study: {
      high: "집중력이 제대로 물리는 날이에요",
      mid: "지금 시작하면 공부 흐름을 잡을 수 있어요",
      low: "오늘 미루면 할 일이 두 배로 보여요",
    },
    money: {
      high: "돈의 흐름을 잡을 찬스가 보여요",
      mid: "버는 것보다 새는 돈을 막는 게 이득이에요",
      low: "오늘 지갑을 노리는 유혹이 꽤 세요",
    },
    social: {
      high: "사람 하나가 뜻밖의 문을 열어줄 수 있어요",
      mid: "오늘 대화에는 숨은 힌트가 있어요",
      low: "말 한마디가 오해로 번지기 쉬워요",
    },
    energy: {
      high: "오늘 텐션은 오래 끌고 갈 만해요",
      mid: "오후까지 갈 힘을 미리 아껴둬요",
      low: "방전 신호를 무시하면 저녁이 힘들어요",
    },
  } as const;
  return hooks[kind][level];
}

function workHook(status: FortuneWorkStatus, score: number) {
  const high = score >= 80;
  const low = score < 65;
  if (status === "job_seeking") return high ? "채용운이 움직일 때는 먼저 지원한 사람이 유리해요" : low ? "기다리기만 하면 좋은 공고도 스쳐 가요" : "이력서 한 장이 예상 밖의 문을 두드릴 수 있어요";
  if (status === "student") return high ? "교실 밖 기회가 먼저 눈에 들어오는 날이에요" : low ? "진로 고민만 하다 기회를 놓치기 쉬워요" : "작은 경험 하나가 다음 선택을 바꿀 수 있어요";
  if (status === "other") return high ? "새 일의 문이 열릴 만한 단서가 보여요" : low ? "막연히 기다리면 흐름이 그대로 멈춰요" : "뜻밖의 일자리가 관심 밖에서 보일 수 있어요";
  return high ? "상사보다 먼저 판을 읽을 타이밍이에요" : low ? "동료의 말 한마디에 휘둘리면 손해예요" : "조용한 주도권 싸움에서 한 발 앞설 수 있어요";
}

function dramaticMetric(hook: string, guide: string) {
  return `${hook}: ${easySentence(guide)}.`;
}

export function generateDeterministicFortune(person: PersonInput, now = new Date(), workStatus: FortuneWorkStatus = "other"): FortuneResult {
  const chart = calculateSajuChart(person);
  const today = dailyPillar(now);
  const kst = kstDateParts(now);
  const god = tenGod(chart.dayMaster.gan, today.gan);
  const branch = branchRelation(chart.pillars.day.zhi, today.zhi);
  const timeRelation = chart.pillars.time ? branchRelation(chart.pillars.time.zhi, today.zhi).score * 0.25 : 0;
  const weak = weakestElement(chart.elements);
  const todayElement = STEMS[today.gan].element;
  const support = todayElement === weak ? 4 : 0;
  const base = 64 + branch.score + support;
  const category = TEN_GOD_SCORES[god];
  const guide = TEN_GOD_GUIDES[god];
  const love = clamp(base + category.love);
  const study = clamp(base + category.study + timeRelation);
  const work = clamp(base + category.work + timeRelation * 0.5);
  const money = clamp(base + category.money);
  const social = clamp(base + category.social + branch.score * 0.2);
  const energy = clamp(base + category.energy + (chart.birthTimeKnown ? 1 : 0));
  const overallScore = clamp(love * 0.2 + study * 0.17 + work * 0.18 + money * 0.14 + social * 0.14 + energy * 0.17);
  const copy = FORTUNE_COPY[god];
  const easyType = `${ELEMENT_SHORT[chart.dayMaster.element]}, ${BRANCH_STYLE[chart.pillars.day.zhi]}`;
  const dailyLucky = LUCKY[todayElement];
  const lucky = {
    color: dailyLucky.color,
    keyword: DAILY_KEYWORD[stemRelation(weak, todayElement)],
    action: dailyLucky.action,
  };
  const periodInputs = [
    { period: "morning" as const, hour: 8, label: "아침", action: "가장 중요한 한 가지를 먼저 정해보세요." },
    { period: "afternoon" as const, hour: 14, label: "오후", action: "확인할 일은 말보다 기록으로 남겨보세요." },
    { period: "evening" as const, hour: 20, label: "저녁", action: "오늘의 감정과 지출을 짧게 정리해보세요." },
  ];
  const timeFlow = periodInputs.map((period) => {
    const pillar = parsePillar(Solar.fromYmdHms(kst.year, kst.month, kst.day, period.hour, 0, 0).getLunar().getEightChar().getTime());
    const periodRelation = branchRelation(chart.pillars.day.zhi, pillar.zhi);
    const tone = periodRelation.kind === "clash"
      ? "속도를 조금 낮추고 재확인하면 실수를 줄일 수 있어요."
      : periodRelation.kind === "harmony" || periodRelation.kind === "trine"
        ? "사람과 정보가 자연스럽게 맞물리기 쉬운 구간이에요."
        : period.action;
    return { period: period.period, text: `${period.label}: ${tone}` };
  });
  const currentPeriod = kst.hour < 12 ? "morning" as const : kst.hour < 18 ? "afternoon" as const : "evening" as const;
  const currentGuide = `지금 추천: ${timeFlow.find((item) => item.period === currentPeriod)!.text}`;
  return {
    dateLabel: `${kst.year}년 ${kst.month}월 ${kst.day}일`,
    archetype: easyType,
    headline: copy.headline,
    summary: copy.summary,
    overallScore,
    love: { score: love, text: dramaticMetric(scoreHook("love", love), guide.love) },
    study: { score: study, text: dramaticMetric(scoreHook("study", study), guide.study) },
    work: { score: work, text: dramaticMetric(workHook(workStatus, work), workGuideForStatus(guide.work, workStatus, god)) },
    money: { score: money, text: dramaticMetric(scoreHook("money", money), guide.money) },
    social: { score: social, text: dramaticMetric(scoreHook("social", social), guide.social) },
    energy: { score: energy, text: dramaticMetric(scoreHook("energy", energy), `${lucky.action}만 해도 기분 전환에 도움이 돼요`) },
    currentPeriod,
    currentGuide,
    timeFlow,
    lucky: { ...lucky, action: lucky.action },
    avoid: branch.kind === "clash" ? "첫 반응만 보고 바로 결론 내리지 않기" : "할 일을 한꺼번에 너무 많이 늘리지 않기",
    todayAction: copy.action,
  };
}

function complementScore(a: ElementCounts, b: ElementCounts) {
  const elements = Object.keys(a) as Element[];
  const needFromB = elements.filter((element) => a[element] <= 1 && b[element] >= 2).length;
  const needFromA = elements.filter((element) => b[element] <= 1 && a[element] >= 2).length;
  return Math.min(10, (needFromA + needFromB) * 2.5);
}

function stemCompatibility(a: SajuChart, b: SajuChart) {
  const relation = stemRelation(a.dayMaster.element, b.dayMaster.element);
  if (relation === "same") return { score: 5, text: "두 일간이 같은 오행이라 서로의 기본 반응을 알아보기 쉬우며" };
  if (relation.includes("generates")) return { score: 9, text: "한쪽 기운이 다른 쪽을 생해 자연스러운 지원 흐름이 생기며" };
  return { score: -2, text: "두 일간 사이에 극의 긴장이 있어 역할과 경계를 분명히 할수록 좋고" };
}

function relationCopy(kind: ReturnType<typeof branchRelation>["kind"]) {
  return {
    harmony: { communication: "말을 길게 설명하지 않아도 의도를 빠르게 맞추는 편이에요.", rhythm: "함께 정한 일정을 자연스럽게 이어가기 쉬운 조합이에요.", friction: "익숙함 때문에 중요한 확인을 생략하지 않도록 해보세요." },
    trine: { communication: "관심사가 만나는 순간 대화의 속도가 빠르게 붙는 편이에요.", rhythm: "같은 목표를 정하면 서로 다른 역할도 한 방향으로 모이기 쉬워요.", friction: "비슷한 방향만 보다가 현실적인 세부 조건을 놓치지 않도록 해보세요." },
    clash: { communication: "말의 속도와 결론 내리는 방식이 달라 한 번 더 번역이 필요해요.", rhythm: "각자의 혼자 있는 시간과 움직이는 시간을 먼저 나누는 편이 좋아요.", friction: "감정이 올라올 때 결론부터 내리면 의견 차이가 더 커질 수 있어요." },
    same: { communication: "비슷한 반응을 알아보기 쉽지만 서로 먼저 말하기를 기다릴 수 있어요.", rhythm: "편한 루틴을 빠르게 만들 수 있어 의식적으로 새 자극을 더해보세요.", friction: "서로 같은 생각일 거라 단정하고 설명을 건너뛰지 않도록 해보세요." },
    neutral: { communication: "상대의 표현 방식을 질문으로 확인할수록 대화가 선명해져요.", rhythm: "다른 생활 속도를 존중하면 각자의 장점이 더 잘 드러나요.", friction: "좋은 의도라도 상대의 속도를 대신 정하면 피로가 쌓일 수 있어요." },
  }[kind];
}

function compatibilityArchetype(kind: ReturnType<typeof branchRelation>["kind"], complement: number) {
  if (kind === "harmony") return "맞물리는 두 개의 궤도";
  if (kind === "trine") return "같은 방향을 보는 두 별";
  if (kind === "clash") return "서로를 깨우는 두 파동";
  if (complement >= 7.5) return "빈 곳을 채우는 두 빛";
  return "다른 속도로 걷는 두 사람";
}

function easyRelationSummary(kind: ReturnType<typeof branchRelation>["kind"]) {
  return {
    harmony: "말하지 않아도 통하는 순간이 많은 사이예요.",
    trine: "같은 목표가 생기면 빠르게 가까워지는 사이예요.",
    clash: "속도는 다르지만 서로에게 새 자극을 주는 사이예요.",
    same: "닮아서 편하고, 닮아서 먼저 말하길 기다릴 수 있는 사이예요.",
    neutral: "서로 다른 점을 하나씩 알아갈수록 재미있는 사이예요.",
  }[kind];
}

const RELATIONSHIP_STYLE: Record<Element, string> = {
  wood: "함께 성장할 계획이 보일 때 호감을 표현하고, 관계에서도 다음 단계를 중요하게 여기는 편이에요.",
  fire: "반응과 표현이 분명할수록 애정을 느끼며, 함께 즐거운 경험을 만드는 데 강점이 있어요.",
  earth: "꾸준한 연락과 생활 속 배려에서 안정감을 느끼고, 약속을 오래 지키는 편이에요.",
  metal: "관계의 기준과 신뢰를 중요하게 여기며, 말보다 책임 있는 행동으로 마음을 보여주는 편이에요.",
  water: "감정의 결을 세심하게 읽고 깊은 대화를 원하지만, 혼자 정리할 시간도 필요한 편이에요.",
};

export function generateDeterministicCompatibility(personA: PersonInput, personB: PersonInput, now = new Date()): CompatibilityResult {
  const a = calculateSajuChart(personA);
  const b = calculateSajuChart(personB);
  const kst = kstDateParts(now);
  const todayPillar = dailyPillar(now);
  const dayBranch = branchRelation(a.pillars.day.zhi, b.pillars.day.zhi);
  const monthBranch = branchRelation(a.pillars.month.zhi, b.pillars.month.zhi);
  const yearBranch = branchRelation(a.pillars.year.zhi, b.pillars.year.zhi);
  const stems = stemCompatibility(a, b);
  const complement = complementScore(a.elements, b.elements);
  const attraction = clamp(62 + dayBranch.score + stems.score + complement * 0.5);
  const communication = clamp(61 + stems.score + monthBranch.score * 0.5 + complement * 0.6);
  const rhythm = clamp(60 + monthBranch.score + dayBranch.score * 0.4 + complement * 0.5);
  const trust = clamp(63 + yearBranch.score * 0.6 + stems.score * 0.5 + complement * 0.7);
  const todayA = branchRelation(a.pillars.day.zhi, todayPillar.zhi);
  const todayB = branchRelation(b.pillars.day.zhi, todayPillar.zhi);
  const todayScore = clamp(64 + (todayA.score + todayB.score) * 0.5 + complement * 0.4);
  const score = clamp(attraction * 0.3 + communication * 0.25 + rhythm * 0.2 + trust * 0.25);
  const copy = relationCopy(dayBranch.kind);
  const baseArchetype = compatibilityArchetype(dayBranch.kind, complement);
  const pair = `${ELEMENT_SHORT[a.dayMaster.element]} + ${ELEMENT_SHORT[b.dayMaster.element]}`;
  const archetype = baseArchetype;
  const elementRelation = stemRelation(a.dayMaster.element, b.dayMaster.element);
  const attractionCopy = elementRelation === "same"
    ? "익숙한 반응에서 편안함을 느끼는 조합이에요. 서로 먼저 표현하길 기다린다면 오늘은 한 사람이 먼저 약속을 제안해 보세요."
    : elementRelation.includes("generates")
      ? "한 사람의 아이디어에 다른 사람이 힘을 보태기 쉬운 조합이에요. 작은 계획을 함께 실행할 때 매력이 더 드러날 수 있어요."
      : "원하는 방향이 달라 처음에는 긴장감이 생길 수 있어요. 누가 이기는지보다 각자 양보하기 어려운 기준을 먼저 나눠 보세요.";
  const monthCopy = relationCopy(monthBranch.kind);
  const yearCopy = relationCopy(yearBranch.kind);
  const dailyClash = todayA.kind === "clash" || todayB.kind === "clash";
  const complementary = complement >= 5;
  return {
    dateLabel: `${kst.year}년 ${kst.month}월 ${kst.day}일`, archetype,
    headline: dayBranch.kind === "harmony" ? "애쓰지 않아도 편안한 순간이 생기는 사이" : dayBranch.kind === "clash" ? "속도가 다를수록 약속이 필요한 사이" : dayBranch.kind === "same" ? "닮은 만큼 먼저 표현하면 좋은 사이" : "함께 해보며 서로의 방식을 알아가는 사이",
    score,
    summary: `${pair}. ${easyRelationSummary(dayBranch.kind)} ${complementary ? "한쪽이 약한 부분을 다른 쪽이 채우는 신호도 보여요." : "서로에게 기대할 역할을 구체적으로 정하면 더 편해질 수 있어요."}`,
    attraction: { score: attraction, text: attractionCopy },
    communication: { score: communication, text: `${copy.communication} ${monthBranch.kind === "clash" ? "특히 일정이나 연락 빈도는 느낌으로 추측하지 말고 숫자로 정해 보세요." : "오늘 있었던 일 하나와 그때의 기분을 나란히 말해 보세요."}` },
    rhythm: { score: rhythm, text: monthCopy.rhythm },
    trust: { score: trust, text: yearBranch.kind === "clash" ? "오래 익숙해진 기준이 다를 수 있어요. 약속이 어긋났을 때 그 이유를 확인하고 다음 약속을 더 작게 잡아 보세요." : yearBranch.kind === "same" ? "비슷한 기준은 편하지만 말하지 않아도 알 거라는 기대가 생길 수 있어요. 중요한 약속은 서로 다시 확인해 주세요." : "약속을 지키는 방식에서 신뢰가 쌓이는 조합이에요. 큰 다짐보다 이번 주에 가능한 배려 하나를 정해 보세요." },
    today: { score: todayScore, text: dailyClash ? "오늘은 한쪽의 반응이 평소보다 급해질 수 있는 신호예요. 답을 바로 정하기보다 잠깐 쉬고 원하는 것을 하나씩 말해 보세요." : todayA.kind === "harmony" || todayB.kind === "harmony" ? "오늘은 함께 움직일 계기를 만들기 좋은 흐름이에요. 미뤄 둔 가벼운 약속 하나를 실행해 보세요." : "오늘은 각자의 일정을 먼저 맞춘 뒤 짧게 만나는 계획이 부담을 줄여줘요." },
    whyAttracted: elementRelation === "same" ? "표현하지 않아도 익숙하게 느껴지는 반응이 관심의 시작이 될 수 있어요." : elementRelation.includes("generates") ? "내가 시작한 것을 상대가 이어주거나, 상대에게 필요한 것을 내가 해낼 때 호감이 자라기 쉬워요." : "내게 없는 단호함이나 다른 판단 방식이 처음에는 매력으로 느껴질 수 있어요. 그 차이를 바꾸려 하지는 마세요.",
    relationshipStyles: { personA: RELATIONSHIP_STYLE[a.dayMaster.element], personB: RELATIONSHIP_STYLE[b.dayMaster.element] },
    strengths: [copy.communication, complementary ? "서로 덜 익숙한 역할을 나누면 한쪽에 일이 몰리는 것을 줄일 수 있어요." : "역할을 미리 정해두면 비슷한 장점을 경쟁 없이 함께 쓸 수 있어요.", yearCopy.rhythm],
    frictions: [copy.friction, monthBranch.kind === "clash" ? "생활 속도가 달라 연락이 늦는 것을 무관심으로 받아들일 수 있어요." : "편해질수록 일정이나 비용처럼 구체적인 확인을 미루지 않는 게 좋아요."],
    conversationTip: dayBranch.kind === "same" ? "상대가 먼저 말할 때까지 기다리기보다 내가 원하는 것 하나를 먼저 꺼내 보세요." : dayBranch.kind === "clash" ? "결론을 반박하기 전에 ‘네가 가장 신경 쓰는 건 이거야?’라고 확인해 보세요." : "상대가 말한 일을 한 문장으로 받아준 뒤, 조언이 필요한지 먼저 물어보세요.",
    repairTip: dayBranch.kind === "clash" ? "20분만 각자 쉬고, 있었던 일 → 내 기분 → 바라는 점 순서로 말해보세요." : "누가 맞는지 정하기 전에 상대 말을 한 문장으로 다시 확인해보세요.",
    dateIdea: monthBranch.kind === "clash" ? "각자 좋아하는 간식 하나씩 고르고, 오래 걷기보다 짧게 쉬어갈 곳을 정해보세요." : elementRelation === "same" ? "둘 다 익숙한 장소에 가되, 평소 안 고르던 메뉴 하나만 함께 시도해보세요." : "처음 가는 동네에서 각자 들를 곳 하나씩 골라 번갈아 안내해보세요.",
    todayTogether: dailyClash ? "오늘은 짧게 산책하고 메뉴 하나만 같이 정해보세요." : "서로 좋아하는 것 하나씩 추천하고, 둘 다 괜찮은 한 가지를 골라보세요.",
    oneLine: dayBranch.kind === "same" ? "닮았다는 안심에 표현까지 맡기지 마세요." : complementary ? "다름을 역할로 나누면 서로의 빈 곳이 장점이 될 수 있어요." : "같아지려 하기보다 서로의 속도를 알아가는 쪽이 편해요.",
  };
}
