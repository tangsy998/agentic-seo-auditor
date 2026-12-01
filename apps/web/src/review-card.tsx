import { useEffect, useId, useState, type FormEvent } from "react";
import {
  reviewHistorySchema,
  type PersistedRecommendation,
  type ReviewHistory,
  type ReviewRequest,
  type SavedAudit,
} from "@seo-auditor/shared";
import { apiJson, errorMessage, formatTime } from "./api";

function History({ path }: { path: string }) {
  const [history, setHistory] = useState<ReviewHistory>();
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    apiJson(`${path}/history?offset=${offset}`, { signal: controller.signal })
      .then((body) => {
        if (!controller.signal.aborted)
          setHistory(reviewHistorySchema.parse(body));
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      });
    return () => controller.abort();
  }, [path, offset]);

  function go(next: number) {
    setHistory(undefined);
    setError("");
    setOffset(next);
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!history && !error && <p role="status">Loading review history…</p>}
      {history?.items.length === 0 && <p>No review actions yet.</p>}
      {history && history.items.length > 0 && (
        <ol>
          {history.items.map((event) => (
            <li key={event.revision}>
              <strong>{event.action}</strong> · {event.from} → {event.to} ·{" "}
              <time dateTime={event.at}>{formatTime(event.at)}</time>
              {event.content && (
                <p>
                  {event.content.title} — {event.content.action}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
      <div className="actions">
        {offset > 0 && (
          <button type="button" onClick={() => go(Math.max(0, offset - 20))}>
            Newer actions
          </button>
        )}
        {history?.nextOffset != null && (
          <button type="button" onClick={() => go(history.nextOffset!)}>
            Older actions
          </button>
        )}
      </div>
    </>
  );
}

export function ReviewCard({
  item,
  finding,
  mode,
  path,
  disabled,
  onReview,
}: {
  item: PersistedRecommendation;
  finding: SavedAudit["findings"][number] | undefined;
  mode: SavedAudit["ai"]["mode"];
  path: string;
  disabled: boolean;
  onReview: (path: string, action: ReviewRequest) => void;
}) {
  const formId = useId();
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [title, setTitle] = useState(item.edited?.title ?? item.original.title);
  const [action, setAction] = useState(
    item.edited?.action ?? item.original.action,
  );
  const originalLabel =
    mode === "mock" ? "Original mock recommendation" : "Original AI selection";
  const decide = (decision: "approve" | "reject" | "reopen") =>
    onReview(path, { action: decision, expectedRevision: item.revision });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onReview(path, {
      action: "edit",
      expectedRevision: item.revision,
      content: { title, action },
    });
  }

  return (
    <article>
      <h3>{item.edited?.title ?? item.original.title}</h3>
      <p className="finding-status">
        {item.status} · {item.original.category} · {item.original.severity}
      </p>
      {item.reviewedAt && (
        <p>
          Reviewed{" "}
          <time dateTime={item.reviewedAt}>{formatTime(item.reviewedAt)}</time>
        </p>
      )}
      {item.edited && (
        <>
          <h4>Human edit</h4>
          <p>{item.edited.action}</p>
        </>
      )}
      <h4>{originalLabel}</h4>
      {item.edited && (
        <p>
          <strong>{item.original.title}</strong>
        </p>
      )}
      <p>{item.original.action}</p>
      <dl>
        <div>
          <dt>Supporting finding</dt>
          <dd>{item.original.findingId}</dd>
        </div>
        {finding?.evidence.map(({ label, value }, index) => (
          <div key={index}>
            <dt>{label}</dt>
            <dd>{value === "" ? "Empty" : (value ?? "Not found")}</dd>
          </div>
        ))}
      </dl>
      {editing ? (
        <form className="review-editor" onSubmit={submit}>
          <label htmlFor={formId + "-title"}>Title</label>
          <input
            id={formId + "-title"}
            value={title}
            maxLength={100}
            required
            onChange={(event) => setTitle(event.target.value)}
            disabled={disabled}
          />
          <label htmlFor={formId + "-action"}>Recommended action</label>
          <textarea
            id={formId + "-action"}
            value={action}
            maxLength={500}
            required
            onChange={(event) => setAction(event.target.value)}
            disabled={disabled}
          />
          <div className="actions">
            <button type="submit" disabled={disabled}>
              Save edit as pending
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setEditing(false);
                setTitle(item.edited?.title ?? item.original.title);
                setAction(item.edited?.action ?? item.original.action);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="actions">
          {item.status === "pending" ? (
            <>
              <button
                type="button"
                disabled={disabled}
                onClick={() => decide("approve")}
              >
                Approve
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => decide("reject")}
              >
                Reject
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => decide("reopen")}
            >
              Reopen for review
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setEditing(true)}
          >
            Edit
          </button>
        </div>
      )}
      <details onToggle={(event) => setShowHistory(event.currentTarget.open)}>
        <summary>Review history</summary>
        {showHistory && <History path={path} />}
      </details>
    </article>
  );
}
