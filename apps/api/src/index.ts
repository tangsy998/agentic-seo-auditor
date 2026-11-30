import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { readAiConfig } from "./ai/config.js";
import { createRecommendationService } from "./ai/service.js";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? "3000");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const host = "127.0.0.1";
const staticDirectory = fileURLToPath(
  new URL("../../web/dist/", import.meta.url),
);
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
  ),
).listen(port, host, () => {
  console.log(`API listening at http://${host}:${port}`);
});
