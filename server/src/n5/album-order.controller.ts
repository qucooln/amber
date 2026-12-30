import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import { AlbumOrderDto } from 'src/n5/album-order.dto.js';
import { AlbumOrderService } from 'src/n5/album-order.service.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream
@ApiExcludeController()
@Controller('n5/album-order')
export class AlbumOrderController {
  constructor(private service: AlbumOrderService) {}

  @Get()
  @Authenticated()
  getAlbumOrder(@Auth() auth: AuthDto): Promise<AlbumOrderDto> {
    return this.service.get(auth);
  }

  @Put()
  @Authenticated()
  setAlbumOrder(@Auth() auth: AuthDto, @Body() dto: AlbumOrderDto): Promise<AlbumOrderDto> {
    return this.service.set(auth, dto);
  }
}
