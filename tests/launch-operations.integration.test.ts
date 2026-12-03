import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { prisma } from "../lib/prisma";
import { createConversation, sendCharacterMessage } from "../lib/character/chat";
import { exposureAdjustedScores } from "../lib/character/recommendation";
import { isRetryableModelError } from "../lib/model-router";
import { createCandidate, reviewCandidate } from "../lib/operations/content";

test("billing is not transient and repetition cannot dominate exposure ranking", () => {
  assert.equal(isRetryableModelError(Object.assign(new Error("quota"), { status: 429, code: "insufficient_quota" })), false);
  const event={worldVersionId:'one',userId:'one',name:'first_reply',createdAt:new Date()};
  const scores=exposureAdjustedScores([{...event,name:'world_impression'},event,...Array(1000).fill(event)]);
  assert.equal(scores.get('one'),exposureAdjustedScores([{...event,name:'world_impression'},event]).get('one'));
});

test("isolated DB: concurrent sends, replay ownership, atomic cost, scoped pinned memory and content versioning", async () => {
  assert.match(process.env.POINT_DATABASE_URL??'', /127\.0\.0\.1:55432/, 'this mutation test must use isolated restored database');
  let calls=0; let memoryObserved=false;
  const server=createServer(async (req,res)=>{
    let body=''; for await (const chunk of req) body+=chunk;
    calls++; memoryObserved ||= body.includes('민트차를 좋아해');
    await new Promise(r=>setTimeout(r,120));
    const content={reply:'민트차 챙겨뒀어. 오늘 하루는 어땠어?',replyMode:'everyday',replySuggestions:['차 고마워','오늘은 조금 피곤했어'],sceneCompleted:false,summary:'사용자는 민트차를 좋아한다.',relationshipState:{trust:1,tension:0,openThreads:[]}};
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({id:'resp_test',object:'response',status:'completed',model:'gpt-6-luna',output:[{id:'m_test',type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:JSON.stringify(content),annotations:[]}]}],usage:{input_tokens:200,output_tokens:60,input_tokens_details:{cached_tokens:0}}}));
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address() as {port:number}; process.env.OPENAI_API_KEY='synthetic'; process.env.OPENAI_BASE_URL=`http://127.0.0.1:${address.port}/v1`;
  const endpoint=await prisma.endpoint.findFirstOrThrow({where:{kind:'venue'}});
  const world=await prisma.characterWorldVersion.findFirstOrThrow({where:{status:'active',world:{status:'active'}}});
  const a=await prisma.characterUser.create({data:{trafficClass:'test',acquisitionEndpointId:endpoint.id}});
  const b=await prisma.characterUser.create({data:{trafficClass:'test',acquisitionEndpointId:endpoint.id}});
  try {
    const convo=await createConversation({userId:a.id,sourceEndpointId:endpoint.id,worldVersionId:world.id,clientRequestId:crypto.randomUUID()});
    await prisma.memoryFact.create({data:{userId:a.id,conversationId:convo.id,characterVersionId:convo.characterVersionId,kind:'user_pinned',content:'민트차를 좋아해',memoryEpoch:0}});
    const request={userId:a.id,conversationId:convo.id,content:'내가 좋아하는 차 기억해?',clientRequestId:crypto.randomUUID()};
    const concurrent=await Promise.allSettled([sendCharacterMessage(request),sendCharacterMessage(request)]);
    assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1,concurrent.map(r=>r.status==='rejected'?String(r.reason):'fulfilled').join('; ')); assert.equal(calls,1);
    assert.equal(memoryObserved,true);
    const replay = await sendCharacterMessage(request); assert.equal(replay.replayed,true); assert.deepEqual(replay.replySuggestions, ['차 고마워','오늘은 조금 피곤했어']); assert.equal(calls,1);
    await assert.rejects(()=>sendCharacterMessage({...request,userId:b.id}),/invalid_request/);
    assert.equal(await prisma.characterMessage.count({where:{conversationId:convo.id}}),3);
    assert.equal(await prisma.apiUsage.count({where:{requestId:request.clientRequestId}}),1);
    assert.equal((await prisma.trialUsageLedger.findFirstOrThrow({where:{requestId:request.clientRequestId}})).status,'committed');
    const separate = await createConversation({ userId: a.id, sourceEndpointId: endpoint.id, worldVersionId: world.id, clientRequestId: crypto.randomUUID() });
    memoryObserved = false;
    await sendCharacterMessage({ userId: a.id, conversationId: separate.id, content: '처음 만나 반가워.', clientRequestId: crypto.randomUUID() });
    assert.equal(memoryObserved, false, 'a new conversation must not inherit another conversation pinned memory');
    const input={dedupeKey:'qa-content-'+crypto.randomUUID(),worldVersionId:world.id,title:'퇴근 후 작은 약속 '+crypto.randomUUID().slice(0,8),hook:'평소와 다른 찻잔 두 개가 대화의 시작이 된 밤 '+crypto.randomUUID().slice(0,8),firstLine:'네가 좋아하는 차를 골랐어. 오늘은 조금 쉬자.',episode:'교대가 끝난 뒤 평소 마시던 음료 대신 따뜻한 차를 골랐다. 중요한 비밀이나 관계는 바뀌지 않고, 오늘 하루의 작은 실수를 먼저 털어놓는다.',sourceUrls:[],rationale:'일상에서 생기는 작은 배려를 소재로 기존 인물의 직업과 관계를 보존하는 검증용 후보이다.'};
    const candidate=await createCandidate(input); assert.equal((await createCandidate(input)).id,candidate.id);
    const evidence={originality:'기존 작품이나 실존 인물을 재현하지 않는 오리지널 일상 장면이다.',distinctVoice:'짧은 문장과 기존 캐릭터의 말투를 유지하는 시작 인사로 검토했다.',canonContinuity:'관계와 사건을 새로 확정하지 않고 교대 후 일상만 추가했다.',openingAppeal:'차 한 잔이라는 구체적인 소재로 바로 자유 대화를 시작할 수 있다.',portraitConsistency:'기존 인물의 초상 자산을 그대로 연결하는 모의 검증이며 신규 인물이 아니다.'};
    await assert.rejects(()=>reviewCandidate({candidateId:candidate.id,action:'publish',evidence}),/independent_review_required/);
    await reviewCandidate({candidateId:candidate.id,action:'approve',evidence});
    const published=await reviewCandidate({candidateId:candidate.id,action:'publish',evidence});
    assert.equal((await reviewCandidate({candidateId:candidate.id,action:'publish',evidence})).id,published.id);
    assert.equal((await prisma.characterConversation.findUniqueOrThrow({where:{id:convo.id}})).worldVersionId,world.id);
  } finally { await prisma.characterUser.deleteMany({where:{id:{in:[a.id,b.id]}}}); await new Promise<void>(resolve=>server.close(()=>resolve())); await prisma.$disconnect(); }
});

