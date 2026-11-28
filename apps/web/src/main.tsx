import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AuditApp } from "./audit-app";

const container = document.getElementById("root");
if (!container) throw new Error("Missing application root");

createRoot(container).render(
  <StrictMode>
    <AuditApp />
  </StrictMode>,
);
