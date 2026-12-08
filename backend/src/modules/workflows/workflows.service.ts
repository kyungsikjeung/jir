import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SignaturesService } from '../signatures/signatures.service';

@Injectable()
export class WorkflowsService {
  constructor(
    private prisma: PrismaService,
    private signatures: SignaturesService,
  ) {}

  async getWorkflows(spaceKey: string) {
    const space = await this.prisma.space.findUnique({ where: { key: spaceKey } });
    if (!space) throw new NotFoundException(`Space not found: ${spaceKey}`);
    return this.prisma.workflow.findMany({ where: { spaceId: space.id },  });
  }

  async createWorkflow(spaceKey: string, data: any, userId: string) {
    const space = await this.prisma.space.findUnique({ where: { key: spaceKey } });
    if (!space) throw new NotFoundException(`Space not found: ${spaceKey}`);
    return this.prisma.workflow.create({
      data: { spaceId: space.id, name: data.name, description: data.description, aspiceProcess: data.aspiceProcess, isDefault: data.isDefault || false, createdById: userId },
    });
  }

  async createState(workflowId: string, data: any) {
    return this.prisma.workflowState.create({
      data: { workflowId, name: data.name, description: data.description, category: data.category, color: data.color, position: data.position, isInitial: data.isInitial, isTerminal: data.isTerminal },
    });
  }

  async createTransition(workflowId: string, data: any) {
    return this.prisma.workflowTransition.create({
      data: { workflowId, name: data.name, fromStateId: data.fromStateId, toStateId: data.toStateId, conditionType: data.conditionType, conditionConfig: data.conditionConfig || {}, postActions: data.postActions || [], isGlobal: data.isGlobal, position: data.position },
    });
  }

  async getReviews(spaceKey: string) {
    const space = await this.prisma.space.findUnique({ where: { key: spaceKey } });
    if (!space) throw new NotFoundException(`Space not found: ${spaceKey}`);
    return this.prisma.review.findMany({ where: { spaceId: space.id },  });
  }

