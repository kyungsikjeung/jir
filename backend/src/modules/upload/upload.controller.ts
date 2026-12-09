import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  UploadedFile,
  UseInterceptors,
  Request,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UploadService } from './upload.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@Controller('upload')
export class UploadController {
  constructor(private uploadService: UploadService) {}

  /** 업로더는 인증된 사용자로 강제한다 (params.userId 위조 방지). */
  @Post()
  @RequirePermission('document:create')
  @UseInterceptors(FileInterceptor('file'))
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Param() params: any,
    @Request() req: any,
  ) {
    return this.uploadService.upload(
      file,
      params.targetType || 'general',
      params.targetId || 'general',
      req.user.id,
    );
  }

  @Get(':id')
  @RequirePermission('document:read')
  async getAttachment(@Param('id') id: string) {
    return this.uploadService.getAttachment(id);
  }

  @Delete(':id')
  @RequirePermission('document:delete')
  async deleteAttachment(@Param('id') id: string) {
    await this.uploadService.deleteAttachment(id);
    return { success: true };
  }
}
