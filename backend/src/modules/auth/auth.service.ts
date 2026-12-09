import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';

// 비밀번호 해싱 (bcryptjs — 순수 JS, 네이티브 빌드 불필요)
const BCRYPT_ROUNDS = 12;

function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_ROUNDS);
}

function comparePassword(password: string, hash: string): boolean {
  if (!hash) return false;
  // bcrypt 해시 ($2a$/$2b$/$2y$)
  if (hash.startsWith('$2')) return bcrypt.compareSync(password, hash);
  // 레거시 개발용 base64 해시 (마이그레이션 호환) — 로그인 성공 시 bcrypt 로 재해싱
  return Buffer.from(password).toString('base64') === hash;
}

/** 비밀번호 정책: 8자 이상, 영문+숫자 */
function assertPasswordPolicy(password: string) {
  if (!password || password.length < 8) {
    throw new BadRequestException('비밀번호는 8자 이상이어야 합니다.');
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new BadRequestException('비밀번호는 영문과 숫자를 모두 포함해야 합니다.');
  }
}

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  async validateUser(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) return null;
    const valid = comparePassword(password, user.passwordHash);
    if (!valid) return null;
    if (!user.isVerified) throw new UnauthorizedException('이메일 인증이 필요합니다.');
    if (!user.isApproved) throw new UnauthorizedException('관리자 승인 대기 중입니다.');
    if (!user.isActive) throw new UnauthorizedException('비활성화된 계정입니다.');

    // 레거시 base64 해시면 지금 bcrypt 로 올린다 (조용한 마이그레이션)
    if (!user.passwordHash.startsWith('$2')) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: hashPassword(password) },
      });
    }
    return user;
  }

  /** 사용자의 역할 이름 목록 (전역 + 전체 스페이스 범위) */
  async loadRoleNames(userId: string): Promise<string[]> {
    const userRoles = await this.prisma.userRole.findMany({
      where: { userId },
      select: { roleId: true, spaceId: true, expiresAt: true },
    });
    if (userRoles.length === 0) return [];
    const now = new Date();
    const valid = userRoles.filter((r) => !r.expiresAt || r.expiresAt > now);
    if (valid.length === 0) return [];
    const roles = await this.prisma.role.findMany({
      where: { id: { in: valid.map((r) => r.roleId) } },
      select: { name: true },
    });
    return Array.from(new Set(roles.map((r) => r.name)));
  }

  async login(email: string, password: string) {
    const user = await this.validateUser(email, password);
    if (!user) throw new UnauthorizedException('이메일 또는 비밀번호가 올바르지 않습니다.');

    const roles = await this.loadRoleNames(user.id);
    const payload = { sub: user.id, email: user.email, roles };
    const accessToken = this.jwt.sign(payload, { expiresIn: process.env.JWT_EXPIRES_IN || '15m' });
    const refreshToken = this.jwt.sign(
      { sub: user.id, typ: 'refresh' },
      { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' },
    );

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        roles,
        isInternal: user.isInternal,
      },
    };
  }

  /**
   * 회원가입.
   *
   * 흐름:
   *  1) User 생성 (isVerified=false, isApproved=false)
   *  2) RegistrationRequest 생성 (이메일 인증 토큰 포함)
   *  3) 내부 도메인이면 인증 토큰을 즉시 "사용된 것"으로 처리하고 승인만 대기
   *     → 회사 이메일은 소유 증명이 필요 없다는 전제 (요구사항)
   *  4) 외부 도메인이면 이메일 인증 링크를 보내야 승인 큐에 들어간다
   *
   * 지금은 메일 발송 인프라가 없으므로, NODE_ENV !== 'production' 이면
   * 응답에 verificationUrl 을 함께 돌려준다 (개발/파일럿용).
   */
  async register(
    email: string,
    password: string,
    displayName: string,
    meta?: { ip?: string; userAgent?: string; reason?: string; requestedRole?: string },
  ) {
    const normalized = (email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      throw new BadRequestException('올바른 이메일 형식이 아닙니다.');
    }
    if (!displayName || displayName.trim().length < 2) {
      throw new BadRequestException('이름은 2자 이상이어야 합니다.');
    }
    assertPasswordPolicy(password);

    const existing = await this.prisma.user.findUnique({ where: { email: normalized } });
    if (existing) throw new ConflictException('이미 등록된 이메일입니다.');

    const domain = (process.env.INTERNAL_EMAIL_DOMAIN || 'tovis.com').toLowerCase();
    const isInternal = normalized.endsWith(`@${domain}`);
    const passwordHash = hashPassword(password);

    const verificationToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24); // 24h

    const user = await this.prisma.user.create({
      data: {
        email: normalized,
        passwordHash,
        displayName: displayName.trim(),
        isInternal,
        isExternal: !isInternal,
        // 내부 도메인은 이메일 소유 증명을 생략한다 (회사 메일 = 신원 확인)
        isVerified: isInternal,
        isApproved: false,
        orgId: 'default-org',
      },
    });

    await this.prisma.registrationRequest.create({
      data: {
        orgId: 'default-org',
        email: normalized,
        displayName: displayName.trim(),
        requestedRole: meta?.requestedRole ?? null,
        reason: meta?.reason ?? null,
        verificationToken,
        verificationExpiresAt: expiresAt,
        isEmailVerified: isInternal,
        status: 'pending',
        ipAddress: meta?.ip ?? null,
        userAgent: meta?.userAgent ?? null,
      },
    });

    const isProduction = process.env.NODE_ENV === 'production';
    return {
      message: isInternal
        ? '가입 완료. 관리자 승인 후 로그인할 수 있습니다.'
        : '가입 접수. 이메일 인증 후 관리자 승인을 기다려 주세요.',
      userId: user.id,
      requiresEmailVerification: !isInternal,
      requiresApproval: true,
      // 개발 환경에서만 노출 (메일 발송 인프라 대체)
      verificationUrl: !isProduction && !isInternal ? `/verify-email?token=${verificationToken}` : undefined,
    };
  }

  /** 이메일 인증 토큰 확인 → RegistrationRequest.isEmailVerified = true */
  async verifyEmail(token: string) {
    if (!token) throw new BadRequestException('토큰이 없습니다.');
    const request = await this.prisma.registrationRequest.findUnique({
      where: { verificationToken: token },
    });
    if (!request) throw new NotFoundException('유효하지 않은 인증 링크입니다.');
    if (request.isEmailVerified) return { ok: true, message: '이미 인증된 이메일입니다.' };
    if (request.verificationExpiresAt && request.verificationExpiresAt < new Date()) {
      throw new BadRequestException('인증 링크가 만료되었습니다. 다시 가입해 주세요.');
    }

    await this.prisma.$transaction([
      this.prisma.registrationRequest.update({
        where: { id: request.id },
        data: { isEmailVerified: true, verificationToken: null, verificationExpiresAt: null },
      }),
      this.prisma.user.update({
        where: { email: request.email },
        data: { isVerified: true },
      }),
    ]);

    return { ok: true, message: '이메일 인증이 완료되었습니다. 관리자 승인을 기다려 주세요.' };
  }

  /** 승인 대기 목록 (관리자) */
  async listRegistrationRequests(status = 'pending') {
    return this.prisma.registrationRequest.findMany({
      where: status === 'all' ? {} : { status },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  /**
   * 가입 승인/거부 (관리자).
   *
   * 승인 시:
   *  - User.isApproved = true
   *  - 요청에 requestedRole 이 있고 그 역할이 존재하면 스페이스 없이 전역 역할 부여
   *  - 승인 감사 로그(ApprovalAuditLog) 기록
   */
  async decideRegistration(
    requestId: string,
    decision: 'approved' | 'rejected',
    reviewerId: string,
    comment?: string,
  ) {
    const request = await this.prisma.registrationRequest.findUnique({ where: { id: requestId } });
    if (!request) throw new NotFoundException('가입 요청을 찾을 수 없습니다.');
    if (request.status !== 'pending') {
      throw new BadRequestException(`이미 처리된 요청입니다 (${request.status}).`);
    }
    if (decision === 'approved' && !request.isEmailVerified) {
      throw new BadRequestException('이메일 인증이 완료되지 않은 요청은 승인할 수 없습니다.');
    }

    const user = await this.prisma.user.findUnique({ where: { email: request.email } });
    if (!user) throw new NotFoundException('가입 요청에 해당하는 사용자가 없습니다.');

    const [updatedRequest] = await this.prisma.$transaction([
      this.prisma.registrationRequest.update({
        where: { id: request.id },
        data: {
          status: decision,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
          reviewComment: comment ?? null,
        },
      }),
      this.prisma.user.update({
        where: { id: user.id },
        data: decision === 'approved'
          ? { isApproved: true, isActive: true }
          : { isApproved: false, isActive: false },
      }),
      this.prisma.approvalAuditLog.create({
        data: {
          action: decision === 'approved' ? 'registration_approved' : 'registration_rejected',
          targetUserId: user.id,
          performedById: reviewerId,
          oldStatus: 'pending',
          newStatus: decision,
          comment: comment ?? null,
        },
      }),
    ]);

    // 승인 시 역할 부여.
    //  - 요청자가 역할을 지정했으면 그것을, 없으면 기본값을 준다.
    //    기본값이 없으면 승인된 사용자가 역할 0개 = 아무것도 못 하는 상태가 된다.
    //  - 외부 사용자는 external_stakeholder(최소 열람), 내부는 viewer.
    if (decision === 'approved') {
      const fallback = user.isInternal ? 'viewer' : 'external_stakeholder';
      const roleName = request.requestedRole || fallback;
      const role = await this.prisma.role.findFirst({
        where: { name: roleName, orgId: request.orgId },
        select: { id: true, isAdmin: true, isSuperAdmin: true },
      });
      // 외부 사용자가 관리자 역할을 요청해도 무시한다 (권한 상승 방지)
      if (role && (user.isInternal || (!role.isAdmin && !role.isSuperAdmin))) {
        const already = await this.prisma.userRole.findFirst({
          where: { userId: user.id, roleId: role.id, spaceId: null },
        });
        if (!already) {
          await this.prisma.userRole.create({
            data: { userId: user.id, roleId: role.id, grantedBy: reviewerId },
          });
        }
      }
    }

    return updatedRequest;
  }

  async refreshToken(token: string) {
    try {
      const payload = this.jwt.verify(token);
      if (payload.typ !== 'refresh') throw new UnauthorizedException('리프레시 토큰이 아닙니다.');
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || !user.isActive || !user.isApproved) throw new UnauthorizedException();
      const roles = await this.loadRoleNames(user.id);
      const newPayload = { sub: user.id, email: user.email, roles };
      return { accessToken: this.jwt.sign(newPayload, { expiresIn: process.env.JWT_EXPIRES_IN || '15m' }) };
    } catch {
      throw new UnauthorizedException('유효하지 않은 리프레시 토큰입니다.');
    }
  }
}
