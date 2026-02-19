import { it, expect, beforeAll, afterAll } from "bun:test";
import { describeIntegration, getOpenWebUIBaseUrl, getOpenWebUIApiKey } from "../test/integration.js";
import { OpenWebUIClient } from "../openwebui/client.js";
import { FoldersClient } from "../openwebui/folders.js";
import { KnowledgeClient } from "../openwebui/knowledge.js";
import { FilesClient } from "../openwebui/files.js";
import { NotesClient } from "../openwebui/notes.js";
import { uploadAndAddToKnowledge } from "../workflows/file-to-kb.js";
import { ProjectStore } from "../project/store.js";
import { FolderConfigManager } from "../project/folder-config.js";
import { AuditLogger } from "../audit/audit-logger.js";
import { Config } from "../config/config.js";
import {
  EvidenceLogger,
  ResourceTracker,
  createTestFile,
  waitFor,
} from "./helpers.js";
import type { Folder, Knowledge, Note } from "../openwebui/types.js";
import { tmpdir } from "os";
import { join } from "path";
import { mkdirSync } from "fs";

describeIntegration("OpenWebUI Integration Tests", () => {
  let config: Config;
  let client: OpenWebUIClient;
  let foldersClient: FoldersClient;
  let knowledgeClient: KnowledgeClient;
  let filesClient: FilesClient;
  let notesClient: NotesClient;
  let projectStore: ProjectStore;
  let folderConfigManager: FolderConfigManager;
  let auditLogger: AuditLogger;
  let evidence: EvidenceLogger;
  let tracker: ResourceTracker;

  beforeAll(() => {
    const testDataDir = join(tmpdir(), "open-webui-mcp-integration-test");
    mkdirSync(testDataDir, { recursive: true });

    config = {
      openwebuiBaseUrl: getOpenWebUIBaseUrl(),
      openwebuiApiKey: getOpenWebUIApiKey(),
      dataDir: testDataDir,
    };

    client = new OpenWebUIClient(config);
    foldersClient = new FoldersClient(client);
    knowledgeClient = new KnowledgeClient(client);
    filesClient = new FilesClient(client);
    notesClient = new NotesClient(client);
    
    projectStore = new ProjectStore(config.dataDir);
    folderConfigManager = new FolderConfigManager(foldersClient);
    auditLogger = new AuditLogger(config.dataDir);

    evidence = new EvidenceLogger("openwebui-integration");
    tracker = new ResourceTracker();
  });

  afterAll(async () => {
    await tracker.cleanup();
  });

  it("should complete end-to-end workflow: folder → KB → file → association → note", async () => {
    const testId = Date.now().toString();
    let folder: Folder | undefined;
    let knowledge: Knowledge | undefined;
    let note: Note | undefined;

    try {
      const folderName = `test-folder-${testId}`;
      const systemPrompt = `You are an AI assistant for the ${folderName} project. Be helpful and concise.`;
      
      folder = await foldersClient.create({
        name: folderName,
        data: {
          system_prompt: systemPrompt,
        },
      });
      
      tracker.track("folder", folder.id);
      evidence.log("folder-created.json", folder);
      
      expect(folder).toBeDefined();
      expect(folder.id).toBeDefined();
      expect(folder.name).toBe(folderName);
      expect(folder.data?.system_prompt).toBe(systemPrompt);

      const kbName = `test-kb-${testId}`;
      const kbDescription = "Integration test knowledge base";
      
      knowledge = await knowledgeClient.create({
        name: kbName,
        description: kbDescription,
        data: {
          file_ids: [],
        },
      });
      
      tracker.track("knowledge", knowledge.id);
      evidence.log("knowledge-created.json", knowledge);
      
      expect(knowledge).toBeDefined();
      expect(knowledge.id).toBeDefined();
      expect(knowledge.name).toBe(kbName);
      expect(knowledge.description).toBe(kbDescription);

      const fileContent = `# Integration Test Document

This is a test document created at ${new Date().toISOString()}.
It contains some test content for knowledge base integration.

## Test Section
- Item 1
- Item 2
- Item 3
`;
      const testFile = createTestFile(fileContent, "integration-test.md");
      
      const projectId = `test-project-${testId}`;
      await projectStore.addProject({
        name: `Test Project ${testId}`,
        folder_id: folder.id,
        metadata: { test: true },
      });
      
      const uploadResult = await uploadAndAddToKnowledge(
        filesClient,
        knowledgeClient,
        auditLogger,
        {
          fileBuffer: testFile,
          filename: "integration-test.md",
          mimeType: "text/markdown",
          knowledgeId: knowledge.id,
          projectId: projectId,
          timeout: 60000,
          pollInterval: 2000,
        }
      );
      
      tracker.track("file", uploadResult.fileId);
      evidence.log("file-upload-result.json", uploadResult);
      
      expect(uploadResult.status).toBe("completed");
      expect(uploadResult.fileId).toBeDefined();
      expect(uploadResult.knowledge).toBeDefined();
      expect(uploadResult.knowledge?.data?.file_ids).toContain(uploadResult.fileId);

      const updatedFolder = await foldersClient.update(folder.id, {
        data: {
          system_prompt: systemPrompt,
          files: [
            {
              type: "collection",
              id: knowledge.id,
            },
          ],
        },
      });
      
      evidence.log("folder-with-kb.json", updatedFolder);
      
      expect(updatedFolder).toBeDefined();
      expect(updatedFolder.data?.files).toBeDefined();
      const files = Array.isArray(updatedFolder.data?.files) 
        ? updatedFolder.data.files 
        : [];
      
      const hasKnowledgeRef = files.some(
        (f: any) => f.type === "collection" && f.id === knowledge.id
      );
      expect(hasKnowledgeRef).toBe(true);

      const noteTitle = `Test Note ${testId}`;
      const noteContent = `# Integration Test Note

Created: ${new Date().toISOString()}
Project: ${projectId}
Folder: ${folder.id}
Knowledge Base: ${knowledge.id}

This note is linked to the test project.
`;
      
      note = await notesClient.create({
        title: noteTitle,
        content: noteContent,
        data: {
          project_id: projectId,
        },
      });
      
      tracker.track("note", note.id);
      evidence.log("note-created.json", note);
      
      expect(note).toBeDefined();
      expect(note.id).toBeDefined();
      expect(note.title).toBe(noteTitle);
      expect(note.content).toBe(noteContent);

      await projectStore.updateProject(projectId, {
        knowledge_base_ids: [knowledge.id],
      });

      const project = projectStore.getProject(projectId);
      evidence.log("project-final-state.json", project);
      
      expect(project).toBeDefined();
      expect(project?.knowledge_base_ids).toContain(knowledge.id);

      const summary = {
        folder_id: folder.id,
        folder_name: folder.name,
        knowledge_id: knowledge.id,
        knowledge_name: knowledge.name,
        file_id: uploadResult.fileId,
        note_id: note.id,
        note_title: note.title,
        project_id: projectId,
      };
      evidence.log("workflow-summary.json", summary);
      
      console.log("✅ End-to-end workflow completed successfully");
      console.log(JSON.stringify(summary, null, 2));

    } catch (error) {
      evidence.logError(error);
      throw error;
    }
  }, 120000);

  it("should test MCP tool calls with real dependencies", async () => {
    const testId = Date.now().toString();
    let folder: Folder | undefined;
    let knowledge: Knowledge | undefined;

    try {
      folder = await foldersClient.create({
        name: `mcp-test-folder-${testId}`,
        data: {
          system_prompt: "MCP test system prompt",
        },
      });
      
      tracker.track("folder", folder.id);
      evidence.log("mcp-folder.json", folder);

      const projectId = `mcp-test-project-${testId}`;
      await projectStore.addProject({
        name: `MCP Test Project ${testId}`,
        folder_id: folder.id,
        metadata: { mcp_test: true },
      });

      knowledge = await knowledgeClient.create({
        name: `mcp-test-kb-${testId}`,
        description: "MCP tool test knowledge base",
        data: { file_ids: [] },
      });
      
      tracker.track("knowledge", knowledge.id);
      evidence.log("mcp-knowledge.json", knowledge);

      await projectStore.updateProject(projectId, {
        knowledge_base_ids: [knowledge.id],
      });

      const project = projectStore.getProject(projectId);
      expect(project).toBeDefined();
      expect(project?.folder_id).toBe(folder.id);
      expect(project?.knowledge_base_ids).toContain(knowledge.id);

      const kbList = await knowledgeClient.list();
      const ourKb = kbList.find(kb => kb.id === knowledge.id);
      expect(ourKb).toBeDefined();
      expect(ourKb?.name).toBe(knowledge.name);
      evidence.log("mcp-kb-list.json", kbList);

      const folderById = await foldersClient.getById(folder.id);
      expect(folderById).toBeDefined();
      expect(folderById.id).toBe(folder.id);
      expect(folderById.name).toBe(folder.name);
      evidence.log("mcp-folder-retrieved.json", folderById);

      const testFile = createTestFile("MCP tool test content", "mcp-test.txt");
      const uploadResult = await uploadAndAddToKnowledge(
        filesClient,
        knowledgeClient,
        auditLogger,
        {
          fileBuffer: testFile,
          filename: "mcp-test.txt",
          mimeType: "text/plain",
          knowledgeId: knowledge.id,
          projectId: projectId,
          timeout: 60000,
        }
      );
      
      tracker.track("file", uploadResult.fileId);
      evidence.log("mcp-file-upload.json", uploadResult);
      
      expect(uploadResult.status).toBe("completed");
      expect(uploadResult.fileId).toBeDefined();

      const kbAfterFile = await knowledgeClient.list();
      const updatedKb = kbAfterFile.find(kb => kb.id === knowledge.id);
      expect(updatedKb?.data?.file_ids).toContain(uploadResult.fileId);
      evidence.log("mcp-kb-after-file.json", updatedKb);

      const mcpTestSummary = {
        project_id: projectId,
        folder_id: folder.id,
        knowledge_id: knowledge.id,
        file_id: uploadResult.fileId,
        operations_completed: [
          "create_folder",
          "add_project",
          "create_knowledge",
          "associate_knowledge_to_project",
          "list_knowledge",
          "get_folder",
          "upload_and_add_file",
          "verify_file_in_kb"
        ],
      };
      evidence.log("mcp-test-summary.json", mcpTestSummary);
      
      console.log("✅ MCP tool calls completed successfully");
      console.log(JSON.stringify(mcpTestSummary, null, 2));

    } catch (error) {
      evidence.logError(error);
      throw error;
    }
  }, 120000);

  it("should handle file processing status polling", async () => {
    const testId = Date.now().toString();
    let knowledge: Knowledge | undefined;

    try {
      knowledge = await knowledgeClient.create({
        name: `poll-test-kb-${testId}`,
        description: "File processing poll test",
        data: { file_ids: [] },
      });
      
      tracker.track("knowledge", knowledge.id);

      const testFile = createTestFile(
        "Test content for polling\n".repeat(100),
        "poll-test.txt"
      );

      const uploadResponse = await filesClient.upload(testFile, "poll-test.txt");
      tracker.track("file", uploadResponse.id);
      evidence.log("poll-upload-response.json", uploadResponse);

      expect(uploadResponse).toBeDefined();
      expect(uploadResponse.id).toBeDefined();

      const maxAttempts = 30;
      let attempts = 0;
      let finalStatus;

      while (attempts < maxAttempts) {
        const status = await filesClient.getProcessStatus(uploadResponse.id);
        evidence.log(`poll-status-${attempts}.json`, status);
        
        if (status.status === "completed" || status.status === "failed") {
          finalStatus = status;
          break;
        }
        
        attempts++;
        await new Promise(resolve => setTimeout(resolve, 2000));
      }

      expect(finalStatus).toBeDefined();
      expect(finalStatus?.status).toBe("completed");
      evidence.log("poll-final-status.json", finalStatus);

      if (finalStatus?.status === "completed") {
        const addedKb = await knowledgeClient.addFile(knowledge.id, {
          file_id: uploadResponse.id,
        });
        
        evidence.log("poll-kb-after-add.json", addedKb);
        expect(addedKb.data?.file_ids).toContain(uploadResponse.id);
      }

      console.log(`✅ File processing completed after ${attempts} attempts`);

    } catch (error) {
      evidence.logError(error);
      throw error;
    }
  }, 120000);
});
