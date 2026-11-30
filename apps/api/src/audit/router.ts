import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import type { Recommend } from "../ai/service.js";
import {
  auditRequestSchema,
  auditResponseSchema,
  type AuditErrorCode,
} from "@seo-auditor/shared";
import { analyzePage } from "./checks.js";
import { AuditError } from "./error.js";
import { extractPage } from "./extract.js";
import { fetchPublicHtml } from "./retrieve.js";

export function createAuditRouter(
  fetchPage: typeof fetchPublicHtml,
  recommend: Recommend,
) {
  const router = express.Router();
  let busy = false;
  router.use((_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });

  router.post(
    "/",
    (request, _response, next) => {
      const host = request.get("host") ?? "";
      const origin = request.get("origin");
      const localHosts = [request.socket.localPort, 5173].flatMap((port) => [
        `127.0.0.1:${port}`,
        `localhost:${port}`,
      ]);
      if (
        !localHosts.includes(host) ||
        (origin !== undefined && origin !== `http://${host}`)
      ) {
        throw new AuditError(
          "FORBIDDEN_ORIGIN",
          403,
          "Submit audit requests from the local application.",
        );
      }
      if (!request.is("application/json")) {
        throw new AuditError(
          "UNSUPPORTED_MEDIA_TYPE",
          415,
          "Send an application/json request.",
        );
      }
      next();
    },
    express.json({ limit: "16kb", inflate: false }),
    async (request, response) => {
      const input = auditRequestSchema.safeParse(request.body);
      if (!input.success) {
        if (
          input.error.issues.every(
            (issue) => issue.path.length === 1 && issue.path[0] === "url",
          )
        ) {
          throw new AuditError(
            "INVALID_URL",
            400,
            "Enter an absolute HTTP or HTTPS URL without credentials or a custom port.",
          );
        }
        throw new AuditError(
          "INVALID_BODY",
          400,
          "Send a JSON object containing only the url field.",
        );
      }
      if (busy) {
        response.set("Retry-After", "1");
        throw new AuditError(
          "AUDIT_BUSY",
          429,
          "An audit is already running. Try again shortly.",
        );
      }
      busy = true;
      try {
        const page = extractPage(await fetchPage(input.data.url));
        const findings = analyzePage(page);
        const ai = await recommend(page, findings);
        response
          .status(200)
          .json(auditResponseSchema.parse({ page, findings, ai }));
      } finally {
        busy = false;
      }
    },
  );

  const sendError: ErrorRequestHandler = (
    error: unknown,
    _request,
    response,
    next,
  ) => {
    if (response.headersSent) return next(error);
    const type =
      typeof error === "object" && error !== null && "type" in error
        ? error.type
        : undefined;
    const errors: Record<string, [AuditErrorCode, number, string]> = {
      "entity.parse.failed": [
        "INVALID_BODY",
        400,
        "Send a valid JSON request.",
      ],
      "entity.too.large": [
        "BODY_TOO_LARGE",
        413,
        "The request body exceeds 16 KiB.",
      ],
      "encoding.unsupported": [
        "UNSUPPORTED_MEDIA_TYPE",
        415,
        "Send an uncompressed JSON request.",
      ],
      "charset.unsupported": [
        "UNSUPPORTED_MEDIA_TYPE",
        415,
        "The JSON request charset is unsupported.",
      ],
      "request.size.invalid": [
        "INVALID_BODY",
        400,
        "The request body size is invalid.",
      ],
      "request.aborted": [
        "INVALID_BODY",
        400,
        "The request body was incomplete.",
      ],
    };
    const safe =
      error instanceof AuditError
        ? error
        : new AuditError(
            ...((typeof type === "string" && Object.hasOwn(errors, type)
              ? errors[type]
              : undefined) ?? [
              "INTERNAL_ERROR",
              500,
              "The audit could not be completed.",
            ]),
          );
    response.status(safe.status).json({
      error: {
        code: safe.code,
        message: safe.message,
        requestId: randomUUID(),
      },
    });
  };
  router.use(sendError);
  return router;
}
