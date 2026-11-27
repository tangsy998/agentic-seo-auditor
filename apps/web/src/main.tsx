import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { healthResponseSchema } from "@seo-auditor/shared";

function App() {
  const [status, setStatus] = useState("Checking API…");

  useEffect(() => {
    const controller = new AbortController();
    async function checkHealth() {
      try {
        const response = await fetch("/api/health", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Health request failed");
        healthResponseSchema.parse(await response.json());
        if (!controller.signal.aborted) setStatus("API is healthy");
      } catch {
        if (!controller.signal.aborted) setStatus("API is unavailable");
      }
    }
    void checkHealth();
    return () => controller.abort();
  }, []);

  return (
    <main>
      <h1>Agentic SEO Auditor</h1>
      <p role="status">{status}</p>
    </main>
  );
}

const container = document.getElementById("root");
if (!container) throw new Error("Missing application root");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
