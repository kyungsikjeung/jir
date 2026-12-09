import { Controller, Get, Post, Put, Delete, Param, Body, Req } from '@nestjs/common';
import { DocumentsService } from './documents.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@Controller('spaces/:key/docs')
export class DocumentsController {
  constructor(private documentsService: DocumentsService) {}

  @Get()
  @RequirePermission('document:read')
  async getTree(@Param('key') key: string) {
    return this.documentsService.getTree(key);
  }

  @Post()
  @RequirePermission('document:create')
  async createPage(@Param('key') key: string, @Body() body: any, @Req() req: any) {
    return this.documentsService.createPage(key, body, req.user?.id || 'system');
  }

  @Get(':pageId')
  @RequirePermission('document:read')
  async getPage(@Param('pageId') pageId: string) {
    return this.documentsService.getPage(pageId);
  }

  @Put(':pageId')
  @RequirePermission('document:update')
  async updatePage(@Param('pageId') pageId: string, @Body() body: any, @Req() req: any) {
    return this.documentsService.updatePage(pageId, body, req.user?.id || 'system');
  }

  @Delete(':pageId')
  @RequirePermission('document:delete')
  async deletePage(@Param('pageId') pageId: string) {
    await this.documentsService.deletePage(pageId);
    return { success: true };
  }

  @Get(':pageId/versions')
  @RequirePermission('document:read')
  async getVersions(@Param('pageId') pageId: string) {
    return this.documentsService.getVersions(pageId);
  }
}
