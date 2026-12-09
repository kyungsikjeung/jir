import { PolicyService } from './policy.service';

function createPrismaMock() {
  return {
    spaceMember: { findMany: jest.fn(), findFirst: jest.fn() },
    userRole: { findMany: jest.fn(), findFirst: jest.fn() },
    role: { findMany: jest.fn(), count: jest.fn() },
    rolePermission: { findMany: jest.fn() },
    permission: { findMany: jest.fn(), count: jest.fn() },
    processWorkspace: { findFirst: jest.fn() },
    processAssignment: { findMany: jest.fn() },
    processAccessGrant: { findMany: jest.fn() },
  };
}

/**
 * 헬퍼: "역할 r1 이 권한 p1(code) 을 가진다" 상태를 목에 세팅한다.
 * PolicyService 는 role.findMany → rolePermission.findMany → permission.count 순으로 조회한다.
 */
function grant(
  prisma: ReturnType<typeof createPrismaMock>,
  opts: { isSuperAdmin?: boolean; hasPermission?: boolean } = {},
) {
  const { isSuperAdmin = false, hasPermission = true } = opts;
  prisma.role.findMany.mockResolvedValue([{ id: 'r1', isSuperAdmin }]);
  prisma.rolePermission.findMany.mockResolvedValue([{ roleId: 'r1', permissionId: 'p1' }]);
  prisma.permission.count.mockResolvedValue(hasPermission ? 1 : 0);
}

describe('PolicyService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: PolicyService;

  beforeEach(() => {
    prisma = createPrismaMock();
    prisma.userRole.findFirst.mockResolvedValue(null);
    prisma.spaceMember.findFirst.mockResolvedValue(null);
    prisma.role.count.mockResolvedValue(0);
    service = new PolicyService(prisma as any);
  });

  describe('can', () => {
    it('스페이스 멤버가 해당 권한을 가지면 true', async () => {
      prisma.userRole.findMany.mockResolvedValue([{ roleId: 'r1' }]);
      prisma.spaceMember.findMany.mockResolvedValue([{ roleId: 'r1' }]);
      grant(prisma, { hasPermission: true });

      const result = await service.can('u1', 's1', 'space:update');

      expect(result).toBe(true);
      // 전역 + 스페이스 역할을 한 번에 조회한다 (spaceId null 허용)
      expect(prisma.userRole.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ userId: 'u1' }),
        }),
      );
    });

    it('스페이스 멤버가 해당 권한을 가지지 않으면 false', async () => {
      prisma.userRole.findMany.mockResolvedValue([{ roleId: 'r1' }]);
      prisma.spaceMember.findMany.mockResolvedValue([{ roleId: 'r1' }]);
      grant(prisma, { hasPermission: false });

      const result = await service.can('u1', 's1', 'space:delete');

      expect(result).toBe(false);
    });

    it('역할이 전혀 없으면 false', async () => {
      prisma.userRole.findMany.mockResolvedValue([]);
      prisma.spaceMember.findMany.mockResolvedValue([]);

      const result = await service.can('u1', 's1', 'space:update');

      expect(result).toBe(false);
      // 역할이 없으면 permission 조회까지 가지 않는다 (불필요한 쿼리 방지)
      expect(prisma.permission.count).not.toHaveBeenCalled();
    });

    it('전역 역할(spaceId undefined) 권한도 확인한다', async () => {
      prisma.userRole.findMany.mockResolvedValue([{ roleId: 'r1' }]);
      grant(prisma, { hasPermission: true });

      const result = await service.can('u1', undefined, 'organization:manage');

      expect(result).toBe(true);
    });

    it('super_admin 은 권한 카탈로그와 무관하게 항상 true', async () => {
      prisma.userRole.findMany.mockResolvedValue([{ roleId: 'r1' }]);
      prisma.spaceMember.findMany.mockResolvedValue([]);
      prisma.role.findMany.mockResolvedValue([{ id: 'r1', isSuperAdmin: true }]);

      const result = await service.can('u1', 's1', 'anything:at_all');

      expect(result).toBe(true);
      expect(prisma.permission.count).not.toHaveBeenCalled();
    });

    it('스페이스에 등록되지 않은 전역 관리자도 스페이스 권한을 가진다', async () => {
      // 전역 역할만 있고 spaceMember 는 비어 있는 경우
      prisma.userRole.findMany.mockResolvedValue([{ roleId: 'r1' }]);
      prisma.spaceMember.findMany.mockResolvedValue([]);
      grant(prisma, { hasPermission: true });

      const result = await service.can('u1', 's1', 'work_item:update');

      expect(result).toBe(true);
    });
  });

  describe('canAccessSpace', () => {
    it('전역 org_admin 은 멤버가 아니어도 접근 가능', async () => {
      prisma.userRole.findMany.mockResolvedValue([{ roleId: 'r1' }]);
      prisma.role.count.mockResolvedValue(1);
      prisma.spaceMember.findFirst.mockResolvedValue(null);

      await expect(service.canAccessSpace('u1', 's1')).resolves.toBe(true);
    });

    it('스페이스 멤버면 접근 가능', async () => {
      prisma.userRole.findMany.mockResolvedValue([]);
      prisma.spaceMember.findFirst.mockResolvedValue({ userId: 'u1' });

      await expect(service.canAccessSpace('u1', 's1')).resolves.toBe(true);
    });

    it('아무 관계도 없으면 접근 불가', async () => {
      prisma.userRole.findMany.mockResolvedValue([]);
      prisma.spaceMember.findFirst.mockResolvedValue(null);
      prisma.userRole.findFirst.mockResolvedValue(null);

      await expect(service.canAccessSpace('u1', 's1')).resolves.toBe(false);
    });
  });

  describe('canProcess', () => {
    it('프로세스 할당 사용자가 해당 프로세스 권한을 가지면 true', async () => {
      prisma.processWorkspace.findFirst.mockResolvedValue({
        id: 'ws1',
        spaceId: 's1',
        processCode: 'SYS.2',
      });
      // 0) 스페이스 차원 권한은 없음
      prisma.userRole.findMany.mockResolvedValue([]);
      prisma.spaceMember.findMany.mockResolvedValue([]);
      // 1) 프로세스 할당
      prisma.processAssignment.findMany.mockResolvedValue([
        { workspaceId: 'ws1', userId: 'u1', roleId: 'r1', isPrimary: true },
      ]);
      grant(prisma, { hasPermission: true });

      const result = await service.canProcess('u1', 's1', 'SYS.2', 'process:assign');

      expect(result).toBe(true);
    });

    it('프로세스 접근 권한(ProcessAccessGrant)이 있으면 true', async () => {
      prisma.processWorkspace.findFirst.mockResolvedValue({
        id: 'ws1',
        spaceId: 's1',
        processCode: 'SYS.2',
      });
      prisma.userRole.findMany.mockResolvedValue([]);
      prisma.spaceMember.findMany.mockResolvedValue([]);
      prisma.processAssignment.findMany.mockResolvedValue([]);
      prisma.processAccessGrant.findMany.mockResolvedValue([
        { workspaceId: 'ws1', userId: 'u1', permission: 'view' },
      ]);

      const result = await service.canProcess('u1', 's1', 'SYS.2', 'process:read');

      expect(result).toBe(true);
    });

    it('프로세스 워크스페이스가 없으면 false', async () => {
      prisma.processWorkspace.findFirst.mockResolvedValue(null);

      const result = await service.canProcess('u1', 's1', 'NOPE', 'process:read');

      expect(result).toBe(false);
    });
  });
});
