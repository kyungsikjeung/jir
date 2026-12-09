import { ForbiddenException } from '@nestjs/common';
import { McpService } from './mcp.service';

function prismaMock() {
  return {
    space: { findUnique: jest.fn(), findMany: jest.fn() },
    workItem: { findFirst: jest.fn(), findUnique: jest.fn(), findMany: jest.fn() },
  };
}

function policyMock(allow: boolean) {
  return {
    can: jest.fn().mockResolvedValue(allow),
    canAccessSpace: jest.fn().mockResolvedValue(allow),
  };
}

async function run(service: McpService, name: string, args: any, user: any) {
  const res: any = await (service as any).executeTool(name, args, user);
  return res;
}

describe('McpService 권한 검사', () => {
  it('인증 사용자가 없으면 도구를 실행하지 않는다', async () => {
    const prisma = prismaMock();
    const policy = policyMock(true);
    const service = new McpService(prisma as any, policy as any);

    const res = await run(service, 'alm_create_issue', { spaceKey: 'DEMO', title: 'x' }, undefined);

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('인증');
    expect(prisma.space.findUnique).not.toHaveBeenCalled();
  });

  it('권한이 없으면 403 성격의 오류를 반환한다 (이슈 생성)', async () => {
    const prisma = prismaMock();
    prisma.space.findUnique.mockResolvedValue({ id: 's1' });
    // workItem.create 는 모킹하지 않았다 — 호출되면 테스트가 실패한다
    const service = new McpService(prisma as any, policyMock(false) as any);

    const res = await run(service, 'alm_create_issue', { spaceKey: 'DEMO', title: 'x' }, { id: 'u1' });

    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('권한이 없습니다');
  });

  it('존재하지 않는 스페이스 키는 거부한다 (기본 거부)', async () => {
    const prisma = prismaMock();
    prisma.space.findUnique.mockResolvedValue(null);
    const policy = policyMock(true);
    const service = new McpService(prisma as any, policy as any);

    const res = await run(service, 'alm_search_issues', { spaceKey: 'NOPE' }, { id: 'u1' });

    expect(res.isError).toBe(true);
    expect(policy.can).not.toHaveBeenCalled();
  });

  it('이슈 키의 스페이스를 역추적해 권한을 검사한다', async () => {
    const prisma = prismaMock();
    prisma.workItem.findFirst.mockResolvedValue({ spaceId: 's1' });
    const policy = policyMock(true);
    const service = new McpService(prisma as any, policy as any);

    await (service as any).authorize('alm_update_issue', { key: 'DEMO-1' }, { id: 'u1' });

    expect(policy.can).toHaveBeenCalledWith('u1', 's1', 'work_item:update');
  });

  it('스페이스를 특정할 수 없는 도구는 거부한다', async () => {
    const service = new McpService(prismaMock() as any, policyMock(true) as any);

    await expect(
      (service as any).authorize('alm_get_issue', {}, { id: 'u1' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('접근 가능한 스페이스만 목록에 포함한다', async () => {
    const prisma = prismaMock();
    prisma.space.findMany.mockResolvedValue([
      { id: 's1', key: 'DEMO' },
      { id: 's2', key: 'SECRET' },
    ]);
    const policy = {
      can: jest.fn(),
      canAccessSpace: jest.fn(async (_u: string, id: string) => id === 's1'),
    };
    const service = new McpService(prisma as any, policy as any);

    const spaces = await (service as any).listAccessibleSpaces({ id: 'u1' });

    expect(spaces.map((s: any) => s.key)).toEqual(['DEMO']);
  });
});
