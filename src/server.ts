import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { getToolDefinitions, handleToolCall } from "./tools/index.js";
import type { ProjectTools } from "./tools/projects.js";
import type { NotesTools } from "./tools/notes.js";
import type { KnowledgeTools } from "./tools/knowledge.js";
import type { ProposalTools } from "./tools/proposal.js";
import type { EvaluationTools } from "./tools/evaluation.js";
import type { ApplyTools } from "./tools/apply.js";

const VERSION = "0.1.0";

interface ServerTools {
  projectTools?: ProjectTools;
  notesTools?: NotesTools;
  knowledgeTools?: KnowledgeTools;
  proposalTools?: ProposalTools;
  evaluationTools?: EvaluationTools;
  applyTools?: ApplyTools;
}

export class OpenWebUIMCPServer {
  private server: Server;
  private tools: ServerTools;

  constructor(tools: ServerTools = {}) {
    this.server = new Server(
      {
        name: "open-webui-mcp",
        version: VERSION,
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.tools = tools;
    this.setupHandlers();
  }

  private setupHandlers(): void {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      const tools: Tool[] = [
        {
          name: "health",
          description: "Get server health and version information",
          inputSchema: {
            type: "object",
            properties: {},
            required: [],
          },
        },
      ];

      if (this.hasAnyTools()) {
        tools.push(...getToolDefinitions());
      }

      return { tools };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      try {
        if (request.params.name === "health") {
          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(
                  {
                    status: "healthy",
                    version: VERSION,
                    timestamp: new Date().toISOString(),
                  },
                  null,
                  2
                ),
              },
            ],
          };
        }

        if (this.hasAnyTools()) {
          const result = await handleToolCall(
            request.params.name,
            request.params.arguments || {},
            this.tools.projectTools!,
            this.tools.notesTools!,
            this.tools.knowledgeTools!,
            this.tools.proposalTools!,
            this.tools.evaluationTools!,
            this.tools.applyTools!
          );

          return {
            content: [
              {
                type: "text",
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        }

        return {
          content: [
            {
              type: "text",
              text: `Unknown tool: ${request.params.name}`,
            },
          ],
          isError: true,
        };
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        return {
          content: [
            {
              type: "text",
              text: `Error: ${errorMessage}`,
            },
          ],
          isError: true,
        };
      }
    });
  }

  private hasAnyTools(): boolean {
    return !!(
      this.tools.projectTools ||
      this.tools.notesTools ||
      this.tools.knowledgeTools ||
      this.tools.proposalTools ||
      this.tools.evaluationTools ||
      this.tools.applyTools
    );
  }

  async start(): Promise<void> {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("[open-webui-mcp] Server started on stdio");
  }
}
