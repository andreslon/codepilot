/** Projects and preferences in one JSON file, written atomically. */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { ProjectSchema, SettingsSchema, type Project, type Settings } from '../shared/contract';

const FileSchema = z.object({
  settings: SettingsSchema.partial().catch({}),
  projects: z.array(ProjectSchema.nullable().catch(null)).catch([]),
  dismissed: z.array(z.string()).catch([]),
  /** GitHub tokens encrypted by the operating system, base64. */
  github: z
    .union([
      z.object({ login: z.string(), secrets: z.array(z.string()) }),
      // Version 0.1 kept only one.
      z
        .object({ login: z.string(), secret: z.string() })
        .transform(({ login, secret }) => ({ login, secrets: [secret] })),
    ])
    .nullable()
    .catch(null),
});
type Data = {
  settings: Settings;
  projects: Project[];
  dismissed: string[];
  github: { login: string; secrets: string[] } | null;
};
const DEFAULTS: Settings = {
  language: 'auto',
  ai: null,
  fontSize: 13,
  notify: true,
  welcomed: false,
  toured: false,
  sign: false,
  wrap: false,
  theme: 'midnight',
  look: null,
  updates: 'ask',
};

export class Store {
  private data: Data;

  constructor(private readonly file: string) {
    let raw: unknown = {};
    try {
      raw = JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      // A damaged file is kept aside so nothing the person configured is silently lost.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        try {
          renameSync(file, `${file}.damaged`);
        } catch {
          /* read-only profile: start with defaults */
        }
      }
    }
    const parsed = FileSchema.safeParse(raw);
    const d = parsed.success ? parsed.data : { settings: {}, projects: [], dismissed: [], github: null };
    this.data = {
      settings: { ...DEFAULTS, ...d.settings },
      projects: d.projects.filter((p): p is Project => p !== null),
      dismissed: d.dismissed,
      github: d.github,
    };
  }

  get settings(): Settings {
    return this.data.settings;
  }
  get projects(): Project[] {
    return this.data.projects;
  }
  get dismissed(): string[] {
    return this.data.dismissed;
  }
  get github(): Data['github'] {
    return this.data.github;
  }

  setSettings(patch: Partial<Settings>): Settings {
    this.data.settings = { ...this.data.settings, ...patch };
    this.save();
    return this.data.settings;
  }
  saveProject(input: Omit<Project, 'id'> & { id?: string | undefined }): Project {
    const { projects } = this.data;
    const old = projects.find((p) => p.id === input.id);
    // Who does not send the tasks keeps them.
    const project: Project = {
      tasks: old?.tasks,
      hidden: old?.hidden,
      budget: old?.budget,
      ...input,
      id: input.id ?? randomUUID(),
    };
    if (!project.tasks?.length) delete project.tasks;
    if (!project.hidden) delete project.hidden;
    if (!project.budget) delete project.budget;
    // A new list every time: others keep what they worked out from the old one.
    this.data.projects = projects.some((p) => p.id === project.id)
      ? projects.map((p) => (p.id === project.id ? project : p))
      : [...projects, project];
    this.save();
    return project;
  }
  /** Puts the spaces in this order. Spaces it does not name keep their place at the end. */
  orderProjects(ids: string[]): void {
    const at = (p: Project) => {
      const i = ids.indexOf(p.id);
      return i < 0 ? ids.length : i;
    };
    this.data.projects = [...this.data.projects].sort((a, b) => at(a) - at(b));
    this.save();
  }
  hideProject(id: string, hidden: boolean): void {
    this.data.projects = this.data.projects.map((p) => {
      if (p.id !== id) return p;
      const { hidden: _, ...rest } = p;
      return hidden ? { ...rest, hidden } : rest;
    });
    this.save();
  }
  removeProject(id: string): void {
    this.data.projects = this.data.projects.filter((p) => p.id !== id);
    this.save();
  }
  dismiss(id: string): void {
    this.data.dismissed = [...new Set([...this.data.dismissed, id])].slice(-500);
    this.save();
  }
  setGithub(value: Data['github']): void {
    this.data.github = value;
    this.save();
  }

  private save(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    renameSync(tmp, this.file);
  }
}