test('isolated DB: first-session funnel, idle exclusions, mature retention and session cost linkage', async()=>{
 assert.match(process.env.POINT_DATABASE_URL??'',/127\.0\.0\.1:55432/);
 const user=await prisma.characterUser.create({data:{trafficClass:'customer'}});
 const id=crypto.randomUUID(), requestId=crypto.randomUUID(), sessionId=crypto.randomUUID();
 const ago=new Date(Date.now()-8*86400000), next=new Date(ago.getTime()+86400000);
 try{
  await prisma.analyticsVisitor.create({data:{id,secretHash:'qa-'+id,userId:user.id,trafficClass:'customer'}});
  const make=(name:string,createdAt:Date,metadata:object={})=>({dedupeKey:crypto.randomUUID(),visitorId:id,userId:user.id,sessionId,name,feature:'qa_analytics',authority:name==='requested'||name==='succeeded'?'server':'client',trafficClass:'customer',createdAt,requestId,metadata});
  await prisma.analyticsEvent.createMany({data:[make('visit',ago),make('feature_selected',ago),make('requested',ago),make('succeeded',ago),make('active_time',next,{seconds:0})]});
  const active=await prisma.$queryRaw<Array<{active_users:bigint}>>`SELECT active_users FROM point_daily_features WHERE feature='qa_analytics' ORDER BY day_kst DESC LIMIT 1`;
  assert.equal(Number(active[0].active_users),0);
  const funnel=await prisma.$queryRaw<Array<{successful_users:bigint;left_before_request:bigint}>>`SELECT successful_users,left_before_request FROM point_first_session_funnel WHERE feature='qa_analytics'`;
  assert.equal(Number(funnel[0].successful_users),1);assert.equal(Number(funnel[0].left_before_request),0);
  const retention=await prisma.$queryRaw<Array<{retention_day:number;mature_users:bigint}>>`SELECT retention_day,mature_users FROM point_retention WHERE cohort=(${ago} AT TIME ZONE 'Asia/Seoul')::date`;
  assert.ok(retention.some(r=>r.retention_day===1&&Number(r.mature_users)>0));assert.ok(retention.some(r=>r.retention_day===30&&Number(r.mature_users)===0));
  await prisma.apiUsage.create({data:{userId:user.id,requestId,category:'qa',modelId:'mock',estimatedCostMicros:123n,rateVersion:'synthetic'}});
  const costs=await prisma.$queryRaw<Array<{session_id:string}>>`SELECT session_id FROM point_cost_by_session WHERE request_id=${requestId}`;
  assert.equal(costs[0].session_id,sessionId);
 }finally{await prisma.analyticsEvent.deleteMany({where:{userId:user.id}});await prisma.analyticsVisitor.deleteMany({where:{id}});await prisma.apiUsage.deleteMany({where:{requestId}});await prisma.characterUser.delete({where:{id:user.id}});await prisma.$disconnect();}
});
