import { Controller, Post, Get, Body } from '@nestjs/common';
import { GitService } from './git.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { Public } from '../../common/decorators/public.decorator';

@Controller('git')
export class GitController {
  constructor(private gitService: GitService) {}

  /**
   * Git 공급자(GitHub/GitLab)가 호출하는 웹훅.
   * 공급자는 JWT를 보낼 수 없으므로 @Public 이다. 대신 실제 구현 시
   * 공유 시크릿(HMAC) 검증이 선행되어야 한다 — 지금은 스텁이라 아무 것도 하지 않는다.
   */
  @Post('webhook')
  @Public()
  async handleWebhook(@Body() body: any) {
    return this.gitService.handleWebhook(body);
  }

  @Get('connections')
  @RequirePermission('space:read')
  async getConnections() {
    return this.gitService.getConnections();
  }

  @Post('connections')
  @RequirePermission('space:manage_settings')
  async createConnection(@Body() body: any) {
    return this.gitService.createConnection(body);
  }
}
