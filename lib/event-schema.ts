import { z } from "zod";

export const moodKeys = ["calm", "excited", "happy", "tired", "neutral"] as const;

const eventNamesWithoutMetadata = [
  "endpoint_viewed",
  "capability_selected",
  "fortune_form_viewed",
  "fortune_generated",
  "fortune_generation_failed",
  "compatibility_form_viewed",
  "compatibility_generated",
  "compatibility_generation_failed",
  "promotion_selected",
  "character_teaser_selected",
] as const;

const baseEventSchema = z.object({
  endpointId: z.string().min(1),
  sessionId: z.string().uuid(),
  capabilityId: z.string().min(1).optional(),
});

export const eventPayloadSchema = z.union([
  baseEventSchema.extend({
    eventName: z.enum(eventNamesWithoutMetadata),
    metadata: z.undefined().optional(),
  }),
  baseEventSchema.extend({
    eventName: z.literal("mood_checked"),
    metadata: z.object({ mood: z.enum(moodKeys).nullable() }).strict(),
  }),
]);

export type EventPayload = z.infer<typeof eventPayloadSchema>;
