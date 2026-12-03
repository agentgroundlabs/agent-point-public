import { z } from "zod";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function isAtLeast14(birthDate: string) {
  const [year, month, day] = birthDate.split("-").map(Number);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(year, month - 1, day) <= Date.UTC(value("year") - 14, value("month") - 1, value("day"));
}

export const personInputSchema = z
  .object({
    nickname: z.string().trim().max(20).optional().default(""),
    birthDate: z.string().regex(datePattern),
    birthTime: z.union([z.string().regex(timePattern), z.literal("unknown")]),
    gender: z.enum(["woman", "man"]),
  })
  .strict()
  .refine(
    ({ birthDate }) => {
      const parsed = new Date(`${birthDate}T00:00:00Z`);
      const [year, month, day] = birthDate.split("-").map(Number);
      return (
        !Number.isNaN(parsed.valueOf()) &&
        parsed.getUTCFullYear() === year &&
        parsed.getUTCMonth() + 1 === month &&
        parsed.getUTCDate() === day &&
        parsed <= new Date()
      );
    },
    { path: ["birthDate"], message: "invalid_birth_date" },
  )
  .refine(({ birthDate }) => isAtLeast14(birthDate), {
    path: ["birthDate"],
    message: "minimum_age_14",
  });

export const fortuneRequestSchema = z
  .object({
    publicId: z.string().regex(/^ep_[A-Za-z0-9_-]{8,12}$/),
    person: personInputSchema,
    workStatus: z.enum(["employed", "job_seeking", "student", "other"]).optional().default("other"),
  })
  .strict();

export const compatibilityRequestSchema = z
  .object({
    publicId: z.string().regex(/^ep_[A-Za-z0-9_-]{8,12}$/),
    personA: personInputSchema,
    personB: personInputSchema,
  })
  .strict();

const scoredTextSchema = z.object({
  score: z.number().int().min(0).max(100),
  text: z.string().min(1),
});

export const fortuneResultSchema = z.object({
  dateLabel: z.string().min(1),
  archetype: z.string().min(1),
  headline: z.string().min(1),
  summary: z.string().min(1),
  overallScore: z.number().int().min(0).max(100),
  love: scoredTextSchema,
  study: scoredTextSchema,
  work: scoredTextSchema,
  money: scoredTextSchema,
  social: scoredTextSchema,
  energy: scoredTextSchema,
  currentPeriod: z.enum(["morning", "afternoon", "evening"]),
  currentGuide: z.string().min(1),
  timeFlow: z
    .array(
      z.object({
        period: z.enum(["morning", "afternoon", "evening"]),
        text: z.string().min(1),
      }),
    )
    .length(3),
  lucky: z.object({
    color: z.string().min(1),
    keyword: z.string().min(1),
    action: z.string().min(1),
  }),
  avoid: z.string().min(1),
  todayAction: z.string().min(1),
});

export const compatibilityResultSchema = z.object({
  dateLabel: z.string().min(1),
  archetype: z.string().min(1),
  headline: z.string().min(1),
  score: z.number().int().min(0).max(100),
  summary: z.string().min(1),
  attraction: scoredTextSchema,
  communication: scoredTextSchema,
  rhythm: scoredTextSchema,
  trust: scoredTextSchema,
  today: scoredTextSchema,
  whyAttracted: z.string().min(1),
  relationshipStyles: z.object({
    personA: z.string().min(1),
    personB: z.string().min(1),
  }),
  strengths: z.array(z.string().min(1)).length(3),
  frictions: z.array(z.string().min(1)).length(2),
  conversationTip: z.string().min(1),
  repairTip: z.string().min(1),
  dateIdea: z.string().min(1),
  todayTogether: z.string().min(1),
  oneLine: z.string().min(1),
});

export type PersonInput = z.infer<typeof personInputSchema>;
export type FortuneWorkStatus = z.infer<typeof fortuneRequestSchema>["workStatus"];
export type FortuneResult = z.infer<typeof fortuneResultSchema>;
export type CompatibilityResult = z.infer<typeof compatibilityResultSchema>;
