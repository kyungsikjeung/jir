import { RolesGuard } from './roles.guard';

function context(opts: {
  user?: any;
  params?: any;
  query?: any;
  body?: any;
  isPublic?: boolean;
  permission?: string | string[];
  role?: string | string[];
}) {
  const request = { user: opts.user, params: opts.params ?? {}, query: opts.query ?? {}, body: opts.body ?? {} };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => ({}),
    getClass: () => ({}),
    __request: request,
  } as any;
}

function reflector(opts: { isPublic?: boolean; permission?: any; role?: any }) {
  return {
    getAllAndOverride: jest.fn((key: string) => {
      if (key === 'isPublic') return opts.isPublic ?? false;
      if (key === 'requirePermission') return opts.permission;
      if (key === 'requireRole') return opts.role;
      return undefined;
    }),
  };
}

function prisma(spaceId: string | null = 's-uuid') {
  return {
    space: {
      findUnique: jest.fn().mockResolvedValue(spaceId ? { id: spaceId } : null),
    },
  };
}

function policy(canResult = true, roleNames: string[] = []) {
  return {
    can: jest.fn().mockResolvedValue(canResult),
    getUserRoles: jest.fn().mockResolvedValue(roleNames.map((name) => ({ name }))),
  };
}

describe('RolesGuard', () => {
  it('@Public 라우트는 통과한다', async () => {
    const guard = new RolesGuard(reflector({ isPublic: true }) as any, policy() as any, prisma() as any);
    await expect(guard.canActivate(context({ user: undefined }))).resolves.toBe(true);
  });

  it('권한/역할 요구가 없으면 인증만으로 통과한다', async () => {
    const p = policy();
    const guard = new RolesGuard(reflector({}) as any, p as any, prisma() as any);
    await expect(guard.canActivate(context({ user: { id: 'u1' } }))).resolves.toBe(true);
    expect(p.can).not.toHaveBeenCalled();
  });

  it('권한이 있으면 통과한다', async () => {
    const p = policy(true);
    const guard = new RolesGuard(
      reflector({ permission: 'space:create' }) as any,
      p as any,
      prisma() as any,
    );
    await expect(guard.canActivate(context({ user: { id: 'u1' } }))).resolves.toBe(true);
    expect(p.can).toHaveBeenCalledWith('u1', undefined, 'space:create');
  });

  it('권한이 없으면 403 을 던진다', async () => {
    const guard = new RolesGuard(
      reflector({ permission: 'space:create' }) as any,
      policy(false) as any,
      prisma() as any,
    );
    await expect(guard.canActivate(context({ user: { id: 'u1' } }))).rejects.toThrow(
      '권한이 없습니다.',
    );
  });

  it('공간 키(:key)를 실제 스페이스 UUID 로 변환한다', async () => {
    const p = policy(true);
    const guard = new RolesGuard(
      reflector({ permission: 'work_item:update' }) as any,
      p as any,
      prisma('space-uuid') as any,
    );
    await guard.canActivate(context({ user: { id: 'u1' }, params: { key: 'DEMO' } }));
    expect(p.can).toHaveBeenCalledWith('u1', 'space-uuid', 'work_item:update');
  });

  it('역할이 있으면 통과하고 없으면 403', async () => {
    const ok = new RolesGuard(
      reflector({ role: ['super_admin', 'org_admin'] }) as any,
      policy(true, ['org_admin']) as any,
      prisma() as any,
    );
    await expect(ok.canActivate(context({ user: { id: 'u1' } }))).resolves.toBe(true);

    const denied = new RolesGuard(
      reflector({ role: ['super_admin'] }) as any,
      policy(true, ['developer']) as any,
      prisma() as any,
    );
    await expect(denied.canActivate(context({ user: { id: 'u1' } }))).rejects.toThrow(
      '역할이 없습니다.',
    );
  });

  it('인증 사용자가 없으면 401 을 던진다', async () => {
    const guard = new RolesGuard(
      reflector({ permission: 'space:create' }) as any,
      policy() as any,
      prisma() as any,
    );
    await expect(guard.canActivate(context({ user: undefined }))).rejects.toThrow();
  });

  it('여러 권한을 나열하면 모두 있어야 한다 (AND)', async () => {
    const p = {
      can: jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false),
      getUserRoles: jest.fn(),
    };
    const guard = new RolesGuard(
      reflector({ permission: ['a:read', 'a:write'] }) as any,
      p as any,
      prisma() as any,
    );
    await expect(guard.canActivate(context({ user: { id: 'u1' } }))).rejects.toThrow();
  });
});
