import type { AuditResponse } from "@seo-auditor/shared";

export function Recommendations({
  ai,
  findings,
}: Pick<AuditResponse, "ai" | "findings">) {
  const { metrics } = ai;
  return (
    <section aria-labelledby="recommendations">
      <h2 id="recommendations">AI recommendations</h2>
      <p role="status">
        {ai.mode === "mock" ? "Mock mode" : "Live AI mode"} · {ai.status}
      </p>
      {ai.status === "failed" && <p role="alert">{ai.error.message}</p>}
      {ai.status === "skipped" && (
        <p>No findings called for a recommendation.</p>
      )}
      {ai.status === "completed" && ai.recommendations.length === 0 && (
        <p>No recommendations were selected.</p>
      )}
      <div className="findings">
        {ai.recommendations.map(
          ({ actionId, findingId, category, severity, title, action }) => {
            const finding = findings.find(
              ({ checkId }) => checkId === findingId,
            );
            return (
              <article key={actionId}>
                <h3>{title}</h3>
                <p className="finding-status">
                  {category} · {severity}
                </p>
                <p>{action}</p>
                <dl>
                  <div>
                    <dt>Supporting finding</dt>
                    <dd>{findingId}</dd>
                  </div>
                  {finding?.evidence.map(({ label, value }, index) => (
                    <div key={index}>
                      <dt>{label}</dt>
                      <dd>{value === "" ? "Empty" : (value ?? "Not found")}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            );
          },
        )}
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
