import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  auditListSchema,
  jsonReportSchema,
  reviewHistorySchema,
  savedAuditSchema,
  type ReviewRequest,
} from "@seo-auditor/shared";
import { createRecommendationService } from "../src/ai/service.js";
import { createApp } from "../src/app.js";
import { openAuditStore } from "../src/storage/audit-store.js";

const url = new URL("https://example.com/");
const html = readFileSync(
  new URL("./fixtures/missing-metadata.html", import.meta.url),
  "utf8",
);
const fetchPage = vi.fn(async () => ({
  sourceUrl: url,
  finalUrl: url,
  html,
  httpStatus: 200,
  robotsHeader: [],
}));
const recommend = vi.fn(createRecommendationService());
let store: ReturnType<typeof openAuditStore>;
let api: ReturnType<typeof request>;

beforeEach(() => {
  vi.clearAllMocks();
  store = openAuditStore();
  api = request(createApp(undefined, fetchPage, recommend, store));
});
afterEach(() => store.close());

async function createAudit() {
  const response = await api
    .post("/api/audits")
    .send({ url: url.href })
    .expect(201);
  const saved = savedAuditSchema.parse(response.body);
  expect(response.headers.location).toBe(`/api/audits/${saved.id}`);
  return saved;
}

const itemPath = (auditId: string, id: string) =>
  `/api/audits/${auditId}/recommendations/${id}`;
async function review(path: string, body: ReviewRequest) {
  return savedAuditSchema.parse(
    (await api.patch(path).send(body).expect(200)).body,
  );
}

