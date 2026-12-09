import { Controller, Get, Post, Param, Body, Query, Req } from '@nestjs/common';
import { TestsService } from './tests.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

/** 테스트 케이스/실행은 작업 항목 계열이므로 work_item 권한을 따른다. */
@Controller('spaces/:key/tests')
export class TestsController {
  constructor(private testsService: TestsService) {}

  @Get('cases')
  @RequirePermission('work_item:read')
  async findTestCases(@Param('key') key: string, @Query() filters: any) {
    return this.testsService.findTestCases(key, filters);
  }

  @Post('cases')
  @RequirePermission('work_item:create')
  async createTestCase(@Param('key') key: string, @Body() body: any, @Req() req: any) {
    return this.testsService.createTestCase(key, body, req.user?.id || 'system');
  }

  @Post('runs')
  @RequirePermission('work_item:update')
  async createTestRun(@Param('key') key: string, @Body() body: any, @Req() req: any) {
    return this.testsService.createTestRun(key, body, req.user?.id || 'system');
  }

  @Post('runs/:runId/results')
  @RequirePermission('work_item:update')
  async recordResult(@Param('runId') runId: string, @Body() body: any, @Req() req: any) {
    return this.testsService.recordTestResult(runId, body, req.user?.id || 'system');
  }
}
