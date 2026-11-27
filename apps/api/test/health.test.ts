import { healthResponseSchema } from "@seo-auditor/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

describe("GET /api/health", () => {
  it("returns the shared health contract as uncached JSON", async () => {
    const response = await request(createApp())
      .get("/api/health")
      .expect(200)
      .expect("Content-Type", /application\/json/)
      .expect("Cache-Control", "no-store");

    expect(healthResponseSchema.parse(response.body)).toEqual({ status: "ok" });
  });

  it("returns 404 for an unknown API route", async () => {
    await request(createApp()).get("/api/unknown").expect(404);
  });
});
