/**
 * Shared types and error classes for OpenWebUI API client
 */

// ============================================================================
// Error Classes
// ============================================================================

/**
 * Base error class for all OpenWebUI API errors
 */
export class OpenWebUIError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public response?: unknown
  ) {
    super(message);
    this.name = "OpenWebUIError";
  }
}

/**
 * Authentication error (HTTP 401)
 */
export class AuthError extends OpenWebUIError {
  constructor(message: string = "Authentication failed", response?: unknown) {
    super(message, 401, response);
    this.name = "AuthError";
  }
}

/**
 * Resource not found error (HTTP 404)
 */
export class NotFoundError extends OpenWebUIError {
  constructor(message: string = "Resource not found", response?: unknown) {
    super(message, 404, response);
    this.name = "NotFoundError";
  }
}

/**
 * Validation error (HTTP 400, 422)
 */
export class ValidationError extends OpenWebUIError {
  constructor(message: string = "Validation failed", response?: unknown) {
    super(message, 400, response);
    this.name = "ValidationError";
  }
}

// ============================================================================
// Folder Types
// ============================================================================

export interface FolderData {
  system_prompt?: string;
  files?: string[];
  [key: string]: unknown;
}

export interface Folder {
  id: string;
  name: string;
  parent_id?: string | null;
  is_expanded?: boolean;
  items?: number;
  data?: FolderData;
  created_at?: number;
  updated_at?: number;
  user_id?: string;
}

export interface CreateFolderRequest {
  name: string;
  parent_id?: string | null;
  data?: FolderData;
}

export interface UpdateFolderRequest {
  name?: string;
  parent_id?: string | null;
  is_expanded?: boolean;
  data?: FolderData;
}

// ============================================================================
// Chat Types
// ============================================================================

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
  timestamp?: number;
}

export interface Chat {
  id: string;
  title: string;
  folder_id?: string | null;
  user_id: string;
  created_at: number;
  updated_at: number;
  chat?: {
    messages?: ChatMessage[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface UpdateChatFolderRequest {
  folder_id: string | null;
}

// ============================================================================
// Knowledge Types
// ============================================================================

export interface Knowledge {
  id: string;
  name: string;
  description?: string;
  data?: {
    file_ids?: string[];
    [key: string]: unknown;
  };
  user_id?: string;
  created_at?: number;
  updated_at?: number;
}

export interface CreateKnowledgeRequest {
  name: string;
  description?: string;
  data?: {
    file_ids?: string[];
    [key: string]: unknown;
  };
}

export interface AddFileToKnowledgeRequest {
  file_id: string;
}

// ============================================================================
// File Types
// ============================================================================

export interface FileUploadResponse {
  id: string;
  filename: string;
  path?: string;
  meta?: {
    size?: number;
    content_type?: string;
    [key: string]: unknown;
  };
  created_at?: number;
}

export interface FileProcessStatus {
  id: string;
  status: "pending" | "processing" | "completed" | "failed";
  progress?: number;
  error?: string;
  created_at?: number;
  updated_at?: number;
}

// ============================================================================
// Note Types
// ============================================================================

export interface Note {
  id: string;
  title: string;
  content: string;
  data?: {
    tags?: string[];
    [key: string]: unknown;
  };
  user_id?: string;
  created_at?: number;
  updated_at?: number;
}

export interface CreateNoteRequest {
  title: string;
  content: string;
  data?: {
    tags?: string[];
    [key: string]: unknown;
  };
}

export interface UpdateNoteRequest {
  title?: string;
  content?: string;
  data?: {
    tags?: string[];
    [key: string]: unknown;
  };
}

export interface SearchNotesQuery {
  q: string;
  limit?: number;
}

// ============================================================================
// Prompt Types
// ============================================================================

export interface Prompt {
  id: string;
  command: string;
  title: string;
  content: string;
  user_id?: string;
  created_at?: number;
  updated_at?: number;
}
