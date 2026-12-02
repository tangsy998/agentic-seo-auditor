import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const rootEnvDirectory = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ command, mode }) => {
  const port =
    command === "serve"
      ? (loadEnv(mode, rootEnvDirectory, "PORT").PORT ?? "3000")
      : "3000";
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  return {
    plugins: [react()],
    envDir: false,
    envPrefix: [],
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      headers: {
        "X-Frame-Options": "DENY",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
      proxy: { "/api": { target: `http://127.0.0.1:${port}` } },
    },
  };
});
