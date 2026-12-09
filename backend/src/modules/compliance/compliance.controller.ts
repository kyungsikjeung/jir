import { Controller, Get, Put, Post, Param, Body, Req } from '@nestjs/common';
import { ComplianceService } from './compliance.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@Controller('spaces/:key/compliance')
export class ComplianceController {
  constructor(private complianceService: ComplianceService) {}

  @Get()
  @RequirePermission('compliance:read')
  async getSummary(@Param('key') key: string) {
    return this.complianceService.getSummary(key);
  }

  // ── 베이스라인 (형상관리) ──────────────────────────────────
  @Get('baselines')
  @RequirePermission('baseline:read')
  async getBaselines(@Param('key') key: string) {
    return this.complianceService.getBaselines(key);
  }

  @Post('baselines')
  @RequirePermission('baseline:create')
  async createBaseline(@Param('key') key: string, @Body() body: any, @Req() req: any) {
    return this.complianceService.createBaseline(key, body, req.user?.id || 'system');
  }

  @Post('baselines/:id/release')
  @RequirePermission('baseline:release')
  async releaseBaseline(@Param('id') id: string, @Req() req: any) {
    return this.complianceService.releaseBaseline(id, req.user?.id || 'system');
  }

  @Get(':processCode')
  @RequirePermission('compliance:read')
  async getProcessDetail(@Param('key') key: string, @Param('processCode') processCode: string) {
    return this.complianceService.getProcessDetail(key, processCode);
  }

  @Put('checklists/:id')
  @RequirePermission('compliance:update')
  async updateChecklist(@Param('id') id: string, @Body() body: any) {
    return this.complianceService.updateChecklist(id, body);
  }

  @Post('baselines/:id/lock')
  @RequirePermission('baseline:lock')
  async lockBaseline(
    @Param('key') key: string,
    @Param('id') id: string,
    @Body() body: any,
    @Req() req: any,
  ) {
    return this.complianceService.lockBaseline(key, id, {
      reason: body.reason,
      userId: req.user?.id || 'system',
    });
  }

  @Get('baselines/:id/diff')
  @RequirePermission('baseline:read')
  async getBaselineDiff(@Param('key') key: string, @Param('id') id: string) {
    return this.complianceService.getBaselineDiff(key, id);
  }

  @Post('assessments')
  @RequirePermission('compliance:assess')
  async createAssessment(@Param('key') key: string, @Body() body: any, @Req() req: any) {
    return this.complianceService.createAssessment(key, body, req.user?.id || 'system');
  }
}
