import { z } from "zod";

export interface Message {
  role: "user" | "assistant" | "system";
  content: string;
  timestamp?: string;
}

export interface ConversationSnapshot {
  chat_id: string;
  project_id: string;
  messages: Message[];
  summary?: string;
  timestamp: string;
}

const MessageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string().min(1),
  timestamp: z.string().datetime().optional(),
});

export const ConversationSnapshotSchema = z.object({
  chat_id: z.string().min(1),
  project_id: z.string().min(1),
  messages: z.array(MessageSchema).min(1),
  summary: z.string().optional(),
  timestamp: z.string().datetime(),
});

export type ConversationSnapshotInput = z.infer<
  typeof ConversationSnapshotSchema
>;
