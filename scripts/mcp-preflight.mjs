#!/usr/bin/env node

const DEFAULT_ENDPOINT =
  "https://dbqobifiivrnumycfgqo.supabase.co/functions/v1/dashpie-mcp";

const endpoint = (process.env.DASHPIE_MCP_URL || DEFAULT_ENDPOINT)
  .trim()
  .replace(/\/+$/, "");

if (!/^https:\/\/[^/]+\/functions\/v1\/dashpie-mcp$/i.test(endpoint)) {
  console.error(
    "DASHPIE_MCP_URL must be the HTTPS Supabase dashpie-mcp function URL.",
  );
  process.exit(2);
}

const timeoutSignal = () => AbortSignal.timeout(15_000);
const rpcHeaders = {
  accept: "application/json, text/event-stream",
  "content-type": "application/json",
};

function pass(message) {
  console.log("[PASS] " + message);
}

function fail(message) {
  console.error("[FAIL] " + message);
  process.exit(1);
}

async function postAnonymous(method, id) {
  return await fetch(endpoint, {
    method: "POST",
    headers: rpcHeaders,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params: method === "initialize"
        ? {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "dashpie-anonymous-preflight", version: "1.0.0" },
        }
        : {},
    }),
    redirect: "manual",
    signal: timeoutSignal(),
  });
}

try {
  const metadataUrl = endpoint + "/oauth-protected-resource";
  const metadataResponse = await fetch(metadataUrl, {
    method: "GET",
    headers: { accept: "application/json" },
    redirect: "manual",
    signal: timeoutSignal(),
  });

  if (!metadataResponse.ok) {
    fail(
      "Protected-resource metadata returned HTTP " +
        metadataResponse.status + " (expected 200).",
    );
  }

  const metadata = await metadataResponse.json().catch(() => null);
  if (
    !metadata ||
    typeof metadata.resource !== "string" ||
    !Array.isArray(metadata.authorization_servers) ||
    metadata.authorization_servers.length === 0 ||
    !metadata.authorization_servers.every((value) =>
      typeof value === "string" && value.length > 0
    )
  ) {
    fail(
      "Metadata is not valid OAuth protected-resource metadata (resource and non-empty authorization_servers are required).",
    );
  }

  pass("OAuth protected-resource metadata returns HTTP 200.");
  pass(
    "Metadata identifies a resource and " +
      metadata.authorization_servers.length +
      " authorization server(s).",
  );

  for (const [method, id] of [
    ["initialize", 1],
    ["tools/list", 2],
  ]) {
    const response = await postAnonymous(method, id);
    const challenge = response.headers.get("www-authenticate") || "";

    if (response.status !== 401) {
      fail(
        "Anonymous " + method + " returned HTTP " + response.status +
          " (expected 401).",
      );
    }

    if (
      !/^Bearer\b/i.test(challenge) ||
      !challenge.includes("oauth-protected-resource")
    ) {
      fail(
        "Anonymous " + method +
          " returned 401 without the expected Bearer resource-metadata challenge.",
      );
    }

    pass(
      "Anonymous " + method +
        " is denied with HTTP 401 and a protected-resource Bearer challenge.",
    );
  }

  console.log("");
  console.log("Anonymous preflight passed.");
  console.log(
    "This does NOT verify an OAuth login, allowlist access, workspace tool results, or revocation.",
  );
  console.log(
    "No bearer token, API key, client secret, or workspace data was used.",
  );
} catch (error) {
  console.error(
    "[FAIL] Preflight request failed: " +
      (error instanceof Error ? error.message : String(error)),
  );
  process.exit(1);
}
