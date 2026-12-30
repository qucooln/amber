import { createZodDto } from '@immich/nestjs-standard-schema/zod';
import z from 'zod';
import type { OrganizeError } from 'src/n5/organize/organize-paths.js';

// n5: organizing footage folders (no .meta ids: the endpoints are left out of the OpenAPI spec)
const FolderPath = z.string().min(1).max(4096);

export const FolderCreateSchema = z.object({ parent: FolderPath, name: z.string().max(1000) });
export class FolderCreateDto extends createZodDto(FolderCreateSchema) {}

export const OrganizeMoveSchema = z
  .object({
    assetIds: z.array(z.uuidv4()).max(5000).default([]),
    folders: z.array(FolderPath).max(500).default([]),
    target: FolderPath,
  })
  .refine(({ assetIds, folders }) => assetIds.length + folders.length > 0, 'Nothing to move');
export class OrganizeMoveDto extends createZodDto(OrganizeMoveSchema) {}

export const OrganizeRenameSchema = z
  .object({ assetId: z.uuidv4().optional(), folder: FolderPath.optional(), name: z.string().max(1000) })
  .refine(({ assetId, folder }) => (assetId === undefined) !== (folder === undefined), 'Rename a clip or a folder');
export class OrganizeRenameDto extends createZodDto(OrganizeRenameSchema) {}

export const OrganizeDeleteSchema = z
  .object({ assetIds: z.array(z.uuidv4()).max(5000).default([]), folders: z.array(FolderPath).max(500).default([]) })
  .refine(({ assetIds, folders }) => assetIds.length + folders.length > 0, 'Nothing to delete');
export class OrganizeDeleteDto extends createZodDto(OrganizeDeleteSchema) {}

export const RecycleIdsSchema = z.object({ ids: z.array(z.uuidv4()).min(1).max(500) });
export class RecycleIdsDto extends createZodDto(RecycleIdsSchema) {}

// something deleted, waiting in the recycle folder
export type RecycleItemDto = {
  id: string;
  kind: 'file' | 'folder';
  name: string;
  // where it was, and where it comes back to
  originalPath: string;
  deletedAt: Date;
  // when it is emptied for good
  purgeAt: string;
  // the clip (a file), or one clip in it (a folder), for a picture
  assetId: string | null;
  count: number;
  size: number;
};

// the folder is a path inside the footage folder; without one, uploads go to 上传/<date>
export const FootageUploadSchema = z.object({
  folder: FolderPath.optional(),
  name: z.string().min(1).max(1000),
});
export class FootageUploadDto extends createZodDto(FootageUploadSchema) {}
export type FootageUploadResultDto = { path: string; name: string; size: number };

export type FolderNode = { name: string; path: string; children: FolderNode[] };
export type FolderTreeDto = { roots: { label: string; path: string; children: FolderNode[] }[] };

// one result per clip (with its companions) or folder: each is done completely or not at all
export type OrganizeResultDto = {
  kind: 'file' | 'folder';
  // the clip, or the folder as it was
  id?: string;
  path: string;
  to: string;
  ok: boolean;
  error?: OrganizeError;
};
export type OrganizeResponseDto = { results: OrganizeResultDto[] };
