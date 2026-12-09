import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private prisma: PrismaService) {}

  async findAll(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  /** 다른 사람의 알림을 읽음 처리하지 못하도록 userId 로 소유권을 확인한다. */
  async markAsRead(id: string, userId: string) {
    const updated = await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true, readAt: new Date() },
    });
    if (updated.count === 0) return null;
    return this.prisma.notification.findUnique({ where: { id } });
  }

  async markAllAsRead(userId: string) {
    return this.prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true, readAt: new Date() } });
  }

  async create(userId: string, type: string, title: string, body?: string, targetType?: string, targetId?: string) {
    return this.prisma.notification.create({
      data: { userId, type, title, body, targetType, targetId },
    });
  }
}
