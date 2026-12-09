import { Controller, Get, Post, Param, Body, Query, Req } from '@nestjs/common';
import { StakeholdersService } from './stakeholders.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@Controller()
export class StakeholdersController {
  constructor(private stakeholdersService: StakeholdersService) {}

  @Get('admin/stakeholders/types')
  @RequirePermission('user:read')
  async getTypes() {
    return this.stakeholdersService.getTypes();
  }

  @Get('admin/stakeholders/organizations')
  @RequirePermission('user:read')
  async getOrganizations(@Query() query: any) {
    return this.stakeholdersService.getOrganizations(query.orgId);
  }

  @Post('admin/stakeholders/invitations')
  @RequirePermission('user:invite')
  async invite(@Body() body: any, @Req() req: any) {
    return this.stakeholdersService.invite(body, req.user?.id || 'system');
  }

  /** 외부 이해관계자 포털 — 스페이스 열람 권한이 있어야 자기 스페이스만 볼 수 있다. */
  @Get('portal/:spaceKey')
  @RequirePermission('space:read')
  async getPortalDashboard(@Param('spaceKey') spaceKey: string, @Req() req: any) {
    return this.stakeholdersService.getPortalDashboard(spaceKey, req.user?.id || 'system');
  }
}
