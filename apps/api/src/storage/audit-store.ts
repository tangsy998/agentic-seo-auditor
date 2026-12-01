import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import {
  auditListSchema,
  persistedRecommendationSchema,
  reviewHistorySchema,
  savedAuditSchema,
  type AuditSnapshot,
  type PersistedRecommendation,
  type ReviewRequest,
  type ReviewStatus,
  type ReviewSummary,
} from "@seo-auditor/shared";
import { AuditError } from "../audit/error.js";
import { schemaSql, schemaVersion } from "./schema.js";

type Row = Record<string, SQLOutputValue>;
type Page = { limit: number; offset: number };
const decode = (value: SQLOutputValue): unknown => JSON.parse(String(value));

function transaction<T>(
  db: DatabaseSync,
  begin: "BEGIN" | "BEGIN IMMEDIATE",
  run: () => T,
): T {
  db.exec(begin);
  try {
    const result = run();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function readRecommendation(row: Row) {
  return persistedRecommendationSchema.parse({
    id: row.id,
    original: decode(row.original_json),
    edited:
      row.edited_title === null
        ? null
        : { title: row.edited_title, action: row.edited_action },
    status: row.status,
    revision: row.revision,
    updatedAt: row.updated_at,
    reviewedAt: row.reviewed_at,
  });
}

function summarize(items: PersistedRecommendation[]): ReviewSummary {
  const counts = { total: items.length, pending: 0, approved: 0, rejected: 0 };
  for (const item of items) counts[item.status]++;
  return counts;
}

function notFound(message: string) {
  return new AuditError("NOT_FOUND", 404, message);
}

export function openAuditStore(location = ":memory:") {
  if (location !== ":memory:") {
    location = resolve(location);
    mkdirSync(dirname(location), { recursive: true });
  }
  const db = new DatabaseSync(location, {
    enableForeignKeyConstraints: true,
    timeout: 1500,
  });
  try {
    transaction(db, "BEGIN IMMEDIATE", () => {
      const { user_version: version } =
        db.prepare("PRAGMA user_version").get() ?? {};
      if (version === schemaVersion) return;
      if (version !== 0)
        throw new Error("Unsupported audit database schema version.");
      db.exec(schemaSql);
      db.exec(`PRAGMA user_version = ${schemaVersion}`);
    });

    const insertAudit = db.prepare(`
      INSERT INTO audits VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertFinding = db.prepare(
      "INSERT INTO findings VALUES (?, ?, ?, ?)",
    );
    const insertRecommendation = db.prepare(`
      INSERT INTO recommendations
        (id, audit_id, check_id, position, original_json, status, revision, updated_at)
      VALUES (?, ?, ?, ?, ?, 'pending', 1, ?)
    `);
    const auditById = db.prepare("SELECT * FROM audits WHERE id = ?");
    const findingsByAudit = db.prepare(
      "SELECT finding_json FROM findings WHERE audit_id = ? ORDER BY position",
    );
    const recommendationsByAudit = db.prepare(
      "SELECT * FROM recommendations WHERE audit_id = ? ORDER BY position",
    );
    const recommendationById = db.prepare(
      "SELECT * FROM recommendations WHERE audit_id = ? AND id = ?",
    );
    const listAudits = db.prepare(`
      WITH page AS (
        SELECT id, source_url, final_url, created_at, ai_mode, ai_status FROM audits
        ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?
      )
      SELECT page.*, COUNT(r.id) AS total,
        COUNT(CASE WHEN r.status = 'pending' THEN 1 END) AS pending,
        COUNT(CASE WHEN r.status = 'approved' THEN 1 END) AS approved,
        COUNT(CASE WHEN r.status = 'rejected' THEN 1 END) AS rejected
      FROM page LEFT JOIN recommendations r ON page.id = r.audit_id
      GROUP BY page.id ORDER BY page.created_at DESC, page.id DESC
    `);
    const updateReview = db.prepare(`
      UPDATE recommendations SET status = ?, edited_title = ?, edited_action = ?,
        reviewed_at = ?, updated_at = ?, revision = ?
      WHERE audit_id = ? AND id = ? AND revision = ?
    `);
    const insertEvent = db.prepare(
      "INSERT INTO review_events VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const readHistory = db.prepare(`
      SELECT revision, action, from_status, to_status, content_json, occurred_at
      FROM review_events WHERE recommendation_id = ?
      ORDER BY revision DESC LIMIT ? OFFSET ?
    `);

    function readAudit(id: string) {
      const row = auditById.get(id);
      if (!row) throw notFound("The saved audit was not found.");
      const recommendations = recommendationsByAudit
        .all(id)
        .map(readRecommendation);
      return savedAuditSchema.parse({
        id: row.id,
        createdAt: row.created_at,
        page: decode(row.page_json),
        findings: findingsByAudit
          .all(id)
          .map(({ finding_json }) => decode(finding_json)),
        ai: {
          mode: row.ai_mode,
          status: row.ai_status,
          metrics: decode(row.metrics_json),
          recommendations: recommendations.map(({ original }) => original),
          ...(row.error_json === null ? {} : { error: decode(row.error_json) }),
        },
        recommendations,
        review: summarize(recommendations),
      });
    }

    function requireRecommendation(auditId: string, id: string) {
      const row = recommendationById.get(auditId, id);
      if (!row)
        throw notFound("The recommendation was not found in this audit.");
      return readRecommendation(row);
    }

    return {
      close: () => db.close(),
      save({ page, findings, ai }: AuditSnapshot) {
        return transaction(db, "BEGIN IMMEDIATE", () => {
          const id = randomUUID();
          const now = new Date().toISOString();
          insertAudit.run(
            id,
            page.sourceUrl,
            page.finalUrl,
            now,
            JSON.stringify(page),
            ai.mode,
            ai.status,
            ai.metrics.model,
            JSON.stringify(ai.metrics),
            ai.status === "failed" ? JSON.stringify(ai.error) : null,
          );
          findings.forEach((finding, position) =>
            insertFinding.run(
              id,
              finding.checkId,
              position,
              JSON.stringify(finding),
            ),
          );
          ai.recommendations.forEach((item, position) =>
            insertRecommendation.run(
              randomUUID(),
              id,
              item.findingId,
              position,
              JSON.stringify(item),
              now,
            ),
          );
          return readAudit(id);
        });
      },
      get: (id: string) => transaction(db, "BEGIN", () => readAudit(id)),
      list({ limit, offset }: Page) {
        const rows = listAudits.all(limit + 1, offset);
        return auditListSchema.parse({
          items: rows.slice(0, limit).map((row) => ({
            id: row.id,
            sourceUrl: row.source_url,
            finalUrl: row.final_url,
            createdAt: row.created_at,
            mode: row.ai_mode,
            aiStatus: row.ai_status,
            review: {
              total: row.total,
              pending: row.pending,
              approved: row.approved,
              rejected: row.rejected,
            },
          })),
          nextOffset: rows.length > limit ? offset + limit : null,
        });
      },
      review(auditId: string, id: string, request: ReviewRequest) {
        return transaction(db, "BEGIN IMMEDIATE", () => {
          const current = requireRecommendation(auditId, id);
          if (request.expectedRevision !== current.revision) {
            throw new AuditError(
              "STALE_REVIEW",
              409,
              "This recommendation changed. Refresh the audit and try again.",
            );
          }
          const { action } = request;
          if (
            (action === "reopen" && current.status === "pending") ||
            ((action === "approve" || action === "reject") &&
              current.status !== "pending")
          ) {
            throw new AuditError(
              "INVALID_TRANSITION",
              409,
              "This action is unavailable in the current review state.",
            );
          }
          const status: ReviewStatus =
            action === "approve"
              ? "approved"
              : action === "reject"
                ? "rejected"
                : "pending";
          const edited =
            request.action === "edit" ? request.content : current.edited;
          const now = new Date().toISOString();
          const revision = current.revision + 1;
          updateReview.run(
            status,
            edited?.title ?? null,
            edited?.action ?? null,
            status === "pending" ? null : now,
            now,
            revision,
            auditId,
            id,
            current.revision,
          );
          insertEvent.run(
            id,
            revision,
            action,
            current.status,
            status,
            request.action === "edit" ? JSON.stringify(request.content) : null,
            now,
          );
          return readAudit(auditId);
        });
      },
      history(auditId: string, id: string, { limit, offset }: Page) {
        return transaction(db, "BEGIN", () => {
          requireRecommendation(auditId, id);
          const rows = readHistory.all(id, limit + 1, offset);
          return reviewHistorySchema.parse({
            items: rows.slice(0, limit).map((row) => ({
              revision: row.revision,
              action: row.action,
              from: row.from_status,
              to: row.to_status,
              at: row.occurred_at,
              content:
                row.content_json === null ? null : decode(row.content_json),
            })),
            nextOffset: rows.length > limit ? offset + limit : null,
          });
        });
      },
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

export type AuditStore = ReturnType<typeof openAuditStore>;
