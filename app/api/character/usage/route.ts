import { NextResponse } from "next/server";
import { characterApiError } from "@/lib/character/http";
import { requireCharacterAuth } from "@/lib/character/auth";
import { getUsage } from "@/lib/character/usage";

export async function GET() {
  try {
    const auth = await requireCharacterAuth();
    return NextResponse.json(await getUsage(auth.userId));
  } catch (error) {
    return characterApiError(error);
  }
}
