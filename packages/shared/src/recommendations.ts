import { z } from "zod";

export const actionIdSchema = z.enum([
  "write-title",
  "write-description",
  "review-image-alt",
  "review-canonical",
  "add-main-heading",
  "clarify-main-heading",
  "review-viewport",
]);

export const recommendationDraftSchema = z.strictObject({
  proposals: z
    .array(
      z.strictObject({
        actionId: actionIdSchema,
        findingId: z.string().min(1).max(50),
      }),
    )
    .max(5),
});

export const recommendationSchema = z.strictObject({
  actionId: actionIdSchema,
  findingId: z.string().min(1).max(50),
  category: z.enum([
    "metadata",
    "accessibility",
    "indexing",
    "content",
    "mobile",
  ]),
  severity: z.enum(["low", "medium"]),
  title: z.string().min(1).max(100),
  action: z.string().min(1).max(500),
});

export const aiErrorCodeSchema = z.enum([
  "AI_CONFIGURATION",
  "AI_TIMEOUT",
  "AI_LIMIT",
  "AI_PROVIDER_FAILURE",
  "AI_INVALID_OUTPUT",
]);

export const aiMetricsSchema = z.strictObject({
  model: z.string().max(120).nullable(),
  inputTokens: z.number().int().nonnegative().nullable(),
  outputTokens: z.number().int().nonnegative().nullable(),
  latencyMs: z.number().int().nonnegative(),
  modelCalls: z.number().int().nonnegative(),
  toolCalls: z.number().int().nonnegative(),
  costUsd: z.number().nonnegative().nullable(),
});

const common = {
  mode: z.enum(["mock", "live"]),
  metrics: aiMetricsSchema,
};

export const aiResultSchema = z.discriminatedUnion("status", [
  z.strictObject({
    ...common,
    status: z.literal("completed"),
    recommendations: z.array(recommendationSchema).max(5),
  }),
  z.strictObject({
    ...common,
    status: z.literal("skipped"),
    recommendations: z.tuple([]),
  }),
  z.strictObject({
    ...common,
    status: z.literal("failed"),
    recommendations: z.tuple([]),
    error: z.strictObject({ code: aiErrorCodeSchema, message: z.string() }),
  }),
]);

export type Recommendation = z.infer<typeof recommendationSchema>;
export type RecommendationDraft = z.infer<typeof recommendationDraftSchema>;
export type AiErrorCode = z.infer<typeof aiErrorCodeSchema>;
export type AiMetrics = z.infer<typeof aiMetricsSchema>;
export type AiResult = z.infer<typeof aiResultSchema>;
