import { Tool } from "@modelcontextprotocol/sdk/types.js";
import type { ProjectTools } from "./projects.js";
import type { NotesTools } from "./notes.js";
import type { KnowledgeTools } from "./knowledge.js";
import type { ProposalTools } from "./proposal.js";
import type { EvaluationTools } from "./evaluation.js";
import type { ApplyTools } from "./apply.js";
import {
  GetProjectConfigInputSchema,
  UpdateProjectSystemPromptInputSchema,
  SetActiveProjectInputSchema,
} from "./projects.js";
import {
  ListProjectNotesInputSchema,
  CreateProjectNoteInputSchema,
  UpdateProjectNoteInputSchema,
} from "./notes.js";
import {
  AssociateKnowledgeBaseInputSchema,
  DisassociateKnowledgeBaseInputSchema,
  AddFileToKnowledgeBaseInputSchema,
} from "./knowledge.js";
import { ProposeUpdatesFromConversationInputSchema } from "./proposal.js";
import { EvaluateProposedUpdatesInputSchema } from "./evaluation.js";
import { ProposedChangeSetSchema } from "../models/change-set.js";
import { ApplyProjectUpdatesInputSchema } from "./apply.js";

/**
 * MCP tool definitions for the server
 */
export function getToolDefinitions(): Tool[] {
  return [
    {
      name: "apply_project_updates",
      description:
        "Apply an approved ProposedChangeSet with allowlist enforcement, conflict checks, and audit logging. Returns applied, skipped, and error summaries.",
      inputSchema: {
        type: "object",
        properties: {
          change_set: {
            type: "object",
            description: "The ProposedChangeSet to apply",
          },
          options: {
            type: "object",
            properties: {
              allow_stale_apply: {
                type: "boolean",
                description:
                  "If true, apply changes even if the state has changed since proposal (default: false)",
              },
            },
          },
        },
        required: ["change_set"],
      },
    },
    {
      name: "list_projects",
      description:
        "List all projects from projects.json. Returns array of project summaries with id, name, description, folder_id, and updated_at.",
      inputSchema: {
        type: "object",
        properties: {},
        required: [],
      },
    },
    {
      name: "get_project_config",
      description:
        "Get aggregated ProjectConfig for a project. Returns project_id, system_prompt, knowledge_base_refs (resolved from folder.data.files), notes (fetched from OpenWebUI), last_updated_at, and last_updated_by.",
      inputSchema: {
        type: "object",
        properties: {
          project_id: {
            type: "string",
            description: "The project ID",
          },
        },
        required: ["project_id"],
      },
    },
    {
      name: "update_project_system_prompt",
      description:
        "Update system prompt for a project. Supports 'replace' (default) and 'append' modes. Uses folder config manager for merge semantics.",
      inputSchema: {
        type: "object",
        properties: {
          project_id: {
            type: "string",
            description: "The project ID",
          },
          content: {
            type: "string",
            description: "New system prompt content",
          },
          mode: {
            type: "string",
            enum: ["append", "replace"],
            description:
              "Update mode: 'replace' overwrites existing prompt, 'append' adds to end (default: 'replace')",
          },
        },
        required: ["project_id", "content"],
      },
    },
    {
      name: "set_active_project",
      description:
        "Set the active project for a chat by linking it to the project's folder",
      inputSchema: {
        type: "object",
        properties: {
          chat_id: {
            type: "string",
            description: "The chat ID",
          },
          project_id: {
            type: "string",
            description: "The project ID",
          },
        },
        required: ["chat_id", "project_id"],
      },
    },
    {
      name: "list_project_notes",
      description:
        "List all notes linked to a project. Returns array of note summaries with id, title, content_preview, and updated_at.",
      inputSchema: {
        type: "object",
        properties: {
          project_id: {
            type: "string",
            description: "The project ID",
          },
        },
        required: ["project_id"],
      },
    },
    {
      name: "create_project_note",
      description:
        "Create a new note and link to project. Applies title prefix convention: [project:{project_id}] {title}. Returns created note with id, title, and content.",
      inputSchema: {
        type: "object",
        properties: {
          project_id: {
            type: "string",
            description: "The project ID",
          },
          title: {
            type: "string",
            description: "Note title (prefix will be added automatically)",
          },
          content: {
            type: "string",
            description: "Note content",
          },
        },
        required: ["project_id", "title", "content"],
      },
    },
    {
      name: "update_project_note",
      description:
        "Update an existing note linked to a project. At least one of title or content must be provided. Returns updated note.",
      inputSchema: {
        type: "object",
        properties: {
          project_id: {
            type: "string",
            description: "The project ID",
          },
          note_id: {
            type: "string",
            description: "The note ID to update",
          },
          title: {
            type: "string",
            description: "New note title (optional)",
          },
          content: {
            type: "string",
            description: "New note content (optional)",
          },
        },
        required: ["project_id", "note_id"],
      },
    },
    {
      name: "list_knowledge_bases",
      description:
        "List all knowledge bases from OpenWebUI. Returns array of KB summaries with id, name, description, and file_count.",
      inputSchema: {
        type: "object",
        properties: {},
        required: [],
      },
    },
    {
      name: "associate_kb",
      description:
        "Associate a knowledge base with a project by adding it to the project's folder.data.files. Idempotent - does not create duplicates. Returns updated files list.",
      inputSchema: {
        type: "object",
        properties: {
          project_id: {
            type: "string",
            description: "The project ID",
          },
          knowledge_id: {
            type: "string",
            description: "The knowledge base ID to associate",
          },
        },
        required: ["project_id", "knowledge_id"],
      },
    },
    {
      name: "disassociate_kb",
      description:
        "Disassociate a knowledge base from a project by removing it from folder.data.files. Idempotent - silent if not present. Returns updated files list.",
      inputSchema: {
        type: "object",
        properties: {
          project_id: {
            type: "string",
            description: "The project ID",
          },
          knowledge_id: {
            type: "string",
            description: "The knowledge base ID to disassociate",
          },
        },
        required: ["project_id", "knowledge_id"],
      },
    },
    {
      name: "add_file_to_kb",
      description:
        "Upload a file and add it to a knowledge base. Handles upload, processing, and KB addition workflow. Returns file_id, status, and knowledge_id.",
      inputSchema: {
        type: "object",
        properties: {
          project_id: {
            type: "string",
            description: "The project ID (for audit logging)",
          },
          knowledge_id: {
            type: "string",
            description: "The knowledge base ID to add the file to",
          },
          file_path: {
            type: "string",
            description: "Path to the file to upload",
          },
        },
        required: ["project_id", "knowledge_id", "file_path"],
      },
    },
    {
      name: "propose_updates_from_conversation",
      description:
        "Generate a ProposedChangeSet by analyzing a chat conversation. Fetches chat content, builds a redacted snapshot, and proposes conservative updates.",
      inputSchema: {
        type: "object",
        properties: {
          project_id: {
            type: "string",
            description: "The project ID",
          },
          chat_id: {
            type: "string",
            description: "The chat ID",
          },
          summary: {
            type: "string",
            description:
              "Optional human summary to include in the conversation snapshot",
          },
        },
        required: ["project_id", "chat_id"],
      },
    },
    {
      name: "evaluate_proposed_updates",
      description:
        "Evaluate a proposed change set using OpenRouter LLM. Returns evaluation result with score (0-1), reasons, and normalized change set with invalid operations removed.",
      inputSchema: {
        type: "object",
        properties: {
          change_set: {
            type: "object",
            description: "The ProposedChangeSet to evaluate",
            properties: {
              id: { type: "string" },
              project_id: { type: "string" },
              source_chat_id: { type: "string" },
              created_at: { type: "string" },
              system_prompt_changes: {
                type: "object",
                properties: {
                  old: { type: "string" },
                  new: { type: "string" },
                },
              },
              note_operations: { type: "array" },
              knowledge_base_operations: { type: "array" },
              skill_operations: { type: "array" },
            },
            required: ["id", "project_id", "created_at"],
          },
          context: {
            type: "string",
            description: "Additional context for evaluation (optional)",
          },
        },
        required: ["change_set"],
      },
    },
  ];
}

