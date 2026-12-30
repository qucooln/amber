import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import {
  ExportsDto,
  ProjectCreateDto,
  ProjectDetailDto,
  ProjectDto,
  ProjectExportDto,
  ProjectExportResultDto,
  ProjectFilesDeleteDto,
} from 'src/n5/project/project.dto.js';
import { N5ProjectService } from 'src/n5/project/project.service.js';
import { UUIDParamDto } from 'src/validation.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/projects')
export class N5ProjectController {
  constructor(private service: N5ProjectService) {}

  @Get()
  @Authenticated()
  list(@Auth() auth: AuthDto): Promise<ProjectDto[]> {
    return this.service.list(auth);
  }

  @Post()
  @Authenticated()
  create(@Auth() auth: AuthDto, @Body() dto: ProjectCreateDto): Promise<ProjectDto> {
    return this.service.create(auth, dto);
  }

  // what is being exported, and what finished in the last minutes
  @Get('exports')
  @Authenticated()
  exports(): Promise<ExportsDto> {
    return this.service.exports();
  }

  @Post('exports/cancel')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  cancel(): Promise<{ cancelled: number }> {
    return this.service.cancel();
  }

  @Get(':id')
  @Authenticated()
  get(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<ProjectDetailDto> {
    return this.service.get(auth, id);
  }

  @Post(':id/export')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  export(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: ProjectExportDto,
  ): Promise<ProjectExportResultDto> {
    return this.service.export(auth, id, dto);
  }

  @Post(':id/files/delete')
  @Authenticated()
  @HttpCode(HttpStatus.OK)
  deleteFiles(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: ProjectFilesDeleteDto,
  ): Promise<{ deleted: number }> {
    return this.service.deleteFiles(auth, id, dto);
  }
}
