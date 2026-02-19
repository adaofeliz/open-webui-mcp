import { describe, it, expect, mock, beforeEach } from "bun:test";
import { OpenWebUIClient } from "./client.js";
import { FoldersClient } from "./folders.js";
import { ChatsClient } from "./chats.js";
import { KnowledgeClient } from "./knowledge.js";
import { FilesClient } from "./files.js";
import { NotesClient } from "./notes.js";
import { PromptsClient } from "./prompts.js";
import {
  AuthError,
  NotFoundError,
  ValidationError,
  OpenWebUIError,
} from "./types.js";
import type { Config } from "../config/config.js";

const mockConfig: Config = {
  openwebuiBaseUrl: "https://example.com",
  openwebuiApiKey: "test-api-key",
  openrouterApiKey: "test-openrouter-key",
  openrouterModel: "test-model",
  openrouterScoreThreshold: 0.8,
  dataDir: "./data",
};

describe("OpenWebUIClient", () => {
  let client: OpenWebUIClient;
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    client = new OpenWebUIClient(mockConfig);
    originalFetch = global.fetch;
  });

  it("should add Authorization header to requests", async () => {
    const mockFetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify({ success: true }), { status: 200 })
      )
    );
    global.fetch = mockFetch;

    await client.get("/api/v1/test");

    expect(mockFetch).toHaveBeenCalledWith(
      "https://example.com/api/v1/test",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer test-api-key",
        }),
      })
    );

    global.fetch = originalFetch;
  });

  it("should handle 401 errors with AuthError", async () => {
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: "Unauthorized" }), {
          status: 401,
        })
      )
    );

    await expect(client.get("/api/v1/test")).rejects.toThrow(AuthError);
    global.fetch = originalFetch;
  });

  it("should handle 404 errors with NotFoundError", async () => {
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: "Not found" }), { status: 404 })
      )
    );

    await expect(client.get("/api/v1/test")).rejects.toThrow(NotFoundError);
    global.fetch = originalFetch;
  });

  it("should handle 400 errors with ValidationError", async () => {
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: "Invalid request" }), {
          status: 400,
        })
      )
    );

    await expect(client.get("/api/v1/test")).rejects.toThrow(ValidationError);
    global.fetch = originalFetch;
  });

  it("should handle other errors with OpenWebUIError", async () => {
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify({ detail: "Server error" }), {
          status: 500,
        })
      )
    );

    await expect(client.get("/api/v1/test")).rejects.toThrow(OpenWebUIError);
    global.fetch = originalFetch;
  });

  it("should handle 204 No Content responses", async () => {
    global.fetch = mock(() =>
      Promise.resolve(new Response(null, { status: 204 }))
    );

    const result = await client.get("/api/v1/test");
    expect(result).toBeUndefined();
    global.fetch = originalFetch;
  });
});

describe("FoldersClient", () => {
  let client: OpenWebUIClient;
  let foldersClient: FoldersClient;
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    client = new OpenWebUIClient(mockConfig);
    foldersClient = new FoldersClient(client);
    originalFetch = global.fetch;
  });

  it("should list folders", async () => {
    const mockFolders = [
      { id: "1", name: "Folder 1" },
      { id: "2", name: "Folder 2" },
    ];
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify(mockFolders), { status: 200 })
      )
    );

    const result = await foldersClient.list();
    expect(result).toEqual(mockFolders);
    global.fetch = originalFetch;
  });

  it("should get folder by id", async () => {
    const mockFolder = { id: "1", name: "Test Folder" };
    global.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify(mockFolder), { status: 200 }))
    );

    const result = await foldersClient.getById("1");
    expect(result).toEqual(mockFolder);
    global.fetch = originalFetch;
  });

  it("should create folder", async () => {
    const newFolder = { name: "New Folder" };
    const createdFolder = { id: "3", ...newFolder };
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify(createdFolder), { status: 200 })
      )
    );

    const result = await foldersClient.create(newFolder);
    expect(result).toEqual(createdFolder);
    global.fetch = originalFetch;
  });

  it("should update folder", async () => {
    const updateData = { name: "Updated Folder" };
    const updatedFolder = { id: "1", ...updateData };
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify(updatedFolder), { status: 200 })
      )
    );

    const result = await foldersClient.update("1", updateData);
    expect(result).toEqual(updatedFolder);
    global.fetch = originalFetch;
  });
});

describe("ChatsClient", () => {
  let client: OpenWebUIClient;
  let chatsClient: ChatsClient;
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    client = new OpenWebUIClient(mockConfig);
    chatsClient = new ChatsClient(client);
    originalFetch = global.fetch;
  });

  it("should get chat by id", async () => {
    const mockChat = {
      id: "1",
      title: "Test Chat",
      user_id: "user1",
      created_at: Date.now(),
      updated_at: Date.now(),
    };
    global.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify(mockChat), { status: 200 }))
    );

    const result = await chatsClient.getById("1");
    expect(result).toEqual(mockChat);
    global.fetch = originalFetch;
  });

  it("should update chat folder", async () => {
    const mockChat = {
      id: "1",
      title: "Test Chat",
      folder_id: "folder1",
      user_id: "user1",
      created_at: Date.now(),
      updated_at: Date.now(),
    };
    global.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify(mockChat), { status: 200 }))
    );

    const result = await chatsClient.updateFolder("1", {
      folder_id: "folder1",
    });
    expect(result).toEqual(mockChat);
    global.fetch = originalFetch;
  });
});

