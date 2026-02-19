import { describe, it, expect, beforeEach, mock } from "bun:test";
import { OpenRouterClient } from "./client.js";
import { EvaluationService } from "./evaluator.js";
import type { ProposedChangeSet } from "../models/change-set.js";
import { OpenRouterError, ValidationError } from "../errors/index.js";

describe("OpenRouterClient", () => {
  let client: OpenRouterClient;
  const mockApiKey = "test-api-key";

  beforeEach(() => {
    client = new OpenRouterClient({ apiKey: mockApiKey });
  });

  describe("chatCompletion", () => {
    it("should send request with proper auth headers", async () => {
      const mockResponse = {
        id: "test-id",
        model: "openai/gpt-4o-mini",
        choices: [
          {
            message: {
              role: "assistant",
              content: "test response",
            },
            finish_reason: "stop",
          },
        ],
      };

      global.fetch = mock(() =>
        Promise.resolve({
          ok: true,
          json: async () => mockResponse,
        })
      ) as typeof fetch;

      const result = await client.chatCompletion({
        model: "openai/gpt-4o-mini",
        messages: [{ role: "user", content: "test" }],
      });

      expect(result).toEqual(mockResponse);
      expect(global.fetch).toHaveBeenCalledWith(
        "https://openrouter.ai/api/v1/chat/completions",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: `Bearer ${mockApiKey}`,
            "Content-Type": "application/json",
          }),
        })
      );
    });

    it("should throw OpenRouterError on API error", async () => {
      global.fetch = mock(() =>
        Promise.resolve({
          ok: false,
          status: 401,
          statusText: "Unauthorized",
          text: async () => "Invalid API key",
        })
      ) as typeof fetch;

      await expect(
        client.chatCompletion({
          model: "openai/gpt-4o-mini",
          messages: [{ role: "user", content: "test" }],
        })
      ).rejects.toThrow(OpenRouterError);
    });

    it("should handle network errors", async () => {
      global.fetch = mock(() =>
        Promise.reject(new Error("Network error"))
      ) as typeof fetch;

      await expect(
        client.chatCompletion({
          model: "openai/gpt-4o-mini",
          messages: [{ role: "user", content: "test" }],
        })
      ).rejects.toThrow(OpenRouterError);
    });
  });
});

describe("EvaluationService", () => {
  let service: EvaluationService;
  let mockClient: OpenRouterClient;

  const testChangeSet: ProposedChangeSet = {
    id: "test-cs-1",
    project_id: "test-proj-1",
    created_at: new Date().toISOString(),
    note_operations: [
      {
        type: "create",
        content: "Test note content",
      },
    ],
    knowledge_base_operations: [],
    skill_operations: [],
  };

  beforeEach(() => {
    mockClient = new OpenRouterClient({ apiKey: "test-key" });
    service = new EvaluationService({
      client: mockClient,
      model: "openai/gpt-4o-mini",
      scoreThreshold: 0.8,
    });
  });

  describe("evaluate", () => {
    it("should evaluate change set and return result", async () => {
      const mockLLMResponse = {
        score: 0.9,
        reasons: ["Good structure", "Valid operations"],
        normalized_change_set: testChangeSet,
      };

      global.fetch = mock(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            id: "test-id",
            model: "openai/gpt-4o-mini",
            choices: [
              {
                message: {
                  role: "assistant",
                  content: JSON.stringify(mockLLMResponse),
                },
                finish_reason: "stop",
              },
            ],
          }),
        })
      ) as typeof fetch;

      const result = await service.evaluate({
        change_set: testChangeSet,
      });

      expect(result.change_set_id).toBe(testChangeSet.id);
      expect(result.project_id).toBe(testChangeSet.project_id);
      expect(result.score).toBe(0.9);
      expect(result.reasons).toEqual(["Good structure", "Valid operations"]);
      expect(result.model_used).toBe("openai/gpt-4o-mini");
      expect(result.normalized_change_set).toBeDefined();
    });

    it("should validate score is between 0 and 1", async () => {
      const mockLLMResponse = {
        score: 1.5,
        reasons: ["Test"],
        normalized_change_set: testChangeSet,
      };

      global.fetch = mock(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify(mockLLMResponse),
                },
              },
            ],
          }),
        })
      ) as typeof fetch;

      await expect(
        service.evaluate({ change_set: testChangeSet })
      ).rejects.toThrow(ValidationError);
    });

    it("should handle missing reasons in LLM response", async () => {
      const mockLLMResponse = {
        score: 0.8,
        reasons: [],
      };

      global.fetch = mock(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify(mockLLMResponse),
                },
              },
            ],
          }),
        })
      ) as typeof fetch;

      await expect(
        service.evaluate({ change_set: testChangeSet })
      ).rejects.toThrow(ValidationError);
    });

    it("should normalize change set by removing invalid operations", async () => {
      const invalidChangeSet: ProposedChangeSet = {
        id: "test-cs-2",
        project_id: "test-proj-1",
        created_at: new Date().toISOString(),
        note_operations: [
          { type: "create", content: "Valid note" },
          { type: "update", target_id: undefined, content: "Missing target" },
          { type: "delete", target_id: "note-1" },
        ],
        knowledge_base_operations: [
          { type: "add", knowledge_base_id: "kb-1" },
          { type: "add", knowledge_base_id: "" },
        ],
        skill_operations: [],
      };

      const mockLLMResponse = {
        score: 0.7,
        reasons: ["Some operations are invalid"],
        normalized_change_set: invalidChangeSet,
      };

      global.fetch = mock(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify(mockLLMResponse),
                },
              },
            ],
          }),
        })
      ) as typeof fetch;

      const result = await service.evaluate({
        change_set: invalidChangeSet,
      });

      expect(result.normalized_change_set).toBeDefined();
      if (result.normalized_change_set) {
        expect(result.normalized_change_set.note_operations.length).toBe(2);
        expect(result.normalized_change_set.knowledge_base_operations.length).toBe(1);
      }
    });

    it("should return null normalized_change_set if all operations invalid", async () => {
      const invalidChangeSet: ProposedChangeSet = {
        id: "test-cs-3",
        project_id: "test-proj-1",
        created_at: new Date().toISOString(),
        note_operations: [
          { type: "update", target_id: undefined, content: undefined },
        ],
        knowledge_base_operations: [],
        skill_operations: [],
      };

      const mockLLMResponse = {
        score: 0.2,
        reasons: ["All operations are invalid"],
        normalized_change_set: invalidChangeSet,
      };

      global.fetch = mock(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify(mockLLMResponse),
                },
              },
            ],
          }),
        })
      ) as typeof fetch;

      const result = await service.evaluate({
        change_set: invalidChangeSet,
      });

      expect(result.normalized_change_set).toBeNull();
    });

    it("should handle additional context in evaluation", async () => {
      const mockLLMResponse = {
        score: 0.85,
        reasons: ["Context considered"],
        normalized_change_set: testChangeSet,
      };

      global.fetch = mock(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify(mockLLMResponse),
                },
              },
            ],
          }),
        })
      ) as typeof fetch;

      const result = await service.evaluate({
        change_set: testChangeSet,
        context: "Additional context for evaluation",
      });

      expect(result.score).toBe(0.85);
      expect(result.reasons).toContain("Context considered");
    });
  });
});
