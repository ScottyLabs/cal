// Temporary: replaces ScottyLabs Keycloak in `deno task dev` while sign-in is down there. It serves only the parts of OpenID Connect that the site and the API use.
import { Buffer } from "node:buffer";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";

// Andrew IDs have at most 8 characters, so these cannot be real people. The API links each account to a row in the shared dev database.
const USERS: Record<string, { given_name: string; admin: boolean }> = {
  caldevstudent: { given_name: "Student", admin: false },
  caldevadmin: { given_name: "Admin", admin: true },
};

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const kid = randomUUID();

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function decode(value: string | null) {
  try {
    return JSON.parse(Buffer.from(value ?? "", "base64url").toString());
  } catch {
    return null;
  }
}

function jwt(claims: Record<string, unknown>) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${encode({ alg: "RS256", kid })}.${encode({ iat: now, exp: now + 3600, ...claims })}`;
  return `${body}.${sign("RSA-SHA256", Buffer.from(body), keys.privateKey).toString("base64url")}`;
}

async function chooseUser(request: Request) {
  if (request.method === "POST") {
    const url = new URL(request.url);
    const username = (await request.formData()).get("username");
    const callback = new URL("/oauth2/callback", url);
    callback.searchParams.set("state", url.searchParams.get("state") ?? "");
    callback.searchParams.set("code", encode({ username, nonce: url.searchParams.get("nonce") }));
    return Response.redirect(callback, 303);
  }
  const buttons = Object.entries(USERS).map(
    ([username, { given_name }]) =>
      `<p><button name="username" value="${username}">Sign in as ${given_name}</button></p>`,
  );
  return new Response(
    `<title>Dev sign-in</title><h1>Dev sign-in</h1><form method="post">${buttons.join("")}</form>`,
    { headers: { "Content-Type": "text/html" } },
  );
}

async function token(request: Request, issuer: string) {
  const form = new URLSearchParams(await request.text());
  // A code and a refresh token both just name the user, so sessions survive a restart.
  const grant = decode(form.get("code") ?? form.get("refresh_token"));
  const user = USERS[grant?.username];
  if (!user) return Response.json({ error: "invalid_grant" }, { status: 400 });

  const clientId = Deno.env.get("OIDC_CLIENT_ID");
  const claims = {
    iss: issuer,
    sub: `stand-in-${grant.username}`,
    aud: clientId,
    azp: clientId,
    preferred_username: grant.username,
    email: `${grant.username}@andrew.cmu.edu`,
    name: `Dev ${user.given_name}`,
    given_name: "Dev",
    family_name: user.given_name,
  };
  const groups = user.admin ? [Deno.env.get("PROJECT_ADMIN_GROUP")] : [];
  return Response.json({
    token_type: "Bearer",
    expires_in: 3600,
    access_token: jwt({ ...claims, typ: "Bearer", groups }),
    id_token: jwt({ ...claims, typ: "ID", nonce: grant.nonce }),
    refresh_token: encode({ username: grant.username }),
  });
}

export function standInLogin(request: Request, issuer: string) {
  const url = new URL(request.url);
  switch (url.href.slice(issuer.length).split("?")[0]) {
    case "/.well-known/openid-configuration":
      return Response.json({
        issuer,
        authorization_endpoint: `${issuer}/auth`,
        token_endpoint: `${issuer}/token`,
        revocation_endpoint: `${issuer}/revoke`,
        jwks_uri: `${issuer}/protocol/openid-connect/certs`,
      });
    case "/protocol/openid-connect/certs":
      return Response.json({
        keys: [{ ...keys.publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" }],
      });
    case "/auth":
      return chooseUser(request);
    case "/token":
      return token(request, issuer);
    case "/revoke":
      return new Response();
    default:
      return new Response("Not found", { status: 404 });
  }
}
