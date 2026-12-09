import { Controller, Get, Post, Patch, Param, Body, Request } from '@nestjs/common';
import { WorkflowsService } from './workflows.service';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@Controller('spaces/:key')
export class WorkflowsController {
  constructor(private workflowsService: WorkflowsService) {}

  @Get('workflows')
  @RequirePermission('process:read')
  async getWorkflows(@Param('key') key: string) {
    return this.workflowsService.getWorkflows(key);
  }

  @Post('workflows')
  @RequirePermission('space:manage_settings')
  async createWorkflow(@Param('key') key: string, @Body() body: any, @Request() req: any) {
    return this.workflowsService.createWorkflow(key, body, req.user?.id || 'system');
  }

  @Post('workflows/:id/states')
  @RequirePermission('space:manage_settings')
  async createState(@Param('id') id: string, @Body() body: any) {
    return this.workflowsService.createState(id, body);
  }

  @Post('workflows/:id/transitions')
  @RequirePermission('space:manage_settings')
  async createTransition(@Param('id') id: string, @Body() body: any) {
    return this.workflowsService.createTransition(id, body);
  }

  @Get('reviews')
  @RequirePermission('review:read')
  async getReviews(@Param('key') key: string) {
    return this.workflowsService.getReviews(key);
  }

  @Post('reviews')
  @RequirePermission('review:create')
  async createReview(@Param('key') key: string, @Body() body: any, @Request() req: any) {
    return this.workflowsService.createReview(key, body, req.user?.id || 'system');
  }

  @Get('reviews/:id')
  @RequirePermission('review:read')
  async getReview(@Param('id') id: string) {
    return this.workflowsService.getReview(id);
  }

  @Patch('reviews/:id')
  @RequirePermission('review:conduct')
  async updateReview(@Param('id') id: string, @Body() body: any) {
    return this.workflowsService.updateReview(id, body);
  }

  @Post('reviews/:id/findings')
  @RequirePermission('review:conduct')
  async createFinding(@Param('id') id: string, @Body() body: any, @Request() req: any) {
    return this.workflowsService.createFinding(id, body, req.user?.id || 'system');
  }

  @Post('approvals')
  @RequirePermission('approval:decide')
  async createApproval(@Body() body: any, @Request() req: any) {
    return this.workflowsService.createApproval(body, req.user?.id, {
      ipAddress: req.ip,
    });
  }

  @Get('approvals')
  @RequirePermission('approval:read')
  async getApprovals(@Param('key') key: string) {
    return this.workflowsService.getApprovals(key);
  }
}
