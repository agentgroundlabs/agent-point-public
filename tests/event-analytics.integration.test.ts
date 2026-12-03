import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { PrismaClient } from "@prisma/client";
import { GET, POST } from "../app/api/events/route";

const prisma = new PrismaClient();

test("allowlisted mood state persists while personal and removed game metadata are rejected", async () => {
  const endpoint = await prisma.endpoint.findFirstOrThrow({
    where: { site: { code: "no25-yeongdeungpo" }, code: "venue-main" },
    select: { id: true },
  });
  const sessionId = randomUUID();
  const send = (payload: unknown) => POST(new Request("http://point.test/api/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  }));

  try {
    const response = await send({ endpointId: endpoint.id, sessionId, eventName: "mood_checked", metadata: { mood: "calm" } });
    assert.equal(response.status, 202);
    assert.equal((await send({ endpointId: endpoint.id, sessionId, eventName: "mood_checked", metadata: { mood: "happy" } })).status, 202);
    const currentMood = await GET(new Request(`http://point.test/api/events?endpointId=${endpoint.id}&sessionId=${sessionId}`));
    assert.deepEqual(await currentMood.json(), { mood: "happy" });
    assert.equal((await send({ endpointId: endpoint.id, sessionId, eventName: "mood_checked", metadata: { mood: null } })).status, 202);
    const rejected = await send({
      endpointId: endpoint.id,
      sessionId,
      eventName: "mood_checked",
      metadata: { mood: "calm", nickname: "must-not-store" },
    });
    assert.equal(rejected.status, 400);
    const rejectedGameEvent = await send({
      endpointId: endpoint.id,
      sessionId,
      eventName: "mini_game_completed",
      metadata: { game: "room_choice", choice: "gold", outcome: "spark", nickname: "must-not-store" },
    });
    assert.equal(rejectedGameEvent.status, 400);

    const events = await prisma.event.findMany({
      where: { endpointId: endpoint.id, sessionId },
      orderBy: { createdAt: "asc" },
      select: { eventName: true, metadata: true },
    });
    assert.deepEqual(events, [
      { eventName: "mood_checked", metadata: { mood: "calm" } },
      { eventName: "mood_checked", metadata: { mood: "happy" } },
      { eventName: "mood_checked", metadata: { mood: null } },
    ]);
  } finally {
    await prisma.event.deleteMany({ where: { endpointId: endpoint.id, sessionId } });
    await prisma.$disconnect();
  }
});
