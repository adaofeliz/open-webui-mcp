import { describe, test, expect, mock } from "bun:test";
import type { ChatsClient } from "../openwebui/chats.js";
import type { Chat } from "../openwebui/types.js";
import type { StoredProject } from "../project/store.js";
import { buildConversationSnapshot } from "./snapshot.js";
import { generateProposedChangeSet } from "./generator.js";

const fixedNow = () => new Date("2024-01-01T00:00:00Z");

describe("buildConversationSnapshot", () => {
  test("handles empty chat by inserting placeholder", async () => {
    const chat: Chat = {
      id: "chat-empty",
      title: "Empty",
      user_id: "user-1",
      created_at: 1700000000,
      updated_at: 1700000000,
      chat: { messages: [] },
    };

    const chatsClient = {
      getById: mock(async () => chat),
    } as unknown as ChatsClient;

    const snapshot = await buildConversationSnapshot(
      chatsClient,
      "proj-1",
      "chat-empty",
      { now: fixedNow }
    );

    expect(snapshot.messages).toHaveLength(1);
    expect(snapshot.messages[0].role).toBe("system");
    expect(snapshot.messages[0].content).toContain("No conversation messages");
  });

  test("truncates large chats and includes summary", async () => {
    const messages = Array.from({ length: 25 }, (_, index) => ({
      role: "user" as const,
      content: `Message ${index + 1}`,
      timestamp: 1700000000 + index,
    }));

    const chat: Chat = {
      id: "chat-big",
      title: "Big",
      user_id: "user-1",
      created_at: 1700000000,
      updated_at: 1700000000,
      chat: { messages },
    };

    const chatsClient = {
      getById: mock(async () => chat),
    } as unknown as ChatsClient;

    const snapshot = await buildConversationSnapshot(
      chatsClient,
      "proj-1",
      "chat-big",
      { summary: "User summary", maxMessages: 10, now: fixedNow }
    );

    expect(snapshot.messages).toHaveLength(10);
    expect(snapshot.messages[0].content).toBe("Message 16");
    expect(snapshot.summary).toContain("User summary");
    expect(snapshot.summary).toContain("Kept last 10 of 25 messages");
  });

  test("redacts secrets in messages and summary", async () => {
    const chat: Chat = {
      id: "chat-secret",
      title: "Secret",
      user_id: "user-1",
      created_at: 1700000000,
      updated_at: 1700000000,
      chat: {
        messages: [
          {
            role: "user",
            content: "Use sk-123456789012345678901234",
            timestamp: 1700000000,
          },
        ],
      },
    };

    const chatsClient = {
      getById: mock(async () => chat),
    } as unknown as ChatsClient;

    const snapshot = await buildConversationSnapshot(
      chatsClient,
      "proj-1",
      "chat-secret",
      { summary: "Token or-123456789012345678901234", now: fixedNow }
    );

    expect(snapshot.messages[0].content).toContain("[REDACTED]");
    expect(snapshot.messages[0].content).not.toContain("sk-123456");
    expect(snapshot.summary).toContain("[REDACTED]");
  });
});

describe("generateProposedChangeSet", () => {
  test("builds deterministic proposals from directives", async () => {
    const chat: Chat = {
      id: "chat-1",
      title: "Directive",
      user_id: "user-1",
      created_at: 1700000000,
      updated_at: 1700000000,
      chat: {
        messages: [
          {
            role: "user",
            content: [
              "SYSTEM_PROMPT_APPEND: Add safety guidelines.",
              "NOTE_APPEND: Track customer preferences.",
              "ASSOCIATE_KB: kb-123",
              "DISASSOCIATE_KB: kb-456",
              "SKILL_UPDATE: tone=\"concise\"",
            ].join("\n"),
            timestamp: 1700000000,
          },
        ],
      },
    };

    const chatsClient = {
      getById: mock(async () => chat),
    } as unknown as ChatsClient;

    const project: StoredProject = {
      id: "proj-1",
      name: "Test",
      folder_id: "folder-1",
      note_ids: [],
      knowledge_base_ids: ["456"],
      metadata: {},
      skills: { tone: "verbose" },
      created_at: "2024-01-01T00:00:00Z",
      updated_at: "2024-01-01T00:00:00Z",
    };

    const result = await generateProposedChangeSet(
      project,
      "chat-1",
      chatsClient,
      { systemPrompt: "Existing prompt", now: fixedNow }
    );

    const result2 = await generateProposedChangeSet(
      project,
      "chat-1",
      chatsClient,
      { systemPrompt: "Existing prompt", now: fixedNow }
    );

    expect(result.id).toBe(result2.id);
    expect(result.created_at).toBe("2024-01-01T00:00:00.000Z");
    expect(result.system_prompt_changes).toEqual({
      old: "Existing prompt",
      new: "Existing prompt\n\nAdd safety guidelines.",
    });
    expect(result.note_operations).toEqual([
      {
        type: "append",
        content: "Track customer preferences.",
        old_content: "",
      },
    ]);
    expect(result.knowledge_base_operations).toEqual([
      { type: "associate", knowledge_base_id: "123", old_value: false },
      {
        type: "disassociate",
        knowledge_base_id: "456",
        old_value: true,
        requires_explicit_flag: true,
      },
    ]);
    expect(result.skill_operations).toEqual([
      { name: "tone", old_value: "verbose", new_value: "concise" },
    ]);
  });

  test("returns empty operations when no directives", async () => {
    const chat: Chat = {
      id: "chat-2",
      title: "Plain",
      user_id: "user-1",
      created_at: 1700000000,
      updated_at: 1700000000,
      chat: {
        messages: [
          {
            role: "user",
            content: "Just chatting about features.",
            timestamp: 1700000000,
          },
        ],
      },
    };

    const chatsClient = {
      getById: mock(async () => chat),
    } as unknown as ChatsClient;

    const project: StoredProject = {
      id: "proj-2",
      name: "Test",
      folder_id: "folder-2",
      note_ids: [],
      metadata: {},
      created_at: "2024-01-01T00:00:00Z",
      updated_at: "2024-01-01T00:00:00Z",
    };

    const result = await generateProposedChangeSet(
      project,
      "chat-2",
      chatsClient,
      { now: fixedNow }
    );

    expect(result.system_prompt_changes).toBeUndefined();
    expect(result.note_operations).toEqual([]);
    expect(result.knowledge_base_operations).toEqual([]);
    expect(result.skill_operations).toEqual([]);
  });
});
