import { Controller, Post, Get, Body, Query, Request, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { Public } from '../../common/decorators/public.decorator';
import { RequireRole } from '../../common/decorators/require-role.decorator';

/**
 * 인증 API.
 *
 * Throttle: 모듈에 short(10/1s) / medium(50/10s) / long(200/60s) 세 가지가
 * 정의되어 있다. 여기서는 short 를 더 좁게 덮어써서 가입/로그인 브루트포스를 막는다.
 * (ThrottlerGuard 는 전역 등록하지 않는다 — 일반 API 를 10req/s 로 제한하면
 *  화면 하나가 동시 요청을 여러 개 보낼 때 깨진다)
 */
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  // 가입: IP당 1분에 5회
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ short: { limit: 5, ttl: 60000 } })
  @Post('register')
  async register(
    @Body()
    body: {
      email: string;
      password: string;
      displayName: string;
      reason?: string;
      requestedRole?: string;
    },
    @Request() req: any,
  ) {
    return this.authService.register(body.email, body.password, body.displayName, {
      ip: req.ip,
      userAgent: req.headers?.['user-agent'],
      reason: body.reason,
      requestedRole: body.requestedRole,
    });
  }

  // 로그인: IP당 1분에 10회 — 브루트포스 방지
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  @Post('login')
  async login(@Body() body: { email: string; password: string }) {
    return this.authService.login(body.email, body.password);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ short: { limit: 20, ttl: 60000 } })
  @Post('refresh')
  async refresh(@Body() body: { refreshToken: string }) {
    return this.authService.refreshToken(body.refreshToken);
  }

  // 이메일 인증 (가입 후 링크)
  @Public()
  @UseGuards(ThrottlerGuard)
  @Throttle({ short: { limit: 10, ttl: 60000 } })
  @Post('verify-email')
  async verifyEmail(@Body() body: { token: string }) {
    return this.authService.verifyEmail(body.token);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@Request() req: any) {
    const roles = await this.authService.loadRoleNames(req.user.id);
    return { ...req.user, roles };
  }

  // ── 관리자: 가입 승인 큐 ──────────────────────────────
  @Get('registration-requests')
  @RequireRole(['super_admin', 'org_admin'])
  async registrationRequests(@Query('status') status?: string) {
    return this.authService.listRegistrationRequests(status || 'pending');
  }

  @Post('registration-requests/decide')
  @RequireRole(['super_admin', 'org_admin'])
  async decideRegistration(
    @Body() body: { requestId: string; decision: 'approved' | 'rejected'; comment?: string },
    @Request() req: any,
  ) {
    return this.authService.decideRegistration(
      body.requestId,
      body.decision,
      req.user.id,
      body.comment,
    );
  }
}
