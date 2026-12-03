import { NextResponse } from "next/server";
import { CharacterAuthError } from "@/lib/character/auth";
import { UsageLimitError } from "@/lib/character/usage";

export function characterApiError(error: unknown) {
  if (error instanceof CharacterAuthError) {
    return NextResponse.json({ error: error.code }, { status: error.status });
  }
  if (error instanceof UsageLimitError) {
    return NextResponse.json({ error: error.code }, { status: 429 });
  }
  if (error instanceof Error && ["bundle_exhausted", "bundle_unavailable", "upload_not_found", "photo_consent_required", "upload_too_large", "upload_format_unsupported", "upload_limit", "session_points_limit", "unused_paid_points", "price_confirmation_required", "insufficient_points", "product_unavailable", "request_conflict", "request_already_released"].includes(error.message)) return NextResponse.json({ error: error.message }, { status: 409 });
  if (error instanceof Error && error.message === "invalid_request") {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  if (error instanceof Error && error.message === "reply_in_progress") {
    return NextResponse.json({ error: "reply_in_progress" }, { status: 409 });
  }
  if (error instanceof Error && error.message === "operations_in_progress") {
    return NextResponse.json({ error: "operations_in_progress" }, { status: 409 });
  }
  return NextResponse.json({ error: "character_service_unavailable" }, { status: 503 });
}
