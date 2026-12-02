import express from "express";
import type { HealthResponse } from "@seo-auditor/shared";
import { createRecommendationService, type Recommend } from "./ai/service.js";
import { fetchPublicHtml } from "./audit/retrieve.js";
import { createAuditRouter } from "./audit/router.js";
import { openAuditStore } from "./storage/audit-store.js";

export function createApp(
  staticDirectory?: string,
  fetchPage = fetchPublicHtml,
  recommend: Recommend = createRecommendationService(),
  store = openAuditStore(),
) {
  const app = express();
  app.disable("x-powered-by");
  app.use((_request, response, next) => {
    response.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    });
    next();
  });

  app.get("/api/health", (_request, response) => {
    const health: HealthResponse = { status: "ok" };
    response.set("Cache-Control", "no-store").json(health);
  });

  app.use("/api/audits", createAuditRouter(fetchPage, recommend, store));

  if (staticDirectory) {
    app.use(express.static(staticDirectory));
  }

  return app;
}
