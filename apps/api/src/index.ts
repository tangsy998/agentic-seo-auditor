import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { readAiConfig } from "./ai/config.js";
import { createRecommendationService } from "./ai/service.js";
import { createApp } from "./app.js";
import { openAuditStore } from "./storage/audit-store.js";

const port = Number(process.env.PORT ?? "3000");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const host = "127.0.0.1";
const staticDirectory = fileURLToPath(
  new URL("../../web/dist/", import.meta.url),
);
const store = (() => {
  try {
    return openAuditStore(
      process.env.AUDIT_DB_PATH?.trim() || ".data/audits.sqlite",
    );
  } catch {
    console.error(
      "The audit database could not be opened. Check AUDIT_DB_PATH and directory permissions.",
    );
    process.exit(1);
  }
})();
createServer(
  {
    requestTimeout: 10_000,
    headersTimeout: 5_000,
    connectionsCheckingInterval: 1_000,
  },
  createApp(
    staticDirectory,
    undefined,
    createRecommendationService(readAiConfig(process.env)),
    store,
  ),
)
  .on("close", () => store.close())
  .listen(port, host, () => {
    console.log(`API listening at http://${host}:${port}`);
  });
