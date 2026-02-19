/**
 * File upload workflow for OpenWebUI
 * Handles file upload → poll processing → add to knowledge base
 */

import type { FilesClient } from "../openwebui/files.js";
import type { KnowledgeClient } from "../openwebui/knowledge.js";
import type { IAuditLogger } from "../audit/types.js";
import type {
  FileUploadResponse,
  FileProcessStatus,
  Knowledge,
} from "../openwebui/types.js";

// ============================================================================
// Types
// ============================================================================

/**
 * Options for uploading a file and adding it to a knowledge base
 */
export interface UploadAndAddToKnowledgeOptions {
  /** Path to the file to upload (or file buffer) */
  filePath?: string;
  /** File buffer (alternative to filePath) */
  fileBuffer?: Blob;
  /** Knowledge base ID to add the file to */
  knowledgeId: string;
  /** Filename (required if using fileBuffer) */
  filename: string;
  /** MIME type (optional, will be inferred if not provided) */
  mimeType?: string;
  /** Project ID for audit logging */
  projectId: string;
  /** Correlation ID for request tracing (optional, will be generated if not provided) */
  correlationId?: string;
  /** Maximum time to wait for processing in milliseconds (default: 5 minutes) */
  timeout?: number;
  /** Interval between status checks in milliseconds (default: 2 seconds) */
  pollInterval?: number;
}

/**
 * Result of uploading a file and adding it to a knowledge base
 */
export interface UploadAndAddToKnowledgeResult {
  /** ID of the uploaded file */
  fileId: string;
  /** Final processing status */
  status: "completed" | "failed";
  /** Knowledge base ID the file was added to */
  knowledgeId: string;
  /** Updated knowledge base object (if successfully added) */
  knowledge?: Knowledge;
  /** Error message (if failed) */
  error?: string;
}

/**
 * Options for waiting for file processing to complete
 */
export interface WaitForFileProcessingOptions {
  /** Maximum time to wait in milliseconds (default: 5 minutes) */
  timeout?: number;
  /** Interval between status checks in milliseconds (default: 2 seconds) */
  pollInterval?: number;
  /** Initial poll interval (for exponential backoff) */
  initialPollInterval?: number;
  /** Maximum poll interval (for exponential backoff cap) */
  maxPollInterval?: number;
}

/**
 * Error thrown when file processing times out
 */
export class FileProcessingTimeoutError extends Error {
  constructor(
    public fileId: string,
    public timeoutMs: number
  ) {
    super(
      `File processing timed out after ${timeoutMs}ms for file ${fileId}`
    );
    this.name = "FileProcessingTimeoutError";
  }
}

/**
 * Error thrown when file processing fails
 */
export class FileProcessingError extends Error {
  constructor(
    public fileId: string,
    public processingError: string
  ) {
    super(`File processing failed for file ${fileId}: ${processingError}`);
    this.name = "FileProcessingError";
  }
}

// ============================================================================
// Workflow Implementation
// ============================================================================

/**
 * Upload a file to OpenWebUI and add it to a knowledge base
 * Handles the complete workflow: upload → poll processing → add to KB
 *
 * @param filesClient Files client for API operations
 * @param knowledgeClient Knowledge client for API operations
 * @param auditLogger Audit logger for tracking operations
 * @param options Upload and workflow options
 * @returns Result with file ID, status, and knowledge base details
 * @throws {FileProcessingTimeoutError} If processing times out
 * @throws {FileProcessingError} If processing fails
 * @throws {Error} If upload or KB addition fails
 */
