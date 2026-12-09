import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  Request,
} from '@nestjs/common';
import { SpacesService } from './spaces.service';
import { PolicyService } from '../auth/policy.service';
import { CreateSpaceDto } from './dto/create-space.dto';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@Controller('spaces')
export class SpacesController {
  constructor(
    private spacesService: SpacesService,
    private policy: PolicyService,
  ) {}

  /** 접근 가능한 스페이스만 반환한다 (예전에는 전체 스페이스를 반환했다). */
  @Get()
  async findAll(@Request() req: any, @Query('orgId') orgId?: string) {
    return this.spacesService.findAllForUser(req.user.id, orgId);
  }

  @Get(':key')
  @RequirePermission('space:read')
  async findOne(@Param('key') key: string) {
    return this.spacesService.findByKey(key);
  }

  @Post()
  @RequirePermission('space:create')
  async create(@Body() dto: CreateSpaceDto, @Request() req: any) {
    return this.spacesService.create({
      key: dto.key,
      name: dto.name,
      orgId: dto.orgId,
      description: dto.description,
      templateVersionId: dto.templateVersionId,
      memberEmails: dto.memberEmails,
      createdById: req.user?.id,
    });
  }

  @Put(':key')
  @RequirePermission('space:update')
  async update(
    @Param('key') key: string,
    @Body() body: { name?: string; description?: string; isArchived?: boolean },
  ) {
    return this.spacesService.update(key, body);
  }

  @Delete(':key')
  @RequirePermission('space:delete')
  async delete(@Param('key') key: string) {
    await this.spacesService.delete(key);
    return { success: true };
  }

  @Get(':key/members')
  @RequirePermission('space:read')
  async getMembers(@Param('key') key: string) {
    return this.spacesService.getMembers(key);
  }

  @Post(':key/members')
  @RequirePermission('space:manage_member')
  async addMember(
    @Param('key') key: string,
    @Body() body: { userId: string; roleId: string },
    @Request() req: any,
  ) {
    // addedById 를 body 에서 받으면 사칭이 가능하다 — JWT 사용자로 고정.
    return this.spacesService.addMember(key, body.userId, body.roleId, req.user.id);
  }

  @Delete(':key/members/:userId')
  @RequirePermission('space:manage_member')
  async removeMember(@Param('key') key: string, @Param('userId') userId: string) {
    await this.spacesService.removeMember(key, userId);
    return { success: true };
  }
}
