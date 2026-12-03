import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Prisma, PrismaClient } from "@prisma/client";
import { createEndpointPublicId } from "../lib/endpoint-identity";
import { prisma as appPrisma } from "../lib/prisma";

const rawPrisma = new PrismaClient();

test("Endpoint identity and lifecycle invariants", async (t) => {
  const site = await rawPrisma.site.findUniqueOrThrow({
    where: { code: "no25-yeongdeungpo" },
  });
  const endpoint = await rawPrisma.endpoint.findUniqueOrThrow({
    where: {
      siteId_code: {
        siteId: site.id,
        code: "venue-main",
      },
    },
  });
  const originalEndpointIds = await rawPrisma.endpoint.findMany({
    where: { siteId: site.id },
    orderBy: { code: "asc" },
    select: { id: true, publicId: true },
  });
  const testSessionId = "identity-test-" + randomUUID();
  let temporarySiteId: string | undefined;
  let temporaryEndpointId: string | undefined;

  try {
    await t.test("renaming code/displayName preserves public identity and Event relation", async () => {
      const event = await rawPrisma.event.create({
        data: {
          endpointId: endpoint.id,
          sessionId: testSessionId,
          eventName: "identity_rename_test",
        },
      });

      await appPrisma.endpoint.update({
        where: { id: endpoint.id },
        data: {
          code: "venue-main-test",
          displayName: "장소 테스트",
        },
      });

      const renamed = await rawPrisma.endpoint.findUniqueOrThrow({
        where: { publicId: endpoint.publicId },
      });
      const persistedEvent = await rawPrisma.event.findUniqueOrThrow({
        where: { id: event.id },
      });

      assert.equal(renamed.id, endpoint.id);
      assert.equal(renamed.code, "venue-main-test");
      assert.equal(renamed.displayName, "장소 테스트");
      assert.equal(persistedEvent.endpointId, endpoint.id);

      await appPrisma.endpoint.update({
        where: { id: endpoint.id },
        data: {
          code: endpoint.code,
          displayName: endpoint.displayName,
        },
      });
    });

    await t.test("same Site cannot contain duplicate Endpoint code", async () => {
      await assert.rejects(
        rawPrisma.endpoint.create({
          data: {
            publicId: createEndpointPublicId(),
            siteId: site.id,
            code: endpoint.code,
            kind: "venue",
            displayName: "duplicate",
          },
        }),
        (error: unknown) =>
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002",
      );
    });

    await t.test("different Site can reuse Endpoint code with a new publicId", async () => {
      const temporarySite = await rawPrisma.site.create({
        data: {
          code: "identity-test-" + randomUUID(),
          name: "Identity Test Site",
        },
      });
      temporarySiteId = temporarySite.id;

      const newPublicId = createEndpointPublicId();
      const created = await rawPrisma.endpoint.create({
        data: {
          publicId: newPublicId,
          siteId: temporarySite.id,
          code: endpoint.code,
          kind: "test_point",
          displayName: endpoint.displayName,
        },
      });
      temporaryEndpointId = created.id;

      assert.notEqual(created.publicId, endpoint.publicId);
      assert.match(created.publicId, /^ep_[A-Za-z0-9_-]{8,12}$/);
      assert.equal(created.code, endpoint.code);
    });

    await t.test("retired Endpoint preserves its publicId", async () => {
      assert.ok(temporaryEndpointId);

      const before = await rawPrisma.endpoint.findUniqueOrThrow({
        where: { id: temporaryEndpointId },
      });
      await appPrisma.endpoint.update({
        where: { id: temporaryEndpointId },
        data: { status: "retired" },
      });
      const retired = await rawPrisma.endpoint.findUniqueOrThrow({
        where: { publicId: before.publicId },
      });

      assert.equal(retired.status, "retired");
      assert.equal(retired.publicId, before.publicId);
    });

    await t.test("application layer rejects Endpoint deletion", async () => {
      assert.ok(temporaryEndpointId);

      await assert.rejects(
        appPrisma.endpoint.delete({
          where: { id: temporaryEndpointId },
        }),
        /Endpoint deletion is forbidden; set status=retired/,
      );
    });

    await t.test("application layer rejects publicId changes", async () => {
      await assert.rejects(
        appPrisma.endpoint.update({
          where: { id: endpoint.id },
          data: { publicId: createEndpointPublicId() },
        }),
        /Endpoint publicId is immutable/,
      );
    });

    await t.test("database rejects public_id changes that bypass the app", async () => {
      await assert.rejects(
        rawPrisma.endpoint.update({
          where: { id: endpoint.id },
          data: { publicId: createEndpointPublicId() },
        }),
      );

      const unchanged = await rawPrisma.endpoint.findUniqueOrThrow({
        where: { id: endpoint.id },
      });
      assert.equal(unchanged.publicId, endpoint.publicId);
    });

    await t.test("all original Endpoint publicIds remain unchanged", async () => {
      const current = await rawPrisma.endpoint.findMany({
        where: { siteId: site.id },
        orderBy: { code: "asc" },
        select: { id: true, publicId: true },
      });

      assert.deepEqual(current, originalEndpointIds);
    });
  } finally {
    await rawPrisma.event.deleteMany({
      where: { sessionId: testSessionId },
    });

    if (temporaryEndpointId) {
      await rawPrisma.endpoint.deleteMany({
        where: { id: temporaryEndpointId },
      });
    }

    if (temporarySiteId) {
      await rawPrisma.site.deleteMany({
        where: { id: temporarySiteId },
      });
    }

    await rawPrisma.endpoint.update({
      where: { id: endpoint.id },
      data: {
        code: endpoint.code,
        displayName: endpoint.displayName,
        status: endpoint.status,
      },
    });

    await appPrisma.$disconnect();
    await rawPrisma.$disconnect();
  }
});
