import { z } from "zod";
import { aiResultSchema } from "./recommendations.js";

export const auditRequestSchema = z.strictObject({
  url: z
    .string()
    .trim()
    .max(2048)
    .refine((value) => {
      if (!/^https?:\/\/[^/?#]/i.test(value) || /[\\\s]/u.test(value))
        return false;
      if (
        Array.from(value).some(
          (character) =>
            character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
        )
      )
        return false;
      if (/^https?:\/\/[^/?#]*@/i.test(value)) return false;
      const url = URL.parse(value);
      return (
        url !== null &&
        url.port === "" &&
        url.username === "" &&
        url.password === ""
      );
    }, "Enter an absolute HTTP or HTTPS URL without credentials or a custom port."),
});

const text = z.string().max(300);
const pageUrl = z.string().max(2048);
const sample = <T extends z.ZodType>(item: T) =>
  z.strictObject({
    total: z.number().int().nonnegative(),
    samples: z.array(item).max(100),
  });

const headingSchema = z.strictObject({
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  text,
});
const imageSchema = z.strictObject({
  src: pageUrl.nullable(),
  alt: text.nullable(),
});
const linkSchema = z.strictObject({ url: pageUrl, text });
const robotsSchema = z.strictObject({
  source: z.enum(["robots", "googlebot", "googlebot-news", "x-robots-tag"]),
  value: text,
});

export const extractedPageSchema = z.strictObject({
  sourceUrl: pageUrl,
  finalUrl: pageUrl,
  httpStatus: z.number().int().min(200).max(299),
  title: text.nullable(),
  description: text.nullable(),
  canonicalUrl: pageUrl.nullable(),
  viewport: text.nullable(),
  visibleText: z.string().max(1000),
  headings: sample(headingSchema).extend({
    h1Count: z.number().int().nonnegative(),
  }),
  images: sample(imageSchema).extend({
    missingAltCount: z.number().int().nonnegative(),
    emptyAltCount: z.number().int().nonnegative(),
    missingAltSamples: z.array(imageSchema).max(100),
  }),
  links: z.strictObject({
    internal: sample(linkSchema),
    external: sample(linkSchema),
  }),
  robots: sample(robotsSchema),
});

const evidenceValue = z.union([z.string().max(2048), z.number(), z.null()]);
export const seoFindingSchema = z.strictObject({
  checkId: z.enum([
    "page-title",
    "meta-description",
    "image-alt",
    "canonical",
    "h1-count",
    "viewport",
  ]),
  status: z.enum(["pass", "issue", "review"]),
  severity: z.enum(["info", "low", "medium"]),
  description: text,
  evidence: z
    .array(z.strictObject({ label: text, value: evidenceValue }))
    .min(1)
    .max(6),
});

export const auditResponseSchema = z.strictObject({
  page: extractedPageSchema,
  findings: z.array(seoFindingSchema).max(6),
  ai: aiResultSchema,
});

export const auditErrorSchema = z.strictObject({
  error: z.strictObject({
    code: z.enum([
      "INVALID_URL",
      "INVALID_BODY",
      "BLOCKED_URL",
      "BODY_TOO_LARGE",
      "UNSUPPORTED_MEDIA_TYPE",
      "FORBIDDEN_ORIGIN",
      "AUDIT_BUSY",
      "FETCH_FAILED",
      "UPSTREAM_HTTP_ERROR",
      "FETCH_TIMEOUT",
      "INTERNAL_ERROR",
      "NOT_FOUND",
      "INVALID_PARAMETERS",
      "STALE_REVIEW",
      "INVALID_TRANSITION",
      "NO_APPROVED_RECOMMENDATIONS",
    ]),
    message: z.string(),
    requestId: z.uuid(),
  }),
});

export type AuditResponse = z.infer<typeof auditResponseSchema>;
export type ExtractedPage = z.infer<typeof extractedPageSchema>;
export type SeoFinding = z.infer<typeof seoFindingSchema>;
export type AuditErrorCode = z.infer<typeof auditErrorSchema>["error"]["code"];
