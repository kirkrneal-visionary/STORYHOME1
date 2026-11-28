/**
 * Source contract: Story Pro API gates accept native Bearer JWTs via
 * getServerSupabase, without embedding a service-role key.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const serverSrc = readFileSync(
  join(root, "src/lib/supabase/server.ts"),
  "utf8",
);
const requirePro = readFileSync(
  join(root, "src/lib/shi/require-pro.ts"),
  "utf8",
);
const envExample = readFileSync(join(root, ".env.example"), "utf8");

assert.match(
  serverSrc,
  /bearerAccessTokenFromAuthorization/,
  "Bearer parser must exist",
);
assert.match(
  serverSrc,
  /Authorization:\s*`Bearer/,
  "Bearer client must set Authorization header",
);
assert.match(
  serverSrc,
  /createServerClient/,
  "Cookie path must remain for the website",
);
assert.doesNotMatch(
  serverSrc,
  /SERVICE_ROLE|service_role|serviceRole/,
  "getServerSupabase must never use the service role",
);
assert.match(
  requirePro,
  /getServerSupabase/,
  "requireStoryPro must keep using getServerSupabase (Bearer inherits)",
);
assert.match(
  envExample,
  /SUPABASE_SERVICE_ROLE_KEY/,
  "Service role stays server-only in .env.example",
);
assert.match(
  envExample,
  /never exposed to the browser/i,
  "Service role must stay documented as server-only",
);

console.log("ok — native Bearer auth path present; cookie path preserved");
