import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { loadConfig, ensureDataDir } from "./config";
import {
  redactString,
  redactObject,
  redactJson,
  redactHeaders,
} from "./secrets";
import {
  loadProjectsConfig,
  saveProjectsConfig,
  findProject,
  findProjectsByName,
} from "./projects-config";
import { mkdir, rm } from "fs/promises";

describe("Config Loader", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("should load config with all required env vars", () => {
    process.env.OPENWEBUI_BASE_URL = "http://localhost:8000";
    process.env.OPENWEBUI_API_KEY = "test-key-123";
    process.env.OPENROUTER_API_KEY = "or-test-key-456";

    const config = loadConfig();

    expect(config.openwebuiBaseUrl).toBe("http://localhost:8000");
    expect(config.openwebuiApiKey).toBe("test-key-123");
    expect(config.openrouterApiKey).toBe("or-test-key-456");
  });

  it("should use default values for optional env vars", () => {
    process.env.OPENWEBUI_BASE_URL = "http://localhost:8000";
    process.env.OPENWEBUI_API_KEY = "test-key-123";
    process.env.OPENROUTER_API_KEY = "or-test-key-456";

    const config = loadConfig();

    expect(config.openrouterModel).toBe("openai/gpt-4o-mini");
    expect(config.openrouterScoreThreshold).toBe(0.8);
    expect(config.dataDir).toBe("./data");
  });

  it("should throw error if OPENWEBUI_BASE_URL is missing", () => {
    delete process.env.OPENWEBUI_BASE_URL;
    process.env.OPENWEBUI_API_KEY = "test-key-123";
    process.env.OPENROUTER_API_KEY = "or-test-key-456";

    expect(() => loadConfig()).toThrow(
      "Missing required environment variable: OPENWEBUI_BASE_URL"
    );
  });

  it("should throw error if OPENWEBUI_API_KEY is missing", () => {
    process.env.OPENWEBUI_BASE_URL = "http://localhost:8000";
    delete process.env.OPENWEBUI_API_KEY;
    process.env.OPENROUTER_API_KEY = "or-test-key-456";

    expect(() => loadConfig()).toThrow(
      "Missing required environment variable: OPENWEBUI_API_KEY"
    );
  });

  it("should throw error if OPENROUTER_API_KEY is missing", () => {
    process.env.OPENWEBUI_BASE_URL = "http://localhost:8000";
    process.env.OPENWEBUI_API_KEY = "test-key-123";
    delete process.env.OPENROUTER_API_KEY;

    expect(() => loadConfig()).toThrow(
      "Missing required environment variable: OPENROUTER_API_KEY"
    );
  });

  it("should validate score threshold is between 0 and 1", () => {
    process.env.OPENWEBUI_BASE_URL = "http://localhost:8000";
    process.env.OPENWEBUI_API_KEY = "test-key-123";
    process.env.OPENROUTER_API_KEY = "or-test-key-456";
    process.env.OPENROUTER_SCORE_THRESHOLD = "1.5";

    expect(() => loadConfig()).toThrow(
      "Invalid OPENROUTER_SCORE_THRESHOLD: must be a number between 0 and 1"
    );
  });

  it("should parse custom score threshold", () => {
    process.env.OPENWEBUI_BASE_URL = "http://localhost:8000";
    process.env.OPENWEBUI_API_KEY = "test-key-123";
    process.env.OPENROUTER_API_KEY = "or-test-key-456";
    process.env.OPENROUTER_SCORE_THRESHOLD = "0.5";

    const config = loadConfig();

    expect(config.openrouterScoreThreshold).toBe(0.5);
  });
});

