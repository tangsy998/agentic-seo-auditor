import express from "express";
import type { HealthResponse } from "@seo-auditor/shared";

export function createApp(staticDirectory?: string) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/api/health", (_request, response) => {
    const health: HealthResponse = { status: "ok" };
    response.set("Cache-Control", "no-store").json(health);
  });

  if (staticDirectory) {
    app.use(express.static(staticDirectory));
  }

  return app;
}
