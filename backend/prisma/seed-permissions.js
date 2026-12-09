/**
 * 권한(Permission) 카탈로그 + 역할별 매핑 시드.
 *
 * 왜 별도 파일인가:
 *  - PolicyService.can() 은 permissions 테이블의 code 를 조회한다. 카탈로그가 비어
 *    있으면 모든 권한 검사가 false 가 되어, 관리자도 아무것도 못 하거나(정상 등록 시)
 *    검사가 통째로 무시된다. 카탈로그는 보안의 뼈대이므로 별도로 관리한다.
 *
 * 코드 규칙: "<resource>:<action>"  예) work_item:create, space:manage_member
 */
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

/** 리소스 → 액션 목록. 액션 이름이 곧 코드 뒷부분이 된다. */
const CATALOG = {
  organization: [
    ['read', '조직 조회'],
    ['manage', '조직 생성/수정/삭제'],
  ],
  department: [
    ['read', '부서 조회'],
    ['manage', '부서 생성/수정/삭제 (전사 관리자)'],
  ],
  team: [
    ['read', '팀 조회'],
    ['manage', '팀 생성/수정/삭제'],
  ],
  user: [
    ['read', '사용자 조회'],
    ['invite', '사용자 초대'],
    ['approve', '가입 승인/거부'],
    ['manage_role', '사용자 역할 부여/회수'],
    ['deactivate', '계정 비활성화'],
  ],
  space: [
    ['read', '스페이스 조회'],
    ['create', '스페이스 생성'],
    ['update', '스페이스 수정'],
    ['delete', '스페이스 삭제'],
    ['manage_member', '스페이스 멤버 관리'],
    ['manage_settings', '스페이스 설정 관리'],
  ],
  process: [
    ['read', '프로세스 조회'],
    ['assign', '프로세스 담당자 배정'],
    ['comment', '프로세스 코멘트'],
    ['manage_access', '프로세스 접근 권한 관리'],
  ],
  work_item: [
    ['read', '작업 항목 조회'],
    ['create', '작업 항목 생성'],
    ['update', '작업 항목 수정'],
    ['delete', '작업 항목 삭제'],
    ['assign', '작업 항목 담당자 배정 (Task 관리)'],
  ],
  document: [
    ['read', '문서 조회'],
    ['create', '문서 생성'],
    ['update', '문서 수정'],
    ['delete', '문서 삭제'],
  ],
  trace: [
    ['read', '추적성 조회'],
    ['manage', '추적 링크 생성/삭제'],
  ],
  review: [
    ['read', '리뷰 조회'],
    ['create', '리뷰 생성'],
    ['conduct', '리뷰 수행/발견사항 등록'],
    ['close', '리뷰 종료'],
  ],
  approval: [
    ['read', '승인 조회'],
    ['decide', '승인/반려 결정'],
  ],
  baseline: [
    ['read', '기준선 조회'],
    ['create', '기준선 생성'],
    ['lock', '기준선 잠금'],
    ['release', '기준선 릴리스'],
  ],
  compliance: [
    ['read', '컴플라이언스 조회'],
    ['update', '체크리스트 갱신'],
    ['assess', '프로세스 평가 등록'],
  ],
  signature: [
    ['read', '전자서명 조회'],
    ['sign', '전자서명 등록'],
    ['revoke', '전자서명 취소'],
  ],
  audit: [
    ['read', '감사 로그 조회'],
    ['verify', '감사 체인 검증'],
  ],
  export: [
    ['read', '내보내기 (PDF/DOCX/HTML/XLSX)'],
  ],
};