  async getReview(reviewId: string) {
    const review = await this.prisma.review.findUnique({ where: { id: reviewId } });
    if (!review) throw new NotFoundException(`Review not found: ${reviewId}`);

    const [findings, participants] = await Promise.all([
      this.prisma.reviewFinding.findMany({
        where: { reviewId },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.reviewParticipant.findMany({ where: { reviewId } }),
    ]);
    const userIds = Array.from(new Set(participants.map((p) => p.userId)));
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, displayName: true, email: true },
        })
      : [];
    const userById = new Map(users.map((u) => [u.id, u]));
    return {
      ...review,
      findings,
      participants: participants.map((p) => ({
        userId: p.userId,
        role: p.role,
        status: p.status,
        user: userById.get(p.userId) ?? null,
      })),
    };
  }

  /** 리뷰 상태 변경 (terminal 상태이면 completedAt 자동 설정) */
  async updateReview(
    reviewId: string,
    data: { status?: string; completedAt?: Date | null },
  ) {
    const review = await this.prisma.review.findUnique({ where: { id: reviewId } });
    if (!review) throw new NotFoundException(`Review not found: ${reviewId}`);

    const status = data.status ?? review.status;
    const completedAt =
      data.completedAt !== undefined
        ? data.completedAt
        : ['done', 'completed', 'closed', 'rejected'].includes(status) && !review.completedAt
          ? new Date()
          : review.completedAt;

    return this.prisma.review.update({ where: { id: reviewId }, data: { status, completedAt } });
  }

  async createReview(spaceKey: string, data: any, userId: string) {
    const space = await this.prisma.space.findUnique({ where: { key: spaceKey } });
    if (!space) throw new NotFoundException(`Space not found: ${spaceKey}`);
    return this.prisma.review.create({
      data: { spaceId: space.id, title: data.title, description: data.description, reviewType: data.reviewType, targetType: data.targetType, targetId: data.targetId, status: 'pending', moderatorId: data.moderatorId, aspiceProcess: data.aspiceProcess, dueDate: data.dueDate, createdById: userId },
    });
  }

  async createFinding(reviewId: string, data: any, userId: string) {
    return this.prisma.reviewFinding.create({
      data: { reviewId, title: data.title, description: data.description, severity: data.severity || 'minor', status: 'open', location: data.location, createdById: userId },
    });
  }

  /**
   * 승인 기록. ASPICE 증거 요건상 승인은 전자서명으로 뒷받침되어야 하므로,
   * 비밀번호 재인증을 거쳐 전자서명을 함께 생성하고 그 해시를 승인 레코드에
   * 바인딩한다. 서명 해시가 없으면 나중에 "누가 승인했는가"를 위조·부인할 수
   * 있으므로 익명 승인(approverId='system')은 허용하지 않는다.
   */
  async createApproval(
    data: any,
    userId: string,
    ctx?: { ipAddress?: string },
  ) {
    if (!userId) {
      throw new BadRequestException('승인자 정보가 없습니다. 다시 로그인하세요.');
    }
    if (!['approved', 'rejected'].includes(data.decision)) {
      throw new BadRequestException(
        `decision 은 approved 또는 rejected 여야 합니다: ${data.decision}`,
      );
    }

    // 작업 항목 status 를 먼저 확정한 뒤 서명한다.
    // 서명은 대상 콘텐츠 해시에 바인딩되므로, 서명 후에 상태를 바꾸면
    // "서명 이후 내용이 변경되었습니다"로 즉시 무효가 된다.
    if (data.decision === 'approved') {
      const item = await this.prisma.workItem.findUnique({ where: { id: data.entityId } });
      if (item && item.spaceId) {
        await this.prisma.workItem.update({ where: { id: item.id }, data: { status: 'Approved' } });
      }
    }

    const signature = await this.signatures.sign({
      entityType: data.entityType,
      entityId: data.entityId,
      signerId: userId,
      password: data.password,
      signatureType: 'typed',
      signatureData: data.comment || '',
      evidenceTag: 'SUP.1',
      comment: data.comment,
      ipAddress: ctx?.ipAddress,
    });

    const approval = await this.prisma.approval.create({
      data: {
        entityType: data.entityType,
        entityId: data.entityId,
        approverId: userId,
        decision: data.decision,
        comment: data.comment,
        signature: signature.signatureHash,
        signatureMethod: 'password+hmac-sha256',
      },
    });

    return { ...approval, signatureRecord: signature };
  }

  /** 승인 목록 조회 (work_item 기준 spaceId 검증 + approver/item 정보 부착) */
  async getApprovals(spaceKey: string) {
    const space = await this.prisma.space.findUnique({ where: { key: spaceKey } });
    if (!space) throw new NotFoundException(`Space not found: ${spaceKey}`);

    const items = await this.prisma.workItem.findMany({
      where: { spaceId: space.id },
      select: { id: true },
    });
    const itemIds = items.map((i) => i.id);

    const [approvals, itemRows] = await Promise.all([
      this.prisma.approval.findMany({
        where: { entityType: 'work_item', entityId: { in: itemIds } },
        orderBy: { decidedAt: 'desc' },
      }),
      this.prisma.workItem.findMany({
        where: { id: { in: itemIds } },
        select: { id: true, key: true, title: true },
      }),
    ]);

    const approverIds = Array.from(new Set(approvals.map((a) => a.approverId)));
    const users = approverIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: approverIds } },
          select: { id: true, displayName: true, email: true },
        })
      : [];
    const userById = new Map(users.map((u) => [u.id, u]));
    const itemInfo = new Map(itemRows.map((i) => [i.id, { key: i.key, title: i.title }]));

    return approvals.map((a) => ({
      ...a,
      approver: userById.get(a.approverId) ?? null,
      item: itemInfo.get(a.entityId) ?? null,
    }));
  }
}
