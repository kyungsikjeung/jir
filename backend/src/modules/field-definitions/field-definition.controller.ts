import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
} from '@nestjs/common';
import { FieldDefinitionService } from './field-definition.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

/**
 * 필드 정의(동적 스키마) 관리.
 * 읽기는 작업 항목 열람 권한이면 충분하고, 스키마 변경은 스페이스 설정 권한이 필요하다.
 */
@Controller('field-definitions')
export class FieldDefinitionController {
  constructor(private service: FieldDefinitionService) {}

  @Post()
  @RequirePermission('space:manage_settings')
  async create(@Body() body: any) {
    return this.service.create(body);
  }

  @Get()
  @RequirePermission('work_item:read')
  async findAll(
    @Query('spaceId') spaceId?: string,
    @Query('typeId') typeId?: string,
  ) {
    return this.service.findAll(spaceId, typeId);
  }

  @Get(':id')
  @RequirePermission('work_item:read')
  async findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  @RequirePermission('space:manage_settings')
  async update(@Param('id') id: string, @Body() body: any) {
    return this.service.update(id, body);
  }

  @Delete(':id')
  @RequirePermission('space:manage_settings')
  async softDelete(@Param('id') id: string) {
    return this.service.softDelete(id);
  }
}
