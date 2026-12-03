// One server catalogue. Price changes apply only to new quotes.
export const PRICE_VERSION = "open-trial-2026-10-06-v1";
export const TRIAL_NOTICE = "지금은 POINT 오픈 체험 기간입니다. 지급된 체험P로 고급대화와 장면 사진을 이용할 수 있어요. 실제 결제는 발생하지 않습니다. 정식 서비스에서는 일부 기능이 유료로 제공될 수 있으며, 시작 전에 안내드립니다. 자동으로 결제되거나 유료로 전환되지 않습니다.";
export const products = {
  chat_basic: { name: "일상대화", points: 0, images: 0, replies: 1, enabled: true, specification: "기본 기억과 자연스러운 대화" },
  chat_immersive: { name: "몰입대화", points: 50, images: 0, replies: 1, enabled: true, specification: "감정, 행동과 기억을 반영한 완성 답변 1회" },
  scene_illustration: { name: "장면 일러스트", points: 100, images: 1, replies: 0, enabled: true, specification: "캐릭터의 일러스트 스타일, 1536×1024 정지 이미지 1장" },
  scene_photo: { name: "장면 실사 스냅", points: 300, images: 1, replies: 0, enabled: true, specification: "캐릭터의 실사 스타일, 1536×1024 정지 이미지 1장" },
  scene_editorial: { name: "소장용 장면 화보", points: 500, images: 1, replies: 0, enabled: false, specification: "구도, 입체적 조명과 깊이를 연출한 원생성 1536×1024 이미지 1장, 업스케일 없음" },
  scene_with_me: { name: "나와 함께 찍기", points: 1500, images: 1, replies: 0, enabled: false, specification: "동의한 개인 사진과 캐릭터를 함께 담은 비공개 이미지 1장" },
  character_extra: { name: "캐릭터 외전", points: 1000, images: 1, replies: 10, enabled: false, specification: "외전 1편 + 몰입대화 10회 + 이미지 1장" },
  character_letter: { name: "편지와 기념사진", points: 700, images: 1, replies: 0, enabled: false, specification: "선택한 기억의 편지 1개 + 이미지 1장" },
} as const;
export type ProductCode = keyof typeof products;
export const topups = {
  points_3000: { amount: 3000, points: 3000, name: "3,000 유료P" },
  points_5000: { amount: 5000, points: 5000, name: "5,000 유료P" },
  points_10000: { amount: 10000, points: 10000, name: "10,000 유료P" },
} as const;
export type TopupCode = keyof typeof topups;
export function productEnabled(code: ProductCode) {
  const enabled = products[code].enabled || (process.env.ADVANCED_PRODUCTS_ENABLED === "true" && (process.env.ADVANCED_PRODUCT_CODES??"").split(",").includes(code));
  return enabled && !(code === "scene_illustration" && process.env.RAILWAY_ENVIRONMENT_NAME === "production" && process.env.SCENE_ILLUSTRATION_COST_APPROVED !== "true");
}
export function quoteProduct(code: ProductCode) {
  const product = products[code];
  if (!product || !productEnabled(code)) throw new Error("product_unavailable");
  return { code, ...product, priceVersion: PRICE_VERSION };
}
export function commerceConfig() {
  const mode = process.env.MONETIZATION_MODE ?? "trial";
  const provider = process.env.PAYMENT_PROVIDER_MODE ?? "disabled";
  const environment = provider === "toss_live" ? "live" : "test";
  const production = process.env.RAILWAY_ENVIRONMENT_NAME === "production";
  const keyPrefix = provider === "toss_live" ? "live_" : "test_";
  const keysValid = Boolean(process.env.TOSS_CLIENT_KEY?.startsWith(`${keyPrefix}gck_`) && process.env.TOSS_SECRET_KEY?.startsWith(`${keyPrefix}gsk_`) && process.env.TOSS_MID);
  const approved = process.env.PAYMENT_MERCHANT_APPROVED === "true" && process.env.PAYMENT_POLICIES_APPROVED === "true" && process.env.PAYMENT_POINTS_SALE_APPROVED === "true";
  const payments = mode === "paid" && process.env.PAYMENTS_ENABLED === "true" &&
    ((provider === "mock" && !production && process.env.NODE_ENV !== "production") ||
      (provider === "toss_test" && keysValid && !production) ||
      (provider === "toss_live" && keysValid && approved && process.env.PAYMENT_LIVE_SMOKE_APPROVED === "true"));
  return { mode, provider, environment, production, keysValid, approved, payments,
    paidSpending: mode === "paid" && process.env.PAID_SPENDING_ENABLED === "true",
    origin: process.env.PUBLIC_APP_ORIGIN ?? process.env.POINT_PUBLIC_ORIGIN ?? "http://localhost:3000" };
}
export function requirePayments() { const config = commerceConfig(); if (!config.payments) throw new Error("payments_disabled"); return config; }
