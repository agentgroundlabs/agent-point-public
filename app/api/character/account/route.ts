import { NextResponse } from "next/server";
import { requireCharacterAuth } from "@/lib/character/auth";
import { CHARACTER_SESSION_COOKIE } from "@/lib/character/config";
import { characterApiError } from "@/lib/character/http";
import { deleteOwnedAccount } from "@/lib/character/deletion";

export async function DELETE() {
  try {
    const auth = await requireCharacterAuth();
    await deleteOwnedAccount(auth.userId);
    const response = new NextResponse(null, { status: 204 });
    response.cookies.set(CHARACTER_SESSION_COOKIE, "", { path: "/", expires: new Date(0) });
    return response;
  } catch (error) { return characterApiError(error); }
}
