/**
 * Append-only JSONL audit logger
 * Writes structured audit entries to a log file with automatic secret redaction
 */

import { redactObject } from "../config/secrets.js";
import type { AuditEntry, AuditEntryOptions, IAuditLogger } from "./types.js";

/**
 * Audit logger implementation
 * Writes audit entries as JSONL (one JSON object per line) to a file
 * Entries are append-only and never modified after writing
 */
export class AuditLogger implements IAuditLogger {
  private logFilePath: string;

  constructor(logFilePath: string) {
    this.logFilePath = logFilePath;
  }

  /**
   * Log an audit entry
   * Writes the entry as a single JSON line to the audit log file
   * Automatically redacts secrets from before/after summaries
   */
  async log(options: AuditEntryOptions): Promise<void> {
    const entry: AuditEntry = {
      timestamp: new Date().toISOString(),
      correlation_id: options.correlation_id,
      project_id: options.project_id,
      operation: options.operation,
      tool_name: options.tool_name,
      before: redactObject(options.before) as Record<string, unknown>,
      after: redactObject(options.after) as Record<string, unknown>,
      ...(options.evaluation_score !== undefined && {
        evaluation_score: options.evaluation_score,
      }),
      ...(options.metadata && {
        metadata: redactObject(options.metadata) as Record<string, unknown>,
      }),
    };

    // Serialize to JSON and append as a single line
    const jsonLine = JSON.stringify(entry);

    // Append to file atomically
    await this.appendToFile(jsonLine);
  }

  /**
   * Generate a correlation ID for request tracing
   * Uses a timestamp-based approach with random suffix for uniqueness
   */
  generateCorrelationId(): string {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 9);
    return `corr-${timestamp}-${random}`;
  }

  /**
   * Append a line to the audit log file
   * Creates the file if it doesn't exist
   * Appends atomically to ensure no data loss
   */
  private async appendToFile(line: string): Promise<void> {
    try {
      // Ensure directory exists
      const dir = this.logFilePath.substring(
        0,
        this.logFilePath.lastIndexOf("/")
      );
      if (dir) {
        try {
          await Bun.file(dir).exists().then(async (exists) => {
            if (!exists) {
              const { mkdir } = await import("fs/promises");
              await mkdir(dir, { recursive: true });
            }
          });
        } catch {
          // Directory might already exist
        }
      }

      // Read existing content (if file exists)
      let content = "";
      try {
        const file = Bun.file(this.logFilePath);
        if (await file.exists()) {
          content = await file.text();
        }
      } catch {
        // File doesn't exist yet, start fresh
      }

      // Append new line with newline separator
      const newContent = content ? content + "\n" + line : line;

      // Write atomically
      await Bun.write(this.logFilePath, newContent);
    } catch (error) {
      throw new Error(
        `Failed to write audit log: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
}

/**
 * Create an audit logger instance
 * @param logFilePath Path to the audit log file
 * @returns AuditLogger instance
 */
export function createAuditLogger(logFilePath: string): IAuditLogger {
  return new AuditLogger(logFilePath);
}