describe("KnowledgeClient", () => {
  let client: OpenWebUIClient;
  let knowledgeClient: KnowledgeClient;
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    client = new OpenWebUIClient(mockConfig);
    knowledgeClient = new KnowledgeClient(client);
    originalFetch = global.fetch;
  });

  it("should list knowledge bases", async () => {
    const mockKnowledge = [
      { id: "1", name: "KB 1" },
      { id: "2", name: "KB 2" },
    ];
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify(mockKnowledge), { status: 200 })
      )
    );

    const result = await knowledgeClient.list();
    expect(result).toEqual(mockKnowledge);
    global.fetch = originalFetch;
  });

  it("should create knowledge base", async () => {
    const newKB = { name: "New KB", description: "Test" };
    const createdKB = { id: "3", ...newKB };
    global.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify(createdKB), { status: 200 }))
    );

    const result = await knowledgeClient.create(newKB);
    expect(result).toEqual(createdKB);
    global.fetch = originalFetch;
  });

  it("should add file to knowledge base", async () => {
    const updatedKB = { id: "1", name: "KB 1", data: { file_ids: ["file1"] } };
    global.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify(updatedKB), { status: 200 }))
    );

    const result = await knowledgeClient.addFile("1", { file_id: "file1" });
    expect(result).toEqual(updatedKB);
    global.fetch = originalFetch;
  });
});

describe("FilesClient", () => {
  let client: OpenWebUIClient;
  let filesClient: FilesClient;
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    client = new OpenWebUIClient(mockConfig);
    filesClient = new FilesClient(client);
    originalFetch = global.fetch;
  });

  it("should upload file", async () => {
    const mockUploadResponse = {
      id: "file1",
      filename: "test.txt",
      created_at: Date.now(),
    };
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify(mockUploadResponse), { status: 200 })
      )
    );

    const file = new Blob(["test content"], { type: "text/plain" });
    const result = await filesClient.upload(file, "test.txt");
    expect(result).toEqual(mockUploadResponse);
    global.fetch = originalFetch;
  });

  it("should get file process status", async () => {
    const mockStatus = {
      id: "file1",
      status: "completed" as const,
      progress: 100,
    };
    global.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify(mockStatus), { status: 200 }))
    );

    const result = await filesClient.getProcessStatus("file1");
    expect(result).toEqual(mockStatus);
    global.fetch = originalFetch;
  });
});

describe("NotesClient", () => {
  let client: OpenWebUIClient;
  let notesClient: NotesClient;
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    client = new OpenWebUIClient(mockConfig);
    notesClient = new NotesClient(client);
    originalFetch = global.fetch;
  });

  it("should list notes", async () => {
    const mockNotes = [
      { id: "1", title: "Note 1", content: "Content 1" },
      { id: "2", title: "Note 2", content: "Content 2" },
    ];
    global.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify(mockNotes), { status: 200 }))
    );

    const result = await notesClient.list();
    expect(result).toEqual(mockNotes);
    global.fetch = originalFetch;
  });

  it("should search notes", async () => {
    const mockNotes = [{ id: "1", title: "Search Result", content: "Found" }];
    global.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify(mockNotes), { status: 200 }))
    );

    const result = await notesClient.search({ q: "test", limit: 10 });
    expect(result).toEqual(mockNotes);
    global.fetch = originalFetch;
  });

  it("should get note by id", async () => {
    const mockNote = { id: "1", title: "Test Note", content: "Content" };
    global.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify(mockNote), { status: 200 }))
    );

    const result = await notesClient.getById("1");
    expect(result).toEqual(mockNote);
    global.fetch = originalFetch;
  });

  it("should create note", async () => {
    const newNote = { title: "New Note", content: "New content" };
    const createdNote = { id: "3", ...newNote };
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify(createdNote), { status: 200 })
      )
    );

    const result = await notesClient.create(newNote);
    expect(result).toEqual(createdNote);
    global.fetch = originalFetch;
  });

  it("should update note", async () => {
    const updateData = { title: "Updated Note" };
    const updatedNote = { id: "1", title: "Updated Note", content: "Content" };
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify(updatedNote), { status: 200 })
      )
    );

    const result = await notesClient.update("1", updateData);
    expect(result).toEqual(updatedNote);
    global.fetch = originalFetch;
  });
});

describe("PromptsClient", () => {
  let client: OpenWebUIClient;
  let promptsClient: PromptsClient;
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    client = new OpenWebUIClient(mockConfig);
    promptsClient = new PromptsClient(client);
    originalFetch = global.fetch;
  });

  it("should list prompts", async () => {
    const mockPrompts = [
      { id: "1", command: "test", title: "Test Prompt", content: "Content" },
      { id: "2", command: "demo", title: "Demo Prompt", content: "Content" },
    ];
    global.fetch = mock(() =>
      Promise.resolve(
        new Response(JSON.stringify(mockPrompts), { status: 200 })
      )
    );

    const result = await promptsClient.list();
    expect(result).toEqual(mockPrompts);
    global.fetch = originalFetch;
  });

  it("should get prompt by id", async () => {
    const mockPrompt = {
      id: "1",
      command: "test",
      title: "Test Prompt",
      content: "Content",
    };
    global.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify(mockPrompt), { status: 200 }))
    );

    const result = await promptsClient.getById("1");
    expect(result).toEqual(mockPrompt);
    global.fetch = originalFetch;
  });
});
