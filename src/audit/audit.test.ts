import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { AuditLogger, createAuditLogger } from "./audit-logger.js";
import type { AuditEntry } from "./types.js";
import { mkdir, rm } from "fs/promises";

const TEST_LOG_DIR = "./test-audit-logs";
const TEST_LOG_FILE = `${TEST_LOG_DIR}/test-audit.log`;

describe("AuditLogger", () => {
  beforeEach(async () => {
    try {
      await mkdir(TEST_LOG_DIR, { recursive: true });
    } catch {
      // Directory might already exist
    }
  });

  afterEach(async () => {
    try {
      await rm(TEST_LOG_DIR, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  describe("log()", () => {
    it("should write a valid JSON line to the audit log", async () => {
      const logger = createAuditLogger(TEST_LOG_FILE);

      await logger.log({
        correlation_id: "corr-123",
        project_id: "proj-1",
        operation: "UPDATE_SYSTEM_PROMPT",
        tool_name: "update_project_system_prompt",
        before: { system_prompt: "old prompt" },
        after: { system_prompt: "new prompt" },
      });

      const file = Bun.file(TEST_LOG_FILE);
      const content = await file.text();
      const lines = content.trim().split("\n");

      expect(lines.length).toBe(1);

      const entry = JSON.parse(lines[0]) as AuditEntry;
      expect(entry.correlation_id).toBe("corr-123");
      expect(entry.project_id).toBe("proj-1");
      expect(entry.operation).toBe("UPDATE_SYSTEM_PROMPT");
      expect(entry.tool_name).toBe("update_project_system_prompt");
      expect(entry.before).toEqual({ system_prompt: "old prompt" });
      expect(entry.after).toEqual({ system_prompt: "new prompt" });
      expect(entry.timestamp).toBeDefined();
    });

    it("should append multiple entries as separate JSON lines", async () => {
      const logger = createAuditLogger(TEST_LOG_FILE);

      await logger.log({
        correlation_id: "corr-1",
        project_id: "proj-1",
        operation: "OP1",
        tool_name: "tool1",
        before: { a: 1 },
        after: { a: 2 },
      });

      await logger.log({
        correlation_id: "corr-2",
        project_id: "proj-2",
        operation: "OP2",
        tool_name: "tool2",
        before: { b: 1 },
        after: { b: 2 },
      });

      const file = Bun.file(TEST_LOG_FILE);
      const content = await file.text();
      const lines = content.trim().split("\n");

      expect(lines.length).toBe(2);

      const entry1 = JSON.parse(lines[0]) as AuditEntry;
      const entry2 = JSON.parse(lines[1]) as AuditEntry;

      expect(entry1.correlation_id).toBe("corr-1");
      expect(entry2.correlation_id).toBe("corr-2");
    });

    it("should include evaluation_score when provided", async () => {
      const logger = createAuditLogger(TEST_LOG_FILE);

      await logger.log({
        correlation_id: "corr-123",
        project_id: "proj-1",
        operation: "UPDATE_SYSTEM_PROMPT",
        tool_name: "update_project_system_prompt",
        before: { system_prompt: "old" },
        after: { system_prompt: "new" },
        evaluation_score: 0.85,
      });

      const file = Bun.file(TEST_LOG_FILE);
      const content = await file.text();
      const entry = JSON.parse(content.trim()) as AuditEntry;

      expect(entry.evaluation_score).toBe(0.85);
    });

    it("should include metadata when provided", async () => {
      const logger = createAuditLogger(TEST_LOG_FILE);

      await logger.log({
        correlation_id: "corr-123",
        project_id: "proj-1",
        operation: "UPDATE_SYSTEM_PROMPT",
        tool_name: "update_project_system_prompt",
        before: { system_prompt: "old" },
        after: { system_prompt: "new" },
        metadata: { user_id: "user-1", request_id: "req-123" },
      });

      const file = Bun.file(TEST_LOG_FILE);
      const content = await file.text();
      const entry = JSON.parse(content.trim()) as AuditEntry;

      expect(entry.metadata).toEqual({
        user_id: "user-1",
        request_id: "req-123",
      });
    });

    it("should redact API keys from before/after summaries", async () => {
      const logger = createAuditLogger(TEST_LOG_FILE);

      await logger.log({
        correlation_id: "corr-123",
        project_id: "proj-1",
        operation: "UPDATE_CONFIG",
        tool_name: "update_config",
        before: { api_key: "sk-1234567890abcdefghij" },
        after: { api_key: "sk-0987654321jihgfedcba" },
      });

      const file = Bun.file(TEST_LOG_FILE);
      const content = await file.text();
      const entry = JSON.parse(content.trim()) as AuditEntry;

      expect(entry.before.api_key).toBe("[REDACTED]");
      expect(entry.after.api_key).toBe("[REDACTED]");
    });

    it("should redact authorization headers from metadata", async () => {
      const logger = createAuditLogger(TEST_LOG_FILE);

      await logger.log({
        correlation_id: "corr-123",
        project_id: "proj-1",
        operation: "UPDATE_SYSTEM_PROMPT",
        tool_name: "update_project_system_prompt",
        before: { system_prompt: "old" },
        after: { system_prompt: "new" },
        metadata: {
          headers: {
            authorization: "Bearer sk-1234567890abcdefghij",
          },
        },
      });

      const file = Bun.file(TEST_LOG_FILE);
      const content = await file.text();
      const entry = JSON.parse(content.trim()) as AuditEntry;

      expect(entry.metadata?.headers).toEqual({
        authorization: "[REDACTED]",
      });
    });

    it("should redact secrets in nested objects", async () => {
      const logger = createAuditLogger(TEST_LOG_FILE);

      await logger.log({
        correlation_id: "corr-123",
        project_id: "proj-1",
        operation: "UPDATE_CONFIG",
        tool_name: "update_config",
        before: {
          config: {
            openrouter_api_key: "or-1234567890abcdefghij",
            nested: {
              secret_token: "token-abc123def456",
            },
          },
        },
        after: {
          config: {
            openrouter_api_key: "or-0987654321jihgfedcba",
            nested: {
              secret_token: "token-xyz789uvw012",
            },
          },
        },
      });

      const file = Bun.file(TEST_LOG_FILE);
      const content = await file.text();
      const entry = JSON.parse(content.trim()) as AuditEntry;

      expect(entry.before.config).toEqual({
        openrouter_api_key: "[REDACTED]",
        nested: {
          secret_token: "[REDACTED]",
        },
      });
      expect(entry.after.config).toEqual({
        openrouter_api_key: "[REDACTED]",
        nested: {
          secret_token: "[REDACTED]",
        },
      });
    });

    it("should include ISO timestamp in each entry", async () => {
      const logger = createAuditLogger(TEST_LOG_FILE);
      const beforeTime = new Date();

      await logger.log({
        correlation_id: "corr-123",
        project_id: "proj-1",
        operation: "UPDATE_SYSTEM_PROMPT",
        tool_name: "update_project_system_prompt",
        before: { system_prompt: "old" },
        after: { system_prompt: "new" },
      });

      const afterTime = new Date();

      const file = Bun.file(TEST_LOG_FILE);
      const content = await file.text();
      const entry = JSON.parse(content.trim()) as AuditEntry;

      const entryTime = new Date(entry.timestamp);
      expect(entryTime.getTime()).toBeGreaterThanOrEqual(beforeTime.getTime());
      expect(entryTime.getTime()).toBeLessThanOrEqual(afterTime.getTime());
    });

    it("should create log directory if it doesn't exist", async () => {
      const nestedDir = `${TEST_LOG_DIR}/nested/deep/path`;
      const nestedLogFile = `${nestedDir}/audit.log`;

      const logger = createAuditLogger(nestedLogFile);

      await logger.log({
        correlation_id: "corr-123",
        project_id: "proj-1",
        operation: "UPDATE_SYSTEM_PROMPT",
        tool_name: "update_project_system_prompt",
        before: { system_prompt: "old" },
        after: { system_prompt: "new" },
      });

      const file = Bun.file(nestedLogFile);
      expect(await file.exists()).toBe(true);
    });
  });

  describe("generateCorrelationId()", () => {
    it("should generate unique correlation IDs", () => {
      const logger = createAuditLogger(TEST_LOG_FILE);

      const id1 = logger.generateCorrelationId();
      const id2 = logger.generateCorrelationId();

      expect(id1).not.toBe(id2);
      expect(id1).toMatch(/^corr-\d+-[a-z0-9]+$/);
      expect(id2).toMatch(/^corr-\d+-[a-z0-9]+$/);
    });

    it("should generate correlation IDs with timestamp prefix", () => {
      const logger = createAuditLogger(TEST_LOG_FILE);
      const beforeTime = Date.now();

      const id = logger.generateCorrelationId();

      const afterTime = Date.now();
      const parts = id.split("-");
      const timestamp = parseInt(parts[1], 10);

      expect(timestamp).toBeGreaterThanOrEqual(beforeTime);
      expect(timestamp).toBeLessThanOrEqual(afterTime);
    });
  });

  describe("JSONL format validation", () => {
    it("should produce valid JSONL (one JSON object per line)", async () => {
      const logger = createAuditLogger(TEST_LOG_FILE);

      for (let i = 0; i < 5; i++) {
        await logger.log({
          correlation_id: `corr-${i}`,
          project_id: `proj-${i}`,
          operation: `OP${i}`,
          tool_name: `tool${i}`,
          before: { value: i },
          after: { value: i + 1 },
        });
      }

      const file = Bun.file(TEST_LOG_FILE);
      const content = await file.text();
      const lines = content.trim().split("\n");

      expect(lines.length).toBe(5);

      for (const line of lines) {
        expect(() => JSON.parse(line)).not.toThrow();
        const entry = JSON.parse(line) as AuditEntry;
        expect(entry.timestamp).toBeDefined();
        expect(entry.correlation_id).toBeDefined();
        expect(entry.project_id).toBeDefined();
        expect(entry.operation).toBeDefined();
        expect(entry.tool_name).toBeDefined();
        expect(entry.before).toBeDefined();
        expect(entry.after).toBeDefined();
      }
    });

    it("should preserve entry order in JSONL file", async () => {
      const logger = createAuditLogger(TEST_LOG_FILE);
      const correlationIds = [];

      for (let i = 0; i < 10; i++) {
        const corrId = `corr-${i}-${Date.now()}`;
        correlationIds.push(corrId);
        await logger.log({
          correlation_id: corrId,
          project_id: `proj-${i}`,
          operation: `OP${i}`,
          tool_name: `tool${i}`,
          before: { index: i },
          after: { index: i + 1 },
        });
      }

      const file = Bun.file(TEST_LOG_FILE);
      const content = await file.text();
      const lines = content.trim().split("\n");

      for (let i = 0; i < lines.length; i++) {
        const entry = JSON.parse(lines[i]) as AuditEntry;
        expect(entry.correlation_id).toBe(correlationIds[i]);
      }
    });
  });

  describe("createAuditLogger factory", () => {
    it("should create an AuditLogger instance", () => {
      const logger = createAuditLogger(TEST_LOG_FILE);
      expect(logger).toBeDefined();
      expect(typeof logger.log).toBe("function");
      expect(typeof logger.generateCorrelationId).toBe("function");
    });
  });
});
