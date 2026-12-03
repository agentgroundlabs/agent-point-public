import { prisma } from "@/lib/prisma";
export function classifyNewTraffic(input: { qa: boolean; bot: boolean; production: boolean; startsAt: Date | null; now: Date }) {
  if (input.qa || !input.production) return "test";
  if (input.bot) return "bot";
  return input.startsAt && input.startsAt <= input.now ? "customer" : "prelaunch";
}
export async function newTrafficClass(qa = false, bot = false) {
  const production=process.env.NODE_ENV === "production";
  if (qa || !production) return "test";
  if (bot) return "bot";
  const pilot = await prisma.pilotConfiguration.findUnique({ where: { id: "ten-room" }, select: { startsAt: true } });
  return classifyNewTraffic({qa,bot,production,startsAt:pilot?.startsAt??null,now:new Date()});
}
