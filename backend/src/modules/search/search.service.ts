import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface SearchHit {
  id: string;
  type: 'work_item' | 'document';
  key: string;
  title: string;
  spaceKey?: string;
  status?: string;
  url: string;
  score: number;
}

/**
 * 전역 검색.
 *
 * Meilisearch 를 쓰지 않는다. 무료 인프라에서 Meilisearch 컨테이너를 항상 띄우기
 * 어렵고, 없을 때 /api/search 가 500 으로 죽어서 UI 에서 검색을 못 쓰는 상태였다.
 * PostgreSQL 의 ILIKE + 간단한 스코어링으로 충분히 빠르고(수천 건 규모) 의존성이 없다.
 *
 * 문서는 별도 테이블이 아니라 work_item 중 typeId 가 'page' 인 항목이다.
 * (documents.service.ts 의 getTree 참고) 그래서 한 번의 쿼리로 둘 다 찾고
 * 타입만 구분한다.
 *
 * 스코어링:
 *  - 키 완전일치 100 / 키 접두 70 / 키 포함 50
 *  - 제목 완전일치 80 / 제목 접두 60 / 제목 포함 40
 *  - 본문 포함 10
 * → "DEMO-1" 을 검색하면 "DEMO-10" 보다 "DEMO-1" 이 먼저 나온다.
 */
@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  private score(
    text: string | null | undefined,
    q: string,
    exact: number,
    prefix: number,
    contains: number,
  ): number {
    if (!text) return 0;
    const t = text.toLowerCase();
    const s = q.toLowerCase();
    if (t === s) return exact;
    if (t.startsWith(s)) return prefix;
    if (t.includes(s)) return contains;
    return 0;
  }

  async search(
    query: string,
    spaceFilter?: string | string[],
    limit = 30,
  ): Promise<{ query: string; hits: SearchHit[]; total: number }> {
    const q = (query ?? '').trim();
    if (q.length < 1) return { query: q, hits: [], total: 0 };

    const MAX = Math.min(Number(limit) || 30, 100);

    // spaceFilter: 단일 ID(문자열) | 접근 가능한 ID 배열 | undefined(전체)
    let spaceWhere: any = {};
    if (typeof spaceFilter === 'string') spaceWhere = { spaceId: spaceFilter };
    else if (Array.isArray(spaceFilter)) {
      if (spaceFilter.length === 0) return { query: q, hits: [], total: 0 };
      spaceWhere = { spaceId: { in: spaceFilter } };
    }

    const items = await this.prisma.workItem.findMany({
      where: {
        ...spaceWhere,
        OR: [
          { key: { contains: q, mode: 'insensitive' } },
          { title: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        key: true,
        title: true,
        status: true,
        description: true,
        spaceId: true,
        typeId: true,
      },
      take: MAX * 2,
    });

    // 문서(page) 판별 — WorkItem 에 type 관계가 없어 typeId 로 따로 조회한다
    const typeIds = Array.from(new Set(items.map((i) => i.typeId)));
    const pageTypeIds = new Set(
      typeIds.length
        ? (
            await this.prisma.workItemType.findMany({
              where: { id: { in: typeIds }, name: 'page' },
              select: { id: true },
            })
          ).map((t) => t.id)
        : [],
    );

    const spaceIds = Array.from(new Set(items.map((i) => i.spaceId).filter(Boolean) as string[]));
    const spaces = spaceIds.length
      ? await this.prisma.space.findMany({
          where: { id: { in: spaceIds } },
          select: { id: true, key: true },
        })
      : [];
    const spaceKeyById = new Map(spaces.map((s) => [s.id, s.key]));

    const hits: SearchHit[] = [];

    for (const it of items) {
      const sk = spaceKeyById.get(it.spaceId);
      const isPage = pageTypeIds.has(it.typeId);
      const score =
        this.score(it.key, q, 100, 70, 50) +
        this.score(it.title, q, 80, 60, 40) +
        this.score(it.description, q, 0, 0, 10);
      hits.push({
        id: it.id,
        type: isPage ? 'document' : 'work_item',
        key: isPage ? '' : it.key,
        title: it.title,
        status: it.status,
        spaceKey: sk,
        url: sk
          ? isPage
            ? `/spaces/${sk}/docs/${it.id}`
            : `/spaces/${sk}/issues/${it.key}`
          : '/spaces',
        score,
      });
    }

    hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
    return { query: q, hits: hits.slice(0, MAX), total: hits.length };
  }

  async suggest(prefix: string, spaceFilter?: string | string[]): Promise<string[]> {
    const { hits } = await this.search(prefix, spaceFilter, 6);
    return hits.map((h) => (h.key ? `${h.key} ${h.title}` : h.title));
  }
}
