import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const AIKEN_VERSION = "v1.1.24";
const ROOT = process.cwd();

function run(cmd, args, cwd, env = process.env) {
  console.log(`[vercel-build] (${cwd}) ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, {
    cwd: resolve(ROOT, cwd),
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
}

function findFileRecursive(dir, filename) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const hit = findFileRecursive(full, filename);
      if (hit) return hit;
    } else if (entry.name === filename) {
      return full;
    }
  }
  return null;
}

function existingAikenIfVersionMatches() {
  try {
    const out = execFileSync("aiken", ["--version"], {
      encoding: "utf8",
      shell: process.platform === "win32",
    });
    if (out.includes("1.1.24")) {
      return "aiken";
    }
  } catch {
    // Not installed on PATH yet.
  }
  return null;
}

async function ensureAikenBinary() {
  const existing = existingAikenIfVersionMatches();
  if (existing) {
    console.log(`[vercel-build] Reusing installed ${existing} (${AIKEN_VERSION})`);
    return existing;
  }

  if (process.platform !== "linux") {
    throw new Error(
      `Aiken ${AIKEN_VERSION} must be on PATH for non-Linux builds.`,
    );
  }

  const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
  const asset = `aiken-${arch}-unknown-linux-musl.tar.gz`;
  const baseUrl = `https://github.com/aiken-lang/aiken/releases/download/${AIKEN_VERSION}`;

  console.log(`[vercel-build] Downloading ${asset} (${AIKEN_VERSION})...`);
  const [tarRes, shaRes] = await Promise.all([
    fetch(`${baseUrl}/${asset}`, { headers: { "User-Agent": "cardanostream" } }),
    fetch(`${baseUrl}/${asset}.sha256`, {
      headers: { "User-Agent": "cardanostream" },
    }),
  ]);

  if (!tarRes.ok) {
    throw new Error(`Failed to download Aiken archive: HTTP ${tarRes.status}`);
  }
  if (!shaRes.ok) {
    throw new Error(`Failed to download Aiken checksum: HTTP ${shaRes.status}`);
  }

  const tarBuf = Buffer.from(await tarRes.arrayBuffer());
  const expectedSha = (await shaRes.text()).trim().split(/\s+/)[0].toLowerCase();
  const actualSha = createHash("sha256").update(tarBuf).digest("hex");
  if (actualSha !== expectedSha) {
    throw new Error(
      `Aiken SHA-256 mismatch: expected ${expectedSha}, got ${actualSha}`,
    );
  }

  const workDir = join(tmpdir(), `aiken-${AIKEN_VERSION}-${Date.now()}`);
  mkdirSync(workDir, { recursive: true });
  const tgzPath = join(workDir, asset);
  writeFileSync(tgzPath, tarBuf);
  execFileSync("tar", ["-xzf", tgzPath, "-C", workDir], { stdio: "inherit" });

  const binPath = findFileRecursive(workDir, "aiken");
  if (!binPath) {
    throw new Error("aiken binary not found inside extracted release archive.");
  }
  chmodSync(binPath, 0o755);
  return binPath;
}

async function main() {
  let tempBinDir = null;
  try {
    const aikenBin = await ensureAikenBinary();
    if (aikenBin !== "aiken") {
      tempBinDir = resolve(aikenBin, "..");
    }

    // 1. Compile Aiken Plutus V3 validators and copy blueprint/plutus.json
    run(aikenBin, ["build"], "on-chain");
    const blueprintDir = resolve(ROOT, "blueprint");
    mkdirSync(blueprintDir, { recursive: true });
    copyFileSync(
      resolve(ROOT, "on-chain", "plutus.json"),
      resolve(blueprintDir, "plutus.json"),
    );

    // 2. Install & build off-chain SDK (bundles blueprint/plutus.json)
    run("npm", ["ci", "--no-fund", "--no-audit"], "off-chain");
    run("npm", ["run", "build"], "off-chain");

    // 3. Install & build frontend (auto-wiring server-side proxy on Vercel)
    const frontendEnv = { ...process.env };
    if (
      frontendEnv.VERCEL === "1" &&
      !frontendEnv.VITE_PROVIDER_PROXY_URL &&
      !frontendEnv.VITE_PROVIDER_KEY &&
      (frontendEnv.BLOCKFROST_PROJECT_ID || frontendEnv.DEMETER_API_KEY)
    ) {
      frontendEnv.VITE_PROVIDER_PROXY_URL = "/api/blockfrost";
      console.log(
        "[vercel-build] Enabled server-side provider proxy at /api/blockfrost",
      );
    }

    run("npm", ["ci", "--no-fund", "--no-audit"], "frontend", frontendEnv);
    run("npm", ["run", "build"], "frontend", frontendEnv);
  } finally {
    if (tempBinDir && existsSync(tempBinDir) && tempBinDir.startsWith(tmpdir())) {
      rmSync(tempBinDir, { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error("[vercel-build] Failed:", err);
  process.exit(1);
});
