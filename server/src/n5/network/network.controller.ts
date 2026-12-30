import { Controller, Get, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { Authenticated } from 'src/middleware/auth.guard.js';
import { clientAddress, isLanClient } from 'src/n5/network/network.js';

// n5: left out of the OpenAPI spec, so the generated spec and SDK stay identical to upstream. Whether this browser is at
// home (network.ts): what the web loads in its viewer, originals or previews, follows it. It changes nothing else.
@ApiExcludeController()
@Controller('n5/me/network')
export class N5NetworkController {
  @Get()
  @Authenticated()
  get(@Req() request: Request): { lan: boolean } {
    const local = request.headers['x-n5-local'];
    return {
      lan: isLanClient(
        clientAddress(request.headers['x-forwarded-for'], request.socket.remoteAddress),
        Array.isArray(local) ? local[0] : local,
      ),
    };
  }
}
