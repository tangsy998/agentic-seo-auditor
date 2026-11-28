import { z } from "zod";

export * from "./audit.js";

export const healthResponseSchema = z.strictObject({ status: z.literal("ok") });
export type HealthResponse = z.infer<typeof healthResponseSchema>;
