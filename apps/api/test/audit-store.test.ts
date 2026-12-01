import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { AuditSnapshot } from "@seo-auditor/shared";
import { createRecommendationService } from "../src/ai/service.js";
import { analyzePage } from "../src/audit/checks.js";
import { extractPage } from "../src/audit/extract.js";
import { openAuditStore } from "../src/storage/audit-store.js";

const url = new URL("https://example.com/");
const page = extractPage({
  sourceUrl: url,
  finalUrl: url,
  httpStatus: 200,
  robotsHeader: [],
  html: readFileSync(
    new URL("./fixtures/image-alt.html", import.meta.url),
    "utf8",
  ),
});
const findings = analyzePage(page);
const mock = await createRecommendationService()(page, findings);
const sample: AuditSnapshot = { page, findings, ai: mock };

describe("audit SQLite persistence", () => {
  it("initializes a clean SQLite file and preserves data and reviews across close and reopen", () => {
    const dir = mkdtempSync(join(tmpdir(), "seo-auditor-"));
    const path = join(dir, "test.sqlite");
    try {
      const first = openAuditStore(path);
      let saved;
      try {
        const audit = first.save(sample);
        expect(audit.recommendations.length).toBeGreaterThan(1);
        expect(
          audit.recommendations.every((item) => item.status === "pending"),
        ).toBe(true);
        saved = first.review(audit.id, audit.recommendations[0].id, {
          action: "approve",
          expectedRevision: 1,
        });
      } finally {
        first.close();
      }

      const raw = new DatabaseSync(path, { enableForeignKeyConstraints: true });
      try {
        expect(raw.prepare("PRAGMA user_version").get()).toMatchObject({
          user_version: 1,
        });
        expect(raw.prepare("PRAGMA foreign_keys").get()).toMatchObject({
          foreign_keys: 1,
        });
        expect(raw.prepare("PRAGMA integrity_check").get()).toMatchObject({
          integrity_check: "ok",
        });
        expect(raw.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
        expect(() =>
          raw
            .prepare(
              "UPDATE recommendations SET original_json = ? WHERE id = ?",
            )
            .run("{}", saved.recommendations[0].id),
        ).toThrow(/immutable/i);
        expect(() =>
          raw
            .prepare(
              "UPDATE recommendations SET status = 'invalid' WHERE id = ?",
            )
            .run(saved.recommendations[0].id),
        ).toThrow(/CHECK/);
        expect(() =>
          raw
            .prepare(
              "INSERT INTO review_events VALUES (?, 2, 'approve', 'pending', 'approved', NULL, ?)",
            )
            .run("nonexistent", saved.createdAt),
        ).toThrow(/FOREIGN KEY/);
      } finally {
        raw.close();
      }

      const reopened = openAuditStore(path);
      try {
        expect(reopened.get(saved.id)).toEqual(saved);
        expect(
          reopened.list({ limit: 20, offset: 0 }).items[0].review,
        ).toMatchObject({ approved: 1 });
        expect(
          reopened.history(saved.id, saved.recommendations[0].id, {
            limit: 20,
            offset: 0,
          }).items[0],
        ).toMatchObject({
          action: "approve",
          from: "pending",
          to: "approved",
          at: saved.recommendations[0].reviewedAt,
        });
      } finally {
        reopened.close();
      }
    } finally {
      unlinkSync(path);
      rmdirSync(dir);
    }
  });

  it("stores a failed live AI result and keeps its findings and metrics", () => {
    const store = openAuditStore();
    try {
      const failed: AuditSnapshot = {
        ...sample,
        ai: {
          mode: "live",
          status: "failed",
          recommendations: [],
          error: { code: "AI_PROVIDER_FAILURE", message: "Provider failed." },
          metrics: {
            model: "google/gemini-3.1-flash-lite",
            latencyMs: 123,
            modelCalls: 2,
            toolCalls: 1,
            inputTokens: 50,
            outputTokens: 12,
            costUsd: 0.01,
          },
        },
      };
      const saved = store.save(failed);
      expect(store.get(saved.id)).toMatchObject({
        findings,
        ai: failed.ai,
        recommendations: [],
        review: { total: 0 },
      });
      expect(store.list({ offset: 0, limit: 20 }).items[0]).toMatchObject({
        mode: "live",
        aiStatus: "failed",
      });
    } finally {
      store.close();
    }
  });

  it("rolls back the audit and findings when a recommendation references an unrelated finding", () => {
    const store = openAuditStore();
    try {
      if (mock.status !== "completed")
        throw new Error("Mock fixture must have recommendations");
      const invalid = {
        ...sample,
        ai: {
          ...mock,
          recommendations: [
            { ...mock.recommendations[0], findingId: "missing-id" },
          ],
        },
      };
      expect(() => store.save(invalid)).toThrow(/FOREIGN KEY/);
      expect(store.list({ offset: 0, limit: 20 }).items).toEqual([]);
      const saved = store.save(sample);
      expect(saved.findings).toEqual(findings);
    } finally {
      store.close();
    }
  });

  it("rolls back the status update if writing its review event fails", () => {
    const dir = mkdtempSync(join(tmpdir(), "seo-auditor-"));
    const path = join(dir, "rollback.sqlite");
    const store = openAuditStore(path);
    try {
      const audit = store.save(sample);
      const raw = new DatabaseSync(path);
      try {
        raw.exec(
          "CREATE TRIGGER fail_event BEFORE INSERT ON review_events BEGIN SELECT RAISE(ABORT, 'Test failure'); END",
        );
      } finally {
        raw.close();
      }
      const { id } = audit.recommendations[0];
      expect(() =>
        store.review(audit.id, id, { action: "approve", expectedRevision: 1 }),
      ).toThrow("Test failure");
      expect(store.get(audit.id)).toEqual(audit);
      expect(
        store.history(audit.id, id, { limit: 20, offset: 0 }).items,
      ).toEqual([]);
    } finally {
      store.close();
      unlinkSync(path);
      rmdirSync(dir);
    }
  });
});
