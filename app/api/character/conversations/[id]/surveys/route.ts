import { requestTelemetryContext } from "@/lib/operations/telemetry";
import { NextRequest, NextResponse } from "next/server";
import { requireCharacterAccount } from "@/lib/character/auth";
import { characterApiError } from "@/lib/character/http";
import { surveyActionSchema } from "@/lib/character/survey-contract";
import { getSurveys, updateSurvey } from "@/lib/character/surveys";

function errorResponse(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  if (code.startsWith("survey_")) return NextResponse.json({ error: code }, { status: code === "survey_not_found" ? 404 : 409 });
  return characterApiError(error);
}
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCharacterAccount();
    return NextResponse.json({ surveys: await getSurveys(auth.userId, (await context.params).id) }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireCharacterAccount();
    const input = surveyActionSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    return NextResponse.json({ survey: await updateSurvey(auth.userId, (await context.params).id, input.data, await requestTelemetryContext(request, auth.acquisitionEndpointId)) });
  } catch (error) { return errorResponse(error); }
}
