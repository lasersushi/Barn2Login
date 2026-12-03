import { afterAll, beforeEach } from "vitest";
import { sql } from "./db-client";

beforeEach(async () => {
  await sql`truncate members, meetings, sessions, adjustments, pending_codes, periods cascade`;
  // Off by default, so whether a test's sessions cross the 9 PM default
  // never depends on the time of day the tests run.
  await sql`update settings set auto_sign_out_at = null`;
});

// Release the single PGlite connection for the next test file.
afterAll(async () => {
  await sql.end();
});
