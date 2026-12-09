import { SetMetadata } from '@nestjs/common';

export const REQUIRE_ROLE_KEY = 'requireRole';

/**
 * 엔드포인트에 필요한 역할 이름을 표시한다.
 * 예) @RequireRole('super_admin')  또는  @RequireRole(['super_admin','org_admin'])
 * 역할 중 하나라도 있으면 통과(OR).
 */
export const RequireRole = (roleName: string | string[]) =>
  SetMetadata(REQUIRE_ROLE_KEY, roleName);
