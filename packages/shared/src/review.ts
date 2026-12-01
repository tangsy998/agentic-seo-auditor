import { z } from "zod";
import { recommendationSchema } from "./recommendations.js";
import { auditResponseSchema, seoFindingSchema } from "./audit.js";

export const auditIdSchema = z.uuid();
const timestamp = z.iso.datetime();

export const reviewStatusSchema = z.enum(["pending", "approved", "rejected"]);
export const reviewActionSchema = z.enum([
  "edit",
  "approve",
  "reject",
  "reopen",
]);
export const recommendationContentSchema = z.strictObject({
  title: z.string().trim().min(1).max(100),
  action: z.string().trim().min(1).max(500),
});
const revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
export const reviewRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("edit"),
    expectedRevision: revision,
    content: recommendationContentSchema,
  }),
  z.strictObject({
    action: z.enum(["approve", "reject", "reopen"]),
    expectedRevision: revision,
  }),
]);

export const persistedRecommendationSchema = z.strictObject({
  id: auditIdSchema,
  original: recommendationSchema,
  edited: recommendationContentSchema.nullable(),
  status: reviewStatusSchema,
  revision,
  updatedAt: timestamp,
  reviewedAt: timestamp.nullable(),
});

const count = z.number().int().nonnegative();
export const reviewSummarySchema = z.strictObject({
  total: count,
  pending: count,
  approved: count,
  rejected: count,
});
export const savedAuditSchema = auditResponseSchema.extend({
  id: auditIdSchema,
  createdAt: timestamp,
  recommendations: z.array(persistedRecommendationSchema).max(5),
  review: reviewSummarySchema,
});
export const pageQuerySchema = z.strictObject({
  limit: z
    .string()
    .regex(/^\d{1,2}$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(50))
    .default(20),
  offset: z
    .string()
    .regex(/^\d{1,7}$/)
    .transform(Number)
    .pipe(z.number().int().min(0).max(1_000_000))
    .default(0),
});
export const auditListSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        id: auditIdSchema,
        createdAt: timestamp,
        sourceUrl: z.string().max(2048),
        finalUrl: z.string().max(2048),
        mode: z.enum(["mock", "live"]),
        aiStatus: z.enum(["completed", "skipped", "failed"]),
        review: reviewSummarySchema,
      }),
    )
    .max(50),
  nextOffset: count.nullable(),
});
export const reviewHistorySchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        revision,
        action: reviewActionSchema,
        from: reviewStatusSchema,
        to: reviewStatusSchema,
        content: recommendationContentSchema.nullable(),
        at: timestamp,
      }),
    )
    .max(50),
  nextOffset: count.nullable(),
});
export const reportFormatSchema = z.enum(["markdown", "json"]);
export const reportQuerySchema = z.strictObject({ format: reportFormatSchema });
export const jsonReportSchema = z.strictObject({
  auditId: auditIdSchema,
  sourceUrl: z.string().max(2048),
  finalUrl: z.string().max(2048),
  createdAt: timestamp,
  aiMode: z.enum(["mock", "live"]),
  model: z.string().nullable(),
  findings: z.array(seoFindingSchema).max(6),
  approvedRecommendations: z
    .array(
      persistedRecommendationSchema.extend({
        status: z.literal("approved"),
        reviewedAt: timestamp,
        effective: recommendationContentSchema,
        supportingFinding: seoFindingSchema,
      }),
    )
    .min(1)
    .max(5),
});

export type AuditSnapshot = z.infer<typeof auditResponseSchema>;
export type SavedAudit = z.infer<typeof savedAuditSchema>;
export type ReviewRequest = z.infer<typeof reviewRequestSchema>;
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;
export type RecommendationContent = z.infer<typeof recommendationContentSchema>;
export type PersistedRecommendation = z.infer<
  typeof persistedRecommendationSchema
>;
export type ReviewSummary = z.infer<typeof reviewSummarySchema>;
export type AuditList = z.infer<typeof auditListSchema>;
export type ReviewHistory = z.infer<typeof reviewHistorySchema>;
export type ReportFormat = z.infer<typeof reportFormatSchema>;
