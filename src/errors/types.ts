/**
 * Error taxonomy for open-webui-mcp
 * Defines typed error classes for all error types with correlation_id propagation
 */

import { randomUUID } from "crypto";

/**
 * Base error class for all application errors
 * Includes correlation_id for tracing and cause preservation
 */
export class AppError extends Error {
  public readonly code: string;
  public readonly correlationId: string;
  public readonly cause?: Error;

  constructor(
    code: string,
    message: string,
    options?: {
      cause?: Error;
      correlationId?: string;
    }
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.cause = options?.cause;
    this.correlationId = options?.correlationId || randomUUID();

    // Preserve stack trace
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * Convert error to MCP tool error response format
   */
  toMcpError(): {
    content: Array<{ type: "text"; text: string }>;
    isError: true;
  } {
    return {
      content: [
        {
          type: "text",
          text: `[${this.code}] ${this.message} (correlation_id: ${this.correlationId})`,
        },
      ],
      isError: true,
    };
  }
}

/**
 * Validation error - Invalid input data
 */
export class ValidationError extends AppError {
  constructor(
    message: string,
    options?: {
      cause?: Error;
      correlationId?: string;
    }
  ) {
    super("VALIDATION_ERROR", message, options);
    this.name = "ValidationError";
  }
}

/**
 * OpenWebUI authentication error (401/403)
 */
export class OpenWebUIAuthError extends AppError {
  public readonly statusCode: number;

  constructor(
    message: string,
    statusCode: number = 401,
    options?: {
      cause?: Error;
      correlationId?: string;
    }
  ) {
    super("OPENWEBUI_AUTH_ERROR", message, options);
    this.name = "OpenWebUIAuthError";
    this.statusCode = statusCode;
  }
}

/**
 * OpenWebUI not found error (404)
 */
export class OpenWebUINotFoundError extends AppError {
  public readonly statusCode: number = 404;

  constructor(
    message: string,
    options?: {
      cause?: Error;
      correlationId?: string;
    }
  ) {
    super("OPENWEBUI_NOT_FOUND", message, options);
    this.name = "OpenWebUINotFoundError";
  }
}

/**
 * OpenWebUI conflict error (409) - e.g., stale apply
 */
export class OpenWebUIConflictError extends AppError {
  public readonly statusCode: number = 409;

  constructor(
    message: string,
    options?: {
      cause?: Error;
      correlationId?: string;
    }
  ) {
    super("OPENWEBUI_CONFLICT", message, options);
    this.name = "OpenWebUIConflictError";
  }
}

/**
 * Generic OpenWebUI error
 */
export class OpenWebUIError extends AppError {
  public readonly statusCode?: number;
  public readonly response?: unknown;

  constructor(
    message: string,
    options?: {
      statusCode?: number;
      response?: unknown;
      cause?: Error;
      correlationId?: string;
    }
  ) {
    super("OPENWEBUI_ERROR", message, options);
    this.name = "OpenWebUIError";
    this.statusCode = options?.statusCode;
    this.response = options?.response;
  }
}

/**
 * OpenRouter API error
 */
export class OpenRouterError extends AppError {
  public readonly statusCode?: number;

  constructor(
    message: string,
    options?: {
      statusCode?: number;
      cause?: Error;
      correlationId?: string;
    }
  ) {
    super("OPENROUTER_ERROR", message, options);
    this.name = "OpenRouterError";
    this.statusCode = options?.statusCode;
  }
}

/**
 * Operation timeout error
 */
export class TimeoutError extends AppError {
  public readonly timeoutMs: number;

  constructor(
    message: string,
    timeoutMs: number,
    options?: {
      cause?: Error;
      correlationId?: string;
    }
  ) {
    super("TIMEOUT_ERROR", message, options);
    this.name = "TimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

/**
 * Configuration error - Missing or invalid config
 */
export class ConfigurationError extends AppError {
  constructor(
    message: string,
    options?: {
      cause?: Error;
      correlationId?: string;
    }
  ) {
    super("CONFIGURATION_ERROR", message, options);
    this.name = "ConfigurationError";
  }
}

/**
 * Generic not found error (project, resource, etc.)
 */
export class NotFoundError extends AppError {
  constructor(
    message: string,
    options?: {
      cause?: Error;
      correlationId?: string;
    }
  ) {
    super("NOT_FOUND", message, options);
    this.name = "NotFoundError";
  }
}
