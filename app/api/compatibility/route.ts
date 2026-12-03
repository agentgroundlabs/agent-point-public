import { recordServerOutcome } from "@/lib/operations/telemetry";
import { NextResponse } from "next/server";
import { getAgeBand, recommendCharacter } from "@/lib/characters";
import { getEndpointCapabilityData } from "@/lib/endpoint";
import { compatibilityRequestSchema } from "@/lib/insight-schemas";
import { generateCompatibility } from "@/lib/insights";
import { isRateLimited } from "@/lib/rate-limit";

export async function POST(request: Request) {
  if (isRateLimited(request, "compatibility")) {
    await recordServerOutcome(request, "compatibility", "limit", undefined, "rate_limited");
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  await recordServerOutcome(request, "compatibility", "requested");
  const parsed = compatibilityRequestSchema.safeParse(payload);
  if (!parsed.success) {
    await recordServerOutcome(request, "compatibility", "failed", undefined, "invalid_input");
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  const endpoint = await getEndpointCapabilityData(
    parsed.data.publicId,
    "couple_match",
  );
  if (!endpoint) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  try {
    const result = await generateCompatibility(
      parsed.data.personA,
      parsed.data.personB,
    );
    const character = recommendCharacter({
      ageBand: getAgeBand(parsed.data.personA.birthDate),
      archetype: result.archetype,
      selectedCapability: "couple_match",
    });
    await recordServerOutcome(request, "compatibility", "succeeded", endpoint.id);
    return NextResponse.json({ result, character }, { headers: { "cache-control": "no-store" } });
  } catch {
    await recordServerOutcome(request, "compatibility", "failed", endpoint.id, "calculation_failed");
    return NextResponse.json({ error: "generation_failed" }, { status: 502 });
  }
}
