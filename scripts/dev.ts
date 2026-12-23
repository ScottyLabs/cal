// `deno task dev`: runs the API, the website, and the sign-in callback. See docs/getting-started.md.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";

import { standInLogin } from "./stand-in-login.ts";

const OPENBAO = "https://secrets.scottylabs.org";
const APP_URL = "http://localhost:3000";
const LOGIN_URL = "http://localhost:8090";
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

let stopping = false;
// Ctrl-C reaches every child process too, so wait for them to finish.
Deno.addSignalListener("SIGINT", () => {
  stopping = true;
});

// A .env file in the repository root replaces OpenBao. Otherwise run this script again with the secrets in its environment.
const envFile = join(root, ".env");
if (existsSync(envFile)) {
  console.log("Using the secrets in .env");
  for (const [name, value] of Object.entries(parseEnv(readFileSync(envFile, "utf8")))) {
    Deno.env.set(name, value!);
  }
} else if (!Deno.env.has("CAL_HAS_SECRETS")) {
  if (!(await loggedIn())) {
    console.log("Log in with your CMU account in the browser window that opens.");
    const login = start(["bao", "login", `-address=${OPENBAO}`, "-method=oidc", "-no-print"]);
    if (!(await login.status).success) {
      fail(
        "Login failed. If ScottyLabs sign-in is down, use a .env file: docs/getting-started.md.",
      );
    }
  }
  const secrets = ["secretspec", "run", "-P", "dev", "-p", "openbao", "--"];
  const self = ["deno", "run", "-A", import.meta.filename!, ...Deno.args];
  const child = start([...secrets, ...self], root, { CAL_HAS_SECRETS: "1" });
  Deno.exit((await child.status).code);
}

const api = ["uv", "run", "--locked"];

if (Deno.args[0] === "migrate") {
  const migrate = start([...api, "alembic", "upgrade", "head"], join(root, "api"));
  Deno.exit((await migrate.status).code);
}

// Temporary: sign in with made-up accounts while ScottyLabs Keycloak is down. `deno task dev --keycloak` uses the real one.
const standIn = !Deno.args.includes("--keycloak");
if (standIn) Deno.env.set("KEYCLOAK_URL", LOGIN_URL);
const issuer = `${LOGIN_URL}/realms/${Deno.env.get("KEYCLOAK_REALM")}`;

// Keycloak only sends dev sign-ins back to port 8090, so pass them on to the website.
try {
  Deno.serve({ hostname: "127.0.0.1", port: 8090, onListen: () => {} }, (request) => {
    if (standIn && request.url.startsWith(`${issuer}/`)) return standInLogin(request, issuer);
    const { pathname, search } = new URL(request.url);
    // Browsers also ask this port for a favicon, and a callback without a code cancels the sign-in.
    if (pathname !== "/oauth2/callback") return new Response("Not found", { status: 404 });
    return Response.redirect(`${APP_URL}/api/auth/callback${search}`, 302);
  });
} catch (error) {
  if (!(error instanceof Deno.errors.AddrInUse)) throw error;
  fail("Port 8090 is in use. Is `deno task dev` already running?");
}

const services = [
  start([...api, "python", "run.py"], join(root, "api")),
  start(["deno", "task", "dev"], join(root, "web")),
];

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
