import type { AssetResponseDto } from '@immich/sdk';

// n5: edit projects (server/src/n5/project); left out of the OpenAPI spec and SDK
export type ProjectFileStatus = 'queued' | 'copying' | 'done' | 'failed';

export type Project = {
  id: string;
  // the folder under the projects root
  name: string;
  files: number;
  bytes: number;
  coverAssetId: string | null;
  updatedAt: string;
  missing: boolean;
};

export type ProjectFile = {
  path: string;
  assetId: string | null;
  size: number;
  status: ProjectFileStatus;
  error: string | null;
  gone: boolean;
};

export type ProjectDetail = Project & { items: ProjectFile[]; assets: AssetResponseDto[]; otherFiles: number };

export type ExportResult = { queued: number; skipped: number; bytes: number; notAllowed: number };

export type ExportItem = {
  projectId: string;
  project: string;
  path: string;
  size: number;
  status: ProjectFileStatus;
  error: string | null;
  copied: number;
};

export type Exports = { running: boolean; items: ExportItem[] };

export const projectPath = (name: string) => `./${name}`;

// the server answers errors with a code in message (no-space, invalid-name …)
export class ProjectError extends Error {}

const json = async <T>(response: Response) => {
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { message?: string };
    throw new ProjectError(body.message ?? `HTTP ${response.status}`);
  }
  return (await response.json()) as T;
};

const post = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const listProjects = async () => json<Project[]>(await fetch('/api/n5/projects'));

export const createProject = async (name: string) => json<Project>(await post('/api/n5/projects', { name }));

export const getProject = async (id: string) => json<ProjectDetail>(await fetch(`/api/n5/projects/${id}`));

export const exportToProject = async (id: string, assetIds: string[]) =>
  json<ExportResult>(await post(`/api/n5/projects/${id}/export`, { assetIds }));

export const getExports = async () => json<Exports>(await fetch('/api/n5/projects/exports'));

export const cancelExports = async () => json<{ cancelled: number }>(await post('/api/n5/projects/exports/cancel', {}));

export const deleteProjectFiles = async (id: string, paths: string[]) =>
  json<{ deleted: number }>(await post(`/api/n5/projects/${id}/files/delete`, { paths }));
