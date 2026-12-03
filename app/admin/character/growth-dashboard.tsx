"use client";
import { useState } from "react";
import type { GrowthReport } from "@/lib/growth/metrics";
const number = (n:number|null) => n===null?'관측 대기':n.toLocaleString('ko-KR',{maximumFractionDigits:2});
const percent = (n:number|null) => n===null?'관측 대기':`${(n*100).toFixed(1)}%`;
const money = (n:number|null) => n===null?'관측 대기':`$${n.toFixed(4)}`;
const names:Record<string,string>={character:'캐릭터 대화',fortune:'운세',compatibility:'궁합',photo:'사진'};
const stages:Record<string,string>={exposed:'노출',selected:'선택',requested:'요청',completed:'완료'};
export function GrowthDashboard({initial,token}:{initial:GrowthReport;token:string}){
 const [report,setReport]=useState(initial),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 async function load(scope:'customer'|'test',save=false){setBusy(true);setNotice('');try{
  const response=await fetch(`/api/admin/growth?scope=${scope}`,{method:save?'POST':'GET',headers:{authorization:`Bearer ${token}`},cache:'no-store'});
  if(!response.ok)throw new Error('unavailable');setReport(await response.json());if(save)setNotice('완료된 날짜의 집계를 저장했습니다. 같은 날짜와 범위는 중복 저장하지 않습니다.');
 }catch{setNotice('분석을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');}finally{setBusy(false);}}
 const e=report.engagement;
 return <section className="growth-panel" aria-label="그로스 분석">
  <style>{`.growth-panel{min-width:0;margin:24px 0}.growth-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px}.growth-panel .growth-card{margin:0;padding:14px;min-width:0;background:#f6f8fb;color:#172031;border:1px solid #d6dce5;border-radius:10px}.growth-card small{display:block;color:#4e5969}.growth-card strong{display:block;font-size:25px;margin:8px 0}.growth-panel h3{margin:20px 0 10px}.growth-panel .growth-row{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid #d6dce5}.growth-panel .growth-row span{min-width:0}.growth-panel .growth-bars{display:flex;align-items:end;gap:3px;height:86px;overflow:hidden;margin-top:12px}.growth-bars span{flex:1;min-width:0;background:#5779b8;border-radius:3px 3px 0 0}.growth-panel .growth-note{font-size:13px;color:#4e5969}.growth-panel progress{max-width:100%;width:100%;height:8px}.growth-panel details{margin:12px 0}.growth-panel article p{margin:6px 0}`}</style>
  <h2>그로스 분석</h2>
  <nav aria-label="분석 범위"><button disabled={busy} aria-pressed={report.scope==='customer'} onClick={()=>void load('customer')}>실제 고객</button><button disabled={busy} aria-pressed={report.scope==='test'} onClick={()=>void load('test')}>테스트 검증</button><button disabled={busy||!report.period.complete} onClick={()=>void load(report.scope,true)}>일별 집계 저장</button></nav>
  <p>{report.period.startDayKst} ~ {report.period.endDayKst}, KST 완료일 기준</p>
  {report.status==='pilot_not_started'&&<p role="status">고객 관측 시작 전입니다. 운영자가 시작일을 확정하기 전에는 고객 지표를 집계하지 않습니다.</p>}
  {report.scope==='test'&&<p role="status">테스트 전용입니다. 고객 수요나 시장 성과로 해석하지 않습니다.</p>}
  {notice&&<p role="status">{notice}</p>}
  <p className="growth-note">활성은 대화 답장, 운세/궁합 결과, 사진 전달의 서버 완료 기준입니다. 단순 방문과 카드 클릭은 제외합니다.</p>
  <div className="growth-grid">{[['DAU',number(e.dau),'마지막 완료일'],['WAU',number(e.wau),'최근 7일'],['MAU',number(e.mau),'최근 30일, 달력월 아님'],['DAU / MAU',percent(e.dauMau),'같은 종료일의 비율'],['주간 반복 이용',number(e.weeklyReturningUsers),'7일 중 2일 이상 가치 이용'],['30일 평균 DAU / MAU',percent(e.averageDau30Mau),report.period.fullWindowObserved?'30일 관측 완료':`관측 ${report.period.observedDays}/30일`]].map(([label,value,note])=><article className="growth-card" key={label}><small>{label}</small><strong>{value}</strong><small>{note}</small></article>)}</div>
  <div className="growth-bars" role="img" aria-label={`최근 30일 활성 계정 추이, 마지막 날 ${e.dau}명`}>{report.daily.map(d=><span key={d.day} title={`${d.day}: ${d.activeUsers}명`} style={{height:`${d.activeUsers?Math.max(3,80*d.activeUsers/Math.max(1,...report.daily.map(x=>x.activeUsers))):2}px`,opacity:d.activeUsers?1:.25}} />)}</div>
  <h3>리텐션</h3><p className="growth-note">첫 가치 완료일 코호트의 정확히 1, 7, 30일 뒤 재사용입니다. 해당 날짜가 끝나지 않은 계정은 분모에서 제외합니다.</p>
  <div className="growth-grid">{report.retention.summary.map(r=><article className="growth-card" key={r.day}><small>D{r.day}</small><strong>{percent(r.rate)}</strong><small>재사용 {r.returned} / 관측 완료 {r.eligible}, 대기 {r.immature}</small></article>)}</div>
  <h3>방문별 퍼널 이탈</h3><p className="growth-note">동일 계정과 방문에서 순서가 맞고, 요청과 완료 ID가 연결된 경우만 계산합니다. 첫 노출 이후 30분 전환창입니다.</p>
  {report.funnels.map(f=><details key={f.feature}><summary>{names[f.feature]}, 완료 {f.stages[3].count}/{f.stages[0].count}, {percent(f.overallConversion)}</summary>{f.stages.map(s=><div key={s.key}><div className="growth-row"><span>{stages[s.key]} {s.count}건</span><span>{s.dropOffFromPrevious===null?'시작 분모':`직전 단계 미완료 ${s.dropOffFromPrevious}건, ${percent(s.dropOffRate)}`}</span></div><progress aria-label={`${names[f.feature]} ${stages[s.key]}`} value={s.count} max={Math.max(1,f.stages[0].count)} /></div>)}<p>전환창 종료 대기 {f.pending}건</p></details>)}
  <h3>원가와 응답 품질</h3><div className="growth-grid"><article className="growth-card"><small>선택 범위 전체 추정 API 원가</small><strong>{money(report.costs.totalUsd)}</strong><small>이미지 비중 {percent(report.costs.imageShare)}</small></article><article className="growth-card"><small>활성 계정당 추정 원가</small><strong>{money(report.costs.perValueUserUsd)}</strong><small>새 계측과 연결된 비용만 사용</small></article></div>
  {report.costs.byModel.map(c=><div className="growth-row" key={`${c.category}/${c.model}`}><span>{c.category}, {c.model}, {c.calls}회</span><b>{money(c.usd)}</b></div>)}
  {report.reliability.map(r=><div className="growth-row" key={r.feature}><span>{names[r.feature]} 완료 {r.succeeded}/{r.requests}, 미확인 {r.unresolved}</span><span>P95 {r.latency.p95Seconds===null?'관측 대기':`${r.latency.p95Seconds.toFixed(1)}초`} ({r.latency.samples}건)</span></div>)}
  <p className="growth-note">호스팅과 개발 비용은 별도이며 공급자 확정 청구액이 아닙니다. 결제가 없어 LTV, CAC, 매출은 계산하지 않습니다. 미확인 요청은 자동으로 실패 처리하지 않습니다.</p>
  <h3>개선 항목과 근거</h3>{report.improvements.length?report.improvements.map(item=><article className="growth-card" key={item.key}><b>{item.priority} {item.title}</b><p>{item.evidence}</p><p>{item.action}</p><small>{item.confidence==='hypothesis'?'검증할 가설':item.confidence==='measurement'?'계측 점검':'표본 부족'}, {item.guardrail}</small></article>):<p>현재 기준으로 자동 제안할 항목이 없습니다.</p>}
  <details><summary>데이터 품질과 지표 정의</summary><p>새 이벤트 {report.quality.events}건, 방문 미연결 {report.quality.missingVisitEvents}건, 이전 계측 제외 {report.quality.legacyEventsExcluded}건, 방문 미연결 비용 {report.quality.unlinkedCostCalls}건.</p><p>측정 버전 {report.metricsVersion}. 브라우저 초기화나 변경은 계정을 나눌 수 있습니다. 이 화면은 사람의 실제 신원이나 객실번호를 수집하지 않습니다.</p><p>반복 사용이 핵심 지표이며, 낮은 표본의 임계값은 검토 신호이지 통계적 유의성이나 업계 기준이 아닙니다.</p></details>
 </section>;
}
