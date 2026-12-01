import { useEffect, useState } from "react";
import {
  auditListSchema,
  type AuditList,
  type ReviewSummary,
} from "@seo-auditor/shared";
import { apiJson, errorMessage, formatTime } from "./api";

export function ReviewCounts({ counts }: { counts: ReviewSummary }) {
  return (
    <p>
      {counts.total} total · {counts.pending} pending · {counts.approved}{" "}
      approved · {counts.rejected} rejected
    </p>
  );
}

export function SavedAudits({
  onOpen,
  activeId,
  disabled,
  refresh,
}: {
  onOpen: (id: string) => void;
  activeId?: string;
  disabled: boolean;
  refresh: number;
}) {
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<AuditList>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    apiJson(`/api/audits?offset=${offset}`, { signal: controller.signal })
      .then((body) => {
        if (!controller.signal.aborted) setPage(auditListSchema.parse(body));
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      });
    return () => controller.abort();
  }, [offset, refresh, retry]);
  function changePage(next: number) {
    setError("");
    setPage(undefined);
    setOffset(next);
  }
  return (
    <section aria-labelledby="saved-audits">
      <h2 id="saved-audits">Audit history</h2>
      {error && <p role="alert">{error}</p>}
      {!page && !error && <p role="status">Loading audit history…</p>}
      {page?.items.length === 0 && <p>No saved audits on this page.</p>}
      {page && page.items.length > 0 && (
        <div className="history-list">
          {page.items.map((item) => (
            <article key={item.id}>
              <h3 className="url-heading">{item.finalUrl}</h3>
              <p>
                <time dateTime={item.createdAt}>
                  {formatTime(item.createdAt)}
                </time>{" "}
                · {item.mode === "mock" ? "Mock mode" : "Live AI"} · AI{" "}
                {item.aiStatus}
              </p>
              <ReviewCounts counts={item.review} />
              <button
                type="button"
                disabled={disabled || activeId === item.id}
                onClick={() => onOpen(item.id)}
              >
                {activeId === item.id ? "Current audit" : "Open saved audit"}
              </button>
            </article>
          ))}
        </div>
      )}
      <div className="actions">
        {offset > 0 && (
          <button
            type="button"
            onClick={() => changePage(Math.max(0, offset - 20))}
          >
            Previous audits
          </button>
        )}
        {page?.nextOffset != null && (
          <button type="button" onClick={() => changePage(page.nextOffset!)}>
            Next audits
          </button>
        )}
        {error && (
          <button
            type="button"
            onClick={() => {
              setError("");
              setPage(undefined);
              setRetry((value) => value + 1);
            }}
          >
            Retry history
          </button>
        )}
      </div>
    </section>
  );
}
