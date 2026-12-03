import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", service: "point-web", revision: process.env.RAILWAY_GIT_COMMIT_SHA ?? process.env.POINT_BUILD_REVISION ?? "local", time: new Date().toISOString() }, { headers: { "cache-control": "no-store" } });
  } catch { return NextResponse.json({ status: "unavailable", service: "point-web" }, { status: 503 }); }
}
