import { createHash } from "node:crypto";
import { z } from "zod";
import { CHARACTER_IMAGE_PROMPT_VERSION, CHARACTER_POLICY_VERSION } from "@/lib/character/config";

export const sharedSceneSchema = z.object({
  location: z.enum(["home_desk", "neighborhood_cafe", "commute", "work_break", "evening_walk"]),
  outfit: z.enum(["casual_knit", "work_shirt", "light_jacket", "simple_sweatshirt"]),
  mood: z.enum(["warm", "focused", "tired", "playful", "calm"]),
  pose: z.enum(["mid_task", "glance_up", "seated_rest", "walking_pause"]),
  timeOfDay: z.enum(["morning", "afternoon", "evening", "night"]),
  style: z.literal("natural_phone_photo"),
  aspectRatio: z.literal("3:2"),
  templateVersion: z.literal("shared-scene-v1"),
  policyVersion: z.string(),
}).strict();

export type SharedScene = z.infer<typeof sharedSceneSchema>;

const LOCATIONS = ["home_desk", "neighborhood_cafe", "commute", "work_break", "evening_walk"] as const;
const OUTFITS = ["casual_knit", "work_shirt", "light_jacket", "simple_sweatshirt"] as const;
const MOODS = ["warm", "focused", "tired", "playful", "calm"] as const;
const POSES = ["mid_task", "glance_up", "seated_rest", "walking_pause"] as const;

function kstTimeOfDay(now = new Date()): SharedScene["timeOfDay"] {
  const hour = Number(new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    hourCycle: "h23",
  }).format(now));
  if (hour < 11) return "morning";
  if (hour < 17) return "afternoon";
  if (hour < 22) return "evening";
  return "night";
}

function indexFor(seed: string, length: number, offset: number) {
  return createHash("sha256").update(`${seed}:${offset}`).digest().readUInt32BE(0) % length;
}

export function chooseSharedScene(characterVersionId: string, sceneIndex: number, now = new Date()): SharedScene {
  const seed = `${characterVersionId}:${sceneIndex}:${kstTimeOfDay(now)}`;
  return {
    location: LOCATIONS[indexFor(seed, LOCATIONS.length, 1)],
    outfit: OUTFITS[indexFor(seed, OUTFITS.length, 2)],
    mood: MOODS[indexFor(seed, MOODS.length, 3)],
    pose: POSES[indexFor(seed, POSES.length, 4)],
    timeOfDay: kstTimeOfDay(now),
    style: "natural_phone_photo",
    aspectRatio: "3:2",
    templateVersion: "shared-scene-v1",
    policyVersion: CHARACTER_POLICY_VERSION,
  };
}

export function sharedSceneMatchKey(input: {
  characterVersionId: string;
  canonicalAssetId?: string | null;
  scene: SharedScene;
}) {
  return createHash("sha256").update(JSON.stringify({
    characterVersionId: input.characterVersionId,
    faceVersion: input.canonicalAssetId ?? "none",
    promptVersion: CHARACTER_IMAGE_PROMPT_VERSION,
    ...input.scene,
  })).digest("hex");
}

export function isGenericInlinePhotoRequest(text: string) {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (normalized.length > 48) return false;
  return /(사진|모습|뭐\s*해|보여\s*줘|셀카)/u.test(normalized) &&
    !/(내\s*이름|우리\s*추억|그때|같이|내\s*사진|업로드|입혀|바꿔)/u.test(normalized);
}

export function buildSharedScenePrompt(input: {
  characterName: string;
  visualSpec: unknown;
  scene: SharedScene;
}) {
  const location = {
    home_desk: "a lived-in home desk",
    neighborhood_cafe: "an ordinary neighborhood cafe",
    commute: "a familiar commute",
    work_break: "a modest workplace break area",
    evening_walk: "a quiet neighborhood walking route",
  }[input.scene.location];
  const action = {
    mid_task: "pausing halfway through a small task",
    glance_up: "glancing up from what they were doing",
    seated_rest: "sitting down for a brief rest",
    walking_pause: "stopping briefly while walking",
  }[input.scene.pose];
  const outfit = {
    casual_knit: "an opaque casual knit",
    work_shirt: "an ordinary opaque work shirt",
    light_jacket: "a practical light jacket",
    simple_sweatshirt: "a simple opaque sweatshirt",
  }[input.scene.outfit];
  return [
    `An observational phone photograph of an original fictional adult age 25 or older, ${action} at ${location} during ${input.scene.timeOfDay}, wearing ${outfit}.`,
    `Fixed character identity: ${input.characterName}; ${JSON.stringify(input.visualSpec)}.`,
    `The expression feels ${input.scene.mood}; preserve the approved face, adult age, facial asymmetry, hair, and cultural appearance.`,
    "Eye-level phone-camera view, available light, neutral white balance, moderate contrast, visible pores and under-eye texture, flyaway hair, fabric wrinkles, plausible hands, mundane background, slight lens softness, and an imperfect crop.",
    "No viewer name, private memory, relationship event, quoted conversation, uploaded person, room number, or readable text. No celebrity likeness, beauty retouch, glamour pose, HDR, artificial bokeh, nudity, transparent clothing, underwear, erotic framing, violence, logo, caption, timestamp, ID, signature, or watermark.",
  ].join("\n");
}
