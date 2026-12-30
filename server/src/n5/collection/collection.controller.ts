import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import {
  CollectionAssetsDto,
  CollectionCreateDto,
  CollectionDetailDto,
  CollectionDto,
  CollectionUpdateDto,
} from 'src/n5/collection/collection.dto.js';
import { N5CollectionService } from 'src/n5/collection/collection.service.js';
import { UUIDParamDto } from 'src/validation.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/collections')
export class N5CollectionController {
  constructor(private service: N5CollectionService) {}

  @Get()
  @Authenticated()
  list(@Auth() auth: AuthDto): Promise<CollectionDto[]> {
    return this.service.list(auth);
  }

  @Post()
  @Authenticated()
  create(@Auth() auth: AuthDto, @Body() dto: CollectionCreateDto): Promise<CollectionDto> {
    return this.service.create(auth, dto);
  }

  @Get(':id')
  @Authenticated()
  get(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<CollectionDetailDto> {
    return this.service.get(auth, id);
  }

  @Patch(':id')
  @Authenticated()
  update(
    @Auth() auth: AuthDto,
    @Param() { id }: UUIDParamDto,
    @Body() dto: CollectionUpdateDto,
  ): Promise<CollectionDto> {
    return this.service.update(auth, id, dto);
  }

  @Delete(':id')
  @Authenticated()
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto): Promise<void> {
    return this.service.remove(auth, id);
  }

  @Put(':id/assets')
  @Authenticated()
  addAssets(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto, @Body() dto: CollectionAssetsDto) {
    return this.service.addAssets(auth, id, dto);
  }

  @Delete(':id/assets')
  @Authenticated()
  removeAssets(@Auth() auth: AuthDto, @Param() { id }: UUIDParamDto, @Body() dto: CollectionAssetsDto) {
    return this.service.removeAssets(auth, id, dto);
  }
}
