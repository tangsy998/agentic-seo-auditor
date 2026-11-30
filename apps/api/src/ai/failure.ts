import type { AiErrorCode } from "@seo-auditor/shared";

export class AiFailure extends Error {
  constructor(readonly code: AiErrorCode) {
    super(code);
  }
}
