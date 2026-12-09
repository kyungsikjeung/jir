import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * 서버 측 공간/프로세스 기반 RBAC 정책 서비스.
 *
 * 평가 순서:
 *  1) 전역 역할(UserRole.spaceId = null) — super_admin 이면 즉시 통과
 *  2) 스페이스 멤버십(SpaceMember) + 스페이스 범위 역할(UserRole.spaceId = space)
 *  3) 역할 → Permission(RolePermission) 체인에서 코드 일치
 *
 * 전역 역할을 항상 포함하는 이유:
 *  - 전사 관리자(org_admin)는 스페이스마다 멤버로 등록하지 않는다.
 *  - 예전 구현은 spaceId 가 있으면 전역 역할을 무시해서 super_admin 이
 *    403 을 받았다.
 */
@Injectable()
export class PolicyService {
  constructor(private prisma: PrismaService) {}

  /** 사용자가 가진 역할 ID 목록 (전역 + 스페이스). */
  private async collectRoleIds(userId: string, spaceId?: string): Promise<string[]> {
    const roles = await this.prisma.userRole.findMany({
      where: {
        userId,
        OR: spaceId ? [{ spaceId: null }, { spaceId }] : [{ spaceId: null }],
      },
      select: { roleId: true },
    });
    const roleIds = roles.map((r) => r.roleId);

    if (spaceId) {
      const members = await this.prisma.spaceMember.findMany({
        where: { userId, spaceId },
        select: { roleId: true },
      });
      members.forEach((m) => roleIds.push(m.roleId));
    }

    return Array.from(new Set(roleIds));
  }

  /** 역할 ID 목록이 특정 권한을 갖는지 확인한다. super_admin 은 무조건 통과. */
  private async roleIdsAllow(roleIds: string[], permissionCode: string): Promise<boolean> {
    if (roleIds.length === 0) return false;

    const roles = await this.prisma.role.findMany({
      where: { id: { in: roleIds } },
      select: { id: true, isSuperAdmin: true },
    });
    if (roles.some((r) => r.isSuperAdmin)) return true;

    const links = await this.prisma.rolePermission.findMany({
      where: { roleId: { in: roles.map((r) => r.id) } },
      select: { permissionId: true },
    });
    if (links.length === 0) return false;

    const count = await this.prisma.permission.count({
      where: {
        id: { in: links.map((l) => l.permissionId) },
        code: permissionCode,
      },
    });
    return count > 0;
  }

  /**
   * 사용자가 주어진 스페이스에서 특정 권한을 가지는지 확인한다.
   * spaceId 가 undefined 면 전역 역할(조직 단위)만 평가한다.
   */
  async can(userId: string, spaceId: string | undefined, permissionCode: string): Promise<boolean> {
    const roleIds = await this.collectRoleIds(userId, spaceId);
    return this.roleIdsAllow(roleIds, permissionCode);
  }

  /** 여러 권한을 한 번에 평가한다 (쿼리 재사용). */
  async canAny(userId: string, spaceId: string | undefined, permissionCodes: string[]): Promise<boolean> {
    const roleIds = await this.collectRoleIds(userId, spaceId);
    for (const code of permissionCodes) {
      if (await this.roleIdsAllow(roleIds, code)) return true;
    }
    return false;
  }

  /** 사용자가 해당 스페이스에 접근할 수 있는지 확인한다. */
  async canAccessSpace(userId: string, spaceId: string): Promise<boolean> {
    // 1) 전역 관리자(super_admin / org_admin)는 모든 스페이스 접근 가능
    const globalRoles = await this.prisma.userRole.findMany({
      where: { userId, spaceId: null },
      select: { roleId: true },
    });
    if (globalRoles.length > 0) {
      const adminCount = await this.prisma.role.count({
        where: {
          id: { in: globalRoles.map((r) => r.roleId) },
          OR: [{ isSuperAdmin: true }, { name: 'org_admin' }],
        },
      });
      if (adminCount > 0) return true;
    }

    // 2) 스페이스 멤버십
    const member = await this.prisma.spaceMember.findFirst({
      where: { userId, spaceId },
      select: { userId: true },
    });
    if (member) return true;

    // 3) 스페이스 범위 역할만 부여된 경우 (예: project_admin 을 이 스페이스에만)
    const scoped = await this.prisma.userRole.findFirst({
      where: { userId, spaceId, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      select: { id: true },
    });
    return !!scoped;
  }

  /**
   * 사용자가 주어진 프로세스 워크스페이스에서 특정 권한을 가지는지 확인한다.
   * 프로세스 할당(소유자/담당자)과 외부 접근 권한(열람/댓글)을 모두 평가한다.
   */
  async canProcess(
    userId: string,
    spaceId: string,
    processCode: string,
    permissionCode: string,
  ): Promise<boolean> {
    const workspace = await this.prisma.processWorkspace.findFirst({
      where: { spaceId, processCode },
      select: { id: true },
    });
    if (!workspace) return false;

    // 0) 스페이스 권한이 이미 있으면 통과 (전역 관리자/멤버)
    if (await this.can(userId, spaceId, permissionCode)) return true;

    // 1) 프로세스 할당 기반 역할 권한
    const assignments = await this.prisma.processAssignment.findMany({
      where: { workspaceId: workspace.id, userId },
      select: { roleId: true },
    });
    if (assignments.length > 0) {
      const allowed = await this.roleIdsAllow(
        assignments.map((a) => a.roleId),
        permissionCode,
      );
      if (allowed) return true;
    }

    // 2) 외부/제한 사용자 접근 권한 (기본: view/comment)
    const grants = await this.prisma.processAccessGrant.findMany({
      where: { workspaceId: workspace.id, userId },
      select: { permission: true, expiresAt: true },
    });
    const now = new Date();
    const validGrant = grants.find(
      (g) =>
        (!g.expiresAt || g.expiresAt > now) &&
        (g.permission === 'view' || g.permission === 'comment'),
    );
    if (validGrant) {
      if (permissionCode === 'process:view' || permissionCode === 'process:read') return true;
      if (validGrant.permission === 'comment' && permissionCode === 'process:comment') return true;
    }

    return false;
  }

  /** 사용자가 속한 역할 목록을 반환한다. spaceId 를 주면 전역 역할도 포함한다. */
  async getUserRoles(userId: string, spaceId?: string) {
    const roleIds = await this.collectRoleIds(userId, spaceId);
    if (roleIds.length === 0) return [];
    return this.prisma.role.findMany({ where: { id: { in: roleIds } } });
  }

  /** 사용자의 역할 이름 목록 (프론트 권한 분기용). */
  async getRoleNames(userId: string, spaceId?: string): Promise<string[]> {
    const roles = await this.getUserRoles(userId, spaceId);
    return roles.map((r) => r.name);
  }
}
