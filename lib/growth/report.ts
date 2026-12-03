import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { buildGrowthMetrics, dayStart, kstDay, shiftDay, type GrowthEvent, type GrowthCost } from "./metrics";
import { METRICS_VERSION } from "./taxonomy";

export async function growthReport(scope: "customer" | "test" = "customer", endDayKst = shiftDay(kstDay(new Date()),-1), now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDayKst) || !Number.isFinite(dayStart(endDayKst).getTime()) || kstDay(dayStart(endDayKst))!==endDayKst || endDayKst>kstDay(now)) throw new Error("invalid_report_day");
  const pilot=await prisma.pilotConfiguration.findUnique({where:{id:'ten-room'},select:{startsAt:true}});
  const allowed=scope==='test'||Boolean(pilot?.startsAt&&pilot.startsAt<=now);
  const from=dayStart(shiftDay(endDayKst,-89));
  const exclusiveEnd=dayStart(shiftDay(endDayKst,1));
  const lookahead=new Date(Math.min(now.getTime(),exclusiveEnd.getTime()+30*60_000));
  const pilotStart=scope==='customer'?pilot?.startsAt??now:new Date(0);
  const rows=await prisma.$transaction(async tx=>{
    const events=await tx.$queryRaw<Array<{occurred_at:Date;person_id:string|null;session_id:string|null;visit_joined:boolean;name:string;feature:string;authority:string;request_id:string|null;world_version_id:string|null;seconds:number|null}>>`
      SELECT occurred_at,person_id,session_id,visit_joined,name,feature,authority,request_id,world_version_id,
       CASE WHEN name='active_time' THEN (metadata->>'seconds')::int ELSE NULL END AS seconds
      FROM point_growth_events WHERE effective_traffic_class=${scope} AND occurred_at>=${from} AND occurred_at<${lookahead} AND occurred_at>=${pilotStart} AND ${allowed}
      ORDER BY occurred_at,id LIMIT 100001`;
    if(events.length>100000)throw new Error('growth_volume_requires_warehouse_aggregation');
    const firsts=await tx.$queryRaw<Array<{person_id:string;first_day:string}>>`
      SELECT person_id,to_char(min(day_kst),'YYYY-MM-DD') AS first_day FROM point_growth_events
      WHERE effective_traffic_class=${scope} AND ${allowed} AND occurred_at>=${pilotStart} AND occurred_at<${exclusiveEnd} AND person_id IS NOT NULL AND authority='server'
        AND (name IN ('turn_completed','photo_delivered') OR (name='succeeded' AND feature IN ('fortune','compatibility')))
      GROUP BY person_id`;
    const costs=await tx.$queryRaw<Array<{created_at:Date;user_id:string|null;session_id:string|null;category:string;model_id:string;usd:number;analytics_version:string|null}>>`
      SELECT a.created_at,a.user_id,a.session_id,a.category,a.model_id,(a.estimated_cost_micros/1000000.0)::float8 AS usd,a.analytics_version
      FROM api_usage a LEFT JOIN character_users u ON u.id=a.user_id
      WHERE CASE WHEN u.traffic_class IN ('test','operator','bot') THEN u.traffic_class ELSE a.traffic_class END = ${scope}
      AND a.created_at>=${dayStart(shiftDay(endDayKst,-29))} AND a.created_at<${exclusiveEnd} AND a.created_at>=${pilotStart} AND ${allowed}`;
    const legacy=await tx.analyticsEvent.count({where:{trafficClass:scope,version:{not:'growth-v2'},createdAt:{gte:dayStart(shiftDay(endDayKst,-29)),lt:exclusiveEnd}}});
    const start=await tx.$queryRaw<Array<{first_at:Date|null}>>`SELECT min(occurred_at) AS first_at FROM point_growth_events WHERE effective_traffic_class=${scope} AND occurred_at>=${pilotStart} AND ${allowed}`;
    return {events,firsts,costs,legacy,start};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:30000});
  const events:GrowthEvent[]=rows.events.map(e=>({at:e.occurred_at,personId:e.person_id,sessionId:e.session_id,visitJoined:e.visit_joined,name:e.name,feature:e.feature,authority:e.authority,requestId:e.request_id,worldVersionId:e.world_version_id,seconds:e.seconds??undefined}));
  const costs:GrowthCost[]=rows.costs.map(c=>({at:c.created_at,userId:c.user_id,sessionId:c.session_id,category:c.category,modelId:c.model_id,usd:c.usd,version:c.analytics_version}));
  return buildGrowthMetrics({events,costs,firstValues:rows.firsts.map(x=>({personId:x.person_id,day:x.first_day})),scope,endDayKst,now,pilotStartsAt:pilot?.startsAt,legacyEventCount:rows.legacy,instrumentationStartedAt:rows.start[0]?.first_at});
}

export async function saveGrowthSnapshot(scope: "customer" | "test" = "customer", endDayKst?: string) {
  const report=await growthReport(scope,endDayKst);
  if(!report.period.complete) throw new Error('cannot_finalize_partial_day');
  // Upsert aggregate-only snapshots. A retry replaces the same metric/date/scope version, not another report.
  await prisma.growthReportSnapshot.upsert({where:{endDayKst_scope_metricsVersion:{endDayKst:report.period.endDayKst,scope,metricsVersion:METRICS_VERSION}},
    create:{endDayKst:report.period.endDayKst,scope,metricsVersion:METRICS_VERSION,report:report as unknown as Prisma.InputJsonObject},
    update:{report:report as unknown as Prisma.InputJsonObject}});
  return report;
}
