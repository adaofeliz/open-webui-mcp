import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import {
  createTempDir,
  mockFetch,
  withTempDir,
  waitFor,
  createDeferred,
} from "./utils.js";
import {
  describeIntegration,
  shouldRunIntegrationTests,
  getOpenWebUIBaseUrl,
  getOpenWebUIApiKey,
  createOpenWebUIHeaders,
} from "./integration.js";
import * as fixtures from "./fixtures.js";

describe("Test Utilities", () => {
  describe("createTempDir", () => {
    it("should create a temporary directory", () => {
      const { path, cleanup } = createTempDir();
      expect(path).toBeDefined();
      expect(path.length).toBeGreaterThan(0);
      cleanup();
    });

    it("should create a unique directory each time", () => {
      const { path: path1, cleanup: cleanup1 } = createTempDir();
      const { path: path2, cleanup: cleanup2 } = createTempDir();

      expect(path1).not.toBe(path2);

      cleanup1();
      cleanup2();
    });

    it("should cleanup directory without errors", () => {
      const { path, cleanup } = createTempDir();
      expect(() => cleanup()).not.toThrow();
    });
  });

  describe("mockFetch", () => {
    it("should create a mock fetch function", () => {
      const { fetch } = mockFetch();
      expect(fetch).toBeDefined();
      expect(typeof fetch).toBe("function");
    });

    it("should set and retrieve JSON responses", async () => {
      const { fetch, setJsonResponse } = mockFetch();
      const testData = { message: "test" };

      setJsonResponse("http://test.com/api", testData);
      const response = await fetch("http://test.com/api");
      const data = await response.json();

      expect(data).toEqual(testData);
    });

    it("should return 404 for unmocked URLs", async () => {
      const { fetch } = mockFetch();
      const response = await fetch("http://unmocked.com/api");

      expect(response.status).toBe(404);
    });

    it("should track fetch calls", async () => {
      const { fetch, getCalls } = mockFetch();

      await fetch("http://test.com/api1");
      await fetch("http://test.com/api2");

      const calls = getCalls();
      expect(calls).toHaveLength(2);
      expect(calls[0].url).toBe("http://test.com/api1");
      expect(calls[1].url).toBe("http://test.com/api2");
    });

    it("should reset mock state", async () => {
      const { fetch, getCalls, reset } = mockFetch();

      await fetch("http://test.com/api");
      expect(getCalls()).toHaveLength(1);

      reset();
      expect(getCalls()).toHaveLength(0);
    });
  });

  describe("withTempDir", () => {
    it("should provide temp dir and cleanup", async () => {
      let tempDirPath = "";

      const fn = withTempDir((path) => {
        tempDirPath = path;
        expect(path).toBeDefined();
        expect(path.length).toBeGreaterThan(0);
      });

      await fn();
      expect(tempDirPath).toBeDefined();
    });
  });

  describe("waitFor", () => {
    it("should wait for condition to be true", async () => {
      let value = false;
      setTimeout(() => {
        value = true;
      }, 100);

      await waitFor(() => value, 1000);
      expect(value).toBe(true);
    });

    it("should timeout if condition never becomes true", async () => {
      try {
        await waitFor(() => false, 100);
        expect.unreachable();
      } catch (e) {
        expect((e as Error).message).toContain("Timeout");
      }
    });
  });

  describe("createDeferred", () => {
    it("should create a deferred promise", () => {
      const { promise, resolve, reject } = createDeferred<string>();

      expect(promise).toBeDefined();
      expect(typeof resolve).toBe("function");
      expect(typeof reject).toBe("function");
    });

    it("should resolve deferred promise", async () => {
      const { promise, resolve } = createDeferred<string>();

      resolve("test value");
      const result = await promise;

      expect(result).toBe("test value");
    });

    it("should reject deferred promise", async () => {
      const { promise, reject } = createDeferred<string>();

      reject(new Error("test error"));

      try {
        await promise;
        expect.unreachable();
      } catch (e) {
        expect((e as Error).message).toBe("test error");
      }
    });
  });
});

