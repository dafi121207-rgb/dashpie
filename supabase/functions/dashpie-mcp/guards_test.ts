import {
  extractBearerToken,
  getMcpDeviceId,
  getOAuthClientId,
  isIsoDate,
  limitText,
} from "./guards.ts";

function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new Error(
      label + ": expected " + String(expected) + ", got " + String(actual),
    );
  }
}

Deno.test("extractBearerToken accepts a JWT bearer header only", () => {
  const jwt = "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature_123";
  assertEqual(extractBearerToken("Bearer " + jwt), jwt, "accept JWT bearer");
  assertEqual(
    extractBearerToken("Bearer malformed"),
    null,
    "reject non-JWT token",
  );
  assertEqual(
    extractBearerToken("Bearer sb_publishable_example"),
    null,
    "reject API key",
  );
  assertEqual(
    extractBearerToken("Basic abc.def.ghi"),
    null,
    "reject non-bearer scheme",
  );
  assertEqual(extractBearerToken(null), null, "reject missing header");
  assertEqual(
    extractBearerToken("Bearer " + jwt + " trailing"),
    null,
    "reject trailing data",
  );
});

Deno.test("getOAuthClientId accepts only a bounded top-level string claim", () => {
  assertEqual(
    getOAuthClientId({ client_id: "approved-client" }),
    "approved-client",
    "accept top-level client_id",
  );
  assertEqual(
    getOAuthClientId({ user_metadata: { client_id: "spoofed-client" } }),
    null,
    "ignore user metadata",
  );
  assertEqual(
    getOAuthClientId({ client_id: "" }),
    null,
    "reject empty client_id",
  );
  assertEqual(
    getOAuthClientId({ client_id: " padded " }),
    null,
    "reject padded client_id",
  );
  assertEqual(
    getOAuthClientId({ client_id: 42 }),
    null,
    "reject non-string client_id",
  );
  assertEqual(
    getOAuthClientId({ client_id: "x".repeat(256) }),
    null,
    "reject oversized client_id",
  );
  assertEqual(getOAuthClientId(null), null, "reject null claims");
  assertEqual(getOAuthClientId([]), null, "reject array claims");
});

Deno.test("isIsoDate accepts real calendar dates only", () => {
  assertEqual(isIsoDate("2026-12-31"), true, "accept ISO date");
  assertEqual(isIsoDate("2024-02-29"), true, "accept leap day");
  assertEqual(isIsoDate("2026-02-29"), false, "reject invalid leap day");
  assertEqual(isIsoDate("2026-13-01"), false, "reject invalid month");
  assertEqual(isIsoDate("31-12-2026"), false, "reject non-ISO format");
});

Deno.test("limitText caps untrusted content and removes control characters", () => {
  assertEqual(
    limitText("hello\u0000world", 20),
    "helloworld",
    "remove NUL",
  );
  assertEqual(limitText("abcdef", 3), "abc", "truncate text");
  assertEqual(limitText(123, 3), "", "reject non-string values");
});

Deno.test("getMcpDeviceId is stable, bounded, and scoped to an OAuth client", async () => {
  const first = await getMcpDeviceId("client-a");
  const retry = await getMcpDeviceId("client-a");
  const other = await getMcpDeviceId("client-b");
  assertEqual(first, retry, "stable client device id");
  assertEqual(first !== other, true, "different client device ids");
  assertEqual(
    first.length <= 128,
    true,
    "device id stays within database limit",
  );
  assertEqual(first.startsWith("mcp-"), true, "device id namespace");
});
