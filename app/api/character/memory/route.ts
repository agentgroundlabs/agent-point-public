import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireCharacterAuth } from "@/lib/character/auth";
import { characterApiError } from "@/lib/character/http";
import { prisma } from "@/lib/prisma";
const schema = z.object({ conversationId: z.string().cuid(), content: z.string().trim().min(1).max(180) }).strict();
export async function GET(request: NextRequest) {
  try {
    const auth = await requireCharacterAuth();
    const conversation = await prisma.characterConversation.findFirst({ where: { id: request.nextUrl.searchParams.get("conversationId") ?? "", userId: auth.userId } });
    if (!conversation) return new NextResponse(null, { status: 404 });
    const facts = await prisma.memoryFact.findMany({ where: { userId: auth.userId, conversationId: conversation.id, characterVersionId: conversation.characterVersionId, deletedAt: null, memoryEpoch: auth.user.memoryEpoch }, select: { id: true, content: true }, orderBy: { createdAt: "desc" }, take: 20 });
    return NextResponse.json({ facts }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return characterApiError(error); }
}
export async function POST(request: NextRequest) {
  try {
    const auth = await requireCharacterAuth(); const input = schema.parse(await request.json());
    const conversation = await prisma.characterConversation.findFirst({ where: { id: input.conversationId, userId: auth.userId } });
    if (!conversation) return new NextResponse(null, { status: 404 });
    const prior = await prisma.memoryFact.findFirst({ where: { userId: auth.userId, conversationId: conversation.id, characterVersionId: conversation.characterVersionId, content: input.content, deletedAt: null } });
    if (!prior) await prisma.memoryFact.create({ data: { userId: auth.userId, conversationId: conversation.id, characterVersionId: conversation.characterVersionId, kind: "user_pinned", content: input.content, memoryEpoch: auth.user.memoryEpoch } });
    return NextResponse.json({ saved: true });
  } catch (error) { return characterApiError(error); }
}
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireCharacterAuth();
    await prisma.memoryFact.updateMany({ where: { id: request.nextUrl.searchParams.get("id") ?? "", userId: auth.userId }, data: { deletedAt: new Date() } });
    return new NextResponse(null, { status: 204 });
  } catch (error) { return characterApiError(error); }
}
