import { SearchService } from './search.service';

function prismaMock(items: any[], pageTypeIds: string[] = []) {
  return {
    workItem: { findMany: jest.fn().mockResolvedValue(items) },
    workItemType: {
      findMany: jest.fn().mockResolvedValue(pageTypeIds.map((id) => ({ id }))),
    },
    space: {
      findMany: jest.fn().mockResolvedValue([{ id: 's1', key: 'DEMO' }]),
    },
  };
}

describe('SearchService', () => {
  it('빈 검색어는 즉시 빈 결과를 준다 (DB 조회 없음)', async () => {
    const prisma = prismaMock([]);
    const service = new SearchService(prisma as any);
    const res = await service.search('   ');
    expect(res.hits).toEqual([]);
    expect(prisma.workItem.findMany).not.toHaveBeenCalled();
  });

  it('DEMO-1 이 DEMO-10 보다 먼저 정렬된다 (점수 기반)', async () => {
    const prisma = prismaMock([
      { id: 'a', key: 'DEMO-10', title: '하위 문서 테스트', status: 'open', description: null, spaceId: 's1', typeId: 't1' },
      { id: 'b', key: 'DEMO-1', title: '시스템 요구사항', status: 'open', description: null, spaceId: 's1', typeId: 't1' },
    ]);
    const service = new SearchService(prisma as any);
    const res = await service.search('DEMO-1');
    expect(res.hits[0].key).toBe('DEMO-1');
    expect(res.hits[0].score).toBeGreaterThan(res.hits[1].score);
  });

  it('page 타입은 문서로 분류하고 /docs/ URL 을 만든다', async () => {
    const prisma = prismaMock(
      [{ id: 'p1', key: 'DEMO-9', title: '설계 문서', status: 'open', description: null, spaceId: 's1', typeId: 'page-t' }],
      ['page-t'],
    );
    const service = new SearchService(prisma as any);
    const res = await service.search('설계');
    expect(res.hits[0].type).toBe('document');
    expect(res.hits[0].url).toBe('/spaces/DEMO/docs/p1');
  });

  it('접근 가능한 스페이스가 없으면 결과가 비어 있다', async () => {
    const prisma = prismaMock([]);
    const service = new SearchService(prisma as any);
    const res = await service.search('DEMO', []);
    expect(res.hits).toEqual([]);
    expect(prisma.workItem.findMany).not.toHaveBeenCalled();
  });

  it('스페이스 필터를 쿼리에 적용한다', async () => {
    const prisma = prismaMock([]);
    const service = new SearchService(prisma as any);
    await service.search('x', 'space-id-1');
    expect(prisma.workItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ spaceId: 'space-id-1' }),
      }),
    );
  });
});
