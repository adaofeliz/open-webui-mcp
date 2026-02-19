import { describe, it, expect } from "bun:test";
import {
  AppError,
  ValidationError,
  OpenWebUIAuthError,
  OpenWebUINotFoundError,
  OpenWebUIConflictError,
  OpenWebUIError,
  OpenRouterError,
  TimeoutError,
  ConfigurationError,
  NotFoundError,
} from "./types";
import { toMcpError, createMcpError } from "./mcp-mapping";

describe("Error Classes", () => {
  describe("AppError", () => {
    it("should create error with code and message", () => {
      const error = new AppError("TEST_ERROR", "Test message");
      expect(error.code).toBe("TEST_ERROR");
      expect(error.message).toBe("Test message");
      expect(error.name).toBe("AppError");
    });

    it("should generate correlation_id if not provided", () => {
      const error = new AppError("TEST_ERROR", "Test message");
      expect(error.correlationId).toBeDefined();
      expect(error.correlationId.length).toBeGreaterThan(0);
    });

    it("should use provided correlation_id", () => {
      const correlationId = "test-correlation-123";
      const error = new AppError("TEST_ERROR", "Test message", {
        correlationId,
      });
      expect(error.correlationId).toBe(correlationId);
    });

    it("should preserve cause error", () => {
      const cause = new Error("Original error");
      const error = new AppError("TEST_ERROR", "Wrapped error", { cause });
      expect(error.cause).toBe(cause);
    });

    it("should preserve stack trace", () => {
      const error = new AppError("TEST_ERROR", "Test message");
      expect(error.stack).toBeDefined();
      expect(error.stack).toContain("AppError");
    });

    it("should convert to MCP error format", () => {
      const error = new AppError("TEST_ERROR", "Test message");
      const mcpError = error.toMcpError();
      expect(mcpError.isError).toBe(true);
      expect(mcpError.content).toHaveLength(1);
      expect(mcpError.content[0].type).toBe("text");
      expect(mcpError.content[0].text).toContain("[TEST_ERROR]");
      expect(mcpError.content[0].text).toContain("Test message");
      expect(mcpError.content[0].text).toContain("correlation_id:");
    });
  });

  describe("ValidationError", () => {
    it("should create validation error with correct code", () => {
      const error = new ValidationError("Invalid input");
      expect(error.code).toBe("VALIDATION_ERROR");
      expect(error.message).toBe("Invalid input");
      expect(error.name).toBe("ValidationError");
    });

    it("should preserve cause", () => {
      const cause = new Error("Validation failed");
      const error = new ValidationError("Invalid input", { cause });
      expect(error.cause).toBe(cause);
    });
  });

  describe("OpenWebUIAuthError", () => {
    it("should create auth error with 401 status by default", () => {
      const error = new OpenWebUIAuthError("Unauthorized");
      expect(error.code).toBe("OPENWEBUI_AUTH_ERROR");
      expect(error.statusCode).toBe(401);
      expect(error.name).toBe("OpenWebUIAuthError");
    });

    it("should accept custom status code", () => {
      const error = new OpenWebUIAuthError("Forbidden", 403);
      expect(error.statusCode).toBe(403);
    });
  });

  describe("OpenWebUINotFoundError", () => {
    it("should create not found error with 404 status", () => {
      const error = new OpenWebUINotFoundError("Resource not found");
      expect(error.code).toBe("OPENWEBUI_NOT_FOUND");
      expect(error.statusCode).toBe(404);
      expect(error.name).toBe("OpenWebUINotFoundError");
    });
  });

  describe("OpenWebUIConflictError", () => {
    it("should create conflict error with 409 status", () => {
      const error = new OpenWebUIConflictError("Stale apply");
      expect(error.code).toBe("OPENWEBUI_CONFLICT");
      expect(error.statusCode).toBe(409);
      expect(error.name).toBe("OpenWebUIConflictError");
    });
  });

  describe("OpenWebUIError", () => {
    it("should create generic OpenWebUI error", () => {
      const error = new OpenWebUIError("API error");
      expect(error.code).toBe("OPENWEBUI_ERROR");
      expect(error.name).toBe("OpenWebUIError");
    });

    it("should store status code and response", () => {
      const response = { error: "Server error" };
      const error = new OpenWebUIError("API error", {
        statusCode: 500,
        response,
      });
      expect(error.statusCode).toBe(500);
      expect(error.response).toBe(response);
    });
  });

  describe("OpenRouterError", () => {
    it("should create OpenRouter error", () => {
      const error = new OpenRouterError("API rate limit");
      expect(error.code).toBe("OPENROUTER_ERROR");
      expect(error.name).toBe("OpenRouterError");
    });

    it("should store status code", () => {
      const error = new OpenRouterError("API rate limit", { statusCode: 429 });
      expect(error.statusCode).toBe(429);
    });
  });

  describe("TimeoutError", () => {
    it("should create timeout error with duration", () => {
      const error = new TimeoutError("Operation timed out", 5000);
      expect(error.code).toBe("TIMEOUT_ERROR");
      expect(error.timeoutMs).toBe(5000);
      expect(error.name).toBe("TimeoutError");
    });
  });

  describe("ConfigurationError", () => {
    it("should create configuration error", () => {
      const error = new ConfigurationError("Missing API key");
      expect(error.code).toBe("CONFIGURATION_ERROR");
      expect(error.name).toBe("ConfigurationError");
    });
  });

  describe("NotFoundError", () => {
    it("should create generic not found error", () => {
      const error = new NotFoundError("Project not found");
      expect(error.code).toBe("NOT_FOUND");
      expect(error.name).toBe("NotFoundError");
    });
  });
});

