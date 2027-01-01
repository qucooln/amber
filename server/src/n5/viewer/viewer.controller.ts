import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  applyDecorators,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { resolve } from 'node:path';
import { Endpoint, HistoryBuilder } from 'src/decorators.js';
import type { AuthDto } from 'src/dtos/auth.dto.js';
import { ImmichCookie } from 'src/enum.js';
import { Auth, Authenticated } from 'src/middleware/auth.guard.js';
import {
  ViewerArchiveDto,
  ViewerAssetDto,
  ViewerLoginDto,
  ViewerPageDto,
  ViewerPreviewDto,
  ViewerSaveDto,
  ViewerVersionDto,
} from 'src/n5/viewer/viewer.dto.js';
import { N5ViewerService } from 'src/n5/viewer/viewer.service.js';
import { asStreamableFile } from 'src/utils/file.js';
import { isCrossOriginRequest } from 'src/utils/request.js';

const cookieName = 'amber_viewer_session';
const cookieOptions = (request: Request) => ({
  path: '/api/n5/viewer',
  httpOnly: true,
  secure: request.secure,
  sameSite: 'strict' as const,
});
const session = (request: Request, logout = false): string | undefined => {
  if (isCrossOriginRequest(request.headers, 'POST')) {
    throw new ForbiddenException();
  }
  // Never present a restricted gallery in a browser that still has full library access.
  if (!logout && request.cookies?.[ImmichCookie.AccessToken]) {
    throw new ForbiddenException('Sign out of the regular account first');
  }
  const token: unknown = request.cookies?.[cookieName];
  return typeof token === 'string' ? token : undefined;
};
const ViewerEndpoint = (summary: string) =>
  applyDecorators(
    Header('Cache-Control', 'private, no-store'),
    Endpoint({ summary, description: summary, history: new HistoryBuilder().added('v4').internal('v4') }),
  );

@ApiExcludeController()
@Controller('n5/viewer')
export class N5ViewerController {
  constructor(private service: N5ViewerService) {}

  @Get('admin')
  @Authenticated({ admin: true })
  @ViewerEndpoint('List restricted accounts and owned albums')
  list(@Auth() auth: AuthDto) {
    return this.service.list(auth);
  }

  @Post('admin/preview')
  @Authenticated({ admin: true })
  @HttpCode(HttpStatus.OK)
  @ViewerEndpoint('Preview a restricted library')
  preview(@Auth() auth: AuthDto, @Body() dto: ViewerPreviewDto) {
    return this.service.preview(auth, dto);
  }

  @Post('admin/save')
  @Authenticated({ admin: true })
  @HttpCode(HttpStatus.OK)
  @ViewerEndpoint('Apply a reviewed viewer policy')
  save(@Auth() auth: AuthDto, @Body() dto: ViewerSaveDto) {
    return this.service.save(auth, dto);
  }

  @Post('login')
  @Authenticated({ public: true })
  @HttpCode(HttpStatus.OK)
  @ViewerEndpoint('Start a restricted gallery session')
  async login(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body() dto: ViewerLoginDto) {
    const { token, account } = await this.service.login(dto, request.ip ?? '', session(request));
    response.cookie(cookieName, token, { ...cookieOptions(request), maxAge: 30 * 24 * 60 * 60 * 1000 });
    return account;
  }

  @Post('logout')
  @Authenticated({ public: true })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ViewerEndpoint('End a restricted gallery session')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.service.logout(session(request, true));
    response.clearCookie(cookieName, cookieOptions(request));
  }

  @Get('me')
  @Authenticated({ public: true })
  @ViewerEndpoint('Refresh restricted gallery permissions')
  me(@Req() request: Request) {
    return this.service.me(session(request));
  }

  @Get('items')
  @Authenticated({ public: true })
  @ViewerEndpoint('List authorized gallery items')
  items(@Req() request: Request, @Query() query: ViewerPageDto) {
    return this.service.items(session(request), query);
  }

  @Post('archive')
  @HttpCode(HttpStatus.OK)
  @Authenticated({ public: true })
  @ViewerEndpoint('Download authorized originals as an archive')
  async archive(@Req() request: Request, @Query() query: ViewerVersionDto, @Body() dto: ViewerArchiveDto) {
    return asStreamableFile(await this.service.archive(session(request), query, dto));
  }

  @Get('media/:id/:kind')
  @Authenticated({ public: true })
  @ViewerEndpoint('Serve approved gallery media')
  async media(
    @Req() request: Request,
    @Res() response: Response,
    @Query() query: ViewerVersionDto,
    @Param() params: ViewerAssetDto,
  ) {
    const file = await this.service.file(session(request), query, params);
    response.set('Content-Type', file.type);
    response.set('X-Content-Type-Options', 'nosniff');
    if (file.download) {
      response.attachment(file.download);
      response.set('Content-Type', file.type);
    }
    response.sendFile(resolve(file.path), { dotfiles: 'allow', cacheControl: false, lastModified: false }, (error) => {
      if (!error || response.writableEnded || response.destroyed) {
        return;
      }
      if (response.headersSent) {
        response.destroy();
        return;
      }
      response.status('status' in error && error.status === 416 ? 416 : 404).end();
    });
  }
}
