import { z } from "zod";

const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  folder_id: z.string(),
  note_ids: z.array(z.string()),
  knowledge_base_ids: z.array(z.string()),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const ProjectsConfigSchema = z.object({
  projects: z.array(ProjectSchema),
  version: z.string(),
});

export type Project = z.infer<typeof ProjectSchema>;
export type ProjectsConfig = z.infer<typeof ProjectsConfigSchema>;

/**
 * Load and validate projects.json file
 * @param filePath Path to projects.json file
 * @returns Parsed and validated projects configuration
 * @throws Error if file doesn't exist or validation fails
 */
export async function loadProjectsConfig(filePath: string): Promise<ProjectsConfig> {
  try {
    const file = Bun.file(filePath);
    const exists = await file.exists();

    if (!exists) {
      throw new Error(`Projects config file not found: ${filePath}`);
    }

    const content = await file.text();
    const parsed = JSON.parse(content);
    const validated = ProjectsConfigSchema.parse(parsed);

    return validated;
  } catch (error) {
    if (error instanceof z.ZodError) {
      const zodError = error as unknown as { issues: Array<{ path: (string | number)[]; message: string }> };
      const messages = zodError.issues
        .map((e) => `${e.path.join(".")}: ${e.message}`)
        .join(", ");
      throw new Error(`Invalid projects config: ${messages}`);
    }
    throw error;
  }
}

/**
 * Save projects configuration to file (atomic write)
 * @param filePath Path to projects.json file
 * @param config Projects configuration to save
 */
export async function saveProjectsConfig(
  filePath: string,
  config: ProjectsConfig
): Promise<void> {
  // Validate before writing
  ProjectsConfigSchema.parse(config);

  // Write to temporary file first, then rename (atomic operation)
  const tempPath = `${filePath}.tmp`;
  const content = JSON.stringify(config, null, 2);

  await Bun.write(tempPath, content);

  // Rename temp file to actual file (atomic on most filesystems)
  const { rename } = await import("fs/promises");
  await rename(tempPath, filePath);
}

/**
 * Find a project by ID
 * @param config Projects configuration
 * @param projectId Project ID to find
 * @returns Project if found, undefined otherwise
 */
export function findProject(
  config: ProjectsConfig,
  projectId: string
): Project | undefined {
  return config.projects.find((p) => p.id === projectId);
}

/**
 * Find projects by name (case-insensitive)
 * @param config Projects configuration
 * @param name Project name to search for
 * @returns Array of matching projects
 */
export function findProjectsByName(
  config: ProjectsConfig,
  name: string
): Project[] {
  const lowerName = name.toLowerCase();
  return config.projects.filter((p) =>
    p.name.toLowerCase().includes(lowerName)
  );
}
