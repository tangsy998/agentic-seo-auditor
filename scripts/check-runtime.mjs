import console from "node:console";
import process from "node:process";
import { readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { URL } from "node:url";

const minimum = readFileSync(
  new URL("../.nvmrc", import.meta.url),
  "utf8",
).trim();
const [requiredMajor, requiredMinor, requiredPatch] = minimum
  .split(".")
  .map(Number);
const version = process.versions.node;
const [major, minor, patch] = version.split(".").map(Number);

if (
  major !== requiredMajor ||
  minor < requiredMinor ||
  (minor === requiredMinor && patch < requiredPatch)
) {
  console.error(
    `This project requires Node.js ${minimum} or newer in the ${requiredMajor}.x line. Found ${version} at ${process.execPath}. Install or select a supported version, then check node --version and run npm ci again.`,
  );
  process.exitCode = 1;
} else if (!isBuiltin("node:sqlite")) {
  console.error(
    `Built-in SQLite (node:sqlite) is unavailable in ${process.execPath}. Use a standard Node.js ${requiredMajor}.x build and remove --no-experimental-sqlite from Node options if present.`,
  );
  process.exitCode = 1;
}
