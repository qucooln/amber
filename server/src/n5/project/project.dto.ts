import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';
import type { AssetResponseDto } from 'src/dtos/asset-response.dto.js';
import type { ProjectFileStatus } from 'src/n5/project/project.repository.js';

// n5: edit projects (no .meta ids: the endpoints are left out of the OpenAPI spec)
export const ProjectCreateSchema = z.object({ name: z.string().min(1).max(200) });
export class ProjectCreateDto extends createZodDto(ProjectCreateSchema) {}

export const ProjectExportSchema = z.object({ assetIds: z.array(z.uuid()).min(1).max(5000) });
export class ProjectExportDto extends createZodDto(ProjectExportSchema) {}

export const ProjectFilesDeleteSchema = z.object({ paths: z.array(z.string().min(1).max(1000)).min(1).max(5000) });
export class ProjectFilesDeleteDto extends createZodDto(ProjectFilesDeleteSchema) {}

export type ProjectDto = {
  id: string;
  // the folder under the projects root
  name: string;
  files: number;
  bytes: number;
  coverAssetId: string | null;
  updatedAt: string;
  // the folder is not there any more (moved out or deleted in the file explorer)
  missing: boolean;
};

export type ProjectFileDto = {
  path: string;
  assetId: string | null;
  size: number;
  status: ProjectFileStatus;
  error: string | null;
  // copied, but the file is not there (or not the same size) any more
  gone: boolean;
};

export type ProjectDetailDto = ProjectDto & {
  items: ProjectFileDto[];
  assets: AssetResponseDto[];
  // files in the folder that were not copied from the photo library (a cutting pipeline, the edit itself …)
  otherFiles: number;
};

export type ProjectExportResultDto = { queued: number; skipped: number; bytes: number; notAllowed: number };

export type ExportItemDto = {
  projectId: string;
  project: string;
  path: string;
  size: number;
  status: ProjectFileStatus;
  error: string | null;
  // bytes copied so far, for the one under way
  copied: number;
};

export type ExportsDto = { running: boolean; items: ExportItemDto[] };
