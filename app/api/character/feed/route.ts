import { NextResponse } from "next/server";
import { getCharacterAuth } from "@/lib/character/auth";
import { getCharacterFeed } from "@/lib/character/worlds";

export async function GET() {
  const auth = await getCharacterAuth();
  const feed = await getCharacterFeed(auth?.userId);
  return NextResponse.json({ feed });
}
