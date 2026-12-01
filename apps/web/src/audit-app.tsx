import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  savedAuditSchema,
  type SavedAudit,
  type ReportFormat,
  type ReviewRequest,
} from "@seo-auditor/shared";
import "./audit.css";
import { apiJson, errorMessage, requireSuccess } from "./api";
import { Recommendations } from "./recommendations";
import { SavedAudits } from "./saved-audits";

function Samples<T>({
  label,
  collection,
  render,
}: {
  label: string;
  collection: { total: number; samples: T[] };
  render: (item: T) => ReactNode;
}) {
  const { total, samples } = collection;
  return (
    <details>
      <summary>
        {label} ({total})
      </summary>
      {samples.length ? (
        <ul>
          {samples.map((item, index) => (
            <li key={index}>{render(item)}</li>
          ))}
        </ul>
      ) : (
        <p>None found.</p>
      )}
      {total > samples.length && (
        <p>
          Showing the first {samples.length} of {total}.
        </p>
      )}
    </details>
  );
}

function AuditResults({
  audit,
  disabled,
  onReview,
  onExport,
}: Parameters<typeof Recommendations>[0]) {
  const { page, findings } = audit;
  return (
    <>
      <section aria-labelledby="findings">
        <h2 id="findings">SEO findings</h2>
        <p>
          Issues describe observed omissions. Review items depend on the page’s
          purpose. These checks do not measure search rankings.
        </p>
        <div className="findings">
          {findings.map(
            ({ checkId, status, severity, description, evidence }) => (
              <article key={checkId} className={status}>
                <h3>{checkId.replaceAll("-", " ")}</h3>
                <p className="finding-status">
                  {status} · {severity}
                </p>
                <p>{description}</p>
                <dl>
                  {evidence.map(({ label, value }, index) => (
                    <div key={index}>
                      <dt>{label}</dt>
                      <dd>{value === "" ? "Empty" : (value ?? "Not found")}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            ),
          )}
        </div>
      </section>
      <Recommendations
        audit={audit}
        disabled={disabled}
        onReview={onReview}
        onExport={onExport}
      />
      <section aria-labelledby="page-information">
        <h2 id="page-information">Extracted webpage information</h2>
        <dl>
          <div>
            <dt>Submitted URL</dt>
            <dd>{page.sourceUrl}</dd>
          </div>
          <div>
            <dt>Final URL</dt>
            <dd>{page.finalUrl}</dd>
          </div>
          <div>
            <dt>HTTP status</dt>
            <dd>{page.httpStatus}</dd>
          </div>
          <div>
            <dt>Title</dt>
            <dd>{page.title || "Not found"}</dd>
          </div>
          <div>
            <dt>Meta description</dt>
            <dd>{page.description || "Not found"}</dd>
          </div>
          <div>
            <dt>Canonical URL</dt>
            <dd>{page.canonicalUrl ?? "Not found"}</dd>
          </div>
          <div>
            <dt>Viewport</dt>
            <dd>{page.viewport || "Not found"}</dd>
          </div>
        </dl>
        <Samples
          label="Headings"
          collection={page.headings}
          render={({ level, text }) => `H${level} — ${text || "Empty"}`}
        />
        <Samples
          label="Images"
          collection={page.images}
          render={({ src, alt }) =>
            `${src ?? "No source URL"} — alt: ${alt === "" ? "empty" : (alt ?? "missing")}`
          }
        />
        <Samples
          label="Internal links"
          collection={page.links.internal}
          render={({ url, text }) => (text ? `${text} — ${url}` : url)}
        />
        <Samples
          label="External links"
          collection={page.links.external}
          render={({ url, text }) => (text ? `${text} — ${url}` : url)}
        />
        <Samples
          label="Robots directives"
          collection={page.robots}
          render={({ source, value }) => `${source}: ${value || "Empty"}`}
        />
        <details>
          <summary>Visible text excerpt</summary>
          <p>{page.visibleText || "No text found."}</p>
        </details>
      </section>
    </>
  );
}

export function AuditApp() {
  const [initialId] = useState(() =>
    new URLSearchParams(window.location.search).get("audit"),
  );
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<SavedAudit>();
  const [error, setError] = useState("");
  const [activity, setActivity] = useState(
    initialId ? "Opening saved audit…" : "",
  );
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!initialId) return;
    const controller = new AbortController();
    const path = `/api/audits/${encodeURIComponent(initialId)}`;
    apiJson(path, { signal: controller.signal })
      .then((body) => {
        if (!controller.signal.aborted) setResult(savedAuditSchema.parse(body));
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(reason));
      })
      .finally(() => {
        if (!controller.signal.aborted) setActivity("");
      });
    return () => controller.abort();
  }, [initialId]);

  async function perform(label: string, run: () => Promise<void>) {
    if (activity) return;
    setActivity(label);
    setError("");
    setNotice("");
    try {
      await run();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setActivity("");
    }
  }

  function showAudit(body: unknown) {
    const audit = savedAuditSchema.parse(body);
    setResult(audit);
    const address = new URL(window.location.href);
    address.searchParams.set("audit", audit.id);
    window.history.replaceState(null, "", address);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void perform("Analyzing webpage…", async () => {
      setResult(undefined);
      const address = new URL(window.location.href);
      address.searchParams.delete("audit");
      window.history.replaceState(null, "", address);
      const body = await apiJson("/api/audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      showAudit(body);
      setRefresh((current) => current + 1);
      setNotice("Audit saved.");
    });
  }

  function open(id: string) {
    void perform("Opening saved audit…", async () => {
      showAudit(await apiJson(`/api/audits/${id}`));
      setNotice("Saved audit opened.");
    });
  }

  function review(path: string, request: ReviewRequest) {
    void perform("Saving review…", async () => {
      showAudit(
        await apiJson(path, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
        }),
      );
      setRefresh((current) => current + 1);
      setNotice("Review saved.");
    });
  }

  function download(format: ReportFormat) {
    if (!result) return;
    const id = result.id;
    void perform("Preparing report…", async () => {
      const response = await requireSuccess(
        await fetch(`/api/audits/${id}/report?format=${format}`),
      );
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `seo-audit-${id}.${format === "markdown" ? "md" : "json"}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setNotice("Report download started.");
    });
  }

  return (
    <main>
      <h1>Agentic SEO Auditor</h1>
      <form onSubmit={submit}>
        <label htmlFor="website-url">Public webpage URL</label>
        <div className="form-row">
          <input
            id="website-url"
            type="url"
            placeholder="https://example.com/"
            maxLength={2048}
            required
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            disabled={!!activity}
          />
          <button disabled={!!activity}>Analyze</button>
        </div>
      </form>
      {(activity || notice) && <p role="status">{activity || notice}</p>}
      {error && <p role="alert">{error}</p>}
      {result && (
        <AuditResults
          audit={result}
          disabled={!!activity}
          onReview={review}
          onExport={download}
        />
      )}
      <SavedAudits
        onOpen={open}
        activeId={result?.id}
        disabled={!!activity}
        refresh={refresh}
      />
    </main>
  );
}
