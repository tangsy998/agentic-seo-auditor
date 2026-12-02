import { randomUUID } from "node:crypto";
import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import type { Recommend } from "../ai/service.js";
import type { AuditStore } from "../storage/audit-store.js";
import {
  auditRequestSchema,
  auditResponseSchema,
  auditIdSchema,
  pageQuerySchema,
  reportQuerySchema,
  reviewRequestSchema,
  type AuditErrorCode,
} from "@seo-auditor/shared";
import { analyzePage } from "./checks.js";
import { AuditError } from "./error.js";
import { extractPage } from "./extract.js";
import { fetchPublicHtml } from "./retrieve.js";
import { generateReport } from "./report.js";

function requireId(value: unknown) {
  const parsed = auditIdSchema.safeParse(value);
  if (!parsed.success)
    throw new AuditError(
      "INVALID_PARAMETERS",
      400,
      "Use a valid audit or recommendation ID.",
    );
  return parsed.data;
}

function pagination(query: unknown) {
  const parsed = pageQuerySchema.safeParse(query);
  if (!parsed.success)
    throw new AuditError(
      "INVALID_PARAMETERS",
      400,
      "Use a limit of 1–50 and a nonnegative offset up to 1,000,000.",
    );
  return parsed.data;
}

const requireJson: RequestHandler = (request, _response, next) => {
  if (!request.is("application/json")) {
    throw new AuditError(
      "UNSUPPORTED_MEDIA_TYPE",
      415,
      "Send an application/json request.",
    );
  }
  next();
};
const parseJson = express.json({ limit: "16kb", inflate: false });

export function createAuditRouter(
  fetchPage: typeof fetchPublicHtml,
  recommend: Recommend,
  store: AuditStore,
) {
  const router = express.Router();
  let busy = false;
  router.use((request, response, next) => {
    response.set("Cache-Control", "no-store");
    const host = request.get("host") ?? "";
    const origin = request.get("origin");
    const fetchSite = request.get("sec-fetch-site");
    const localHosts = [request.socket.localPort, 5173].flatMap((port) => [
      `127.0.0.1:${port}`,
      `localhost:${port}`,
    ]);
    if (
      !localHosts.includes(host) ||
      (fetchSite !== undefined &&
        fetchSite !== "same-origin" &&
        fetchSite !== "none") ||
      (origin !== undefined && origin !== `http://${host}`)
    ) {
      throw new AuditError(
        "FORBIDDEN_ORIGIN",
        403,
        "Submit audit requests from the local application.",
      );
    }
    next();
  });

  router.post("/", requireJson, parseJson, async (request, response) => {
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
      const saved = store.save(
        auditResponseSchema.parse({ page, findings, ai }),
      );
      response.status(201).location(`/api/audits/${saved.id}`).json(saved);
    } finally {
      busy = false;
    }
  });

  router.get("/", (request, response) =>
    response.json(store.list(pagination(request.query))),
  );

  router.get("/:auditId", (request, response) =>
    response.json(store.get(requireId(request.params.auditId))),
  );

  router.patch(
    "/:auditId/recommendations/:id",
    requireJson,
    parseJson,
    (request, response) => {
      const auditId = requireId(request.params.auditId);
      const id = requireId(request.params.id);
      const input = reviewRequestSchema.safeParse(request.body);
      if (!input.success)
        throw new AuditError(
          "INVALID_BODY",
          400,
          "Supply a valid action and revision. Edits need a title (1–100 characters) and action text (1–500 characters).",
        );
      response.json(store.review(auditId, id, input.data));
    },
  );

  router.get("/:auditId/recommendations/:id/history", (request, response) => {
    response.json(
      store.history(
        requireId(request.params.auditId),
        requireId(request.params.id),
        pagination(request.query),
      ),
    );
  });

  router.get("/:auditId/report", (request, response) => {
    const id = requireId(request.params.auditId);
    const query = reportQuerySchema.safeParse(request.query);
    if (!query.success)
      throw new AuditError(
        "INVALID_PARAMETERS",
        400,
        "Choose markdown or json for the report format.",
      );
    const { format } = query.data;
    const report = generateReport(store.get(id), format);
    response
      .attachment(`seo-audit-${id}.${format === "json" ? "json" : "md"}`)
      .type(format === "json" ? "application/json" : "text/markdown")
      .set("X-Content-Type-Options", "nosniff")
      .send(report);
  });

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
      error instanceof URIError && "status" in error && error.status === 400
        ? new AuditError(
            "INVALID_PARAMETERS",
            400,
            "The request path contains invalid URL encoding.",
          )
        : error instanceof AuditError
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
