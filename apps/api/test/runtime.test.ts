import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const guard = new URL("../../../scripts/check-runtime.mjs", import.meta.url);

describe("runtime compatibility guard", () => {
  it("accepts the supported runtime with SQLite available", () => {
    const result = spawnSync(process.execPath, [fileURLToPath(guard)], {
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
  });

  it.each(["22.12.0", "24.22.2", "25.0.0"])(
    "rejects unsupported Node %s with an actionable error",
    (version) => {
      const simulate = `Object.defineProperty(process.versions, 'node', { value: ${JSON.stringify(version)} }); await import(${JSON.stringify(guard.href)});`;
      const result = spawnSync(
        process.execPath,
        ["--input-type=module", "--eval", simulate],
        { encoding: "utf8" },
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`Found ${version}`);
      expect(result.stderr).toContain("node --version");
      expect(result.stderr).toContain("npm ci");
    },
  );

  it("reports a disabled SQLite module without importing it", () => {
    const result = spawnSync(
      process.execPath,
      ["--no-experimental-sqlite", fileURLToPath(guard)],
      { encoding: "utf8" },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      "Built-in SQLite (node:sqlite) is unavailable",
    );
    expect(result.stderr).not.toContain("No such built-in module");
  });
});