describe("Integration Test Gating", () => {
  it("should check if integration tests should run", () => {
    const shouldRun = shouldRunIntegrationTests();
    expect(typeof shouldRun).toBe("boolean");
  });

  it("should throw when getting OpenWebUI URL without env var", () => {
    const originalUrl = Bun.env.OPENWEBUI_BASE_URL;
    delete Bun.env.OPENWEBUI_BASE_URL;

    try {
      expect(() => getOpenWebUIBaseUrl()).toThrow();
    } finally {
      if (originalUrl) {
        Bun.env.OPENWEBUI_BASE_URL = originalUrl;
      }
    }
  });

  it("should throw when getting OpenWebUI API key without env var", () => {
    const originalKey = Bun.env.OPENWEBUI_API_KEY;
    delete Bun.env.OPENWEBUI_API_KEY;

    try {
      expect(() => getOpenWebUIApiKey()).toThrow();
    } finally {
      if (originalKey) {
        Bun.env.OPENWEBUI_API_KEY = originalKey;
      }
    }
  });

  it("should create OpenWebUI headers with API key", () => {
    const headers = createOpenWebUIHeaders("test-key");

    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["Authorization"]).toBe("Bearer test-key");
  });


});

describe("Test Fixtures", () => {
  it("should have MCP initialize request fixture", () => {
    expect(fixtures.mcpInitializeRequest).toBeDefined();
    expect(fixtures.mcpInitializeRequest.method).toBe("initialize");
  });

  it("should have MCP initialize response fixture", () => {
    expect(fixtures.mcpInitializeResponse).toBeDefined();
    expect(fixtures.mcpInitializeResponse.result).toBeDefined();
  });

  it("should have MCP tool call request fixture", () => {
    expect(fixtures.mcpToolCallRequest).toBeDefined();
    expect(fixtures.mcpToolCallRequest.method).toBe("tools/call");
  });

  it("should have OpenWebUI folder response fixture", () => {
    expect(fixtures.openWebUIFolderResponse).toBeDefined();
    expect(fixtures.openWebUIFolderResponse.id).toBe("folder-1");
  });

  it("should have OpenWebUI chat response fixture", () => {
    expect(fixtures.openWebUIChatResponse).toBeDefined();
    expect(fixtures.openWebUIChatResponse.chat).toBeInstanceOf(Array);
  });

  it("should have OpenWebUI knowledge response fixture", () => {
    expect(fixtures.openWebUIKnowledgeResponse).toBeDefined();
    expect(fixtures.openWebUIKnowledgeResponse.files).toBeInstanceOf(Array);
  });

  it("should have OpenWebUI file response fixture", () => {
    expect(fixtures.openWebUIFileResponse).toBeDefined();
    expect(fixtures.openWebUIFileResponse.type).toBe("text/plain");
  });

  it("should have OpenWebUI note response fixture", () => {
    expect(fixtures.openWebUINoteResponse).toBeDefined();
    expect(fixtures.openWebUINoteResponse.tags).toBeInstanceOf(Array);
  });

  it("should have OpenRouter models response fixture", () => {
    expect(fixtures.openRouterModelsResponse).toBeDefined();
    expect(fixtures.openRouterModelsResponse.data).toBeInstanceOf(Array);
  });

  it("should have error response fixtures", () => {
    expect(fixtures.openWebUIErrorResponse).toBeDefined();
    expect(fixtures.openRouterErrorResponse).toBeDefined();
  });

  it("should have batch response fixtures", () => {
    expect(fixtures.openWebUIFoldersListResponse).toBeDefined();
    expect(fixtures.openWebUIChatsListResponse).toBeDefined();
    expect(fixtures.openWebUIKnowledgeListResponse).toBeDefined();
    expect(fixtures.openWebUINotesListResponse).toBeDefined();
  });
});
