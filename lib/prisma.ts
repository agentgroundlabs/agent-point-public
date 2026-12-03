import { PrismaClient } from "@prisma/client";
import {
  assertEndpointPublicIdIsNotUpdated,
  rejectEndpointDeletion,
} from "@/lib/endpoint-identity";

function createPrismaClient() {
  if (!process.env.POINT_DATABASE_URL) {
    throw new Error("POINT_DATABASE_URL is required");
  }

  return new PrismaClient().$extends({
    query: {
      endpoint: {
        async update({ args, query }) {
          assertEndpointPublicIdIsNotUpdated(args.data);
          return query(args);
        },
        async updateMany({ args, query }) {
          assertEndpointPublicIdIsNotUpdated(args.data);
          return query(args);
        },
        async upsert({ args, query }) {
          assertEndpointPublicIdIsNotUpdated(args.update);
          return query(args);
        },
        async delete() {
          return rejectEndpointDeletion();
        },
        async deleteMany() {
          return rejectEndpointDeletion();
        },
      },
    },
  });
}

type AppPrismaClient = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as unknown as {
  prisma?: AppPrismaClient;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
