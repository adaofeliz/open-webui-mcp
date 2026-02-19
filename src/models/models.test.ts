import { describe, it, expect } from "bun:test";
import {
  ProjectSchema,
  ProjectConfigSchema,
  ConversationSnapshotSchema,
  ProposedChangeSetSchema,
  EvaluationResultSchema,
} from "./index";

describe("Project Schema", () => {
  it("should validate a valid project", () => {
    const validProject = {
      id: "proj-1",
      name: "Test Project",
      description: "A test project",
      folder_id: "folder-1",
      note_ids: ["note-1", "note-2"],
      metadata: { custom: "value" },
    };
    const result = ProjectSchema.safeParse(validProject);
    expect(result.success).toBe(true);
  });

  it("should fail when project id is missing", () => {
    const invalidProject = {
      name: "Test Project",
      folder_id: "folder-1",
      note_ids: [],
      metadata: {},
    };
    const result = ProjectSchema.safeParse(invalidProject);
    expect(result.success).toBe(false);
  });

  it("should fail when project name is empty", () => {
    const invalidProject = {
      id: "proj-1",
      name: "",
      folder_id: "folder-1",
      note_ids: [],
      metadata: {},
    };
    const result = ProjectSchema.safeParse(invalidProject);
    expect(result.success).toBe(false);
  });

  it("should allow optional description", () => {
    const projectWithoutDescription = {
      id: "proj-1",
      name: "Test Project",
      folder_id: "folder-1",
      note_ids: [],
      metadata: {},
    };
    const result = ProjectSchema.safeParse(projectWithoutDescription);
    expect(result.success).toBe(true);
  });

  it("should default note_ids to empty array", () => {
    const project = {
      id: "proj-1",
      name: "Test Project",
      folder_id: "folder-1",
      metadata: {},
    };
    const result = ProjectSchema.parse(project);
    expect(result.note_ids).toEqual([]);
  });
});

describe("ProjectConfig Schema", () => {
  it("should validate a valid project config", () => {
    const validConfig = {
      project_id: "proj-1",
      system_prompt: "You are a helpful assistant",
      knowledge_base_refs: [
        { id: "kb-1", name: "KB 1", document_count: 10 },
      ],
      file_refs: [
        {
          id: "file-1",
          filename: "test.txt",
          size: 1024,
          mimetype: "text/plain",
        },
      ],
      skills: { skill1: "value1" },
      notes: ["note1", "note2"],
      last_updated_at: "2024-01-01T00:00:00Z",
      last_updated_by: "user",
    };
    const result = ProjectConfigSchema.safeParse(validConfig);
    expect(result.success).toBe(true);
  });

  it("should fail when system_prompt is missing", () => {
    const invalidConfig = {
      project_id: "proj-1",
      knowledge_base_refs: [],
      file_refs: [],
      skills: {},
      notes: [],
      last_updated_at: "2024-01-01T00:00:00Z",
      last_updated_by: "user",
    };
    const result = ProjectConfigSchema.safeParse(invalidConfig);
    expect(result.success).toBe(false);
  });

  it("should validate last_updated_by enum values", () => {
    const config = {
      project_id: "proj-1",
      system_prompt: "prompt",
      knowledge_base_refs: [],
      file_refs: [],
      skills: {},
      notes: [],
      last_updated_at: "2024-01-01T00:00:00Z",
      last_updated_by: "assistant",
    };
    const result = ProjectConfigSchema.safeParse(config);
    expect(result.success).toBe(true);
  });

  it("should fail with invalid last_updated_by value", () => {
    const config = {
      project_id: "proj-1",
      system_prompt: "prompt",
      knowledge_base_refs: [],
      file_refs: [],
      skills: {},
      notes: [],
      last_updated_at: "2024-01-01T00:00:00Z",
      last_updated_by: "invalid",
    };
    const result = ProjectConfigSchema.safeParse(config);
    expect(result.success).toBe(false);
  });

  it("should validate knowledge_base_refs with document_count", () => {
    const config = {
      project_id: "proj-1",
      system_prompt: "prompt",
      knowledge_base_refs: [
        { id: "kb-1", name: "Knowledge Base", document_count: 5 },
      ],
      file_refs: [],
      skills: {},
      notes: [],
      last_updated_at: "2024-01-01T00:00:00Z",
      last_updated_by: "system",
    };
    const result = ProjectConfigSchema.safeParse(config);
    expect(result.success).toBe(true);
  });
});

describe("ConversationSnapshot Schema", () => {
  it("should validate a valid conversation snapshot", () => {
    const validSnapshot = {
      chat_id: "chat-1",
      project_id: "proj-1",
      messages: [
        {
          role: "user",
          content: "Hello",
          timestamp: "2024-01-01T00:00:00Z",
        },
        { role: "assistant", content: "Hi there!" },
      ],
      summary: "A greeting conversation",
      timestamp: "2024-01-01T00:00:00Z",
    };
    const result = ConversationSnapshotSchema.safeParse(validSnapshot);
    expect(result.success).toBe(true);
  });

  it("should fail when messages array is empty", () => {
    const invalidSnapshot = {
      chat_id: "chat-1",
      project_id: "proj-1",
      messages: [],
      timestamp: "2024-01-01T00:00:00Z",
    };
    const result = ConversationSnapshotSchema.safeParse(invalidSnapshot);
    expect(result.success).toBe(false);
  });

  it("should validate message roles", () => {
    const snapshot = {
      chat_id: "chat-1",
      project_id: "proj-1",
      messages: [
        { role: "system", content: "System message" },
        { role: "user", content: "User message" },
        { role: "assistant", content: "Assistant message" },
      ],
      timestamp: "2024-01-01T00:00:00Z",
    };
    const result = ConversationSnapshotSchema.safeParse(snapshot);
    expect(result.success).toBe(true);
  });

  it("should fail with invalid message role", () => {
    const snapshot = {
      chat_id: "chat-1",
      project_id: "proj-1",
      messages: [{ role: "invalid", content: "Message" }],
      timestamp: "2024-01-01T00:00:00Z",
    };
    const result = ConversationSnapshotSchema.safeParse(snapshot);
    expect(result.success).toBe(false);
  });
});

