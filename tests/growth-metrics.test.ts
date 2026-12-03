import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGrowthMetrics, kstDay, type GrowthEvent } from '../lib/growth/metrics';
import { clientEventTime, metadataSchema, telemetrySchema, isValueEvent } from '../lib/growth/taxonomy';
const at=(day:string,time='12:00:00')=>new Date(`${day}T${time}+09:00`);
const event=(personId:string,day:string,patch:Partial<GrowthEvent>={}):GrowthEvent=>({at:at(day),personId,sessionId:`s-${personId}`,visitJoined:true,name:'turn_completed',feature:'character',authority:'server',requestId:`r-${personId}-${day}`,...patch});
function report(events:GrowthEvent[],patch:Partial<Parameters<typeof buildGrowthMetrics>[0]>={}){return buildGrowthMetrics({events,costs:[],firstValues:[],scope:'test',endDayKst:'2026-01-31',now:at('2026-02-01'),instrumentationStartedAt:at('2026-01-01'),...patch});}

test('KST midnight, meaningful DAU/WAU/MAU, passive visits excluded and 30-day average correctly defined',()=>{
 assert.equal(kstDay(new Date('2026-01-30T15:00:00Z')),'2026-01-31');
 const events=[event('a','2026-01-31'),event('a','2026-01-30'),event('b','2026-01-25'),event('c','2026-01-02'),event('passive','2026-01-31',{name:'visit',authority:'client'}),event('passive','2026-01-31',{name:'active_time',authority:'client',seconds:15})];
 const r=report(events);assert.equal(r.engagement.dau,1);assert.equal(r.engagement.wau,2);assert.equal(r.engagement.mau,3);assert.equal(r.engagement.weeklyReturningUsers,1);assert.equal(r.engagement.dauMau,1/3);assert.equal(r.engagement.averageDau30Mau,4/30/3);
 assert.equal(isValueEvent({name:'succeeded',feature:'character',authority:'server'}),false);
 assert.equal(report([]).engagement.dauMau,null);
 assert.equal(report(events,{instrumentationStartedAt:at('2026-01-30')}).engagement.averageDau30Mau,null);
});

test('exact retention uses first VALUE day, excludes immature days and counts each account once',()=>{
 const events=[event('a','2026-01-01'),event('a','2026-01-02'),event('a','2026-01-02'),event('a','2026-01-08'),event('a','2026-01-31'),event('b','2026-01-31')];
 const r=report(events,{firstValues:[{personId:'a',day:'2026-01-01'},{personId:'b',day:'2026-01-31'}]});
 for(const row of r.retention.summary){assert.equal(row.eligible,1);assert.equal(row.returned,1);assert.equal(row.rate,1);assert.equal(row.immature,1);}
 const immature=report([event('x','2026-01-31')],{firstValues:[{personId:'x',day:'2026-01-31'}]});assert.equal(immature.retention.summary[0].rate,null);
});

test('funnel requires same person/visit, ordered stages and matching request; exposures not repeat clicks are denominators',()=>{
 const step=(who:string,name:string,seconds:number,patch:Partial<GrowthEvent>={})=>event(who,'2026-01-30',{name,at:at('2026-01-30',`12:00:${String(seconds).padStart(2,'0')}`),authority:['requested','succeeded'].includes(name)?'server':'client',feature:'fortune',requestId:`r-${who}`,...patch});
 const ok=['feature_exposed','feature_selected','requested','succeeded'].map((name,i)=>step('ok',name,i));
 const wrong=[step('wrong','requested',0),step('wrong','feature_exposed',1),step('wrong','feature_selected',2),step('wrong','succeeded',3)];
 const cross=[step('cross','feature_exposed',0),step('cross','feature_selected',1),step('cross','requested',2),step('cross','succeeded',3,{requestId:'different'})];
 const unjoined=ok.map(e=>({...e,personId:'unjoined',visitJoined:false}));
 const r=report([...ok,...wrong,...cross,...unjoined,step('ok','feature_selected',1)]);const f=r.funnels.find(x=>x.feature==='fortune')!;
 assert.deepEqual(f.stages.map(s=>s.count),[3,3,2,1]);assert.equal(f.overallConversion,1/3);assert.equal(r.quality.missingVisitEvents,4);
 assert.equal(report([step('fresh','feature_exposed',0)],{endDayKst:'2026-01-30',now:at('2026-01-30','12:10:00')}).funnels.find(x=>x.feature==='fortune')!.pending,1);
});

test('canonical action/request dedupe, cost comparability, unresolved is not a failure and response times use IDs',()=>{
 const requested=event('a','2026-01-31',{name:'requested',at:at('2026-01-31','10:00:00')});
 const done={...requested,name:'turn_completed',at:at('2026-01-31','10:00:07')};
 const r=report([requested,done,done,{...done,name:'succeeded'},event('b','2026-01-31',{name:'requested'})],{costs:[{at:at('2026-01-31'),userId:'a',sessionId:'s-a',category:'conversation',modelId:'mock',usd:.01,version:'growth-v2'},{at:at('2026-01-31'),userId:'a',sessionId:null,category:'image',modelId:'mock-image',usd:.2,version:null}]});
 assert.equal(r.engagement.valueActions,1);assert.equal(r.costs.comparableV2Usd,.01);assert.equal(r.costs.perValueUserUsd,.01);assert.equal(r.reliability[0].unresolved,1);assert.equal(r.reliability[0].failed,0);assert.equal(r.reliability[0].latency.meanSeconds,7);
});

test('closed client taxonomy rejects fabricated success, duplicate selection path, free text, inputs and invalid event time',()=>{
 const base={eventId:crypto.randomUUID(),sessionId:crypto.randomUUID(),publicId:'ep_abcdefgh',name:'visit',feature:'landing'};
 assert.equal(telemetrySchema.safeParse(base).success,true);
 for(const patch of [{name:'succeeded'},{name:'world_selected'},{metadata:{message:'private'}},{birthDate:'2000-01-01'},{metadata:{seconds:15}}])assert.equal(telemetrySchema.safeParse({...base,...patch}).success,false);
 for(const metadata of [{prompt:'secret'},{birthDate:'2000-01-01'},{code:'raw error text'}])assert.equal(metadataSchema.safeParse(metadata).success,false);
 assert.throws(()=>clientEventTime('2026-01-01T00:00:00Z',at('2026-02-01')),/event_time/);
 assert.equal(clientEventTime(undefined,at('2026-01-01')).getTime(),at('2026-01-01').getTime());
});

test('rollout requires explicit start: never auto-date or promote prelaunch into customer metrics',async()=>{
 const { classifyNewTraffic }=await import('../lib/growth/traffic');
 const now=at('2026-10-06');const base={qa:false,bot:false,production:true,startsAt:null,now};
 assert.equal(classifyNewTraffic(base),'prelaunch');
 assert.equal(classifyNewTraffic({...base,startsAt:at('2026-10-20')}),'prelaunch');
 assert.equal(classifyNewTraffic({...base,startsAt:at('2026-10-05')}),'customer');
 assert.equal(classifyNewTraffic({...base,qa:true,startsAt:at('2026-10-05')}),'test');
 assert.equal(classifyNewTraffic({...base,bot:true}),'bot');
});
