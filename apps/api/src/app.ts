import express from "express";
import type { HealthResponse } from "@seo-auditor/shared";
import { fetchPublicHtml } from "./audit/retrieve.js";
import { createAuditRouter } from "./audit/router.js";

export function createApp(
  staticDirectory?: string,
  fetchPage = fetchPublicHtml,
) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/api/health", (_request, response) => {
    const health: HealthResponse = { status: "ok" };
    response.set("Cache-Control", "no-store").json(health);
  });

  app.use("/api/audits", createAuditRouter(fetchPage));

  if (staticDirectory) {
    app.use(express.static(staticDirectory));
  }

  return app;
}
