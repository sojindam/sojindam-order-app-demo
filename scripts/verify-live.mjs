import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const port = 3461;
const base = `http://127.0.0.1:${port}`;
const dir = mkdtempSync(path.join(tmpdir(), "sojindam-live-"));

async function waitFor(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {
      // server is still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server at ${url} did not become ready`);
}

const child = spawn(
  process.execPath,
  [path.join(process.cwd(), "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port)],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      SOJINDAM_DB_PATH: path.join(dir, "live.sqlite"),
      DATABASE_URL: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let output = "";
child.stdout.on("data", (chunk) => {
  output += chunk;
});
child.stderr.on("data", (chunk) => {
  output += chunk;
});

try {
  const live = await waitFor(`${base}/api/live`);
  const liveBody = await live.json();
  if (liveBody.ok !== true || liveBody.service !== "sojindam-seosan-order") {
    throw new Error(`unexpected /api/live body: ${JSON.stringify(liveBody)}`);
  }
  if (liveBody.db) {
    throw new Error("/api/live must not report or open the database");
  }

  const health = await fetch(`${base}/api/health`);
  if (!health.ok) {
    throw new Error(`/api/health failed with ${health.status}`);
  }

  console.log("live endpoint ok", liveBody);
} catch (error) {
  console.error(output);
  throw error;
} finally {
  child.kill("SIGTERM");
}
