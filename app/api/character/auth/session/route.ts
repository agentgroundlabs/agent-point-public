import { NextResponse } from "next/server";
import { getCharacterAuth } from "@/lib/character/auth";

export async function GET() {
  const auth = await getCharacterAuth();
  if (!auth) return NextResponse.json({ authenticated: false }, { status: 401 });
  return NextResponse.json({ authenticated: true, userId: auth.userId });
}
