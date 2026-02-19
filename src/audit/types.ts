/**
 * Audit logging types
 * Defines the structure of audit log entries for append-only JSONL logging
 */

/**
 * Audit entry for a single operation
 * Each entry is written as one JSON line (JSONL format)
 */
export interface AuditEntry {
  /** ISO 8601 timestamp of the operation */
  timestamp: string;

  /** Correlation ID for request tracing (UUID or timestamp-based) */
  correlation_id: string;

  /** Project ID being modified */
  project_id: string;

  /** Operation name (e.g., UPDATE_SYSTEM_PROMPT, ADD_KNOWLEDGE_BASE) */
  operation: string;

  /** MCP tool name that triggered the operation */
  tool_name: string;

  /** State before the operation (summary with redacted secrets) */
  before: Record<string, unknown>;

  /** State after the operation (summary with redacted secrets) */
  after: Record<string, unknown>;

  /** Optional evaluation score (0-1) if this was evaluated */
  evaluation_score?: number;

  /** Optional metadata (e.g., error details, user context) */
  metadata?: Record<string, unknown>;
}

/**
 * Options for creating an audit entry
 */
export interface AuditEntryOptions {
  /** Correlation ID for request tracing */
  correlation_id: string;

  /** Project ID being modified */
  project_id: string;

  /** Operation name */
  operation: string;

  /** MCP tool name */
  tool_name: string;

  /** State before the operation */
  before: Record<string, unknown>;

  /** State after the operation */
  after: Record<string, unknown>;

  /** Optional evaluation score */
  evaluation_score?: number;

  /** Optional metadata */
  metadata?: Record<string, unknown>;
}

/**
 * Audit logger interface
 */
export interface IAuditLogger {
  /**
   * Log an audit entry
   * @param entry Audit entry to log
   * @returns Promise that resolves when entry is written
   */
  log(entry: AuditEntryOptions): Promise<void>;

  /**
   * Generate a correlation ID for request tracing
   * @returns Unique correlation ID
   */
  generateCorrelationId(): string;
}
