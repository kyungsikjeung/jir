import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Request,
} from '@nestjs/common';
import { AdminService } from './admin.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

/**
 * 관리자 API.
 *
 * 모든 라우트가 @RequirePermission 으로 보호된다. 가드가 전역 등록되어 있으므로
 * 데코레이터만 붙이면 실제로 강제된다.
 *
 * 사용자 관리       → user:read / user:manage_role / user:deactivate
 * 조직·부서 관리    → department:read / department:manage
 */
@Controller('admin')
export class AdminController {
  constructor(private admin: AdminService) {}

  // ── 사용자 ────────────────────────────────────────────
  @Get('users')
  @RequirePermission('user:read')
  async listUsers(@Query('q') q?: string, @Query('orgId') orgId?: string, @Query('limit') limit?: number) {
    return this.admin.listUsers({ q, orgId, limit });
  }

  @Get('roles')
  @RequirePermission('user:read')
  async listRoles() {
    return this.admin.listRoles();
  }

  @Post('users/:userId/roles')
  @RequirePermission('user:manage_role')
  async grantRole(
    @Param('userId') userId: string,
    @Body() body: { roleId: string; spaceId?: string; expiresAt?: string },
    @Request() req: any,
  ) {
    return this.admin.grantRole(userId, body.roleId, req.user.id, body.spaceId, body.expiresAt);
  }

  @Delete('users/:userId/roles/:roleId')
  @RequirePermission('user:manage_role')
  async revokeRole(
    @Param('userId') userId: string,
    @Param('roleId') roleId: string,
    @Query('spaceId') spaceId?: string,
  ) {
    return this.admin.revokeRole(userId, roleId, spaceId);
  }

  @Patch('users/:userId/active')
  @RequirePermission('user:deactivate')
  async setActive(
    @Param('userId') userId: string,
    @Body() body: { isActive: boolean },
    @Request() req: any,
  ) {
    return this.admin.setActive(userId, body.isActive, req.user.id);
  }

  @Patch('users/:userId/department')
  @RequirePermission('department:manage')
  async assignDepartment(@Param('userId') userId: string, @Body() body: { departmentId: string | null }) {
    return this.admin.assignDepartment(userId, body.departmentId);
  }

  // ── 조직/부서 ─────────────────────────────────────────
  @Get('organization')
  @RequirePermission('organization:read')
  async getOrganization(@Query('orgId') orgId?: string) {
    return this.admin.getOrganization(orgId);
  }

  @Get('departments')
  @RequirePermission('department:read')
  async listDepartments(@Query('orgId') orgId?: string) {
    return this.admin.listDepartments(orgId);
  }

  @Post('departments')
  @RequirePermission('department:manage')
  async createDepartment(
    @Body() body: { name: string; key?: string; parentId?: string | null; leaderId?: string | null; orgId?: string },
  ) {
    return this.admin.createDepartment(body);
  }

  @Patch('departments/:id')
  @RequirePermission('department:manage')
  async updateDepartment(
    @Param('id') id: string,
    @Body() body: { name?: string; key?: string; parentId?: string | null; leaderId?: string | null },
  ) {
    return this.admin.updateDepartment(id, body);
  }

  @Delete('departments/:id')
  @RequirePermission('department:manage')
  async deleteDepartment(@Param('id') id: string) {
    return this.admin.deleteDepartment(id);
  }
}
