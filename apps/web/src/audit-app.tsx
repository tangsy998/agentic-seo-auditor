import { useState, type FormEvent, type ReactNode } from "react";
import {
  auditErrorSchema,
  auditResponseSchema,
  type AuditResponse,
} from "@seo-auditor/shared";
import "./audit.css";
import { Recommendations } from "./recommendations";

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

function AuditResults({ page, findings, ai }: AuditResponse) {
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
      <Recommendations ai={ai} findings={findings} />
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
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<AuditResponse>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    setResult(undefined);
    try {
      const response = await fetch("/api/audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const parsed = auditErrorSchema.safeParse(body);
        setError(
          parsed.success
            ? parsed.data.error.message
            : "The audit could not be completed.",
        );
        return;
      }
      setResult(auditResponseSchema.parse(body));
    } catch {
      setError(
        "Could not read the audit response. Check that the API is running and try again.",
      );
    } finally {
      setLoading(false);
    }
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
            disabled={loading}
          />
          <button disabled={loading}>Analyze</button>
        </div>
      </form>
      {loading && <p role="status">Analyzing webpage…</p>}
      {error && <p role="alert">{error}</p>}
      {result && <AuditResults {...result} />}
    </main>
  );
}
