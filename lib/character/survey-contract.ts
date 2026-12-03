import { z } from "zod";

export const SURVEY_VERSION = "intent-price-v3";
export const chatOptions = [
  ["immersive_50", "몰입대화 1회 50원이면 이용"] ,
  ["bundle_350", "몰입대화 + 실사 사진 350원이면 이용"] ,
  ["free_only", "무료일 때만"],
] as const;
export const photoOptions = [
  ["scene_100_300", "일러스트 100원 / 실사 300원이면 이용"] ,
  ["lower_price", "더 낮은 가격이면 고려할래요"] ,
  ["free_only", "무료 사진만 받을래요"],
] as const;
export const surveyKindSchema = z.enum(["chat_20", "photo_3"]);
export type SurveyKind = z.infer<typeof surveyKindSchema>;
export const surveyActionSchema = z.object({
  requestId: z.string().uuid(),
  kind: surveyKindSchema,
  action: z.enum(["shown", "answer", "dismiss"]),
  expectedRevision: z.number().int().min(0),
  chatOption: z.enum(["immersive_50", "bundle_350", "free_only"]).nullable().optional(),
  photoOption: z.enum(["scene_100_300", "lower_price", "free_only"]).nullable().optional(),
}).strict().superRefine((v, ctx) => {
  if (v.action !== "answer" && (v.chatOption !== undefined || v.photoOption !== undefined)) ctx.addIssue({ code: "custom", message: "answer_only" });
  if (v.action === "answer" && v.chatOption === undefined && v.photoOption === undefined) ctx.addIssue({ code: "custom", message: "answer_required" });

});
export type SurveyState = {
  kind: SurveyKind; eligible: boolean; shown: boolean; dismissed: boolean; revision: number;
  chatOption: string | null; photoOption: string | null;
};
export function surveyEligible(kind: SurveyKind, completedTurns: number, deliveredPhotosToday: number) {
  return kind === "chat_20" ? completedTurns > 20 : deliveredPhotosToday >= 3;
}
export function surveyComplete(state: SurveyState) {
  return Boolean(state.chatOption && state.photoOption);
}
