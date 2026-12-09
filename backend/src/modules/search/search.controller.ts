import { Controller, Get, Query, Request, ForbiddenException } from '@nestjs/common';
import { SearchService } from './search.service';
import { PolicyService } from '../auth/policy.service';
import { PrismaService } from '../../prisma/prisma.service';

@Controller('search')
export class SearchController {
  constructor(
    private searchService: SearchService,
    private policy: PolicyService,
    private prisma: PrismaService,
  ) {}

  /**
   * 전역 검색.
   * GET /api/search?q=DEMO-1&spaceKey=DEMO&limit=30
   *
   * 권한: @RequirePermission 을 쓰지 않는 이유 —
   *  데코레이터 방식은 spaceId 를 라우트에서 찾지 못하면 "전역 역할만" 평가해서
   *  스페이스 멤버(개발자/테스터)가 자기 프로젝트 검색을 못 하게 된다.
   *  검색은 "내가 접근 가능한 스페이스" 범위로 결과를 필터링하는 것이 올바르다.
   */
  @Get()
  async search(
    @Request() req: any,
    @Query('q') q: string,
    @Query('spaceKey') spaceKey?: string,
    @Query('limit') limit?: number,
  ) {
    const userId = req.user?.id;
    const spaceId = await this.resolveAccessibleSpaceId(userId, spaceKey);
    return this.searchService.search(q, spaceId, limit);
  }

  @Get('suggest')
  async suggest(
    @Request() req: any,
    @Query('q') q: string,
    @Query('spaceKey') spaceKey?: string,
  ) {
    const userId = req.user?.id;
    const spaceId = await this.resolveAccessibleSpaceId(userId, spaceKey);
    return this.searchService.suggest(q, spaceId);
  }

  /** spaceKey 가 주어지면 접근 권한을 검증하고, 없으면 접근 가능한 스페이스 ID 목록을 만든다. */
  private async resolveAccessibleSpaceId(userId: string, spaceKey?: string): Promise<string | string[] | undefined> {
    if (spaceKey) {
      const space = await this.prisma.space.findUnique({ where: { key: spaceKey }, select: { id: true } });
      if (!space) throw new ForbiddenException('접근할 수 없는 스페이스입니다.');
      const ok = await this.policy.canAccessSpace(userId, space.id);
      if (!ok) throw new ForbiddenException('접근할 수 없는 스페이스입니다.');
      return space.id;
    }

    const all = await this.prisma.space.findMany({ select: { id: true } });
    const allowed: string[] = [];
    for (const s of all) {
      if (await this.policy.canAccessSpace(userId, s.id)) allowed.push(s.id);
    }
    return allowed;
  }
}
