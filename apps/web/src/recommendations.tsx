import type {
  ReportFormat,
  ReviewRequest,
  SavedAudit,
} from "@seo-auditor/shared";
import { ReviewCard } from "./review-card";
import { ReviewCounts } from "./saved-audits";

export function Recommendations({
  audit,
  disabled,
  onReview,
  onExport,
}: {
  audit: SavedAudit;
  disabled: boolean;
  onReview: (path: string, request: ReviewRequest) => void;
  onExport: (format: ReportFormat) => void;
}) {
  const { ai, findings, recommendations, review, id } = audit;
  const { metrics } = ai;
  return (
    <section aria-labelledby="recommendations">
      <h2 id="recommendations">Recommendations and review</h2>
      <p role="status">
        {ai.mode === "mock" ? "Mock mode" : "Live AI mode"} · {ai.status}
      </p>
      {ai.status === "failed" && <p role="alert">{ai.error.message}</p>}
      {ai.status === "skipped" && (
        <p>No findings called for a recommendation.</p>
      )}
      {ai.status === "completed" && !recommendations.length && (
        <p>No recommendations were selected.</p>
      )}
      <ReviewCounts counts={review} />
      <p>
        {review.approved
          ? "Reports include only approved recommendations and their supporting evidence."
          : "Approve a recommendation to enable report exports."}
      </p>
      <div className="actions">
        <button
          type="button"
          disabled={disabled || !review.approved}
          onClick={() => onExport("markdown")}
        >
          Download Markdown
        </button>
        <button
          type="button"
          disabled={disabled || !review.approved}
          onClick={() => onExport("json")}
        >
          Download JSON
        </button>
      </div>
      <div className="findings review-grid">
        {recommendations.map((item) => (
          <ReviewCard
            key={`${item.id}:${item.revision}`}
            item={item}
            finding={findings.find(
              ({ checkId }) => checkId === item.original.findingId,
            )}
            mode={ai.mode}
            path={`/api/audits/${id}/recommendations/${item.id}`}
            disabled={disabled}
            onReview={onReview}
          />
        ))}
      </div>
      <details>
        <summary>AI execution metrics</summary>
        <dl>
          <div>
            <dt>Model</dt>
            <dd>{metrics.model ?? "None (mock mode)"}</dd>
          </div>
          <div>
            <dt>Latency</dt>
            <dd>{metrics.latencyMs} ms</dd>
          </div>
          <div>
            <dt>Model calls</dt>
            <dd>{metrics.modelCalls}</dd>
          </div>
          <div>
            <dt>Tool calls</dt>
            <dd>{metrics.toolCalls}</dd>
          </div>
          <div>
            <dt>Input tokens</dt>
            <dd>{metrics.inputTokens ?? "Unavailable"}</dd>
          </div>
          <div>
            <dt>Output tokens</dt>
            <dd>{metrics.outputTokens ?? "Unavailable"}</dd>
          </div>
          <div>
            <dt>Provider-reported cost</dt>
            <dd>
              {metrics.costUsd === null
                ? "Unavailable"
                : `${metrics.costUsd} USD`}
            </dd>
          </div>
        </dl>
      </details>
    </section>
  );
}
