import { CanActivate, ExecutionContext, Injectable, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator';
import { REQUIRE_ROLE_KEY } from '../decorators/require-role.decorator';
import { PolicyService } from '../../modules/auth/policy.service';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * 역할/권한 가드 (전역 APP_GUARD 두 번째).
 *
 * 동작:
 *  - @Public() 이면 통과
 *  - 데코레이터가 없으면 통과 (JwtAuthGuard 가 이미 인증을 끝냈다)
 *  - @RequirePermission('code') → PolicyService.can 으로 확인, 실패 시 403
 *  - @RequireRole('name')      → 사용자 역할 이름 확인, 실패 시 403
 *
 * 주의: JwtAuthGuard 다음에 실행되므로 여기서 JWT 를 다시 검증하지 않는다.
 * (예전 구현은 AuthGuard('jwt') 를 상속해 매 요청마다 인증을 두 번 했다)
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private policy: PolicyService,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requirePermission = this.reflector.getAllAndOverride<string | string[]>(
      REQUIRE_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requireRole = this.reflector.getAllAndOverride<string | string[]>(
      REQUIRE_ROLE_KEY,
      [context.getHandler(), context.getClass()],
    );

    // 권한/역할 요구가 없으면 인증만으로 충분하다.
    if (!requirePermission && !requireRole) return true;

    const request = context.switchToHttp().getRequest();
    const user = request.user as { id?: string } | undefined;
    if (!user?.id) throw new UnauthorizedException();

    const spaceId = await this.resolveSpaceId(request);

    if (requirePermission) {
      const codes = Array.isArray(requirePermission) ? requirePermission : [requirePermission];
      const results = await Promise.all(codes.map((c) => this.policy.can(user.id!, spaceId, c)));
      // 여러 개를 나열하면 "모두" 필요하다고 본다 (AND). 하나만 쓰는 경우가 대부분.
      if (!results.every(Boolean)) throw new ForbiddenException('권한이 없습니다.');
    }

    if (requireRole) {
      const names = Array.isArray(requireRole) ? requireRole : [requireRole];
      const roles = await this.policy.getUserRoles(user.id, spaceId);
      const has = roles.some((r: any) => names.includes(r.name));
      if (!has) throw new ForbiddenException('역할이 없습니다.');
    }
    return true;
  }

  /**
   * 라우트 파라미터에서 스페이스를 찾는다.
   * 컨트롤러는 대부분 `:key`(스페이스 키)를 쓰고 일부는 `:spaceId`(UUID)를 쓴다.
   * 키를 그대로 PolicyService 에 넘기면 항상 false 가 되므로 여기서 UUID 로 변환한다.
   */
  private async resolveSpaceId(request: any): Promise<string | undefined> {
    const direct = request.params?.spaceId ?? request.query?.spaceId ?? request.body?.spaceId;
    if (direct && typeof direct === 'string' && direct.length > 20) return direct;

    const key =
      request.params?.key ??
      request.params?.spaceKey ??
      (typeof direct === 'string' ? direct : undefined);
    if (!key) return undefined;

    const space = await this.prisma.space.findUnique({
      where: { key },
      select: { id: true },
    });
    return space?.id;
  }
}
