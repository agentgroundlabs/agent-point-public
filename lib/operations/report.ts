import { growthReport } from "@/lib/growth/report";
import { summarizeIntentSurveys } from "@/lib/character/survey-report";
import { prisma } from "@/lib/prisma";
import { kstParts } from "@/lib/character/usage";
export async function operationsReport(days = 30) {
  const since = new Date(Date.now() - Math.min(90, Math.max(1, Number.isFinite(days) ? days : 30)) * 86400000);
  const [daily, retention, funnel, characters, costs, pilot, runs, incidents, cs, photos, sessionCosts, firstSessionFunnel] = await Promise.all([
    prisma.$queryRaw`SELECT * FROM point_daily_features WHERE day_kst >= (${since} AT TIME ZONE 'Asia/Seoul')::date ORDER BY day_kst DESC,feature`,
    prisma.$queryRaw`SELECT * FROM point_retention ORDER BY cohort,retention_day`,
    prisma.$queryRaw`SELECT * FROM point_funnel`,
    prisma.$queryRaw`SELECT * FROM point_character_performance`,
    prisma.$queryRaw`SELECT day_kst,category,model_id,traffic_class,sum(calls) AS calls,sum(estimated_usd) AS estimated_usd FROM point_cost_by_user_feature WHERE day_kst >= (${since} AT TIME ZONE 'Asia/Seoul')::date GROUP BY day_kst,category,model_id,traffic_class ORDER BY day_kst DESC`,
    prisma.pilotConfiguration.findUnique({ where: { id: "ten-room" } }),
    prisma.operationRun.findMany({ orderBy: { startedAt: "desc" }, take: 12 }),
    prisma.operationalIncident.findMany({ where: { status: "open" }, take: 30 }),
    prisma.supportTicket.groupBy({ by: ["category","status"], _count: true }),
    prisma.photoRequest.groupBy({ by: ["status","source"], where: { createdAt: { gte: since } }, _count: true }),
    prisma.$queryRaw`SELECT day_kst,traffic_class,count(DISTINCT session_id) AS sessions,sum(estimated_usd) AS estimated_usd,count(*) FILTER (WHERE session_id IS NULL) AS unattributed_calls FROM point_cost_by_session WHERE day_kst >= (${since} AT TIME ZONE 'Asia/Seoul')::date GROUP BY day_kst,traffic_class`,
    prisma.$queryRaw`SELECT * FROM point_first_session_funnel`,
  ]);
  const surveyEvents = await prisma.characterEvent.findMany({ where: {
    eventName: { in: ["intent_survey_shown", "intent_survey_answered", "intent_survey_dismissed"] },
    occurredAt: { gte: since }, user: { trafficClass: "customer" },
    metadata: { path: ["runtime"], equals: "production" },
  }, select: { userId: true, eventName: true, metadata: true } });
  const intentSurveys = summarizeIntentSurveys(surveyEvents);
  const growth = await growthReport();
  return JSON.parse(JSON.stringify({ growth, intentSurveys, dayKst: kstParts().dayKst, scope: "venue_only", daily, retention, funnel, characters, costs, pilot, runs, incidents, cs, photos, sessionCosts, firstSessionFunnel, balance: { confirmedUsd: null, status: "not_available", checkAt: "https://platform.openai.com/settings/organization/billing/overview", costsAreEstimates: true }, limitations: ["QR URL visits are not camera scans", "No occupancy/exposure denominator", "Cookie/site-data deletion and device changes split anonymous people; restored accounts join only when authenticated", "Legacy/test/operator/bot excluded from customer views", "D1/D7/D30 only completed eligible KST days", "Free usage and trial P are not payment intent"] }, (_, v) => typeof v === "bigint" ? Number(v) : v));
}