describe("MCP Error Mapping", () => {
  describe("toMcpError", () => {
    it("should convert AppError to MCP format", () => {
      const error = new ValidationError("Invalid input");
      const mcpError = toMcpError(error);
      expect(mcpError.isError).toBe(true);
      expect(mcpError.content).toHaveLength(1);
      expect(mcpError.content[0].type).toBe("text");
      expect(mcpError.content[0].text).toContain("[VALIDATION_ERROR]");
      expect(mcpError.content[0].text).toContain("Invalid input");
    });

    it("should convert generic Error to MCP format", () => {
      const error = new Error("Something went wrong");
      const mcpError = toMcpError(error);
      expect(mcpError.isError).toBe(true);
      expect(mcpError.content[0].text).toContain("[UNKNOWN_ERROR]");
      expect(mcpError.content[0].text).toContain("Something went wrong");
    });

    it("should convert non-Error objects to MCP format", () => {
      const mcpError = toMcpError("String error");
      expect(mcpError.isError).toBe(true);
      expect(mcpError.content[0].text).toContain("[UNKNOWN_ERROR]");
      expect(mcpError.content[0].text).toContain("String error");
    });

    it("should redact secrets from error messages", () => {
      const error = new Error("API key: sk-1234567890abcdefghij");
      const mcpError = toMcpError(error);
      expect(mcpError.content[0].text).toContain("[REDACTED]");
      expect(mcpError.content[0].text).not.toContain("sk-1234567890abcdefghij");
    });

    it("should include correlation_id for AppError", () => {
      const error = new ValidationError("Invalid input");
      const mcpError = toMcpError(error);
      expect(mcpError.content[0].text).toContain("correlation_id:");
      expect(mcpError.content[0].text).toContain(error.correlationId);
    });
  });

  describe("createMcpError", () => {
    it("should create MCP error with code and message", () => {
      const mcpError = createMcpError("CUSTOM_ERROR", "Custom message");
      expect(mcpError.isError).toBe(true);
      expect(mcpError.content[0].text).toContain("[CUSTOM_ERROR]");
      expect(mcpError.content[0].text).toContain("Custom message");
    });

    it("should use provided correlation_id", () => {
      const correlationId = "test-123";
      const mcpError = createMcpError("CUSTOM_ERROR", "Message", correlationId);
      expect(mcpError.content[0].text).toContain(correlationId);
    });

    it("should use 'unknown' for missing correlation_id", () => {
      const mcpError = createMcpError("CUSTOM_ERROR", "Message");
      expect(mcpError.content[0].text).toContain("correlation_id: unknown");
    });

    it("should redact secrets from message", () => {
      const mcpError = createMcpError(
        "CUSTOM_ERROR",
        "Token: or-1234567890abcdefghij"
      );
      expect(mcpError.content[0].text).toContain("[REDACTED]");
      expect(mcpError.content[0].text).not.toContain(
        "or-1234567890abcdefghij"
      );
    });
  });
});

describe("Secret Redaction in Errors", () => {
  it("should redact OpenAI-style API keys", () => {
    const error = new Error("Using key sk-proj-1234567890abcdefghij");
    const mcpError = toMcpError(error);
    expect(mcpError.content[0].text).toContain("[REDACTED]");
    expect(mcpError.content[0].text).not.toContain("sk-proj-1234567890abcdefghij");
  });

  it("should redact OpenRouter-style API keys", () => {
    const error = new Error("Using key or-1234567890abcdefghij");
    const mcpError = toMcpError(error);
    expect(mcpError.content[0].text).toContain("[REDACTED]");
    expect(mcpError.content[0].text).not.toContain("or-1234567890abcdefghij");
  });

  it("should redact bearer tokens", () => {
    const error = new Error("Bearer token: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
    const mcpError = toMcpError(error);
    expect(mcpError.content[0].text).toContain("[REDACTED]");
  });

  it("should redact authorization headers", () => {
    const error = new Error("Authorization: secret-token-12345678901234567890");
    const mcpError = toMcpError(error);
    expect(mcpError.content[0].text).toContain("[REDACTED]");
  });
});

describe("Error Inheritance and instanceof", () => {
  it("should be instanceof Error", () => {
    const error = new ValidationError("Test");
    expect(error instanceof Error).toBe(true);
  });

  it("should be instanceof AppError", () => {
    const error = new ValidationError("Test");
    expect(error instanceof AppError).toBe(true);
  });

  it("should be instanceof specific error class", () => {
    const error = new ValidationError("Test");
    expect(error instanceof ValidationError).toBe(true);
  });

  it("should not be instanceof unrelated error class", () => {
    const error = new ValidationError("Test");
    expect(error instanceof OpenWebUIAuthError).toBe(false);
  });
});
