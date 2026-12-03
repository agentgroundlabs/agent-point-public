import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET, POST, PATCH } from "../app/api/admin/development-tickets/route";
import { prisma } from "../lib/prisma";

test("development tickets require admin and never become customer replies", async () => {
  assert.match(process.env.POINT_DATABASE_URL ?? "", /127\.0\.0\.1:55432/);
  process.env.POINT_ADMIN_TOKEN = "synthetic-ticket-admin-test-token-0000";
  const request = (method: string, body?: unknown, authorized = true) => new NextRequest("http://localhost/api/admin/development-tickets", {
    method, headers: authorized ? { authorization: `Bearer ${process.env.POINT_ADMIN_TOKEN}`, "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined,
  });
  const user = await prisma.characterUser.create({ data: { trafficClass: "test" } });
  const support = await prisma.supportTicket.create({ data: { userId: user.id, ticketCode: `QA-${crypto.randomUUID()}`, category: "photo", messages: { create: { actorType: "user", content: "Synthetic customer inquiry" } } } });
  const key = crypto.randomUUID(), ownKey = crypto.randomUUID();
  try {
    for (const handler of [GET, POST, PATCH]) assert.equal((await handler(request(handler === GET ? "GET" : handler === POST ? "POST" : "PATCH", undefined, false))).status, 401);
    const before = await prisma.supportTicket.count();
    const body = { title: "Internal fix", description: "Private development plan", sourceTicketId: support.id, requestKey: key };
    const responses = await Promise.all([POST(request("POST", body)), POST(request("POST", body))]);
    assert.ok(responses.every(r => r.ok));
    const data = await Promise.all(responses.map(r => r.json()));
    assert.equal(data[0].ticket.id, data[1].ticket.id);
    assert.match(data[0].ticket.ticketCode, /^DEV-/);
    assert.equal(await prisma.developmentTicket.count({ where: { requestKey: key } }), 1);
    assert.equal((await POST(request("POST", { ...body, sourceTicketId: undefined, requestKey: ownKey }))).status, 201);
    assert.equal((await POST(request("POST", { ...body, requestKey: crypto.randomUUID(), sourceTicketId: crypto.randomUUID() }))).status, 404);
    assert.equal((await POST(request("POST", { ...body, title: " ", requestKey: crypto.randomUUID() }))).status, 400);
    assert.equal((await PATCH(request("PATCH", { id: support.id, status: "resolved" }))).status, 404);
    assert.equal((await PATCH(request("PATCH", { id: data[0].ticket.id, status: "resolved" }))).status, 200);
    assert.equal(await prisma.supportTicket.count(), before);
    const unchanged = await prisma.supportTicket.findUniqueOrThrow({ where: { id: support.id }, include: { messages: true, audits: true } });
    assert.equal(unchanged.status, "open");
    assert.equal(unchanged.messages.length, 1);
    assert.equal(unchanged.audits.length, 0);
    const listed = await (await GET(request("GET"))).json();
    assert.equal(listed.tickets.find((t: { id: string }) => t.id === data[0].ticket.id).sourceTicket.ticketCode, support.ticketCode);
  } finally {
    await prisma.developmentTicket.deleteMany({ where: { requestKey: { in: [key, ownKey] } } });
    await prisma.characterUser.delete({ where: { id: user.id } });
    await prisma.$disconnect();
  }
});
