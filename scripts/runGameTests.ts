import { spawnSync } from "child_process";
import path from "path";
import fg from "fast-glob";

const files = fg.sync("tests/game/*.test.ts", {
  cwd: process.cwd(),
  absolute: false,
}).sort();

if (!files.length) {
  console.error("No game tests found.");
  process.exit(1);
}

const tsxBin = process.platform === "win32" ? path.join("node_modules", ".bin", "tsx.cmd") : path.join("node_modules", ".bin", "tsx");
const result = spawnSync(tsxBin, ["--test", ...files], {
  stdio: "inherit",
  shell: false,
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
