import type { AuditErrorCode } from "@seo-auditor/shared";

export class AuditError extends Error {
  constructor(
    readonly code: AuditErrorCode,
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
