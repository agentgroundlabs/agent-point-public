import { isValueEvent, METRICS_VERSION } from "./taxonomy";
export type GrowthEvent = { at: Date; personId: string | null; sessionId: string | null; visitJoined: boolean; name: string; feature: string; authority: string; requestId: string | null; worldVersionId?: string | null; seconds?: number };
export type GrowthCost = { at: Date; userId: string | null; sessionId: string | null; category: string; modelId: string; usd: number; version: string | null };
export type FirstValue = { personId: string; day: string };
const DAY = 86_400_000;
export const kstDay = (date: Date) => new Date(date.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
export const dayStart = (day: string) => new Date(`${day}T00:00:00+09:00`);
export const shiftDay = (day: string, days: number) => kstDay(new Date(dayStart(day).getTime() + days * DAY));
export const ratio = (numerator: number, denominator: number) => denominator ? numerator / denominator : null;
const unique = (items: (string | null)[]) => new Set(items.filter((x): x is string => Boolean(x))).size;
const isSuccess = (e: GrowthEvent) => e.authority === "server" && (e.feature === "photo" ? e.name === "photo_delivered" : e.name === "succeeded" || e.name === "turn_completed");
const percentile = (values: number[], p: number) => values.length ? [...values].sort((a,b) => a-b)[Math.max(0,Math.ceil(values.length*p)-1)] : null;
export type GrowthImprovement = { key: string; priority: "P0" | "P1" | "P2"; confidence: "measurement" | "hypothesis" | "insufficient_data"; title: string; evidence: string; action: string; guardrail: string };

export function buildGrowthMetrics(input: { events: GrowthEvent[]; costs: GrowthCost[]; firstValues: FirstValue[]; scope: "customer" | "test"; endDayKst: string; now?: Date; pilotStartsAt?: Date | null; legacyEventCount?: number; instrumentationStartedAt?: Date | null }) {
  const now = input.now ?? new Date(), today = kstDay(now), endDay = input.endDayKst, startDay = shiftDay(endDay,-29);
  const start = dayStart(startDay).getTime(), end = dayStart(shiftDay(endDay,1)).getTime();
  const events = input.events.filter(e => e.at.getTime() < Math.min(end,now.getTime()));
  const periodEvents = events.filter(e => e.at.getTime() >= start);
  const values = events.filter(isValueEvent);
  // Domain completions are canonical; never sum succeeded + turn_completed for a chat reply.
  const seenValue = new Set<string>();
  const valueActions = values.filter(e => { if (!e.personId) return false; if (!e.requestId) return true;
    const key = `${e.personId}/${e.feature}/${e.requestId}`; if (seenValue.has(key)) return false; seenValue.add(key); return true; });
  const periodValues = valueActions.filter(e=>e.at.getTime()>=start);
  const firsts = new Map(input.firstValues.map(v=>[v.personId,v.day]));
  const datesByPerson = new Map<string,Set<string>>();
  for (const e of valueActions) if (e.personId) { const days=datesByPerson.get(e.personId)??new Set<string>();days.add(kstDay(e.at));datesByPerson.set(e.personId,days); }
  const days = Array.from({length:30},(_,i)=>shiftDay(startDay,i));
  const daily = days.map(day=>({ day, activeUsers: unique(valueActions.filter(e=>kstDay(e.at)===day).map(e=>e.personId)), visitors: unique(events.filter(e=>kstDay(e.at)===day&&e.name==='visit').map(e=>e.personId)), valueActions:valueActions.filter(e=>kstDay(e.at)===day).length }));
  const mau=unique(periodValues.map(e=>e.personId));
  const last7=shiftDay(endDay,-6), wau=unique(periodValues.filter(e=>kstDay(e.at)>=last7).map(e=>e.personId));
  const dau=daily.at(-1)!.activeUsers;
  const observedStart = [startDay,input.instrumentationStartedAt?kstDay(input.instrumentationStartedAt):shiftDay(endDay,1),...(input.scope==='customer'&&input.pilotStartsAt?[kstDay(input.pilotStartsAt)]:[])].sort().at(-1)!;
  const observedDays=Math.max(0,Math.min(30,Math.round((dayStart(endDay).getTime()-dayStart(observedStart).getTime())/DAY)+1));
  const activeDayCounts=[...datesByPerson.values()].map(ds=>[...ds].filter(d=>d>=startDay&&d<=endDay).length).filter(Boolean);
  const activeDaysDistribution=Array.from({length:30},(_,i)=>({days:i+1,users:activeDayCounts.filter(n=>n===i+1).length})).filter(x=>x.users);
  const weeklyReturningUsers=[...datesByPerson.values()].filter(ds=>[...ds].filter(d=>d>=last7&&d<=endDay).length>=2).length;
  const cohorts=Array.from(new Set(input.firstValues.map(x=>x.day))).filter(d=>d>=shiftDay(endDay,-89)&&d<=endDay).sort().map(day=>{
    const people=input.firstValues.filter(x=>x.day===day).map(x=>x.personId);
    return { day, users:people.length, retention:[1,7,30].map(offset=>{const target=shiftDay(day,offset),mature=target<today&&target<=endDay;const returned=mature?people.filter(id=>datesByPerson.get(id)?.has(target)).length:0;return {day:offset,eligible:mature?people.length:0,returned,rate:mature?ratio(returned,people.length):null};}) };
  });
  const retention=[1,7,30].map(offset=>{const rows=cohorts.flatMap(c=>c.retention).filter(r=>r.day===offset);const eligible=rows.reduce((s,r)=>s+r.eligible,0),returned=rows.reduce((s,r)=>s+r.returned,0);return {day:offset,eligible,returned,immature:cohorts.reduce((s,c)=>s+c.users,0)-eligible,rate:ratio(returned,eligible)};});

  const groups=new Map<string,GrowthEvent[]>();
  for(const e of input.events) if(e.personId&&e.sessionId&&e.visitJoined) {const key=`${e.personId}/${e.sessionId}/${e.feature}`;const group=groups.get(key)??[];group.push(e);groups.set(key,group);}
  const funnels=["character","fortune","compatibility","photo"].map(feature=>{
    const counts=[0,0,0,0];let pending=0;
    for(const raw of groups.values()) {
      if(raw[0].feature!==feature) continue;
      const es=[...raw].sort((a,b)=>a.at.getTime()-b.at.getTime());
      const exposed=es.find(e=>feature==='photo'?e.name==='photo_action_clicked':["visit","feature_exposed","world_impression"].includes(e.name));
      if(!exposed||exposed.at.getTime()<start||exposed.at.getTime()>=end)continue;
      const deadline=exposed.at.getTime()+30*60_000;
      if(deadline>now.getTime()){pending++;continue;}
      const within=es.filter(e=>e.at>=exposed.at&&e.at.getTime()<=deadline);
      counts[0]++;
      const selected=within.find(e=>feature==='photo'?e.name==='photo_action_clicked':["feature_selected","form_viewed","world_selected","world_open"].includes(e.name));
      if(!selected)continue;counts[1]++;
      const requests=within.filter(e=>e.name==='requested'&&e.authority==='server'&&e.at>=selected.at&&e.requestId);
      if(!requests.length)continue;counts[2]++;
      if(requests.some(r=>within.some(e=>e.requestId===r.requestId&&e.at>=r.at&&isSuccess(e))))counts[3]++;
    }
    return {feature,unit:'person_visit',conversionWindowMinutes:30,pending,stages:["exposed","selected","requested","completed"].map((key,i)=>({key,count:counts[i],conversionFromPrevious:i?ratio(counts[i],counts[i-1]):null,dropOffFromPrevious:i?counts[i-1]-counts[i]:null,dropOffRate:i&&counts[i-1]?1-counts[i]/counts[i-1]:null})),overallConversion:ratio(counts[3],counts[0])};
  });
  const byRequest = new Map<string,GrowthEvent[]>();
  const requestKey = (e: GrowthEvent) => `${e.personId}/${e.feature}/${e.requestId}`;
  for (const e of input.events) if(e.requestId && e.personId) { const key=requestKey(e), group=byRequest.get(key)??[];group.push(e);byRequest.set(key,group); }
  const seenRequest = new Set<string>();
  const requests=periodEvents.filter(e=>e.authority==='server'&&e.name==='requested'&&e.requestId&&e.personId).filter(e=>{const key=requestKey(e);if(seenRequest.has(key))return false;seenRequest.add(key);return true;});
  const reliability=["character","photo","fortune","compatibility"].map(feature=>{
    const rs=requests.filter(e=>e.feature===feature);let succeeded=0,failed=0,unresolved=0,pending=0;const latency:number[]=[],firstToken:number[]=[];
    for(const r of rs){const matches=(byRequest.get(requestKey(r))??[]).filter(e=>e.at>=r.at).sort((a,b)=>a.at.getTime()-b.at.getTime());const success=matches.find(isSuccess);const failure=matches.find(e=>e.authority==='server'&&['failed','limit','photo_delivery_failed'].includes(e.name));
      if(success){succeeded++;latency.push((success.at.getTime()-r.at.getTime())/1000);}else if(failure)failed++;else if(now.getTime()-r.at.getTime()>=30*60_000)unresolved++;else pending++;
      const token=matches.find(e=>e.name==='first_token'&&e.authority==='server');if(token)firstToken.push((token.at.getTime()-r.at.getTime())/1000);
    }
    return {feature,requests:rs.length,succeeded,failed,unresolved,pending,completionRate:ratio(succeeded,rs.length-pending),observedFailureRate:ratio(failed,succeeded+failed),latency:{samples:latency.length,meanSeconds:latency.length?latency.reduce((a,b)=>a+b,0)/latency.length:null,p50Seconds:percentile(latency,.5),p95Seconds:percentile(latency,.95)},serverFirstPartial:{samples:firstToken.length,p50Seconds:percentile(firstToken,.5),p95Seconds:percentile(firstToken,.95)}};
  });
  const costs=input.costs.filter(c=>c.at.getTime()>=start&&c.at.getTime()<Math.min(end,now.getTime()));
  const totalUsd=costs.reduce((s,c)=>s+c.usd,0),comparable=costs.filter(c=>c.version==='growth-v2'),comparableUsd=comparable.reduce((s,c)=>s+c.usd,0);
  const byModel=Array.from(new Set(costs.map(c=>`${c.category}/${c.modelId}`))).map(key=>{const cs=costs.filter(c=>`${c.category}/${c.modelId}`===key);return {category:cs[0].category,model:cs[0].modelId,calls:cs.length,usd:cs.reduce((s,c)=>s+c.usd,0)};});
  const imageUsd=costs.filter(c=>c.category==='image').reduce((s,c)=>s+c.usd,0);
  const visitRequired=periodEvents.filter(e=>!["guest_created","browser_activated"].includes(e.name));
  const missingVisit=visitRequired.filter(e=>!e.visitJoined).length,unknownPerson=periodEvents.filter(e=>!e.personId).length;
  const quality={events:periodEvents.length,visitRequiredEvents:visitRequired.length,missingVisitEvents:missingVisit,missingVisitRate:ratio(missingVisit,visitRequired.length),unknownPersonEvents:unknownPerson,legacyEventsExcluded:input.legacyEventCount??0,unlinkedCostCalls:costs.filter(c=>!c.sessionId).length,instrumentationVersion:'growth-v2',sampling:'none'};
  const improvements:GrowthImprovement[]=[];
  if(missingVisit) improvements.push({key:'visit-attribution',priority:'P0',confidence:'measurement',title:'방문 연결 누락 확인',evidence:`${visitRequired.length}개 방문 연계 대상 이벤트 중 ${missingVisit}개 미연결`,action:'요청 헤더, 방문 생성 순서와 비동기 완료 연결을 점검하세요.',guardrail:'인증 세션 ID나 인접 시간으로 방문을 추정해서 채우지 않습니다.'});
  for(const f of funnels){const stage=f.stages.slice(1).find(s=>(s.dropOffRate??0)>=.5&&((s.dropOffFromPrevious??0)+s.count)>=30);if(stage)improvements.push({key:`funnel-${f.feature}-${stage.key}`,priority:'P1',confidence:'hypothesis',title:`${f.feature} ${stage.key} 단계 개선 실험`,evidence:`직전 단계 ${stage.count+(stage.dropOffFromPrevious??0)}건 중 미완료 ${stage.dropOffFromPrevious}건`,action:'단계 안내나 입력 부담을 한 가지씩 바꾸고 같은 방문 단위 완료율을 비교하세요.',guardrail:'반복 클릭 증가를 개선으로 보지 않고 가치 완료율, 오류율, 원가를 함께 확인합니다.'});}
  const chat=reliability.find(r=>r.feature==='character')!;
  if(chat.latency.samples>=20&&(chat.latency.p95Seconds??0)>10)improvements.push({key:'chat-latency',priority:'P1',confidence:'hypothesis',title:'느린 답장 구간 개선',evidence:`완료 ${chat.latency.samples}건, P95 ${chat.latency.p95Seconds?.toFixed(1)}초`,action:'첫 부분 응답과 전체 완료 시간을 분리해 프롬프트 길이와 응답 길이 실험을 비교하세요.',guardrail:'답장 품질과 대화 지속률을 떨어뜨리는 속도 최적화는 피합니다.'});
  if(costs.filter(c=>c.category==='image').length>=10&&(ratio(imageUsd,totalUsd)??0)>.8)improvements.push({key:'image-economics',priority:'P1',confidence:'hypothesis',title:'사진 생성 단위 경제성 실험',evidence:`추정 원가 중 이미지 ${(100*imageUsd/totalUsd).toFixed(1)}%`,action:'사진 요청→전달→재방문 효과와 생성 조건별 원가를 함께 비교하세요.',guardrail:'맥락이 다른 공용 사진 재사용이나 사진 품질 저하를 자동 적용하지 않습니다.'});
  const d7=retention.find(r=>r.day===7)!;
  if(d7.eligible>=30&&(d7.rate??1)<.2)improvements.push({key:'return-value',priority:'P1',confidence:'hypothesis',title:'일주일 뒤 다시 사용할 이유 검증',evidence:`성숙한 D7 ${d7.returned}/${d7.eligible}`,action:'이어하기와 다음 대화의 기대를 주는 경험을 실험하고 가치 기반 D7을 비교하세요.',guardrail:'20%는 운영 검토용 기준이며 업계 기준이나 원인 진단이 아닙니다.'});
  if(mau<30)improvements.push({key:'collect-qualified-sample',priority:'P2',confidence:'insufficient_data',title:input.scope==='test'?'테스트 지표, 고객 결론 금지':'실제 고객 표본과 관측 기간 확보',evidence:`30일 가치 이용 계정 ${mau}명, 성숙 D7 ${d7.eligible}명`,action:'이벤트와 분모를 먼저 검증하고 표본과 관측 기간이 쌓인 뒤 실험 우선순위를 정하세요.',guardrail:'30명은 검토용 최소 표본이며 통계적 유의성을 보장하지 않습니다.'});
  return {metricsVersion:METRICS_VERSION,scope:input.scope,status:input.scope==='customer'&&(!input.pilotStartsAt||input.pilotStartsAt>now)?'pilot_not_started':mau?'collecting':'no_value_activity',generatedAt:now.toISOString(),period:{startDayKst:startDay,endDayKst:endDay,complete:endDay<today,windowDays:30,observedDays,fullWindowObserved:observedDays===30},
    engagement:{dau,wau,mau,dauMau:ratio(dau,mau),wauMau:ratio(wau,mau),averageDau30Mau:observedDays===30?ratio(daily.reduce((s,d)=>s+d.activeUsers,0)/30,mau):null,weeklyReturningUsers,visitors:unique(periodEvents.filter(e=>e.name==='visit').map(e=>e.personId)),newlyActivatedUsers:[...firsts.values()].filter(d=>d>=startDay&&d<=endDay).length,valueActions:periodValues.length,activeDaysDistribution},daily,retention:{definition:'exact_day_from_first_value_completed_kst_days',summary:retention,cohorts},funnels,reliability,costs:{isEstimate:true,calls:costs.length,totalUsd,comparableV2Usd:comparableUsd,imageUsd,imageShare:ratio(imageUsd,totalUsd),perValueUserUsd:ratio(comparableUsd,mau),perValueActionUsd:ratio(comparableUsd,periodValues.length),perJoinedVisitUsd:ratio(comparable.filter(c=>c.sessionId).reduce((s,c)=>s+c.usd,0),unique(periodEvents.filter(e=>e.visitJoined).map(e=>e.sessionId))),byModel,notIncluded:['hosting','content_production_unattributed','development_agent','confirmed_provider_bill'],revenueUsd:null,ltvUsd:null,cacUsd:null},quality,improvements};
}
export type GrowthReport = ReturnType<typeof buildGrowthMetrics>;
