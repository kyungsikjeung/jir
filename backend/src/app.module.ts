import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { CacheModule } from '@nestjs/cache-manager';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { SpacesModule } from './modules/spaces/spaces.module';
import { WorkItemsModule } from './modules/work-items/work-items.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { RequirementsModule } from './modules/requirements/requirements.module';
import { TestsModule } from './modules/tests/tests.module';
import { TraceabilityModule } from './modules/traceability/traceability.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { ComplianceModule } from './modules/compliance/compliance.module';
import { NotificationModule } from './modules/notifications/notification.module';
import { SearchModule } from './modules/search/search.module';
import { UploadModule } from './modules/upload/upload.module';
import { ExportModule } from './modules/export/export.module';
import { McpModule } from './modules/mcp/mcp.module';
import { StakeholdersModule } from './modules/stakeholders/stakeholders.module';
import { ResponsibilitiesModule } from './modules/responsibilities/responsibilities.module';
import { GitModule } from './modules/git/git.module';
import { AuditModule } from './modules/audit/audit.module';
import { TemplateModule } from './modules/templates/template.module';
import { FieldDefinitionModule } from './modules/field-definitions/field-definition.module';
import { EnginesModule } from './modules/engines/engines.module';
import { SignaturesModule } from './modules/signatures/signatures.module';
import { AdminModule } from './modules/admin/admin.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ name: 'short', ttl: 1000, limit: 10 }, { name: 'medium', ttl: 10000, limit: 50 }, { name: 'long', ttl: 60000, limit: 200 }]),
    CacheModule.register({ isGlobal: true, ttl: 300, max: 1000 }),
    PrismaModule,
    HealthModule,
    AuthModule,
    SpacesModule,
    WorkItemsModule,
    DocumentsModule,
    RequirementsModule,
    TestsModule,
    TraceabilityModule,
    WorkflowsModule,
    ComplianceModule,
    NotificationModule,
    SearchModule,
    UploadModule,
    ExportModule,
    McpModule,
    StakeholdersModule,
    ResponsibilitiesModule,
    GitModule,
    AuditModule,
    TemplateModule,
    FieldDefinitionModule,
    SignaturesModule,
    EnginesModule,
    AdminModule,
  ],
  providers: [
    // 전역 JWT 인증 (@Public() 제외)
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // 전역 역할/권한 검사 (@RequirePermission / @RequireRole)
    // JwtAuthGuard 다음에 실행되므로 request.user 가 이미 채워져 있다.
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
