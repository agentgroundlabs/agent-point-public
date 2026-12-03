import { prisma } from "@/lib/prisma";
import { getUsage } from "@/lib/character/usage";
// Deterministic first-line support is available even while the AI provider is down.
// OpenClaw reviews escalations through the authenticated operations API, never executes customer prose.
export async function answerSupportTicket(ticketId: string) {
  const ticket = await prisma.supportTicket.findUniqueOrThrow({ where: { id: ticketId } });
  const key = `auto-support-v2:${ticket.id}`;
  const usage = await getUsage(ticket.userId);
  const ordinary = ticket.category === "usage";
  const answer = ordinary
    ? `무료 체험은 한국 시간 자정에 갱신돼요. 오늘 대화 ${usage.messages.used}/${usage.messages.limit}회, 사진 ${usage.images.used}/${usage.images.limit}장을 사용했어요. 상품별 가격은 사진 버튼과 체험P 화면에서 확인할 수 있고, 이미 받은 사진은 다시 봐도 차감하지 않아요. 실제 결제는 없어요. 기록에 문제가 있다고 느끼면 문의번호와 함께 추가 문의를 남겨 주세요.`
    : "문의를 접수했어요. 계정, 사진, 개인정보 또는 안전 문제는 기록을 확인한 뒤 답변할게요. 같은 브라우저에서 ‘문의 내역과 답변’을 열면 확인할 수 있어요. 비밀번호나 복구코드를 문의에 적지 마세요.";
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${ticket.id} FOR UPDATE`;
    if (await tx.supportAudit.findUnique({ where: { idempotencyKey: key } })) return;
    await tx.supportMessage.create({ data: { ticketId, actorType: "system", content: answer } });
    await tx.supportTicket.update({ where: { id: ticketId }, data: { status: ordinary ? "answered" : "needs_human", priority: ticket.category === "safety" ? "high" : "normal" } });
    await tx.supportAudit.create({ data: { ticketId, actor: "support-policy-v2", action: ordinary ? "auto_answer" : "escalate", reason: ordinary ? "verified_account_usage" : "requires_verified_investigation", policyVersion: "support-v2", idempotencyKey: key } });
  });
}
