import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const rootEnvDirectory = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ command, mode }) => {
  const port =
    command === "serve"
      ? (loadEnv(mode, rootEnvDirectory, "PORT").PORT ?? "3000")
      : "3000";

  return {
    plugins: [react()],
    envDir: false,
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      proxy: { "/api": { target: `http://127.0.0.1:${port}` } },
    },
  };
});
