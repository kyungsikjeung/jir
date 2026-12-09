import { Controller, Get, Post, Param, Body, Query, Req } from '@nestjs/common';
import { RequirementsService } from './requirements.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@Controller('spaces/:key/requirements')
export class RequirementsController {
  constructor(private requirementsService: RequirementsService) {}

  @Get()
  @RequirePermission('work_item:read')
  async findAll(@Param('key') key: string, @Query() filters: any) {
    return this.requirementsService.findAll(key, filters);
  }

  @Post()
  @RequirePermission('work_item:create')
  async create(@Param('key') key: string, @Body() body: any, @Req() req: any) {
    return this.requirementsService.create(key, body, req.user?.id || 'system');
  }
}
