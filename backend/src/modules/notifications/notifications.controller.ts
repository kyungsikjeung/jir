import { Controller, Get, Put, Param, Request, NotFoundException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';

/**
 * 알림은 "내 것"만 다룬다. 스페이스 권한 카탈로그가 아니라 사용자 소유권으로 보호한다.
 * (이전 구현은 userId 를 'system' 으로 하드코딩해 모든 사용자가 같은 목록을 봤다)
 */
@Controller('notifications')
export class NotificationsController {
  constructor(private notificationsService: NotificationsService) {}

  @Get()
  async findAll(@Request() req: any) {
    return this.notificationsService.findAll(req.user.id);
  }

  @Put(':id/read')
  async markAsRead(@Param('id') id: string, @Request() req: any) {
    const owned = await this.notificationsService.markAsRead(id, req.user.id);
    if (!owned) throw new NotFoundException('알림을 찾을 수 없습니다.');
    return owned;
  }

  @Put('read-all')
  async markAllAsRead(@Request() req: any) {
    return this.notificationsService.markAllAsRead(req.user.id);
  }
}
