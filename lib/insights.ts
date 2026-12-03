import {
  type CompatibilityResult,
  type FortuneResult,
  type FortuneWorkStatus,
  type PersonInput,
} from "@/lib/insight-schemas";
import {
  generateDeterministicCompatibility,
  generateDeterministicFortune,
} from "@/lib/saju-engine";
export async function generateFortune(person: PersonInput, workStatus: FortuneWorkStatus = "other"): Promise<FortuneResult> {
  return generateDeterministicFortune(person, undefined, workStatus);
}

export async function generateCompatibility(
  personA: PersonInput,
  personB: PersonInput,
): Promise<CompatibilityResult> {
  return generateDeterministicCompatibility(personA, personB);
}
