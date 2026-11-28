import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { setTimeout } from "node:timers/promises";
import supertest from "supertest";
import { describe, expect, it, vi } from "vitest";
import { auditErrorSchema, auditResponseSchema } from "@seo-auditor/shared";
import { createApp } from "../src/app.js";
import { createPageFetcher, type FetchedPage } from "../src/audit/retrieve.js";

const url = "https://example.com/";
const fixture = new URL("./fixtures/valid.html", import.meta.url);
const post = (app: ReturnType<typeof createApp>) =>
  supertest(app).post("/api/audits");

describe("POST /api/audits", () => {
  it("returns validated extraction and findings after fixture-backed retrieval", async () => {
    const fetchPage = createPageFetcher({
      resolve: async () => ["8.8.8.8"],
      request: async () => ({
        status: 200,
        headers: { "content-type": "text/html" },
        body: Readable.from([await readFile(fixture)]),
      }),
    });
    const response = await post(createApp(undefined, fetchPage))
      .send({ url })
      .expect(200)
      .expect("Cache-Control", "no-store");
    const audit = auditResponseSchema.parse(response.body);
    expect(audit.page.title).toBe("Example Garden");
    expect(audit.findings.every((finding) => finding.status === "pass")).toBe(
      true,
    );
  });

  it.each([
    "not a URL",
    "file:///etc/passwd",
    "ftp://example.com/",
    "https://user:pass@example.com/",
    "http://example.com:8080/",
    "https:///example.com/",
  ])("rejects invalid URL before retrieval: %s", async (value) => {
    const fetchPage =
      vi.fn<typeof import("../src/audit/retrieve.js").fetchPublicHtml>();
    const response = await post(createApp(undefined, fetchPage))
      .send({ url: value })
      .expect(400);
    expect(auditErrorSchema.parse(response.body).error.code).toBe(
      "INVALID_URL",
    );
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("returns typed errors for malformed JSON, non-JSON, oversized bodies and forbidden origins", async () => {
    const app = createApp();
    const malformed = await post(app)
      .set("Content-Type", "application/json")
      .send("{")
      .expect(400);
    expect(auditErrorSchema.parse(malformed.body).error.code).toBe(
      "INVALID_BODY",
    );
    await post(app).type("text").send(url).expect(415);
    await post(app)
      .send({ url: "z".repeat(16384) })
      .expect(413);
    await post(app)
      .set("Origin", "https://example.org")
      .send({ url })
      .expect(403);
    await post(app).set("Host", "remote.example.org").send({ url }).expect(403);
  });

  it("returns typed blocked-destination and upstream HTTP errors without exposing a URL", async () => {
    const fetchPage = createPageFetcher({
      resolve: async () => ["8.8.8.8"],
      request: async () => ({
        status: 404,
        headers: {},
        body: Readable.from([]),
      }),
    });
    const app = createApp(undefined, fetchPage);
    const blocked = await post(app)
      .send({ url: "http://127.0.0.1/" })
      .expect(400);
    expect(auditErrorSchema.parse(blocked.body).error.code).toBe("BLOCKED_URL");
    const upstream = await post(app)
      .send({ url: url + "?private=1" })
      .expect(502);
    expect(auditErrorSchema.parse(upstream.body).error).toMatchObject({
      code: "UPSTREAM_HTTP_ERROR",
      message: "The webpage returned HTTP 404.",
    });
    expect(upstream.text).not.toContain("private");
  });

  it("returns a typed timeout when DNS exceeds the audit deadline", async () => {
    const fetchPage = createPageFetcher({
      resolve: async (_hostname, signal) =>
        setTimeout(500, ["8.8.8.8"], { signal }),
      timeoutMs: 20,
    });
    const response = await post(createApp(undefined, fetchPage))
      .send({ url })
      .expect(504);
    expect(auditErrorSchema.parse(response.body).error.code).toBe(
      "FETCH_TIMEOUT",
    );
  });

  it("allows one audit at a time and releases the slot after failure", async () => {
    let markEntered!: () => void;
    const entered = new Promise<void>((resolve) => {
      markEntered = resolve;
    });
    let failAudit!: (error: Error) => void;
    const pending = new Promise<FetchedPage>((_resolve, reject) => {
      failAudit = reject;
    });
    const fetchPage = vi.fn(async () => {
      markEntered();
      return pending;
    });
    const app = createApp(undefined, fetchPage);
    const active = post(app)
      .send({ url })
      .then((response) => response);
    await entered;
    try {
      const busy = await post(app)
        .send({ url })
        .expect(429)
        .expect("Retry-After", "1");
      expect(auditErrorSchema.parse(busy.body).error.code).toBe("AUDIT_BUSY");
      expect(fetchPage).toHaveBeenCalledTimes(1);
    } finally {
      failAudit(new Error("failure"));
      expect((await active).status).toBe(500);
    }
    await post(app).send({ url }).expect(500);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
});
