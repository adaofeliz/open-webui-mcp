/**
 * Secret redaction utilities
 * Redacts sensitive data like API keys, tokens, and authorization headers
 */

const SECRET_PATTERNS = [
  // OpenAI-style keys (sk-...)
  /sk-[A-Za-z0-9_-]{20,}/g,
  // OpenRouter-style keys (or-...)
  /or-[A-Za-z0-9_-]{20,}/g,
  // Generic API key patterns
  /api[_-]?key["\s:=]+["\']?([A-Za-z0-9_-]{20,})["\']?/gi,
  // Bearer tokens
  /bearer\s+[A-Za-z0-9_.-]+/gi,
  // Authorization headers
  /authorization["\s:=]+["\']?([A-Za-z0-9_.-]+)["\']?/gi,
  // Generic token patterns
  /token["\s:=]+["\']?([A-Za-z0-9_.-]{20,})["\']?/gi,
];

/**
 * Redact secrets from a string
 * @param input String that may contain secrets
 * @returns String with secrets replaced by [REDACTED]
 */
export function redactString(input: string): string {
  let result = input;
  for (const pattern of SECRET_PATTERNS) {
    result = result.replace(pattern, "[REDACTED]");
  }
  return result;
}

/**
 * Redact secrets from an object (recursively)
 * @param obj Object that may contain secrets
 * @returns New object with secrets replaced by [REDACTED]
 */
export function redactObject(obj: unknown): unknown {
  if (obj === null || obj === undefined) {
    return obj;
  }

  if (typeof obj === "string") {
    return redactString(obj);
  }

  if (typeof obj === "object") {
    if (Array.isArray(obj)) {
      return obj.map((item) => redactObject(item));
    }

    const redacted: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      // Redact keys that look like they contain secrets
      if (
        key.toLowerCase().includes("key") ||
        key.toLowerCase().includes("token") ||
        key.toLowerCase().includes("secret") ||
        key.toLowerCase().includes("password") ||
        key.toLowerCase().includes("authorization")
      ) {
        redacted[key] = "[REDACTED]";
      } else {
        redacted[key] = redactObject(value);
      }
    }
    return redacted;
  }

  return obj;
}

/**
 * Redact secrets from JSON string
 * @param jsonString JSON string that may contain secrets
 * @returns JSON string with secrets replaced by [REDACTED]
 */
export function redactJson(jsonString: string): string {
  try {
    const parsed = JSON.parse(jsonString);
    const redacted = redactObject(parsed);
    return JSON.stringify(redacted);
  } catch {
    // If not valid JSON, just redact as string
    return redactString(jsonString);
  }
}

/**
 * Redact secrets from headers object
 * @param headers Headers object (e.g., from HTTP request)
 * @returns New headers object with secrets replaced by [REDACTED]
 */
export function redactHeaders(
  headers: Record<string, string | string[]>
): Record<string, string | string[]> {
  const redacted: Record<string, string | string[]> = {};

  for (const [key, value] of Object.entries(headers)) {
    if (
      key.toLowerCase() === "authorization" ||
      key.toLowerCase() === "x-api-key" ||
      key.toLowerCase() === "api-key"
    ) {
      redacted[key] = "[REDACTED]";
    } else if (typeof value === "string") {
      redacted[key] = redactString(value);
    } else if (Array.isArray(value)) {
      redacted[key] = value.map((v) => redactString(v));
    } else {
      redacted[key] = value;
    }
  }

  return redacted;
}
