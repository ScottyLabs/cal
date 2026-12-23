// `deno task dev`: runs the API, the website, and the sign-in callback. See docs/getting-started.md.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";

const OPENBAO = "https://secrets.scottylabs.org";
const APP_URL = "http://localhost:3000";
const root = join(import.meta.dirname!, "..");

function fail(message: string): never {
  console.error(`\n${message}\n`);
  Deno.exit(1);
}

function start(command: string[], cwd = root, env: Record<string, string> = {}) {
  try {
    return new Deno.Command(command[0], { args: command.slice(1), cwd, env }).spawn();
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) {
      fail(`${command[0]} is not installed. See step 1 of docs/getting-started.md.`);
    }
    throw error;
  }
}

async function loggedIn() {
  const file = join(homedir(), ".vault-token");
  if (!existsSync(file)) return false;
  const response = await fetch(`${OPENBAO}/v1/auth/token/lookup-self`, {
    headers: { "X-Vault-Token": readFileSync(file, "utf8").trim() },
  });
  await response.body?.cancel();
  return response.ok;
}

// A .env file in the repository root replaces OpenBao.
const envFile = join(root, ".env");
let env: Record<string, string> = {};
let withSecrets: string[] = [];
if (existsSync(envFile)) {
  console.log("Using the secrets in .env");
  env = parseEnv(readFileSync(envFile, "utf8")) as Record<string, string>;
} else {
  if (!(await loggedIn())) {
    console.log("Log in with your CMU account in the browser window that opens.");
    const login = start(["bao", "login", `-address=${OPENBAO}`, "-method=oidc", "-no-print"]);
    if (!(await login.status).success) fail("Login failed.");
  }
  withSecrets = ["secretspec", "run", "-P", "dev", "-p", "openbao", "--"];
}

const api = [...withSecrets, "uv", "run", "--locked"];

if (Deno.args[0] === "migrate") {
  const migrate = start([...api, "alembic", "upgrade", "head"], join(root, "api"), env);
  Deno.exit((await migrate.status).code);
}

// Keycloak only sends dev sign-ins back to port 8090, so pass them on to the website.
try {
  Deno.serve({ hostname: "127.0.0.1", port: 8090, onListen: () => {} }, (request) => {
    const { search } = new URL(request.url);
    return Response.redirect(`${APP_URL}/api/auth/callback${search}`, 302);
  });
} catch (error) {
  if (!(error instanceof Deno.errors.AddrInUse)) throw error;
  fail("Port 8090 is in use. Is `deno task dev` already running?");
}

const services = [
  start([...api, "python", "run.py"], join(root, "api"), env),
  start([...withSecrets, "deno", "task", "dev"], join(root, "web"), env),
];

// Ctrl-C reaches the services too, so wait for them to finish.
let stopping = false;
Deno.addSignalListener("SIGINT", () => {
  stopping = true;
});
await Promise.race(services.map((service) => service.status));
for (const service of services) {
  try {
    // Killing a process on Windows leaves its children running.
    if (Deno.build.os === "windows") start(["taskkill", "/T", "/F", "/PID", `${service.pid}`]);
    else service.kill();
  } catch {
    // already stopped
  }
}
await Promise.all(services.map((service) => service.status));
Deno.exit(stopping ? 0 : 1);
