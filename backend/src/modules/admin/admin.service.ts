import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * 관리자 서비스 — 사용자/역할/조직 계층 관리.
 *
 * 기존에는 관리자 API 가 아예 없어서, 관리자가 할 수 있는 일이
 * "스페이스 생성 시 이메일로 멤버 추가" 뿐이었다.
 *
 * 여기서 제공하는 것:
 *  - 사용자 목록/검색 (역할, 소속, 상태 포함)
 *  - 역할 카탈로그 조회
 *  - 사용자에게 전역/스페이스 역할 부여·회수
 *  - 사용자 활성/비활성
 *  - 조직/부서/팀 계층 CRUD (전사 → 부서 → 팀)
 */
@Injectable()
export class AdminService {
  constructor(private prisma: PrismaService) {}

  /** 사용자 목록 — 역할/부서/상태를 함께 반환한다. */
  async listUsers(opts: { q?: string; orgId?: string; limit?: number } = {}) {
    const q = (opts.q ?? '').trim();
    const take = Math.min(Number(opts.limit) || 50, 200);

    const users = await this.prisma.user.findMany({
      where: {
        ...(opts.orgId ? { orgId: opts.orgId } : {}),
        ...(q
          ? {
              OR: [
                { email: { contains: q, mode: 'insensitive' } },
                { displayName: { contains: q, mode: 'insensitive' } },
                { department: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        id: true,
        email: true,
        displayName: true,
        department: true,
        title: true,
        isInternal: true,
        isExternal: true,
        isVerified: true,
        isApproved: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    const userIds = users.map((u) => u.id);
    const [userRoles, memberships] = await Promise.all([
      this.prisma.userRole.findMany({
        where: { userId: { in: userIds } },
        select: { userId: true, roleId: true, spaceId: true, expiresAt: true },
      }),
      this.prisma.spaceMember.findMany({
        where: { userId: { in: userIds } },
        select: { userId: true, spaceId: true, roleId: true },
      }),
    ]);

    const roleIds = Array.from(
      new Set([...userRoles.map((r) => r.roleId), ...memberships.map((m) => m.roleId)]),
    );
    const spaceIds = Array.from(
      new Set([
        ...userRoles.map((r) => r.spaceId).filter(Boolean),
        ...memberships.map((m) => m.spaceId),
      ] as string[]),
    );

    const [roles, spaces] = await Promise.all([
      roleIds.length
        ? this.prisma.role.findMany({ where: { id: { in: roleIds } }, select: { id: true, name: true } })
        : Promise.resolve([]),
      spaceIds.length
        ? this.prisma.space.findMany({ where: { id: { in: spaceIds } }, select: { id: true, key: true, name: true } })
        : Promise.resolve([]),
    ]);
    const roleName = new Map(roles.map((r) => [r.id, r.name]));
    const spaceKey = new Map(spaces.map((s) => [s.id, { key: s.key, name: s.name }]));
    const now = new Date();

    return users.map((u) => {
      const global = userRoles
        .filter((r) => r.userId === u.id && !r.spaceId && (!r.expiresAt || r.expiresAt > now))
        .map((r) => roleName.get(r.roleId))
        .filter(Boolean) as string[];

      const scoped = [
        ...userRoles
          .filter((r) => r.userId === u.id && r.spaceId && (!r.expiresAt || r.expiresAt > now))
          .map((r) => ({
            spaceId: r.spaceId!,
            spaceKey: spaceKey.get(r.spaceId!)?.key,
            role: roleName.get(r.roleId),
            source: 'user_role' as const,
          })),
        ...memberships
          .filter((m) => m.userId === u.id)
          .map((m) => ({
            spaceId: m.spaceId,
            spaceKey: spaceKey.get(m.spaceId)?.key,
            role: roleName.get(m.roleId),
            source: 'membership' as const,
          })),
      ];

      return {
        ...u,
        roles: Array.from(new Set(global)),
        spaceRoles: scoped,
      };
    });
  }

  /** 역할 카탈로그 (권한 개수 포함) */
  async listRoles() {
    const roles = await this.prisma.role.findMany({ orderBy: { name: 'asc' } });
    const counts = await this.prisma.rolePermission.groupBy({
      by: ['roleId'],
      _count: { roleId: true },
    });
    const countByRole = new Map(counts.map((c) => [c.roleId, c._count.roleId]));
    return roles.map((r) => ({ ...r, permissionCount: countByRole.get(r.id) ?? 0 }));
  }

  /**
   * 사용자에게 역할 부여.
   * spaceId 를 주면 스페이스 범위 역할, 없으면 전역 역할.
   */
  async grantRole(
    userId: string,
    roleId: string,
    grantedBy: string,
    spaceId?: string,
    expiresAt?: string,
  ) {
    const [user, role] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, isInternal: true } }),
      this.prisma.role.findUnique({
        where: { id: roleId },
        select: { id: true, name: true, isAdmin: true, isSuperAdmin: true },
      }),
    ]);
    if (!user) throw new NotFoundException('사용자를 찾을 수 없습니다.');
    if (!role) throw new NotFoundException('역할을 찾을 수 없습니다.');

    // 외부 사용자에게 관리자 역할을 주지 않는다 (승인 큐에서도 동일 규칙)
    if (!user.isInternal && (role.isAdmin || role.isSuperAdmin)) {
      throw new BadRequestException('외부 사용자에게 관리자 역할을 부여할 수 없습니다.');
    }

    if (spaceId) {
      const space = await this.prisma.space.findUnique({ where: { id: spaceId }, select: { id: true } });
      if (!space) throw new NotFoundException('스페이스를 찾을 수 없습니다.');
    }

    const existing = await this.prisma.userRole.findFirst({
      where: { userId, roleId, spaceId: spaceId ?? null },
    });
    if (existing) {
      // 만료일만 갱신
      return this.prisma.userRole.update({
        where: { id: existing.id },
        data: { expiresAt: expiresAt ? new Date(expiresAt) : null, grantedBy },
      });
    }

    return this.prisma.userRole.create({
      data: {
        userId,
        roleId,
        spaceId: spaceId ?? null,
        grantedBy,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
      },
    });
  }

  /** 역할 회수 */
  async revokeRole(userId: string, roleId: string, spaceId?: string) {
    const existing = await this.prisma.userRole.findFirst({
      where: { userId, roleId, spaceId: spaceId ?? null },
    });
    if (!existing) throw new NotFoundException('해당 역할 부여를 찾을 수 없습니다.');

    // 마지막 super_admin 을 회수하면 시스템에 관리자가 없어진다
    const role = await this.prisma.role.findUnique({ where: { id: roleId }, select: { isSuperAdmin: true } });
    if (role?.isSuperAdmin) {
      const remaining = await this.prisma.userRole.count({
        where: { roleId, userId: { not: userId } },
      });
      if (remaining === 0) {
        throw new BadRequestException('마지막 최고 관리자의 역할은 회수할 수 없습니다.');
      }
    }

    await this.prisma.userRole.delete({ where: { id: existing.id } });
    return { success: true };
  }

  /** 계정 활성/비활성 */
  async setActive(userId: string, isActive: boolean, actorId: string) {
    if (userId === actorId && !isActive) {
      throw new BadRequestException('자기 계정은 비활성화할 수 없습니다.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('사용자를 찾을 수 없습니다.');

    return this.prisma.user.update({
      where: { id: userId },
      data: { isActive },
      select: { id: true, email: true, isActive: true },
    });
  }

  // ── 조직 계층 (전사 > 부서 > 팀) ──────────────────────
  // 지금 스키마는 Organization 만 있고 부서/팀이 없다.
  // 자유 형식 문자열(User.department)로는 계층 관리가 불가능하므로
  // Department 모델을 추가하고 여기서 CRUD 한다.

  async listDepartments(orgId = 'default-org') {
    const departments = await this.prisma.department.findMany({
      where: { orgId },
      orderBy: [{ parentId: 'asc' }, { name: 'asc' }],
    });
    const counts = await this.prisma.user.groupBy({
      by: ['departmentId'],
      _count: { departmentId: true },
    });
    const countById = new Map(
      counts.filter((c) => c.departmentId).map((c) => [c.departmentId as string, c._count.departmentId]),
    );
    return departments.map((d) => ({ ...d, memberCount: countById.get(d.id) ?? 0 }));
  }

  async createDepartment(data: {
    orgId?: string;
    name: string;
    key?: string;
    parentId?: string | null;
    leaderId?: string | null;
  }) {
    const orgId = data.orgId ?? 'default-org';
    if (!data.name?.trim()) throw new BadRequestException('부서명은 필수입니다.');

    if (data.parentId) {
      const parent = await this.prisma.department.findUnique({
        where: { id: data.parentId },
        select: { id: true, orgId: true },
      });
      if (!parent) throw new NotFoundException('상위 부서를 찾을 수 없습니다.');
      if (parent.orgId !== orgId) throw new BadRequestException('다른 조직의 부서를 상위로 지정할 수 없습니다.');
    }

    const dup = await this.prisma.department.findFirst({
      where: { orgId, parentId: data.parentId ?? null, name: data.name.trim() },
      select: { id: true },
    });
    if (dup) throw new ConflictException('같은 위치에 같은 이름의 부서가 있습니다.');

    return this.prisma.department.create({
      data: {
        orgId,
        name: data.name.trim(),
        key: data.key?.trim() || null,
        parentId: data.parentId ?? null,
        leaderId: data.leaderId ?? null,
      },
    });
  }

  async updateDepartment(
    id: string,
    data: { name?: string; key?: string; parentId?: string | null; leaderId?: string | null },
  ) {
    const dept = await this.prisma.department.findUnique({ where: { id } });
    if (!dept) throw new NotFoundException('부서를 찾을 수 없습니다.');

    // 순환 참조 방지: 자기 자신을 상위로 지정할 수 없다
    if (data.parentId === id) throw new BadRequestException('자신을 상위 부서로 지정할 수 없습니다.');

    return this.prisma.department.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.key !== undefined ? { key: data.key?.trim() || null } : {}),
        ...(data.parentId !== undefined ? { parentId: data.parentId } : {}),
        ...(data.leaderId !== undefined ? { leaderId: data.leaderId } : {}),
      },
    });
  }

