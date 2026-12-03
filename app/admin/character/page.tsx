"use client";

import { useRef, useState } from "react";
import { GrowthDashboard } from "./growth-dashboard";
import type { GrowthReport } from "@/lib/growth/metrics";

type DevelopmentTicket = {
  id: string; ticketCode: string; title: string; description: string;
  status: "open" | "in_progress" | "resolved";
  sourceTicket: { ticketCode: string } | null;
};
const developmentStatus = { open: "대기", in_progress: "진행 중", resolved: "완료" };

type Dashboard = {
  dayKst: string;
  users: number;
  conversations: number;
  photos: number;
  pendingPhotos: number;
  failedJobs: number;
  budget: { dailyUsedUsd: number; dailyLimitUsd: number; monthlyUsedUsd: number; monthlyLimitUsd: number };
  tickets: { id: string; ticketCode: string; category: string; status: string; messages: { actorType: string; content: string }[] }[];
};

export default function CharacterAdminPage() {
  const [token, setToken] = useState("");
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [commerce, setCommerce] = useState<Record<string, unknown>>();
  const [operations, setOperations] = useState<Record<string, unknown>>();
  const [notice, setNotice] = useState("");
  const [reply, setReply] = useState<Record<string, string>>({});
  const [queue, setQueue] = useState<"development" | "customer">("development");
  const [development, setDevelopment] = useState<DevelopmentTicket[]>([]);
  const [draft, setDraft] = useState({ title: "", description: "", sourceTicketId: "" });
  const [saving, setSaving] = useState(false);
  const requestKey = useRef<string | null>(null);

  async function refresh() {
    const response = await fetch("/api/admin/character", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!response.ok) { setNotice(response.status === 503 ? "관리자 토큰이 서버에 설정되지 않았습니다." : "인증에 실패했습니다."); setDashboard(undefined); setDevelopment([]); setOperations(undefined); return; }
    setDashboard(await response.json() as Dashboard);
    const commercial = await fetch("/api/admin/commerce", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    if (commercial.ok) setCommerce(await commercial.json());
    const ops = await fetch("/api/admin/operations", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    if (ops.ok) setOperations(await ops.json());
    const dev = await fetch("/api/admin/development-tickets", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
    if (dev.ok) { setDevelopment((await dev.json()).tickets); setNotice(""); }
    else { setDevelopment([]); setNotice("내부 개발 티켓을 불러오지 못했습니다. 다시 조회해 주세요."); }
  }

  async function createDevelopment() {
    if (saving) return;
    setSaving(true);
    requestKey.current ??= crypto.randomUUID();
    try {
      const response = await fetch("/api/admin/development-tickets", {
        method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ title: draft.title, description: draft.description, sourceTicketId: draft.sourceTicketId || undefined, requestKey: requestKey.current }),
      });
      if (!response.ok) { setNotice("등록하지 못했습니다. 제목과 내용을 확인해 주세요."); return; }
      setDraft({ title: "", description: "", sourceTicketId: "" });
      requestKey.current = null;
      await refresh();
    } catch { setNotice("연결을 확인하고 다시 등록해 주세요. 같은 요청은 중복 등록되지 않습니다."); }
    finally { setSaving(false); }
  }

  async function updateDevelopment(id: string, status: DevelopmentTicket["status"]) {
    const response = await fetch("/api/admin/development-tickets", {
      method: "PATCH", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ id, status }),
    });
    if (!response.ok) { setNotice("상태를 변경하지 못했습니다."); return; }
    await refresh();
  }

  async function ticketAction(id: string, action: "reply" | "resolve") {
    const reason = action === "reply" ? "owner_response" : "owner_reviewed";
    const response = await fetch(`/api/admin/character/tickets/${id}`, {
      method: "PATCH", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ action, message: action === "reply" ? reply[id] : undefined, reason, idempotencyKey: crypto.randomUUID() }),
    });
    if (!response.ok) { setNotice("처리하지 못했습니다."); return; }
    setReply((value) => ({ ...value, [id]: "" }));
    await refresh();
  }

  return <main className="ticket-admin" style={{ maxWidth: 850, margin: "2rem auto", padding: "1rem", overflowWrap: "anywhere" }}>
    <style>{`.ticket-admin input,.ticket-admin textarea,.ticket-admin select{box-sizing:border-box;max-width:100%;padding:8px;color:#172031;background:#fff;border:1px solid #aab3c0;border-radius:6px;font:inherit}.ticket-admin button{padding:10px 12px;min-height:44px;white-space:normal;border:1px solid #aab3c0;border-radius:8px;margin:4px 0}.ticket-admin button[aria-pressed=true]{background:#172031;color:#fff}.ticket-admin button:disabled{opacity:.5}.ticket-admin article{border:1px solid #aab3c0;padding:16px;margin:16px 0;border-radius:12px}.ticket-admin p{white-space:pre-wrap}.ticket-admin label{display:block;margin-top:12px}.ticket-admin nav{display:flex;gap:8px;flex-wrap:wrap}.ticket-admin h3{font-size:18px}`}</style>
    <h1>POINT 캐릭터 운영</h1>
    <p>토큰은 이 화면의 메모리에만 보관되며 저장하지 않습니다.</p>
    <form onSubmit={(event) => { event.preventDefault(); void refresh(); }}>
      <label htmlFor="admin-token">관리자 토큰</label>{" "}
      <input id="admin-token" type="password" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" />{" "}
      <button type="submit">조회</button>
    </form>
    {notice && <p role="status">{notice}</p>}
    {dashboard && <>
      <h2>{dashboard.dayKst} (KST)</h2>
      <ul>
        <li>계정 {dashboard.users}, 대화 {dashboard.conversations}</li>
        <li>전달한 사진 {dashboard.photos}, 준비 중 {dashboard.pendingPhotos}, 실패/조정 필요 작업 {dashboard.failedJobs}</li>
        <li>일일 원가 ${dashboard.budget.dailyUsedUsd.toFixed(2)} / ${dashboard.budget.dailyLimitUsd.toFixed(2)}</li>
        <li>월간 원가 ${dashboard.budget.monthlyUsedUsd.toFixed(2)} / ${dashboard.budget.monthlyLimitUsd.toFixed(2)}</li>
      </ul>
      <h2>장소 공통 운영 분석</h2>
      <p>원가는 사용량 기반 추정입니다. 확인된 공급자 잔액은 제공되지 않습니다. 미성숙 코호트는 재방문 실패로 계산하지 않습니다.</p>
      {operations?.growth && <GrowthDashboard key={(operations.growth as GrowthReport).generatedAt} initial={operations.growth as GrowthReport} token={token} />}
      {commerce && <details><summary>오픈 체험, 결제 준비, 포인트 대사와 알림</summary><p>라이브 결제: {commerce.livePayments ? "ON" : "OFF"}. 체험P 사용은 매출이 아닙니다. 푸시 수락은 열람이 아닙니다.</p><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 12 }}>{JSON.stringify(commerce, null, 2)}</pre></details>}
      {operations && <details><summary>기능별 이용, 리텐션, 비용, 정기 작업, 장애 보기</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 12 }}>{JSON.stringify(operations, null, 2)}</pre></details>}
      <nav aria-label="티켓 분류">
        <button type="button" aria-pressed={queue === "development"} onClick={() => setQueue("development")}>내부 개발 요청</button>
        <button type="button" aria-pressed={queue === "customer"} onClick={() => setQueue("customer")}>고객 요청 (CS)</button>
      </nav>
      {queue === "development" ? <section aria-label="내부 개발 요청">
        <h2>내부 개발 요청</h2>
        <p>운영자의 개발 작업입니다. 고객 문의와 별도로 관리하며 고객에게 표시하거나 자동 답변하지 않습니다.</p>
        <form onSubmit={(event) => { event.preventDefault(); void createDevelopment(); }}>
          {draft.sourceTicketId && <p>고객 문의 연결됨. 개발 티켓을 완료해도 원래 문의는 해결 처리되지 않습니다. <button type="button" onClick={() => setDraft({ ...draft, sourceTicketId: "" })}>연결 취소</button></p>}
          <label htmlFor="dev-title">개발 요청 제목</label>
          <input id="dev-title" required minLength={2} maxLength={160} disabled={saving} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} style={{ width: "100%" }} />
          <label htmlFor="dev-description">작업 내용</label>
          <textarea id="dev-description" required minLength={5} maxLength={3000} rows={4} disabled={saving} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} style={{ width: "100%" }} />
          <button type="submit" disabled={saving}>{saving ? "등록 중…" : "개발 티켓 등록"}</button>
        </form>
        <p>최근 개발 티켓 최대 100건</p>
        {development.length === 0 ? <p>등록된 개발 요청이 없습니다.</p> : development.map((ticket) => <article key={ticket.id}>
          <small>{ticket.ticketCode}, {developmentStatus[ticket.status]}</small>
          <h3>{ticket.title}</h3>
          <p>{ticket.description}</p>
          <p>{ticket.sourceTicket ? `연결된 고객 문의: CS-${ticket.sourceTicket.ticketCode}` : "요청 출처: 운영자"}</p>
          <label htmlFor={`dev-status-${ticket.id}`}>개발 상태</label>
          <select id={`dev-status-${ticket.id}`} value={ticket.status} onChange={(event) => void updateDevelopment(ticket.id, event.target.value as DevelopmentTicket["status"])}>
            {Object.entries(developmentStatus).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </article>)}
      </section> : <section aria-label="고객 요청">
      <h2>고객 요청 (CS)</h2>
      <p>고객이 서비스에서 접수한 문의입니다. 답변은 해당 고객의 문의 내역에만 전달됩니다.</p>
      <p>최근 고객 문의 최대 50건, 답변 및 해결 내역 포함</p>
      {dashboard.tickets.length === 0 ? <p>접수된 고객 문의가 없습니다.</p> : dashboard.tickets.map((ticket) =>
        <article key={ticket.id} style={{ border: "1px solid #bbb", padding: "1rem", marginBottom: "1rem" }}>
          <h3>CS-{ticket.ticketCode}, {ticket.category}, {ticket.status}</h3>
          {ticket.messages.map((message, index) => <p key={index}><b>{message.actorType}</b> {message.content}</p>)}
          <label htmlFor={`reply-${ticket.id}`}>답변</label>
          <textarea id={`reply-${ticket.id}`} value={reply[ticket.id] ?? ""} onChange={(event) => setReply((value) => ({ ...value, [ticket.id]: event.target.value }))} maxLength={1000} style={{ display: "block", width: "100%" }} />
          <button type="button" disabled={!reply[ticket.id]?.trim()} onClick={() => void ticketAction(ticket.id, "reply")}>답변 보내기</button>{" "}
          <button type="button" onClick={() => void ticketAction(ticket.id, "resolve")}>해결 완료</button>
          <button type="button" onClick={() => { requestKey.current = null; setDraft({ title: `고객 문의 CS-${ticket.ticketCode} 후속 개발`, description: "", sourceTicketId: ticket.id }); setQueue("development"); }}>개발 작업으로 연결</button>
        </article>)}
      </section>}
    </>}
  </main>;
}
