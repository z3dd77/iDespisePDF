import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";

if (process.platform !== "win32") {
  console.log("Skipping the Windows pdf2docx bundle on this platform.");
  process.exit(0);
}

const root = resolve(".pdf2docx-build");
const virtualEnvironment = join(root, "venv");
const python = join(virtualEnvironment, "Scripts", "python.exe");
const output = resolve("resources", "pdf2docx");

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", windowsHide: true });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

await mkdir(root, { recursive: true });
await mkdir(output, { recursive: true });

if (!existsSync(python)) {
  const launcher = spawnSync("py", ["-3", "-m", "venv", virtualEnvironment], {
    stdio: "inherit",
    windowsHide: true,
  });
  if (launcher.status !== 0) {
    run("python", ["-m", "venv", virtualEnvironment]);
  }
}

run(python, ["-m", "pip", "install", "--disable-pip-version-check", "-r", "electron/requirements-pdf2docx.txt"]);
run(python, [
  "-m", "PyInstaller",
  "--noconfirm",
  "--clean",
  "--onefile",
  "--name", "pdf2docx",
  "--distpath", output,
  "--workpath", join(root, "work"),
  "--specpath", root,
  "--collect-all", "pdf2docx",
  "electron/convert-to-docx.py",
]);
