import { AuditService } from './audit.service';

function createPrismaMock() {
  return {
    auditLog: {
      findFirst: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
    },
  };
}

function computeHashV2(data: any): string {
  const crypto = require('crypto');
  // v3: 저장 형태(문자열)로 정규화한다.
  const toStored = (v: any) => (v === undefined || v === null ? null : typeof v === 'string' ? v : JSON.stringify(v));
  const payload = JSON.stringify({
    previousHash: data.previousHash ?? null,
    entityType: data.entityType,
    entityId: data.entityId,
    action: data.action,
    actorId: data.actorId ?? null,
    oldValue: toStored(data.oldValue),
    newValue: toStored(data.newValue),
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function computeHashV1(data: any): string {
  const crypto = require('crypto');
  // 레거시 규칙(v1): 식별 필드만 사용해 해시
  const payload = JSON.stringify({
    previousHash: data.previousHash,
    entityType: data.entityType,
    entityId: data.entityId,
    action: data.action,
    actorId: data.actorId,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

describe('AuditService', () => {
  let prisma: ReturnType<typeof createPrismaMock>;
  let service: AuditService;

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new AuditService(prisma as any);
  });

  it('첫 로그 는 previousHash 가 null 이다', async () => {
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 'log-1' });

    await service.log({
      entityType: 'work_item',
      entityId: 'wi-1',
      action: 'create',
      actorId: 'u1',
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          previousHash: null,
        }),
      }),
    );
  });

  it('두 번째 로그 는 이전 chainHash 를 previousHash 로 갖는다', async () => {
    prisma.auditLog.findFirst.mockResolvedValue({ chainHash: 'prev-hash' });
    prisma.auditLog.create.mockResolvedValue({ id: 'log-2' });

    await service.log({
      entityType: 'work_item',
      entityId: 'wi-1',
      action: 'update',
      actorId: 'u1',
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          previousHash: 'prev-hash',
        }),
      }),
    );
  });

  it('로그 생성 시 chainHash 가 계산되어 저장된다', async () => {
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 'log-1' });

    await service.log({
      entityType: 'work_item',
      entityId: 'wi-1',
      action: 'create',
      actorId: 'u1',
      oldValue: null,
      newValue: { title: 'Hello' },
    });

    const createCall = prisma.auditLog.create.mock.calls[0][0];
    const expectedHash = computeHashV2({
      previousHash: null,
      entityType: 'work_item',
      entityId: 'wi-1',
      action: 'create',
      actorId: 'u1',
      oldValue: null,
      newValue: { title: 'Hello' },
    });
    expect(createCall.data.chainHash).toBe(expectedHash);
    expect(createCall.data.hashVersion).toBe(3);
  });

  it('verifyChain 은 유효한 체인 에 대해 true 를 반환한다', async () => {
    const hash1 = computeHashV2({
      previousHash: null,
      entityType: 'wi',
      entityId: '1',
      action: 'create',
      actorId: 'u1',
      oldValue: null,
      newValue: null,
    });
    const hash2 = computeHashV2({
      previousHash: hash1,
      entityType: 'wi',
      entityId: '1',
      action: 'update',
      actorId: 'u1',
      oldValue: null,
      newValue: null,
    });

    prisma.auditLog.findMany.mockResolvedValue([
      {
        id: '1', entityType: 'wi', entityId: '1', action: 'create', actorId: 'u1',
        oldValue: null, newValue: null, previousHash: null, chainHash: hash1, hashVersion: 3, createdAt: new Date(),
      },
      {
        id: '2', entityType: 'wi', entityId: '1', action: 'update', actorId: 'u1',
        oldValue: null, newValue: null, previousHash: hash1, chainHash: hash2, hashVersion: 3, createdAt: new Date(),
      },
    ]);

    expect(await service.verifyChain('wi', '1')).toBe(true);
  });

  it('verifyChain 은 해시가 위조되면 false 를 반환한다', async () => {
    prisma.auditLog.findMany.mockResolvedValue([
      {
        id: '1', entityType: 'wi', entityId: '1', action: 'create', actorId: 'u1',
        oldValue: null, newValue: null, previousHash: null, chainHash: 'tampered-hash', hashVersion: 3, createdAt: new Date(),
      },
    ]);

    expect(await service.verifyChain('wi', '1')).toBe(false);
  });

  it('verifyChain 은 빈 체인 에 대해 true 를 반환한다', async () => {
    prisma.auditLog.findMany.mockResolvedValue([]);
    expect(await service.verifyChain('wi', '1')).toBe(true);
  });

  // 회귀: 체인은 엔티티별로 따로 이어지는데 전역 검증이 전체를 한 줄로 보면
  // 두 번째 엔티티의 첫 행(previousHash=null)에서 항상 실패하던 버그.
  it('전역 검증은 엔티티별 체인을 각각 검증한다', async () => {
    const h = (entityId: string, action: string, prev: string | null) =>
      computeHashV2({
        previousHash: prev, entityType: 'e', entityId, action, actorId: 'u1',
        oldValue: null, newValue: null,
      });
    const a1 = h('A', 'create', null);
    const b1 = h('B', 'create', null);
    const b2 = h('B', 'update', b1);

    prisma.auditLog.findMany.mockResolvedValue([
      { id: '1', entityType: 'e', entityId: 'A', action: 'create', actorId: 'u1', oldValue: null, newValue: null, previousHash: null, chainHash: a1, hashVersion: 3, createdAt: new Date(1) },
      { id: '2', entityType: 'e', entityId: 'B', action: 'create', actorId: 'u1', oldValue: null, newValue: null, previousHash: null, chainHash: b1, hashVersion: 3, createdAt: new Date(2) },
      { id: '3', entityType: 'e', entityId: 'B', action: 'update', actorId: 'u1', oldValue: null, newValue: null, previousHash: b1, chainHash: b2, hashVersion: 3, createdAt: new Date(3) },
    ]);

    expect(await service.verifyChain()).toBe(true);
  });

  it('전역 검증은 한 엔티티가 변조되면 false 를 반환한다', async () => {
    const a1 = computeHashV2({
      previousHash: null, entityType: 'e', entityId: 'A', action: 'create', actorId: 'u1',
      oldValue: null, newValue: null,
    });
    prisma.auditLog.findMany.mockResolvedValue([
      { id: '1', entityType: 'e', entityId: 'A', action: 'create', actorId: 'u1', oldValue: null, newValue: null, previousHash: null, chainHash: a1, hashVersion: 3, createdAt: new Date(1) },
      { id: '2', entityType: 'e', entityId: 'B', action: 'create', actorId: 'u1', oldValue: null, newValue: null, previousHash: null, chainHash: 'tampered', hashVersion: 3, createdAt: new Date(2) },
    ]);

    expect(await service.verifyChain()).toBe(false);
  });

  // 회귀: 체인 중간 행을 지우면 previousHash 가 더 이상 직전 행의 chainHash 와
  // 이어지지 않는다. 실무에서 "꼬리만 지우기"는 허용되지만 "중간 삭제"는 반드시
  // 탐지되어야 한다 (그렇지 않으면 삭제로 기록을 은폐할 수 있다).
  it('체인 중간 행이 삭제되면 false 를 반환한다', async () => {
    const h = (action: string, prev: string | null) =>
      computeHashV2({
        previousHash: prev, entityType: 'e', entityId: 'A', action, actorId: 'u1',
        oldValue: null, newValue: null,
      });
    const first = h('create', null);
    const second = h('update', first);
    const third = h('delete', second);

    // 중간(second) 행이 사라진 상태 → third.previousHash(second) 가 first 와 불일치
    prisma.auditLog.findMany.mockResolvedValue([
      { id: '1', entityType: 'e', entityId: 'A', action: 'create', actorId: 'u1', oldValue: null, newValue: null, previousHash: null, chainHash: first, hashVersion: 3, createdAt: new Date(1) },
      { id: '3', entityType: 'e', entityId: 'A', action: 'delete', actorId: 'u1', oldValue: null, newValue: null, previousHash: second, chainHash: third, hashVersion: 3, createdAt: new Date(3) },
    ]);

    expect(await service.verifyChain('e', 'A')).toBe(false);
  });

  // 회귀: 레거시(v1) 행은 구 규칙으로 검증되어야 기존 데이터가 깨지지 않는다.
  it('hashVersion 1 레거시 행(식별 필드만 해시)은 검증된다', async () => {
    const legacyHash = computeHashV1({
      previousHash: null,
      entityType: 'api',
      entityId: 'unknown',
      action: 'post',
      actorId: null,
    });
    prisma.auditLog.findMany.mockResolvedValue([
      {
        id: 'old', entityType: 'api', entityId: 'unknown', action: 'post', actorId: null,
        oldValue: null, newValue: null, previousHash: null, chainHash: legacyHash, hashVersion: 1, createdAt: new Date(),
      },
    ]);

    expect(await service.verifyChain('api', 'unknown')).toBe(true);
  });

  it('hashVersion 1 레거시 행도 값이 변조되면 false 를 반환한다', async () => {
    const legacyHash = computeHashV1({
      previousHash: null,
      entityType: 'api',
      entityId: 'unknown',
      action: 'post',
      actorId: null,
    });
    prisma.auditLog.findMany.mockResolvedValue([
      {
        id: 'old', entityType: 'api', entityId: 'unknown', action: 'delete', actorId: null,
        oldValue: null, newValue: null, previousHash: null, chainHash: legacyHash, hashVersion: 1, createdAt: new Date(),
      },
    ]);

    expect(await service.verifyChain('api', 'unknown')).toBe(false);
  });

  // 회귀: actorId 가 없는(시스템/익명) 로그를 기록할 때 undefined 로 해시되지만
  // DB 에서는 null 로 읽혀 체인 검증이 항상 false 가 되던 버그.
  it('actorId 없이 기록된 로그도 verifyChain 이 true 를 반환한다', async () => {
    prisma.auditLog.findFirst.mockResolvedValue(null);
    prisma.auditLog.create.mockResolvedValue({ id: 'log-1' });

    await service.log({
      entityType: 'api',
      entityId: 'unknown',
      action: 'post',
    });
    const storedHash = prisma.auditLog.create.mock.calls[0][0].data.chainHash;

    // DB 에서 다시 읽으면 actorId 는 null 로 온다.
    prisma.auditLog.findMany.mockResolvedValue([
      {
        id: 'log-1', entityType: 'api', entityId: 'unknown', action: 'post', actorId: null,
        oldValue: null, newValue: null, previousHash: null, chainHash: storedHash, hashVersion: 3, createdAt: new Date(),
      },
    ]);

    expect(await service.verifyChain('api', 'unknown')).toBe(true);
  });
});

describe('AuditService.findAll', () => {
  it('필터(entityType/entityId/actorId/action)로 감사 로그를 조회한다', async () => {
    const prisma = createPrismaMock();
    const service = new AuditService(prisma as any);
    prisma.auditLog.findMany.mockResolvedValue([{ id: 'a1' }]);

    const logs = await service.findAll({
      entityType: 'space',
      entityId: 's1',
      actorId: 'u1',
      action: 'create',
    });

    expect(logs).toHaveLength(1);
    expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
      where: { entityType: 'space', entityId: 's1', actorId: 'u1', action: 'create' },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  });
});
