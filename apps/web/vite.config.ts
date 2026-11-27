import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const rootEnvDirectory = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(({ mode }) => {
  const { PORT = "3000" } = loadEnv(mode, rootEnvDirectory, "PORT");

  return {
    plugins: [react()],
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      proxy: { "/api": { target: `http://127.0.0.1:${PORT}` } },
    },
  };
});
