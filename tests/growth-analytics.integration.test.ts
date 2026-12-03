import test from 'node:test';import assert from 'node:assert/strict';
import { prisma } from '../lib/prisma';
import { growthReport,saveGrowthSnapshot } from '../lib/growth/report';
import { recordCharacterEvent } from '../lib/character/events';
import { recordTelemetry } from '../lib/operations/telemetry';

test('isolated DB: durable dedupe, verified visit IDs, delayed photo attribution, frozen cost scope and aggregate-only idempotent snapshots',async()=>{
 const target=new URL(process.env.POINT_DATABASE_URL??'http://invalid');
 assert.equal(target.hostname,'127.0.0.1','isolated database required');assert.equal(target.port,'55432');
 const endpoint=await prisma.endpoint.findFirstOrThrow({where:{kind:'venue',status:'active'}});
 const user=await prisma.characterUser.create({data:{trafficClass:'test',acquisitionEndpointId:endpoint.id}});
 const visitor=await prisma.analyticsVisitor.create({data:{secretHash:crypto.randomUUID(),trafficClass:'test',userId:user.id}});
 const session=await prisma.analyticsSession.create({data:{id:crypto.randomUUID(),visitorId:visitor.id,endpointId:endpoint.id}});
 const requestId=crypto.randomUUID(),day=new Date('2026-01-31T12:00:00+09:00');
 const snapshotWhere={endDayKst:'2026-01-31',scope:'test',metricsVersion:'growth-kst-v2'};
 try{
  const req={dedupeKey:`growth-fixture:${requestId}`,name:'requested',feature:'photo',authority:'server' as const,requestId,userId:user.id,visitorId:visitor.id,sessionId:session.id,endpointId:endpoint.id,trafficClass:'test',occurredAt:day};
  await Promise.all([recordTelemetry(req),recordTelemetry(req)]);
  assert.equal(await prisma.analyticsEvent.count({where:{dedupeKey:req.dedupeKey}}),1);
  await recordCharacterEvent({eventName:'photo_delivered',userId:user.id,requestId,occurredAt:new Date(day.getTime()+30000)});
  const delivered=await prisma.analyticsEvent.findFirstOrThrow({where:{userId:user.id,name:'photo_delivered'}});
  assert.equal(delivered.sessionId,session.id);assert.equal(delivered.visitorId,visitor.id);
  await recordCharacterEvent({eventName:'world_selected',eventId:crypto.randomUUID(),userId:user.id,sessionId:'auth-session-is-not-a-visit',occurredAt:day});
  const unmatched=await prisma.analyticsEvent.findFirstOrThrow({where:{userId:user.id,name:'world_selected'}});assert.equal(unmatched.sessionId,null);
  await assert.rejects(()=>recordCharacterEvent({eventName:'world_selected',userId:user.id,metadata:{content:'PRIVATE TEXT MUST NOT PERSIST'}}));
  assert.equal(await prisma.characterEvent.count({where:{userId:user.id,metadata:{path:['content'],equals:'PRIVATE TEXT MUST NOT PERSIST'}}}),0);
  await prisma.apiUsage.create({data:{userId:user.id,requestId,category:'image',modelId:'mock',estimatedCostMicros:50000n,rateVersion:'synthetic',trafficClass:'test',sessionId:session.id,endpointId:endpoint.id,analyticsVersion:'growth-v2',createdAt:day}});
  const report=await growthReport('test','2026-01-31',new Date('2026-02-01T12:00:00+09:00'));
  assert.equal(report.engagement.mau,1);assert.equal(report.costs.totalUsd,.05);assert.equal(report.reliability.find(r=>r.feature==='photo')!.latency.meanSeconds,30);
  assert.equal(JSON.stringify(report).includes(user.id),false);assert.equal(JSON.stringify(report).includes(visitor.id),false);
  await saveGrowthSnapshot('test','2026-01-31');await saveGrowthSnapshot('test','2026-01-31');
  assert.equal(await prisma.growthReportSnapshot.count({where:snapshotWhere}),1);
  assert.equal((await growthReport('customer')).status,'pilot_not_started');
  await assert.rejects(()=>growthReport('test','2026-02-31'),/invalid_report_day/);
 }finally{
  await prisma.growthReportSnapshot.deleteMany({where:snapshotWhere});await prisma.analyticsEvent.deleteMany({where:{userId:user.id}});await prisma.characterEvent.deleteMany({where:{userId:user.id}});await prisma.apiUsage.deleteMany({where:{userId:user.id}});await prisma.analyticsSession.delete({where:{id:session.id}});await prisma.analyticsVisitor.delete({where:{id:visitor.id}});await prisma.characterUser.delete({where:{id:user.id}});await prisma.$disconnect();
 }
});