describe("saved audit and review API", () => {
  it.each(["cross-site", "same-site"])(
    "blocks %s browser reads without an Origin header",
    async (site) => {
      await api.get("/api/audits").set("Sec-Fetch-Site", site).expect(403);
      expect(fetchPage).not.toHaveBeenCalled();
      expect(recommend).not.toHaveBeenCalled();
    },
  );

  it("allows local access and supplies browser hardening headers", async () => {
    await api
      .get("/api/audits")
      .set("Sec-Fetch-Site", "same-origin")
      .expect(200);
    await api.get("/api/audits").set("Sec-Fetch-Site", "none").expect(200);
    await api
      .get("/api/health")
      .expect(200)
      .expect("X-Frame-Options", "DENY")
      .expect("Content-Security-Policy", /frame-ancestors 'none'/)
      .expect("X-Content-Type-Options", "nosniff")
      .expect("Referrer-Policy", "no-referrer");
  });

  it("returns a sanitized 400 for malformed percent encoding in an audit ID", async () => {
    const result = await api.get("/api/audits/%E0%A4%A").expect(400);
    expect(result.body.error.code).toBe("INVALID_PARAMETERS");
    expect(result.text).not.toMatch(/URIError|%E0%A4%A/);
  });
  it("assigns instance IDs, lists bounded history and reloads snapshots without another fetch or model call", async () => {
    const one = await createAudit();
    const two = await createAudit();
    expect(one.id).not.toBe(two.id);
    expect(one.recommendations[0].id).not.toBe(two.recommendations[0].id);
    expect(one.recommendations[0].original).toEqual(
      two.recommendations[0].original,
    );
    expect(one.review).toMatchObject({
      total: one.recommendations.length,
      pending: one.recommendations.length,
      approved: 0,
      rejected: 0,
    });
    expect(one.ai.metrics.modelCalls).toBe(0);

    const list = auditListSchema.parse(
      (await api.get("/api/audits?limit=1").expect(200)).body,
    );
    expect(list.items).toHaveLength(1);
    expect(list.nextOffset).toBe(1);
    expect(list.items[0]).toMatchObject({
      mode: "mock",
      aiStatus: "completed",
      review: one.review,
    });
    const next = auditListSchema.parse(
      (await api.get("/api/audits?limit=1&offset=1").expect(200)).body,
    );
    expect(next.nextOffset).toBeNull();
    expect(next.items[0].id).not.toBe(list.items[0].id);
    expect(
      savedAuditSchema.parse(
        (await api.get(`/api/audits/${one.id}`).expect(200)).body,
      ),
    ).toEqual(one);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(recommend).toHaveBeenCalledTimes(2);
  });

  it("approves, rejects, reopens and edits while retaining original content, evidence and event order", async () => {
    const saved = await createAudit();
    const [first, second] = saved.recommendations;
    const path = itemPath(saved.id, first.id);
    expect(first.status).toBe("pending");
    expect(
      (await review(path, { action: "approve", expectedRevision: 1 }))
        .recommendations[0],
    ).toMatchObject({
      status: "approved",
      reviewedAt: expect.any(String),
      revision: 2,
    });
    const afterRejection = await review(itemPath(saved.id, second.id), {
      action: "reject",
      expectedRevision: 1,
    });
    expect(afterRejection.review).toMatchObject({ approved: 1, rejected: 1 });
    const reopened = await review(path, {
      action: "reopen",
      expectedRevision: 2,
    });
    expect(reopened.recommendations[0]).toMatchObject({
      status: "pending",
      reviewedAt: null,
      revision: 3,
    });
    await review(path, { action: "reject", expectedRevision: 3 });
    const content = {
      title: "New human title",
      action: "Review the source content.",
    };
    const edited = await review(path, {
      action: "edit",
      expectedRevision: 4,
      content,
    });
    expect(edited.recommendations[0]).toMatchObject({
      status: "pending",
      reviewedAt: null,
      original: first.original,
      edited: content,
      revision: 5,
    });
    expect(edited.ai).toEqual(saved.ai);
    expect(edited.findings).toEqual(saved.findings);
    const history = reviewHistorySchema.parse(
      (await api.get(path + "/history").expect(200)).body,
    );
    expect(history.items.map(({ action }) => action)).toEqual([
      "edit",
      "reject",
      "reopen",
      "approve",
    ]);
    expect(history.items[0]).toMatchObject({
      from: "rejected",
      to: "pending",
      at: expect.any(String),
      content,
    });
    expect(
      reviewHistorySchema.parse(
        (await api.get(path + "/history?limit=1").expect(200)).body,
      ).nextOffset,
    ).toBe(1);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(recommend).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid edits, transitions, stale revisions, and invalid or cross-audit IDs", async () => {
    const saved = await createAudit();
    const other = await createAudit();
    const id = saved.recommendations[0].id;
    const path = itemPath(saved.id, id);
    const approve = { action: "approve", expectedRevision: 1 } as const;
    await api.patch(itemPath(other.id, id)).send(approve).expect(404);
    await api.patch(itemPath(saved.id, randomUUID())).send(approve).expect(404);
    await api.patch(itemPath(saved.id, "not-a-uuid")).send(approve).expect(400);
    await api.get(itemPath(other.id, id) + "/history").expect(404);
    await api.get(`/api/audits/${randomUUID()}`).expect(404);
    await api.get("/api/audits?limit=500").expect(400);
    await api
      .patch(path)
      .send({
        action: "edit",
        expectedRevision: 1,
        content: { title: " ", action: "x".repeat(501) },
      })
      .expect(400);
    await api
      .patch(path)
      .send({ ...approve, status: "approved" })
      .expect(400);
    await api
      .patch(path)
      .set("Origin", "https://external.example")
      .send(approve)
      .expect(403);
    await api.get("/api/audits").set("Host", "external.example").expect(403);
    const invalid = await api
      .patch(path)
      .send({ action: "reopen", expectedRevision: 1 })
      .expect(409);
    expect(invalid.body.error.code).toBe("INVALID_TRANSITION");
    await review(path, approve);
    const stale = await api.patch(path).send(approve).expect(409);
    expect(stale.body.error.code).toBe("STALE_REVIEW");
    const repeated = await api
      .patch(path)
      .send({ action: "approve", expectedRevision: 2 })
      .expect(409);
    expect(repeated.body.error.code).toBe("INVALID_TRANSITION");
    expect(
      reviewHistorySchema.parse(
        (await api.get(path + "/history").expect(200)).body,
      ).items,
    ).toHaveLength(1);
  });

  it("exports only approved effective content in Markdown and JSON without changing the audit or invoking AI", async () => {
    const audit = await createAudit();
    const [first, second, third] = audit.recommendations;
    const report = `/api/audits/${audit.id}/report`;
    await api.get(report + "?format=pdf").expect(400);
    const noApproved = await api.get(report + "?format=json").expect(409);
    expect(noApproved.body.error.code).toBe("NO_APPROVED_RECOMMENDATIONS");

    const path = itemPath(audit.id, first.id);
    await review(path, { action: "approve", expectedRevision: 1 });
    const content = {
      title: "Approved human title",
      action: "<script>unsafe</script>",
    };
    const edit = await review(path, {
      action: "edit",
      expectedRevision: 2,
      content,
    });
    expect(edit.recommendations[0].status).toBe("pending");
    await api.get(report + "?format=markdown").expect(409);
    await review(path, { action: "approve", expectedRevision: 3 });
    const before = await review(itemPath(audit.id, second.id), {
      action: "reject",
      expectedRevision: 1,
    });

    const json = await api
      .get(report + "?format=json")
      .expect(200)
      .expect("Content-Type", /application\/json/)
      .expect("Content-Disposition", /attachment.*\.json/);
    const parsed = jsonReportSchema.parse(json.body);
    expect(parsed).toMatchObject({
      auditId: audit.id,
      finalUrl: url.href,
      createdAt: audit.createdAt,
      aiMode: "mock",
      model: null,
    });
    expect(parsed.approvedRecommendations).toHaveLength(1);
    expect(parsed.approvedRecommendations[0]).toMatchObject({
      id: first.id,
      original: first.original,
      effective: content,
      edited: content,
      status: "approved",
      reviewedAt: expect.any(String),
      supportingFinding: audit.findings.find(
        ({ checkId }) => checkId === first.original.findingId,
      ),
    });
    expect(parsed.approvedRecommendations.map(({ id }) => id)).not.toContain(
      third.id,
    );
    const md = await api
      .get(report + "?format=markdown")
      .expect(200)
      .expect("Content-Type", /text\/markdown/)
      .expect("Content-Disposition", /attachment.*\.md/);
    expect(md.text).toContain("## Approved recommendations");
    expect(md.text).toContain("Approved human title");
    expect(md.text).toContain("Human edit");
    expect(md.text).toContain("Mock mode");
    expect(md.text).toContain(first.original.findingId);
    expect(md.text).not.toContain("<script>");
    expect(md.text).not.toContain(second.original.title);
    expect(md.text).not.toContain(third.original.title);
    expect(
      savedAuditSchema.parse(
        (await api.get(`/api/audits/${audit.id}`).expect(200)).body,
      ),
    ).toEqual(before);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(recommend).toHaveBeenCalledTimes(1);
  });

  it("hides database internals from API errors", async () => {
    const failing = {
      ...store,
      get: () => {
        throw new Error("SELECT * from audits at C:/private/test.sqlite");
      },
    };
    const response = await request(
      createApp(undefined, fetchPage, recommend, failing),
    )
      .get(`/api/audits/${randomUUID()}`)
      .expect(500);
    expect(response.body.error.code).toBe("INTERNAL_ERROR");
    expect(response.text).not.toMatch(/SELECT|private|sqlite/i);
  });
});