export async function uploadAndAddToKnowledge(
  filesClient: FilesClient,
  knowledgeClient: KnowledgeClient,
  auditLogger: IAuditLogger,
  options: UploadAndAddToKnowledgeOptions
): Promise<UploadAndAddToKnowledgeResult> {
  const correlationId =
    options.correlationId || auditLogger.generateCorrelationId();

  // Step 1: Upload file
  let uploadResponse: FileUploadResponse;
  try {
    // Create Blob from file path or use provided buffer
    let fileBlob: Blob;
    if (options.fileBuffer) {
      fileBlob = options.fileBuffer;
    } else if (options.filePath) {
      const fileData = await Bun.file(options.filePath).arrayBuffer();
      fileBlob = new Blob([fileData], {
        type: options.mimeType || "application/octet-stream",
      });
    } else {
      throw new Error("Either filePath or fileBuffer must be provided");
    }

    uploadResponse = await filesClient.upload(fileBlob, options.filename);

    // Log successful upload
    await auditLogger.log({
      correlation_id: correlationId,
      project_id: options.projectId,
      operation: "FILE_UPLOAD",
      tool_name: "uploadAndAddToKnowledge",
      before: { fileId: null, status: null },
      after: {
        fileId: uploadResponse.id,
        filename: uploadResponse.filename,
        status: "uploaded",
      },
    });
  } catch (error) {
    // Log failed upload
    await auditLogger.log({
      correlation_id: correlationId,
      project_id: options.projectId,
      operation: "FILE_UPLOAD_FAILED",
      tool_name: "uploadAndAddToKnowledge",
      before: { fileId: null },
      after: { error: error instanceof Error ? error.message : String(error) },
    });

    throw new Error(
      `File upload failed: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  const fileId = uploadResponse.id;

  // Step 2: Wait for processing to complete
  let processStatus: FileProcessStatus;
  try {
    processStatus = await waitForFileProcessing(filesClient, fileId, {
      timeout: options.timeout,
      pollInterval: options.pollInterval,
    });

    // Log processing completion
    await auditLogger.log({
      correlation_id: correlationId,
      project_id: options.projectId,
      operation: "FILE_PROCESSING_COMPLETED",
      tool_name: "uploadAndAddToKnowledge",
      before: { fileId, status: "pending" },
      after: {
        fileId,
        status: processStatus.status,
        error: processStatus.error,
      },
    });

    // Check if processing failed
    if (processStatus.status === "failed") {
      // Log orphaned file (non-destructive per guardrails)
      await auditLogger.log({
        correlation_id: correlationId,
        project_id: options.projectId,
        operation: "ORPHANED_FILE",
        tool_name: "uploadAndAddToKnowledge",
        before: {},
        after: {
          fileId,
          reason: "processing_failed",
          error: processStatus.error,
        },
        metadata: { knowledgeId: options.knowledgeId },
      });

      throw new FileProcessingError(
        fileId,
        processStatus.error || "Unknown processing error"
      );
    }
  } catch (error) {
    if (error instanceof FileProcessingError) {
      throw error; // Re-throw processing errors
    }

    // Log timeout or other errors as orphaned file
    await auditLogger.log({
      correlation_id: correlationId,
      project_id: options.projectId,
      operation: "ORPHANED_FILE",
      tool_name: "uploadAndAddToKnowledge",
      before: {},
      after: {
        fileId,
        reason: "processing_timeout_or_error",
        error: error instanceof Error ? error.message : String(error),
      },
      metadata: { knowledgeId: options.knowledgeId },
    });

    throw error;
  }

  // Step 3: Add file to knowledge base
  let knowledge: Knowledge;
  try {
    knowledge = await knowledgeClient.addFile(options.knowledgeId, {
      file_id: fileId,
    });

    // Log successful KB addition
    await auditLogger.log({
      correlation_id: correlationId,
      project_id: options.projectId,
      operation: "FILE_ADDED_TO_KNOWLEDGE",
      tool_name: "uploadAndAddToKnowledge",
      before: {
        knowledgeId: options.knowledgeId,
        fileIds: knowledge.data?.file_ids?.filter((id) => id !== fileId) || [],
      },
      after: {
        knowledgeId: options.knowledgeId,
        fileIds: knowledge.data?.file_ids || [],
        newFileId: fileId,
      },
    });
  } catch (error) {
    // Log failed KB addition (file is orphaned)
    await auditLogger.log({
      correlation_id: correlationId,
      project_id: options.projectId,
      operation: "ORPHANED_FILE",
      tool_name: "uploadAndAddToKnowledge",
      before: {},
      after: {
        fileId,
        reason: "kb_addition_failed",
        error: error instanceof Error ? error.message : String(error),
      },
      metadata: { knowledgeId: options.knowledgeId },
    });

    throw new Error(
      `Failed to add file to knowledge base: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return {
    fileId,
    status: "completed",
    knowledgeId: options.knowledgeId,
    knowledge,
  };
}

/**
 * Wait for file processing to complete
 * Polls the file processing status endpoint until status is "completed" or "failed"
 * Uses exponential backoff to reduce API load
 *
 * @param filesClient Files client for API operations
 * @param fileId ID of the file to monitor
 * @param options Polling options (timeout, interval)
 * @returns Final processing status
 * @throws {FileProcessingTimeoutError} If processing times out
 */
export async function waitForFileProcessing(
  filesClient: FilesClient,
  fileId: string,
  options: WaitForFileProcessingOptions = {}
): Promise<FileProcessStatus> {
  const timeout = options.timeout || 5 * 60 * 1000; // Default: 5 minutes
  const initialPollInterval =
    options.initialPollInterval || options.pollInterval || 2000; // Default: 2 seconds
  const maxPollInterval = options.maxPollInterval || 10000; // Default: 10 seconds cap

  const startTime = Date.now();
  let currentPollInterval = initialPollInterval;

  while (true) {
    // Check timeout
    if (Date.now() - startTime > timeout) {
      throw new FileProcessingTimeoutError(fileId, timeout);
    }

    // Get current status
    const status = await filesClient.getProcessStatus(fileId);

    // Check if processing is complete
    if (status.status === "completed" || status.status === "failed") {
      return status;
    }

    // Wait before next check (exponential backoff)
    await new Promise((resolve) => setTimeout(resolve, currentPollInterval));

    // Increase poll interval exponentially (capped at maxPollInterval)
    currentPollInterval = Math.min(currentPollInterval * 1.5, maxPollInterval);
  }
}
