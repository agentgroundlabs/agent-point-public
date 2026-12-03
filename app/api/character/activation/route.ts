import { NextResponse } from "next/server";

// Compatibility tombstone: room confirmation was removed for the free beta.
export async function POST() {
  return NextResponse.json({ error: "activation_no_longer_required" }, { status: 410 });
}