describe("Secret Redaction", () => {
  describe("redactString", () => {
    it("should redact OpenAI-style keys", () => {
      const input = "My key is sk-1234567890abcdefghij";
      const result = redactString(input);
      expect(result).toBe("My key is [REDACTED]");
    });

    it("should redact OpenRouter-style keys", () => {
      const input = "API key: or-1234567890abcdefghij";
      const result = redactString(input);
      expect(result).toBe("API key: [REDACTED]");
    });

    it("should redact bearer tokens", () => {
      const input = "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9";
      const result = redactString(input);
      expect(result).toContain("[REDACTED]");
    });

    it("should redact authorization headers", () => {
      const input = 'authorization: "secret-token-value"';
      const result = redactString(input);
      expect(result).toContain("[REDACTED]");
    });

    it("should not redact non-secret strings", () => {
      const input = "This is a normal string with no secrets";
      const result = redactString(input);
      expect(result).toBe(input);
    });
  });

  describe("redactObject", () => {
    it("should redact object values with secret keys", () => {
      const obj = {
        username: "john",
        api_key: "sk-1234567890abcdefghij",
        password: "secret123",
      };

      const result = redactObject(obj) as Record<string, unknown>;

      expect(result.username).toBe("john");
      expect(result.api_key).toBe("[REDACTED]");
      expect(result.password).toBe("[REDACTED]");
    });

    it("should redact nested objects", () => {
      const obj = {
        user: {
          name: "john",
          token: "secret-token-value",
        },
      };

      const result = redactObject(obj) as Record<string, unknown>;
      const userObj = result.user as Record<string, unknown>;

      expect(userObj.name).toBe("john");
      expect(userObj.token).toBe("[REDACTED]");
    });

    it("should redact arrays of objects", () => {
      const obj = {
        items: [
          { id: 1, secret: "secret1" },
          { id: 2, secret: "secret2" },
        ],
      };

      const result = redactObject(obj) as Record<string, unknown>;
      const items = result.items as Array<Record<string, unknown>>;

      expect(items[0].id).toBe(1);
      expect(items[0].secret).toBe("[REDACTED]");
      expect(items[1].id).toBe(2);
      expect(items[1].secret).toBe("[REDACTED]");
    });

    it("should handle null and undefined", () => {
      expect(redactObject(null)).toBe(null);
      expect(redactObject(undefined)).toBe(undefined);
    });
  });

  describe("redactJson", () => {
    it("should redact secrets in JSON string", () => {
      const json = JSON.stringify({
        api_key: "sk-1234567890abcdefghij",
        username: "john",
      });

      const result = redactJson(json);
      const parsed = JSON.parse(result);

      expect(parsed.api_key).toBe("[REDACTED]");
      expect(parsed.username).toBe("john");
    });

    it("should handle invalid JSON by redacting as string", () => {
      const input = "not valid json with sk-1234567890abcdefghij";
      const result = redactJson(input);

      expect(result).toContain("[REDACTED]");
      expect(result).not.toContain("sk-");
    });
  });

  describe("redactHeaders", () => {
    it("should redact authorization header", () => {
      const headers = {
        "content-type": "application/json",
        authorization: "Bearer secret-token",
      };

      const result = redactHeaders(headers);

      expect(result["content-type"]).toBe("application/json");
      expect(result.authorization).toBe("[REDACTED]");
    });

    it("should redact x-api-key header", () => {
      const headers = {
        "x-api-key": "sk-1234567890abcdefghij",
        "content-type": "application/json",
      };

      const result = redactHeaders(headers);

      expect(result["x-api-key"]).toBe("[REDACTED]");
      expect(result["content-type"]).toBe("application/json");
    });

    it("should handle array values in headers", () => {
      const headers = {
        "set-cookie": [
          "session=abc123",
          "token=sk-1234567890abcdefghij",
        ],
      };

      const result = redactHeaders(headers);
      const cookies = result["set-cookie"] as string[];

      expect(cookies[0]).toBe("session=abc123");
      expect(cookies[1]).toContain("[REDACTED]");
    });
  });
});

describe("Projects Config", () => {
  const testDir = "./test-projects-config";
  const testFile = `${testDir}/projects.json`;

  beforeEach(async () => {
    try {
      await mkdir(testDir, { recursive: true });
    } catch {
      // Directory might already exist
    }
  });

  afterEach(async () => {
    try {
      await rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  it("should load valid projects config", async () => {
    const config = {
      projects: [
        {
          id: "proj-1",
          name: "Project 1",
          folder_id: "folder-1",
          note_ids: ["note-1"],
          knowledge_base_ids: ["kb-1"],
        },
      ],
      version: "1.0",
    };

    await saveProjectsConfig(testFile, config);
    const loaded = await loadProjectsConfig(testFile);

    expect(loaded.projects).toHaveLength(1);
    expect(loaded.projects[0].id).toBe("proj-1");
    expect(loaded.projects[0].name).toBe("Project 1");
  });

  it("should throw error if file doesn't exist", async () => {
    try {
      await loadProjectsConfig(`${testDir}/nonexistent.json`);
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).toContain("not found");
    }
  });

  it("should validate required fields", async () => {
    const invalidConfig = {
      projects: [
        {
          id: "proj-1",
          // Missing required 'name' field
          folder_id: "folder-1",
          note_ids: [],
          knowledge_base_ids: [],
        },
      ],
      version: "1.0",
    };

    try {
      await saveProjectsConfig(testFile, invalidConfig as never);
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).toContain("Invalid");
    }
  });

  it("should find project by ID", async () => {
    const config = {
      projects: [
        {
          id: "proj-1",
          name: "Project 1",
          folder_id: "folder-1",
          note_ids: [],
          knowledge_base_ids: [],
        },
        {
          id: "proj-2",
          name: "Project 2",
          folder_id: "folder-2",
          note_ids: [],
          knowledge_base_ids: [],
        },
      ],
      version: "1.0",
    };

    const found = findProject(config, "proj-1");

    expect(found).toBeDefined();
    expect(found?.name).toBe("Project 1");
  });

  it("should find projects by name (case-insensitive)", async () => {
    const config = {
      projects: [
        {
          id: "proj-1",
          name: "My Project",
          folder_id: "folder-1",
          note_ids: [],
          knowledge_base_ids: [],
        },
        {
          id: "proj-2",
          name: "Another Project",
          folder_id: "folder-2",
          note_ids: [],
          knowledge_base_ids: [],
        },
      ],
      version: "1.0",
    };

    const found = findProjectsByName(config, "project");

    expect(found).toHaveLength(2);
  });

  it("should perform atomic writes", async () => {
    const config1 = {
      projects: [
        {
          id: "proj-1",
          name: "Project 1",
          folder_id: "folder-1",
          note_ids: [],
          knowledge_base_ids: [],
        },
      ],
      version: "1.0",
    };

    await saveProjectsConfig(testFile, config1);

    const config2 = {
      projects: [
        {
          id: "proj-2",
          name: "Project 2",
          folder_id: "folder-2",
          note_ids: [],
          knowledge_base_ids: [],
        },
      ],
      version: "1.0",
    };

    await saveProjectsConfig(testFile, config2);
    const loaded = await loadProjectsConfig(testFile);

    expect(loaded.projects).toHaveLength(1);
    expect(loaded.projects[0].id).toBe("proj-2");
  });
});