  async deleteDepartment(id: string) {
    const dept = await this.prisma.department.findUnique({ where: { id } });
    if (!dept) throw new NotFoundException('부서를 찾을 수 없습니다.');

    const childCount = await this.prisma.department.count({ where: { parentId: id } });
    if (childCount > 0) {
      throw new BadRequestException('하위 부서가 있는 부서는 삭제할 수 없습니다. 먼저 하위 부서를 이동하거나 삭제하세요.');
    }
    const memberCount = await this.prisma.user.count({ where: { departmentId: id } });
    if (memberCount > 0) {
      throw new BadRequestException(`소속 인원이 ${memberCount}명인 부서는 삭제할 수 없습니다. 인원을 먼저 이동하세요.`);
    }

    await this.prisma.department.delete({ where: { id } });
    return { success: true };
  }

  /** 사용자의 부서 배정 */
  async assignDepartment(userId: string, departmentId: string | null) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('사용자를 찾을 수 없습니다.');
    if (departmentId) {
      const dept = await this.prisma.department.findUnique({ where: { id: departmentId } });
      if (!dept) throw new NotFoundException('부서를 찾을 수 없습니다.');
    }
    return this.prisma.user.update({
      where: { id: userId },
      data: { departmentId },
      select: { id: true, email: true, departmentId: true },
    });
  }

  /** 조직 정보 */
  async getOrganization(orgId = 'default-org') {
    const org = await this.prisma.organization.findUnique({ where: { id: orgId } });
    if (!org) throw new NotFoundException('조직을 찾을 수 없습니다.');
    const [users, departments, spaces] = await Promise.all([
      this.prisma.user.count({ where: { orgId } }),
      this.prisma.department.count({ where: { orgId } }),
      this.prisma.space.count({ where: { orgId } }),
    ]);
    return { ...org, stats: { users, departments, spaces } };
  }
}
