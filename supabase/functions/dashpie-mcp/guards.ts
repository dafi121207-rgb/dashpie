const MAX_CLIENT_ID_LENGTH = 255;

export function extractBearerToken(
  authorization: string | null,
): string | null {
  if (!authorization) return null;

  const match = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i
    .exec(
      authorization,
    );

  return match?.[1] ?? null;
}

/**
 * Return only the trusted, top-level OAuth client_id claim.
 * Never inspect user_metadata or app_metadata for this authorization decision.
 * The caller must pass claims returned by Supabase auth.getClaims().
 */
export function getOAuthClientId(claims: unknown): string | null {
  if (typeof claims !== "object" || claims === null || Array.isArray(claims)) {
    return null;
  }

  const clientId = (claims as Record<string, unknown>).client_id;
  if (
    typeof clientId !== "string" ||
    clientId.length === 0 ||
    clientId.length > MAX_CLIENT_ID_LENGTH ||
    clientId.trim() !== clientId
  ) {
    return null;
  }

  return clientId;
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const timestamp = Date.parse(value + "T00:00:00.000Z");
  return Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === value;
}

export function limitText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";

  // Preserve Markdown whitespace while removing NUL and non-printing controls.
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .slice(0, maxLength);
}

export async function getMcpDeviceId(clientId: string): Promise<string> {
  if (
    typeof clientId !== "string" ||
    clientId.length === 0 ||
    clientId.length > MAX_CLIENT_ID_LENGTH
  ) {
    throw new Error("Invalid OAuth client id.");
  }

  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(clientId),
  );
  const hex = Array.from(
    new Uint8Array(digest),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");

  // Stable per OAuth client so Dashpie can revoke this MCP device independently.
  return "mcp-" + hex.slice(0, 48);
}
