import {
  jsonReportSchema,
  type ReportFormat,
  type SavedAudit,
} from "@seo-auditor/shared";
import { AuditError } from "../audit/error.js";

const plain = (value: string | number | null) =>
  value === null
    ? "Not found"
    : String(value)
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, "\\$&");

export function generateReport(audit: SavedAudit, format: ReportFormat) {
  const approved = audit.recommendations.filter(
    ({ status }) => status === "approved",
  );
  if (!approved.length)
    throw new AuditError(
      "NO_APPROVED_RECOMMENDATIONS",
      409,
      "Approve a recommendation before exporting a report.",
    );

  const report = jsonReportSchema.parse({
    auditId: audit.id,
    sourceUrl: audit.page.sourceUrl,
    finalUrl: audit.page.finalUrl,
    createdAt: audit.createdAt,
    aiMode: audit.ai.mode,
    model: audit.ai.metrics.model,
    findings: audit.findings.filter(
      ({ status, checkId }) =>
        status !== "pass" ||
        approved.some(({ original }) => original.findingId === checkId),
    ),
    approvedRecommendations: approved.map((item) => ({
      ...item,
      effective: item.edited ?? {
        title: item.original.title,
        action: item.original.action,
      },
      supportingFinding: audit.findings.find(
        ({ checkId }) => checkId === item.original.findingId,
      ),
    })),
  });

  if (format === "json") return JSON.stringify(report, null, 2) + "\n";

  return [
    "# SEO audit report",
    "",
    `- Audit ID: ${report.auditId}`,
    `- Submitted URL: ${plain(report.sourceUrl)}`,
    `- Audited URL: ${plain(report.finalUrl)}`,
    `- Audited at: ${report.createdAt}`,
    `- Recommendation source: ${report.aiMode === "mock" ? "Mock mode" : "Live AI"}`,
    `- Model: ${report.model === null ? "None" : plain(report.model)}`,
    "",
    "## Deterministic observations",
    "",
    ...report.findings.flatMap((finding) => [
      `### ${finding.checkId}`,
      `- ${finding.status} · ${finding.severity} · ${plain(finding.description)}`,
      ...finding.evidence.map(
        ({ label, value }) => `- ${plain(label)}: ${plain(value)}`,
      ),
      "",
    ]),
    "## Approved recommendations",
    "",
    ...report.approvedRecommendations.flatMap((item) => [
      `### ${plain(item.effective.title)}`,
      `- Approved action: ${plain(item.effective.action)}`,
      `- Content source: ${item.edited ? "Human edit" : report.aiMode === "mock" ? "Original mock recommendation" : "Original AI selection"}`,
      ...(item.edited
        ? [
            `- Original recommendation: ${plain(item.original.title)} — ${plain(item.original.action)}`,
          ]
        : []),
      `- Category: ${item.original.category} · Severity: ${item.original.severity}`,
      `- Status: approved · Reviewed at: ${item.reviewedAt} · Updated at: ${item.updatedAt}`,
      `- Supporting finding: ${item.supportingFinding.checkId}`,
      ...item.supportingFinding.evidence.map(
        ({ label, value }) => `- ${plain(label)}: ${plain(value)}`,
      ),
      "",
    ]),
  ].join("\n");
}
