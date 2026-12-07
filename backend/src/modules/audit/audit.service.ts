import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import * as crypto from 'crypto';

/** 현재 기록에 사용하는 해시 규칙 버전 */
const CURRENT_HASH_VERSION = 3;

export interface AuditLogInput {
  entityType: string;
  entityId: string;
  action: string;
  actorId?: string;
  fieldName?: string;
  oldValue?: any;
  newValue?: any;
  ipAddress?: string;
  userAgent?: string;
  isEvidence?: boolean;
  evidenceTag?: string;
}

/**
 * 감사 로그 서비스.
 * 모든 변경 이벤트를 불변 해시 체인으로 기록하여 위조 시도를 탐지할 수 있다.
 */
@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}

  /**
   * 감사 이벤트를 기록한다. 이전 로그의 chainHash 를 previousHash 로 참조해
   * 해시 체인을 연결한다.
   */
  async log(input: AuditLogInput) {
    const previous = await this.prisma.auditLog.findFirst({
      where: { entityType: input.entityType, entityId: input.entityId },
      orderBy: { createdAt: 'desc' },
      select: { chainHash: true },
    });

    const previousHash = previous?.chainHash ?? null;
    const hashVersion = CURRENT_HASH_VERSION;
    const chainHash = this.computeHash('stored', {
      previousHash,
      entityType: input.entityType,
      entityId: input.entityId,
      action: input.action,
      actorId: input.actorId,
      oldValue: input.oldValue,
      newValue: input.newValue,
    });

    const oldValueStr =
      input.oldValue != null
        ? typeof input.oldValue === 'string'
          ? input.oldValue
          : JSON.stringify(input.oldValue)
        : null;
    const newValueStr =
      input.newValue != null
        ? typeof input.newValue === 'string'
          ? input.newValue
          : JSON.stringify(input.newValue)
        : null;

    return this.prisma.auditLog.create({
      data: {
        entityType: input.entityType,
        entityId: input.entityId,
        action: input.action,
        actorId: input.actorId,
        fieldName: input.fieldName ?? null,
        oldValue: oldValueStr,
        newValue: newValueStr,
        diff:
          input.oldValue != null && input.newValue != null
            ? this.computeDiff(input.oldValue, input.newValue)
            : null,
        previousHash,
        chainHash,
        hashVersion,
        actorIp: input.ipAddress ?? null,
        actorUserAgent: input.userAgent ?? null,
        isEvidence: input.isEvidence ?? false,
        evidenceTag: input.evidenceTag ?? null,
      },
    });
  }

  /**
   * 감사 로그 해시 체인을 검증한다.
   *
   * 체인은 (entityType, entityId) 쌍마다 독립적으로 이어진다. 따라서 전역
   * 검증(entityType/entityId 미지정)은 전체를 한 줄로 보지 않고, 엔티티별로
   * 나눠 각 체인을 검증한다. 엔티티를 지정하면 그 체인만 검증한다.
   */
  async verifyChain(entityType?: string, entityId?: string): Promise<boolean> {
    const where: any = {};
    if (entityType) where.entityType = entityType;
    if (entityId) where.entityId = entityId;

    const logs = await this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        entityType: true,
        entityId: true,
        action: true,
        actorId: true,
        oldValue: true,
        newValue: true,
        previousHash: true,
        chainHash: true,
        hashVersion: true,
        createdAt: true,
      },
    });

    // 엔티티별 체인으로 분리
    const chains = new Map<string, typeof logs>();
    for (const log of logs) {
      const key = `${log.entityType}\u0000${log.entityId}`;
      const list = chains.get(key);
      if (list) list.push(log);
      else chains.set(key, [log]);
    }

    for (const chain of chains.values()) {
      if (!this.verifySingleChain(chain)) return false;
    }
    return true;
  }

  /** 하나의 (entityType, entityId) 체인을 검증한다. */
  private verifySingleChain(logs: Array<any>): boolean {
    let expectedPrevious: string | null = null;
    for (const log of logs) {
      const candidates = this.expectedHashes(log.hashVersion ?? 1, {
        previousHash: expectedPrevious,
        entityType: log.entityType,
        entityId: log.entityId,
        action: log.action,
        actorId: log.actorId,
        oldValue: log.oldValue,
        newValue: log.newValue,
      });
      if (!candidates.includes(log.chainHash)) return false;
      if (log.previousHash !== expectedPrevious) return false;
      expectedPrevious = log.chainHash;
    }
    return true;
  }

  /**
   * 한 행에 대해 허용되는 해시 후보를 반환한다.
   *
   * v1: 초기 구현은 식별 필드만 해시했고, 이후 값 필드(obj 그대로)를 포함하도록
   *     바뀌었다. 버전 정보가 없던 시절 행은 두 규칙을 모두 허용한다.
   * v2: 값 필드를 obj 그대로 해시했다(DB 에는 문자열로 저장 → 검증 시 불일치).
   * v3: DB 저장 형태(문자열)로 정규화 → 기록/검증이 항상 일치한다.
   * 과거 규칙은 이미 기록된 행을 읽기 위한 후보일 뿐이고, 신규 행은 v3 로만
   * 기록된다. 어느 경우든 해시 값 자체가 일치해야 하므로 변조는 탐지된다.
   */
  private expectedHashes(
    version: number,
    data: {
      previousHash: string | null;
      entityType: string;
      entityId: string;
      action: string;
      actorId?: string | null;
      oldValue?: any;
      newValue?: any;
    },
  ): string[] {
    const hashes = new Set<string>();
    // v3 (현재)
    hashes.add(this.computeHash('stored', data));
    if (version <= 2) {
      // v2 (초기): 값 필드를 DB 저장 문자열로 바꾸지 않고 객체 그대로 해시했다.
      //          → 검증 시에는 문자열을 다시 파싱해 객체로 되돌려야 일치한다.
      hashes.add(this.computeHash('parsed', data));
      // v2b: 값 필드를 저장 문자열 그대로(이스케이프된 문자열) 해시
      hashes.add(this.computeHash('raw', data));
      // v1: 식별 필드만 사용
      hashes.add(this.computeLegacyIdHash(true, data));
      hashes.add(this.computeLegacyIdHash(false, data));
    }
    return Array.from(hashes);
  }

  /** v1 초기 규칙: 식별 필드만 사용 */
  private computeLegacyIdHash(
    normalize: boolean,
    data: {
      previousHash: string | null;
      entityType: string;
      entityId: string;
      action: string;
      actorId?: string | null;
    },
  ): string {
    const payload = JSON.stringify(
      normalize
        ? {
            previousHash: data.previousHash ?? null,
            entityType: data.entityType,
            entityId: data.entityId,
            action: data.action,
            actorId: data.actorId ?? null,
          }
        : {
            previousHash: data.previousHash,
            entityType: data.entityType,
            entityId: data.entityId,
            action: data.action,
            actorId: data.actorId,
          },
    );
    return crypto.createHash('sha256').update(payload).digest('hex');
  }

  async findAll(filters?: {
    entityType?: string;
    entityId?: string;
    actorId?: string;
    action?: string;
  }) {
    const where: any = {};
    if (filters?.entityType) where.entityType = filters.entityType;
    if (filters?.entityId) where.entityId = filters.entityId;
    if (filters?.actorId) where.actorId = filters.actorId;
    if (filters?.action) where.action = filters.action;
    return this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  /**
   * 해시 페이로드를 만든다. `mode` 는 oldValue/newValue 를 어떤 형태로 넣을지 결정한다.
   *  - stored: DB 저장 형태(문자열). 현재(v3) 규칙.
   *  - parsed: 문자열을 다시 객체로 파싱해 넣는다. v2(초기) 규칙.
   *  - raw:    문자열을 그대로 넣는다. v2 후속 규칙.
   */
  private computeHash(
    mode: 'stored' | 'parsed' | 'raw',
    data: {
      previousHash: string | null;
      entityType: string;
      entityId: string;
      action: string;
      actorId?: string | null;
      oldValue?: any;
      newValue?: any;
    },
  ): string {
    const toStored = (v: any): string | null => {
      if (v === undefined || v === null) return null;
      return typeof v === 'string' ? v : JSON.stringify(v);
    };
    const toParsed = (v: any): any => {
      if (v === undefined || v === null) return null;
      if (typeof v !== 'string') return v;
      try {
        return JSON.parse(v);
      } catch {
        return v;
      }
    };
    const toRaw = (v: any): any => (v === undefined || v === null ? null : v);
    const value =
      mode === 'stored' ? toStored : mode === 'parsed' ? toParsed : toRaw;
    const payload = JSON.stringify({
      previousHash: data.previousHash ?? null,
      entityType: data.entityType,
      entityId: data.entityId,
      action: data.action,
      actorId: data.actorId ?? null,
      oldValue: value(data.oldValue),
      newValue: value(data.newValue),
    });
    return crypto.createHash('sha256').update(payload).digest('hex');
  }

  private computeDiff(oldValue: any, newValue: any): any {
    const oldObj =
      typeof oldValue === 'string' ? JSON.parse(oldValue) : oldValue;
    const newObj =
      typeof newValue === 'string' ? JSON.parse(newValue) : newValue;
    const diff: Record<string, { from: any; to: any }> = {};
    const keys = new Set([
      ...Object.keys(oldObj || {}),
      ...Object.keys(newObj || {}),
    ]);
    for (const key of keys) {
      if (JSON.stringify(oldObj?.[key]) !== JSON.stringify(newObj?.[key])) {
        diff[key] = { from: oldObj?.[key], to: newObj?.[key] };
      }
    }
    return diff;
  }
}
