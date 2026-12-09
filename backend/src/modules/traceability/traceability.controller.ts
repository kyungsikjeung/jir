import { Controller, Get, Post, Delete, Param, Body, Query, Request } from '@nestjs/common';
import { TraceabilityService } from './traceability.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@Controller('spaces/:key/trace')
export class TraceabilityController {
  constructor(private traceabilityService: TraceabilityService) {}

  @Get()
  @RequirePermission('trace:read')
  async getMatrix(@Param('key') key: string) {
    return this.traceabilityService.getMatrix(key);
  }

  @Get('coverage')
  @RequirePermission('trace:read')
  async getCoverage(@Param('key') key: string) {
    return this.traceabilityService.getCoverage(key);
  }

  @Get('suspect')
  @RequirePermission('trace:read')
  async getSuspectLinks(@Param('key') key: string) {
    return this.traceabilityService.getSuspectLinks(key);
  }

  @Get('links')
  @RequirePermission('trace:read')
  async getLinks(@Param('key') key: string, @Query('itemId') itemId: string) {
    return this.traceabilityService.getLinks(key, itemId);
  }

  /** 링크 생성자·해결자는 인증된 사용자로 강제 (body 위조 방지) */
  @Post('links')
  @RequirePermission('trace:manage')
  async createLink(@Body() body: any, @Request() req: any) {
    return this.traceabilityService.createLink(body, req.user?.id);
  }

  @Post('suspect/:id/resolve')
  @RequirePermission('trace:manage')
  async resolveSuspect(
    @Param('id') id: string,
    @Body() body: { resolution: string },
    @Request() req: any,
  ) {
    return this.traceabilityService.resolveSuspect(id, body.resolution, req.user?.id);
  }

  @Delete('links/:id')
  @RequirePermission('trace:manage')
  async deleteLink(@Param('id') id: string) {
    return this.traceabilityService.deleteLink(id);
  }
}
