import { spawnSync } from "node:child_process";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";

// Project Pages lives at /<repository>/; user/organization Pages lives at /.
const repository = process.env.GITHUB_REPOSITORY ?? "aminkhdabiri-cmd/Amin-mission-";
const [owner, name] = repository.split("/");
if (!owner || !name || !/^[\w.-]+$/.test(name)) {
  throw new Error("GITHUB_REPOSITORY must be owner/repository");
}
const basePath = process.env.NEXT_PUBLIC_BASE_PATH
  ?? (name.toLowerCase() === `${owner.toLowerCase()}.github.io` ? "" : `/${name}`);

const build = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build", "--webpack"], {
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_BASE_PATH: basePath, NEXT_TELEMETRY_DISABLED: "1" },
});
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

// Commit the static artifact so publishing only requires the free branch source
// setting. This does not require Actions/workflow permissions or a paid service.
await rm("docs", { recursive: true, force: true });
await mkdir("docs", { recursive: true });
await cp("out", "docs", { recursive: true });
await writeFile("docs/.nojekyll", "");
console.log(`GitHub Pages artifact ready in docs/ (base path: ${basePath || "/"}).`);
