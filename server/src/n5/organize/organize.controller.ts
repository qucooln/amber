import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import {
  FolderCreateDto,
  FolderTreeDto,
  FootageUploadDto,
  FootageUploadResultDto,
  OrganizeDeleteDto,
  OrganizeMoveDto,
  OrganizeRenameDto,
  OrganizeResponseDto,
  OrganizeResultDto,
  RecycleIdsDto,
  RecycleItemDto,
} from 'src/n5/organize/organize.dto.js';
import { N5OrganizeService } from 'src/n5/organize/organize.service.js';
import { N5UploadService } from 'src/n5/organize/upload.service.js';
import { UUIDParamDto } from 'src/validation.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller()
export class N5OrganizeController {
  constructor(
    private service: N5OrganizeService,
    private uploadService: N5UploadService,
  ) {}

  @Get('n5/spaces/:id/folders')
  @Authenticated()
  getFolders(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<FolderTreeDto> {
    return this.service.tree(auth, id);
  }

  @Post('n5/spaces/:id/folders')
  @Authenticated()
  createFolder(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: FolderCreateDto,
  ): Promise<OrganizeResultDto> {
    return this.service.createFolder(auth, id, dto);
  }

  @Post('n5/spaces/:id/organize/move')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  move(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: OrganizeMoveDto,
  ): Promise<OrganizeResponseDto> {
    return this.service.move(auth, id, dto);
  }

  // into the recycle folder for 30 days (see N5OrganizeService.remove)
  @Post('n5/spaces/:id/organize/delete')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  remove(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: OrganizeDeleteDto,
  ): Promise<OrganizeResponseDto> {
    return this.service.remove(auth, id, dto);
  }

  // the file itself is the body (application/octet-stream), written as it arrives
  @Post('n5/spaces/:id/upload')
  @Authenticated()
  upload(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Query() dto: FootageUploadDto,
    @Req() request: Request,
  ): Promise<FootageUploadResultDto> {
    const length = Number(request.headers['content-length']);
    return this.uploadService.upload(auth, id, dto, request, Number.isFinite(length) ? length : undefined);
  }

  @Get('n5/spaces/:id/recycle')
  @Authenticated()
  getRecycle(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<RecycleItemDto[]> {
    return this.service.recycle(auth, id);
  }

  @Post('n5/spaces/:id/recycle/restore')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  restore(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: RecycleIdsDto,
  ): Promise<OrganizeResponseDto> {
    return this.service.restore(auth, id, dto);
  }

  @Post('n5/spaces/:id/recycle/purge')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  purge(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: RecycleIdsDto,
  ): Promise<OrganizeResponseDto> {
    return this.service.purgeNow(auth, id, dto);
  }

  @Post('n5/spaces/:id/organize/rename')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  rename(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: OrganizeRenameDto,
  ): Promise<OrganizeResultDto> {
    return this.service.rename(auth, id, dto);
  }
}