/** 역할 → 권한 코드 목록. '*' 는 전체. */
const ROLE_GRANTS = {
  super_admin: ['*'],

  // 전사 관리자: 조직/부서/팀/사용자 + 모든 스페이스 운영
  org_admin: [
    'organization:read',
    'department:read', 'department:manage',
    'team:read', 'team:manage',
    'user:read', 'user:invite', 'user:approve', 'user:manage_role', 'user:deactivate',
    'space:*',
    'process:*',
    'work_item:*',
    'document:*',
    'trace:*',
    'review:*',
    'approval:*',
    'baseline:*',
    'compliance:*',
    'signature:read',
    'audit:read', 'audit:verify',
    'export:read',
  ],

  // 팀 관리자(프로젝트 관리자): 자기 팀/스페이스 범위
  project_admin: [
    'team:read',
    'user:read', 'user:invite',
    'space:read', 'space:update', 'space:manage_member', 'space:manage_settings',
    'process:*',
    'work_item:*',
    'document:*',
    'trace:*',
    'review:*',
    'approval:*',
    'baseline:*',
    'compliance:*',
    'signature:read',
    'audit:read', 'audit:verify',
    'export:read',
  ],

  developer: [
    'space:read',
    'process:read', 'process:comment',
    'work_item:read', 'work_item:create', 'work_item:update',
    'document:read', 'document:create', 'document:update',
    'trace:read', 'trace:manage',
    'review:read', 'review:conduct',
    'signature:read', 'signature:sign',
    'export:read',
  ],

  tester: [
    'space:read',
    'process:read', 'process:comment',
    'work_item:read', 'work_item:create', 'work_item:update',
    'document:read', 'document:create', 'document:update',
    'trace:read', 'trace:manage',
    'review:read', 'review:conduct',
    'signature:read', 'signature:sign',
    'export:read',
  ],

  reviewer: [
    'space:read',
    'process:read', 'process:comment',
    'work_item:read',
    'document:read',
    'trace:read',
    'review:read', 'review:conduct',
    'approval:read', 'approval:decide',
    'signature:read', 'signature:sign',
    'export:read',
  ],

  viewer: [
    'space:read',
    'process:read',
    'work_item:read',
    'document:read',
    'trace:read',
    'review:read',
    'approval:read',
    'baseline:read',
    'compliance:read',
    'signature:read',
    'export:read',
  ],

  // 외부 이해관계자: 최소 열람만, 민감 리소스 제외
  external_stakeholder: [
    'space:read',
    'work_item:read',
    'document:read',
    'trace:read',
    'baseline:read',
    'export:read',
  ],
};

/** '*' 확장: 리소스 전체 액션 */
function expand(codes) {
  const out = new Set();
  for (const code of codes) {
    if (code === '*') {
      for (const [resource, actions] of Object.entries(CATALOG)) {
        for (const [action] of actions) out.add(`${resource}:${action}`);
      }
      continue;
    }
    if (code.endsWith(':*')) {
      const resource = code.slice(0, -2);
      for (const [action] of CATALOG[resource] ?? []) out.add(`${resource}:${action}`);
      continue;
    }
    out.add(code);
  }
  return Array.from(out);
}

async function main() {
  // 1) 카탈로그 upsert
  let created = 0;
  for (const [resource, actions] of Object.entries(CATALOG)) {
    for (const [action, name] of actions) {
      const code = `${resource}:${action}`;
      await prisma.permission.upsert({
        where: { code },
        update: { name, resource, action, category: resource, isSystem: true },
        create: { code, name, resource, action, category: resource, isSystem: true },
      });
      created++;
    }
  }
  console.log(`permissions upserted: ${created}`);

  const allPermissions = await prisma.permission.findMany();
  const byCode = new Map(allPermissions.map((p) => [p.code, p.id]));

  // 2) 역할별 매핑
  const roles = await prisma.role.findMany();
  for (const role of roles) {
    const grants = ROLE_GRANTS[role.name];
    if (!grants) {
      console.log(`  skip role ${role.name} (no grant list)`);
      continue;
    }
    const codes = expand(grants);
    const missing = codes.filter((c) => !byCode.has(c));
    if (missing.length) console.warn(`  ${role.name}: unknown permission codes ${missing.join(', ')}`);

    let linked = 0;
    for (const code of codes) {
      const permissionId = byCode.get(code);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: {},
        create: { roleId: role.id, permissionId },
      });
      linked++;
    }
    console.log(`  ${role.name}: ${linked} permissions`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
