/**
 * MCP error response mapping
 * Maps application errors to MCP tool error response format with secret redaction
 */

import { redactString } from "../config/secrets";
import { AppError } from "./types";

export interface McpErrorResponse {
  content: Array<{ type: "text"; text: string }>;
  isError: true;
}

/**
 * Convert any error to MCP error response format
 * Redacts secrets from error messages and includes correlation_id for tracing
 */
export function toMcpError(error: unknown): McpErrorResponse {
  if (error instanceof AppError) {
    const message = redactString(error.message);
    return {
      content: [
        {
          type: "text",
          text: `[${error.code}] ${message} (correlation_id: ${error.correlationId})`,
        },
      ],
      isError: true,
    };
  }

  if (error instanceof Error) {
    const message = redactString(error.message);
    return {
      content: [
        {
          type: "text",
          text: `[UNKNOWN_ERROR] ${message}`,
        },
      ],
      isError: true,
    };
  }

  const message = redactString(String(error));
  return {
    content: [
      {
        type: "text",
        text: `[UNKNOWN_ERROR] ${message}`,
      },
    ],
    isError: true,
  };
}

/**
 * Create MCP error response with custom message
 * Useful for wrapping errors with additional context
 */
export function createMcpError(
  code: string,
  message: string,
  correlationId?: string
): McpErrorResponse {
  const redactedMessage = redactString(message);
  const id = correlationId || "unknown";
  return {
    content: [
      {
        type: "text",
        text: `[${code}] ${redactedMessage} (correlation_id: ${id})`,
      },
    ],
    isError: true,
  };
}
