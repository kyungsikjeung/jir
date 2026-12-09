# 파일럿 스모크 테스트 결과 (2026-12-09)

Phase 0 보안 작업(`bff7d11`) 완료 시점의 **실제 실행 결과**.
모든 검증은 HTTP API 로 수행했다 (Rovo/MCP UI 도구 사용 금지 지시 준수,
MCP 서버 자체는 `/api/mcp` 로 테스트).

- 커밋: `bff7d11 feat(security): enforce RBAC everywhere and close unauthenticated MCP`
- 백엔드: `http://127.0.0.1:3000/api` (NestJS, PostgreSQL 16.6)
- 프론트엔드: `http://127.0.0.1:5173` (Vite 빌드 성공)
- 상태: `tsc --noEmit` 클린, **19 suites / 133 tests 통과**

---

## 1. 인증 / 가입 승인

| # | 시나리오 | 기대 | 결과 |
|---|---|---|---|
| 1-1 | `/auth/me` 가 역할을 반환 | `super_admin` 포함 | PASS |
| 1-2 | 내부 이메일(@alm.local) 가입 | 즉시 승인, 기본 `viewer` | PASS |
| 1-3 | 외부 이메일 가입 | 이메일 인증 + 관리자 승인 필요 | PASS |
| 1-4 | 승인 전 로그인 | 401 | PASS |
| 1-5 | 외부 사용자가 관리자 역할 요청 | `external_stakeholder` 로 강등 | PASS |
| 1-6 | 약한 비밀번호(8자 미만) | 400 | PASS |
| 1-7 | 중복 이메일 가입 | 409 | PASS |
| 1-8 | 로그인 브루트포스 | 10회/분 초과 시 429 | PASS |

실행 스크립트: `scripts/check-registration.ps1`, `scripts/check-auth.ps1`

---

## 2. 권한(RBAC) — 실제 강제 여부

이전 상태의 실제 구멍 2건을 재현하고 차단을 확인했다.

### 2-1. 외부 감사자가 작업 항목 생성 (201 → 403)

```
외부 감사자: GET  /spaces/DEMO/issues           -> 200 (읽기 허용)
외부 감사자: POST /spaces/DEMO/issues           -> 403 (차단 확인)
개발자:      POST /spaces/DEMO/issues           -> 201 (정상 허용)
```

### 2-2. MCP 무인증 접근 (200/쓰기 가능 → 401)

이전: `x-user-id: attacker` 헤더만으로 이슈를 **생성할 수 있었다**.
현재:

```
익명 POST /api/mcp (tools/list)                 -> 401 "MCP 인증이 필요합니다."
위조 x-user-id 만으로 tools/call                -> 401
익명 alm_search_issues (DEMO)                   -> 401
익명 alm_create_issue (DEMO)                    -> 401
admin JWT 로 alm_get_coverage (DEMO)            -> 200 {"total":3,"covered":2,"percent":66.67}
```

### 2-3. 역할별 경계

| 엔드포인트 | external_auditor | developer | admin |
|---|---|---|---|
| `GET /spaces/DEMO/issues` | 200 | 200 | 200 |
| `GET /spaces/DEMO/trace/coverage` | 200 | 200 | 200 |
| `GET /spaces/DEMO/compliance` | **403** | 200 | 200 |
| `POST /spaces/DEMO/compliance/baselines` | **403** | 403 | 201 |
| `GET /audit` | **403** | **403** | 200 |
| `GET /admin/users` | **403** | **403** | 200 |

### 2-4. 알림 소유권

```
본인 목록       GET  /notifications                -> 200 []
타인 알림 읽음  PUT  /notifications/{unknown}/read  -> 404
익명            GET  /notifications                -> 401
```

`NotificationsService` 의 `'system'` 하드코딩을 제거해 사용자별로 분리했다.

---

## 3. 감사(Audit) 무결성

| # | 시나리오 | 결과 |
|---|---|---|
| 3-1 | 전체 체인 검증 `POST /audit/verify` | `{"valid":true}` |
| 3-2 | 체인 중간 행 삭제 시 | `{"valid":false}` (회귀 테스트로 고정) |
| 3-3 | 꼬리 행만 삭제 시 | 검증 유지 |

해시 규칙 v3, `(entityType, entityId)` 쌍마다 독립 체인.
회귀 테스트: `backend/src/modules/audit/audit.service.spec.ts`
("체인 중간 행이 삭제되면 false 를 반환한다")

> 운영 메모: 감사 로그 정리 시 **반드시 최신 꼬리만** 삭제해야 한다.
> 중간 삭제는 설계상 탐지되며, 탐지되는 것이 올바른 동작이다.

---

## 4. 관리자 기능 (신규)

| # | 시나리오 | 결과 |
|---|---|---|
| 4-1 | `GET /admin/users` 역할·부서·상태 포함 | PASS |
| 4-2 | `GET /admin/roles` 권한 개수 포함 | PASS (8역할) |
| 4-3 | 역할 부여 → 목록 반영 → 회수 | PASS |
| 4-4 | 외부 사용자에게 관리자 역할 부여 | 400 차단 |
| 4-5 | 부서 계층 생성 (본부 > 팀 > 파트) | PASS |
| 4-6 | 하위/인원 있는 부서 삭제 | 400 차단 |
| 4-7 | 자기 계정 비활성화 | 400 차단 |
| 4-8 | 마지막 super_admin 역할 회수 | 400 차단 |

실행 스크립트: `scripts/check-admin.ps1`
UI: `/admin` (사용자 / 조직·부서 / 가입 승인 3탭, admin 역할만 사이드바 노출)

---

## 5. 도메인 스모크 (전체 엔드포인트)

`scripts/smoke-api.ps1` — **failures: 0**

- `GET /spaces` (1), `GET /spaces/DEMO` (DEMO)
- `GET /spaces/DEMO/issues` (10), `GET /spaces/DEMO/docs` (2)
- `GET /spaces/DEMO/trace/coverage` `{"total":3,"covered":2,"percent":66.67}`
- `GET /spaces/DEMO/trace/suspect` (0)
- `GET /spaces/DEMO/reviews` (0), `GET /spaces/DEMO/approvals` (0)
- `GET /spaces/DEMO/compliance` (19 프로세스)
- `GET /spaces/DEMO/compliance/baselines` (2)
- `GET /signatures` (0)
- `POST /audit/verify` `{"valid":true}`

---

## 6. 프론트엔드

- `npm run build` 성공
- 좌측 내비게이션: 대시보드·스페이스 (+관리자, admin 역할일 때만)
- 스페이스 내비: 4개 주 탭(대시보드/Issues/Docs/My Work) + "더보기" 그룹(계획/품질/증적)
- 전역 검색 `Ctrl+K` (combobox/listbox, 키보드 이동)
- 접근성: 포커스 링, `role="status"` 공지, `aria-selected` 탭

---

## 7. 남은 항목 (다음 단계)

- 알림 발송 범위 결정 (즉시 3종 vs 즉시+요약) 후 Slack/Teams 어댑터 설계
- 깊이 문제 정의 확인 ((a) 절차 난이도 vs (b) 이동 번거로움)
- httpOnly 쿠키로 토큰 이전 (localStorage XSS 노출 제거)
- 영향 분석(impact analysis) API
- 변경 요청(ChangeRequest) 워크플로
- 공급사 포털(M5)
