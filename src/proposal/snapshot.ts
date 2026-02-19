import type { ChatsClient } from "../openwebui/chats.js";
import type { ChatMessage } from "../openwebui/types.js";
import type { ConversationSnapshot, Message } from "../models/index.js";
import { redactString } from "../config/secrets.js";
import { validateConversationSnapshot } from "../security/guardrails.js";

export interface SnapshotOptions {
  summary?: string;
  maxMessages?: number;
  now?: () => Date;
}

const DEFAULT_MAX_MESSAGES = 20;
const EMPTY_CHAT_PLACEHOLDER = "No conversation messages available.";

export async function buildConversationSnapshot(
  chatsClient: ChatsClient,
  projectId: string,
  chatId: string,
  options: SnapshotOptions = {}
): Promise<ConversationSnapshot> {
  const chat = await chatsClient.getById(chatId);
  const rawMessages = chat.chat?.messages ?? [];
  const normalizedMessages = normalizeMessages(rawMessages);

  const maxMessages = options.maxMessages ?? DEFAULT_MAX_MESSAGES;
  const totalMessages = normalizedMessages.length;
  const truncated = totalMessages > maxMessages;

  const messages = truncated
    ? normalizedMessages.slice(totalMessages - maxMessages)
    : normalizedMessages;

  const summary = buildSummary({
    summary: options.summary,
    truncated,
    maxMessages,
    totalMessages,
  });

  const snapshot: ConversationSnapshot = {
    chat_id: chatId,
    project_id: projectId,
    messages: messages.length > 0 ? messages : [buildEmptyPlaceholderMessage()],
    summary,
    timestamp: (options.now ?? (() => new Date()))().toISOString(),
  };

  validateConversationSnapshot(snapshot);

  return snapshot;
}

function normalizeMessages(messages: ChatMessage[]): Message[] {
  return messages
    .filter((message) => Boolean(message?.content?.trim()))
    .map((message) => ({
      role: message.role,
      content: redactString(message.content.trim()),
      timestamp: message.timestamp
        ? new Date(message.timestamp).toISOString()
        : undefined,
    }));
}

function buildSummary(options: {
  summary?: string;
  truncated: boolean;
  maxMessages: number;
  totalMessages: number;
}): string | undefined {
  const providedSummary = options.summary
    ? redactString(options.summary.trim())
    : undefined;

  if (!options.truncated) {
    return providedSummary;
  }

  const truncationNote = `Conversation truncated. Kept last ${options.maxMessages} of ${options.totalMessages} messages.`;

  if (providedSummary) {
    return `${providedSummary}\n\n${truncationNote}`;
  }

  return truncationNote;
}

function buildEmptyPlaceholderMessage(): Message {
  return {
    role: "system",
    content: EMPTY_CHAT_PLACEHOLDER,
  };
}
