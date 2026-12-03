import { prisma } from "@/lib/prisma";
export function incidentAction(cause: string) {
  if (["billing_or_quota", "billing_hard_limit_reached"].includes(cause)) return "공급자 Billing의 잔액과 한도를 확인하고 필요하면 수동 충전. 자동 충전 없음.";
  if (["invalid_key", "model_access_denied"].includes(cause)) return "서비스 API 키 권한과 모델 접근 설정 확인. 충전 오류로 단정하지 않음.";
  if (cause === "rate_limited") return "호출 속도 제한. 잠시 요청을 줄인 뒤 재시도.";
  return "기존 기록 열람은 유지. 상태와 로그를 확인하고 잠시 후 제한적으로 재시도.";
}
export async function providerFailure(feature: string, cause: string, simulated = false) {
  const key = `${simulated ? "simulation:" : ""}${feature}:${cause}`;
  const old = await prisma.operationalIncident.findUnique({ where: { key } });
  return prisma.operationalIncident.upsert({ where: { key }, create: { key, feature, cause, simulated }, update: { status: "open", lastSeenAt: new Date(), count: { increment: 1 }, ...(old?.status === "recovered" ? { firstSeenAt: new Date(), notifiedAt: null, recoveryNotifiedAt: null, recoveredAt: null } : {}) } });
}
export async function providerRecovered(feature: string, simulated = false) {
  await prisma.operationalIncident.updateMany({ where: { feature, status: "open", simulated }, data: { status: "recovered", recoveredAt: new Date() } });
}
export async function assertProviderAvailable(feature: string) {
  const incident = await prisma.operationalIncident.findFirst({ where: { feature, status: "open", simulated: false, cause: { in: ["invalid_key", "model_access_denied", "billing_or_quota"] }, lastSeenAt: { gt: new Date(Date.now() - 15 * 60_000) } } });
  if (incident) throw new Error("provider_temporarily_paused");
}
