/**
 * Test fixtures and sample data for MCP requests/responses and OpenWebUI API responses
 */

// MCP Protocol Fixtures

export const mcpInitializeRequest = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2024-11-05",
    capabilities: {
      roots: {
        listChanged: true,
      },
    },
    clientInfo: {
      name: "test-client",
      version: "1.0.0",
    },
  },
};

export const mcpInitializeResponse = {
  jsonrpc: "2.0",
  id: 1,
  result: {
    protocolVersion: "2024-11-05",
    capabilities: {
      tools: {},
      resources: {},
    },
    serverInfo: {
      name: "open-webui-mcp",
      version: "0.1.0",
    },
  },
};

export const mcpToolCallRequest = {
  jsonrpc: "2.0",
  id: 2,
  method: "tools/call",
  params: {
    name: "list_chats",
    arguments: {},
  },
};

export const mcpToolCallResponse = {
  jsonrpc: "2.0",
  id: 2,
  result: {
    content: [
      {
        type: "text",
        text: "Chat list retrieved successfully",
      },
    ],
  },
};

// OpenWebUI API Fixtures

export const openWebUIFolderResponse = {
  id: "folder-1",
  name: "My Folder",
  parent_id: null,
  user_id: "user-1",
  created_at: 1708000000,
  updated_at: 1708000000,
};

export const openWebUIChatResponse = {
  id: "chat-1",
  user_id: "user-1",
  title: "Test Chat",
  chat: [
    {
      id: "msg-1",
      role: "user",
      content: "Hello",
      timestamp: 1708000000,
    },
    {
      id: "msg-2",
      role: "assistant",
      content: "Hi there!",
      timestamp: 1708000001,
    },
  ],
  created_at: 1708000000,
  updated_at: 1708000001,
};

export const openWebUIKnowledgeResponse = {
  id: "knowledge-1",
  name: "Test Knowledge",
  description: "A test knowledge base",
  user_id: "user-1",
  created_at: 1708000000,
  updated_at: 1708000000,
  files: [
    {
      id: "file-1",
      name: "test.pdf",
      size: 1024,
      type: "application/pdf",
    },
  ],
};

export const openWebUIFileResponse = {
  id: "file-1",
  name: "test.txt",
  size: 512,
  type: "text/plain",
  user_id: "user-1",
  created_at: 1708000000,
  updated_at: 1708000000,
};

export const openWebUINoteResponse = {
  id: "note-1",
  title: "Test Note",
  content: "This is a test note",
  user_id: "user-1",
  created_at: 1708000000,
  updated_at: 1708000000,
  tags: ["test"],
};

export const openWebUIUserResponse = {
  id: "user-1",
  name: "Test User",
  email: "test@example.com",
  role: "user",
  created_at: 1708000000,
  updated_at: 1708000000,
};

// OpenRouter API Fixtures

export const openRouterModelsResponse = {
  data: [
    {
      id: "openai/gpt-4",
      name: "GPT-4",
      description: "OpenAI's GPT-4 model",
      pricing: {
        prompt: "0.03",
        completion: "0.06",
      },
      context_length: 8192,
      architecture: {
        modality: "text->text",
        tokenizer: "cl100k_base",
        instruct_type: "chat",
      },
    },
    {
      id: "anthropic/claude-3-opus",
      name: "Claude 3 Opus",
      description: "Anthropic's Claude 3 Opus model",
      pricing: {
        prompt: "0.015",
        completion: "0.075",
      },
      context_length: 200000,
      architecture: {
        modality: "text->text",
        tokenizer: "claude",
        instruct_type: "chat",
      },
    },
  ],
};

export const openRouterCompletionResponse = {
  id: "chatcmpl-123",
  object: "text_completion",
  created: 1708000000,
  model: "openai/gpt-4",
  choices: [
    {
      text: "This is a test completion.",
      index: 0,
      finish_reason: "stop",
    },
  ],
  usage: {
    prompt_tokens: 10,
    completion_tokens: 5,
    total_tokens: 15,
  },
};

// Error Response Fixtures

export const openWebUIErrorResponse = {
  detail: "Unauthorized",
};

export const openRouterErrorResponse = {
  error: {
    message: "Invalid API key",
    type: "invalid_request_error",
    code: "invalid_api_key",
  },
};

// Batch Response Fixtures

export const openWebUIFoldersListResponse = {
  folders: [
    openWebUIFolderResponse,
    {
      id: "folder-2",
      name: "Another Folder",
      parent_id: "folder-1",
      user_id: "user-1",
      created_at: 1708000100,
      updated_at: 1708000100,
    },
  ],
};

export const openWebUIChatsListResponse = {
  chats: [
    openWebUIChatResponse,
    {
      id: "chat-2",
      user_id: "user-1",
      title: "Another Chat",
      chat: [],
      created_at: 1708000200,
      updated_at: 1708000200,
    },
  ],
};

export const openWebUIKnowledgeListResponse = {
  knowledge: [
    openWebUIKnowledgeResponse,
    {
      id: "knowledge-2",
      name: "Another Knowledge",
      description: "Another knowledge base",
      user_id: "user-1",
      created_at: 1708000300,
      updated_at: 1708000300,
      files: [],
    },
  ],
};

export const openWebUINotesListResponse = {
  notes: [
    openWebUINoteResponse,
    {
      id: "note-2",
      title: "Another Note",
      content: "Another test note",
      user_id: "user-1",
      created_at: 1708000400,
      updated_at: 1708000400,
      tags: ["test", "another"],
    },
  ],
};
