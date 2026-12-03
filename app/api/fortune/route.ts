import { recordServerOutcome } from "@/lib/operations/telemetry";
import { NextResponse } from "next/server";
import { getAgeBand, recommendCharacter } from "@/lib/characters";
import { getEndpointCapabilityData } from "@/lib/endpoint";
import { fortuneRequestSchema } from "@/lib/insight-schemas";
import { generateFortune } from "@/lib/insights";
import { isRateLimited } from "@/lib/rate-limit";

export async function POST(request: Request) {
  if (isRateLimited(request, "fortune")) {
    await recordServerOutcome(request, "fortune", "limit", undefined, "rate_limited");
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  await recordServerOutcome(request, "fortune", "requested");
  const parsed = fortuneRequestSchema.safeParse(payload);
  if (!parsed.success) {
    await recordServerOutcome(request, "fortune", "failed", undefined, "invalid_input");
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  const endpoint = await getEndpointCapabilityData(
    parsed.data.publicId,
    "daily_fortune",
  );
  if (!endpoint) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  try {
    const result = await generateFortune(parsed.data.person, parsed.data.workStatus);
    const character = recommendCharacter({
      ageBand: getAgeBand(parsed.data.person.birthDate),
      archetype: result.archetype,
      selectedCapability: "daily_fortune",
    });
    await recordServerOutcome(request, "fortune", "succeeded", endpoint.id);
    return NextResponse.json({ result, character }, { headers: { "cache-control": "no-store" } });
  } catch {
    await recordServerOutcome(request, "fortune", "failed", endpoint.id, "calculation_failed");
    return NextResponse.json({ error: "generation_failed" }, { status: 502 });
  }
}