/**
 * Handle tool calls for project, notes, knowledge, and evaluation tools
 */
export async function handleToolCall(
  toolName: string,
  args: unknown,
  projectTools: ProjectTools,
  notesTools: NotesTools,
  knowledgeTools: KnowledgeTools,
  proposalTools: ProposalTools,
  evaluationTools: EvaluationTools,
  applyTools: ApplyTools
): Promise<unknown> {
  switch (toolName) {
    case "list_projects": {
      return await projectTools.listProjects();
    }

    case "get_project_config": {
      const input = GetProjectConfigInputSchema.parse(args);
      return await projectTools.getProjectConfig(input.project_id);
    }

    case "update_project_system_prompt": {
      const input = UpdateProjectSystemPromptInputSchema.parse(args);
      return await projectTools.updateProjectSystemPrompt(
        input.project_id,
        input.content,
        input.mode
      );
    }

    case "set_active_project": {
      const input = SetActiveProjectInputSchema.parse(args);
      return await projectTools.setActiveProject(
        input.chat_id,
        input.project_id
      );
    }

    case "list_project_notes": {
      const input = ListProjectNotesInputSchema.parse(args);
      return await notesTools.listProjectNotes(input.project_id);
    }

    case "create_project_note": {
      const input = CreateProjectNoteInputSchema.parse(args);
      return await notesTools.createProjectNote(
        input.project_id,
        input.title,
        input.content
      );
    }

    case "update_project_note": {
      const input = UpdateProjectNoteInputSchema.parse(args);
      return await notesTools.updateProjectNote(
        input.project_id,
        input.note_id,
        input.title,
        input.content
      );
    }

    case "list_knowledge_bases": {
      return await knowledgeTools.listKnowledgeBases();
    }

    case "associate_kb": {
      const input = AssociateKnowledgeBaseInputSchema.parse(args);
      return await knowledgeTools.associateKnowledgeBase(
        input.project_id,
        input.knowledge_id
      );
    }

    case "disassociate_kb": {
      const input = DisassociateKnowledgeBaseInputSchema.parse(args);
      return await knowledgeTools.disassociateKnowledgeBase(
        input.project_id,
        input.knowledge_id
      );
    }

    case "add_file_to_kb": {
      const input = AddFileToKnowledgeBaseInputSchema.parse(args);
      return await knowledgeTools.addFileToKnowledgeBase(
        input.project_id,
        input.knowledge_id,
        input.file_path
      );
    }

    case "propose_updates_from_conversation": {
      const input = ProposeUpdatesFromConversationInputSchema.parse(args);
      return await proposalTools.proposeUpdatesFromConversation(
        input.project_id,
        input.chat_id,
        input.summary
      );
    }

    case "evaluate_proposed_updates": {
      const input = EvaluateProposedUpdatesInputSchema.parse(args);
      return await evaluationTools.evaluateProposedUpdates(input);
    }

    case "apply_project_updates": {
      const input = ApplyProjectUpdatesInputSchema.parse(args);
      return await applyTools.applyProjectUpdates(
        input.change_set,
        input.options
      );
    }

    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}

export * from "./projects.js";
export * from "./notes.js";
export * from "./knowledge.js";
export * from "./proposal.js";
export * from "./evaluation.js";
export * from "./apply.js";