describe("ProposedChangeSet Schema", () => {
  it("should validate a valid change set", () => {
    const validChangeSet = {
      id: "cs-1",
      project_id: "proj-1",
      source_chat_id: "chat-1",
      created_at: "2024-01-01T00:00:00Z",
      system_prompt_changes: {
        old: "Old prompt",
        new: "New prompt",
      },
      note_operations: [
        { type: "append", content: "New note", old_content: "" },
        {
          type: "replace",
          target_id: "note-1",
          content: "Updated note",
          old_content: "Old note",
        },
      ],
      knowledge_base_operations: [
        { type: "associate", knowledge_base_id: "kb-1", old_value: false },
        {
          type: "disassociate",
          knowledge_base_id: "kb-2",
          old_value: true,
          requires_explicit_flag: true,
        },
      ],
      skill_operations: [
        { name: "skill1", old_value: "old", new_value: "new" },
        { name: "skill2", new_value: "added" },
      ],
    };
    const result = ProposedChangeSetSchema.safeParse(validChangeSet);
    expect(result.success).toBe(true);
  });

  it("should validate note operation types", () => {
    const changeSet = {
      id: "cs-1",
      project_id: "proj-1",
      created_at: "2024-01-01T00:00:00Z",
      note_operations: [
        { type: "append", content: "New", old_content: "" },
        { type: "replace", target_id: "id", content: "Updated" },
      ],
      knowledge_base_operations: [],
      skill_operations: [],
    };
    const result = ProposedChangeSetSchema.safeParse(changeSet);
    expect(result.success).toBe(true);
  });

  it("should validate knowledge_base operation types", () => {
    const changeSet = {
      id: "cs-1",
      project_id: "proj-1",
      created_at: "2024-01-01T00:00:00Z",
      note_operations: [],
      knowledge_base_operations: [
        { type: "associate", knowledge_base_id: "kb-1" },
        { type: "disassociate", knowledge_base_id: "kb-2" },
      ],
      skill_operations: [],
    };
    const result = ProposedChangeSetSchema.safeParse(changeSet);
    expect(result.success).toBe(true);
  });

  it("should fail with invalid note operation type", () => {
    const changeSet = {
      id: "cs-1",
      project_id: "proj-1",
      created_at: "2024-01-01T00:00:00Z",
      note_operations: [{ type: "invalid", content: "test" }],
      knowledge_base_operations: [],
      skill_operations: [],
    };
    const result = ProposedChangeSetSchema.safeParse(changeSet);
    expect(result.success).toBe(false);
  });
});

describe("EvaluationResult Schema", () => {
  it("should validate a valid evaluation result", () => {
    const validResult = {
      change_set_id: "cs-1",
      project_id: "proj-1",
      score: 0.85,
      reasons: ["Good quality", "Follows guidelines"],
      model_used: "gpt-4",
      evaluated_at: "2024-01-01T00:00:00Z",
    };
    const result = EvaluationResultSchema.safeParse(validResult);
    expect(result.success).toBe(true);
  });

  it("should fail when score is out of range", () => {
    const invalidResult = {
      change_set_id: "cs-1",
      project_id: "proj-1",
      score: 1.5,
      reasons: ["Invalid score"],
      model_used: "gpt-4",
      evaluated_at: "2024-01-01T00:00:00Z",
    };
    const result = EvaluationResultSchema.safeParse(invalidResult);
    expect(result.success).toBe(false);
  });

  it("should validate score between 0 and 1", () => {
    const result1 = EvaluationResultSchema.safeParse({
      change_set_id: "cs-1",
      project_id: "proj-1",
      score: 0,
      reasons: ["Test"],
      model_used: "gpt-4",
      evaluated_at: "2024-01-01T00:00:00Z",
    });
    expect(result1.success).toBe(true);

    const result2 = EvaluationResultSchema.safeParse({
      change_set_id: "cs-1",
      project_id: "proj-1",
      score: 1,
      reasons: ["Test"],
      model_used: "gpt-4",
      evaluated_at: "2024-01-01T00:00:00Z",
    });
    expect(result2.success).toBe(true);
  });

  it("should fail when reasons array is empty", () => {
    const invalidResult = {
      change_set_id: "cs-1",
      project_id: "proj-1",
      score: 0.5,
      reasons: [],
      model_used: "gpt-4",
      evaluated_at: "2024-01-01T00:00:00Z",
    };
    const result = EvaluationResultSchema.safeParse(invalidResult);
    expect(result.success).toBe(false);
  });

  it("should allow optional normalized_change_set", () => {
    const result = EvaluationResultSchema.safeParse({
      change_set_id: "cs-1",
      project_id: "proj-1",
      score: 0.75,
      reasons: ["Test reason"],
      model_used: "gpt-4",
      evaluated_at: "2024-01-01T00:00:00Z",
    });
    expect(result.success).toBe(true);
  });
});
