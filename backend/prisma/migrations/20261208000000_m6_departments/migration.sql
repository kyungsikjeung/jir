-- M6: 조직 계층(부서/팀) 도입
--
-- 배경: 지금까지 조직은 Organization 1개 + User.department(자유 문자열)뿐이었다.
--       "전사 > 부서 > 팀" 계층을 표현할 수도, 관리자 화면에서 부서를 만들 수도 없었다.
--       Department 를 자기참조 테이블로 추가해 임의 깊이의 계층을 담는다.
--       (parentId NULL = 최상위 부서, 값이 있으면 하위 팀)
--
-- 이 마이그레이션은 추가만 한다(drop 없음). 기존 데이터는 그대로 보존된다.

CREATE TABLE "departments" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT,
    "parentId" TEXT,
    "leaderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "departments_pkey" PRIMARY KEY ("id")
);

-- 같은 조직/같은 상위 아래에서 이름 중복 금지
CREATE UNIQUE INDEX "departments_orgId_parentId_name_key"
    ON "departments"("orgId", "parentId", "name");

CREATE INDEX "departments_orgId_idx" ON "departments"("orgId");
CREATE INDEX "departments_parentId_idx" ON "departments"("parentId");

ALTER TABLE "users" ADD COLUMN "departmentId" TEXT;
CREATE INDEX "users_departmentId_idx" ON "users"("departmentId");

-- 자기참조 FK: 부서 삭제 시 하위가 남아 있으면 실패한다(애플리케이션에서 먼저 검사).
ALTER TABLE "departments"
    ADD CONSTRAINT "departments_parentId_fkey"
    FOREIGN KEY ("parentId") REFERENCES "departments"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
