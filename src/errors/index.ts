export {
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

export { toMcpError, createMcpError, type McpErrorResponse } from "./mcp-mapping";
