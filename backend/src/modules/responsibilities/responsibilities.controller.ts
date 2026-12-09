import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { ResponsibilitiesService } from './responsibilities.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

/**
 * R&R(역할과 책임) 매트릭스.
 * 조회는 스페이스 열람 권한, 변경은 프로세스 접근 권한 관리(process:manage_access)가 필요하다.
 */
@Controller('spaces/:key/rr')
export class ResponsibilitiesController {
  constructor(private service: ResponsibilitiesService) {}

  @Get()
  @RequirePermission('process:read')
  async getMatrix(@Param('key') key: string) {
    return this.service.getMatrix(key);
  }

  @Post()
  @RequirePermission('process:manage_access')
  async set(@Param('key') key: string, @Body() body: any) {
    return this.service.setResponsibility(key, body);
  }

  @Put(':id')
  @RequirePermission('process:manage_access')
  async update(
    @Param('key') key: string,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.service.setResponsibility(key, body);
  }

  @Delete(':id')
  @RequirePermission('process:manage_access')
  async remove(@Param('key') key: string, @Param('id') id: string) {
    return this.service.remove(key, id);
  }

  @Get('assignments')
  @RequirePermission('process:read')
  async getAssignments(@Param('key') key: string) {
    return this.service.getAssignments(key);
  }

  @Post('assignments')
  @RequirePermission('process:assign')
  async assign(
    @Param('key') key: string,
    @Body() body: { roleId: string; userId: string; isPrimary?: boolean },
  ) {
    return this.service.assign(key, body);
  }

  @Delete('assignments/:id')
  @RequirePermission('process:assign')
  async unassign(@Param('key') key: string, @Param('id') id: string) {
    return this.service.unassign(key, id);
  }
}
