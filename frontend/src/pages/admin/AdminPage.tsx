import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import apiClient from '../../services/api.client';
import DataTable from '../../components/DataTable';
import Modal from '../../components/Modal';

interface SpaceRole {
  spaceId: string;
  spaceKey?: string;
  role?: string;
  source: 'user_role' | 'membership';
}

interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  department: string | null;
  title: string | null;
  isInternal: boolean;
  isExternal: boolean;
  isVerified: boolean;
  isApproved: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: string[];
  spaceRoles: SpaceRole[];
}

interface RoleRow {
  id: string;
  name: string;
  description: string | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  permissionCount: number;
}

interface Department {
  id: string;
  name: string;
  key: string | null;
  parentId: string | null;
  memberCount: number;
}

type Tab = 'users' | 'departments' | 'requests';

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>('users');
  return (
    <div>
      <header className="mb-5">
        <h1 className="text-2xl font-bold">관리자</h1>
        <p className="text-sm text-gray-500 mt-1">
          사용자·역할·조직을 한 곳에서 관리합니다. 이 화면은 전사 관리자(org_admin) 이상만 볼 수
          있습니다.
        </p>
      </header>

      <div className="space-nav mb-4" role="tablist" aria-label="관리자 섹션">
        {(
          [
            ['users', '사용자'],
            ['departments', '조직/부서'],
            ['requests', '가입 승인'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            className={`space-nav-link${tab === id ? ' is-active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'users' && <UsersTab />}
      {tab === 'departments' && <DepartmentsTab />}
      {tab === 'requests' && <RequestsTab />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// 사용자
// ─────────────────────────────────────────────────────────
function UsersTab() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [roleModal, setRoleModal] = useState<AdminUser | null>(null);

  const { data: users, isLoading } = useQuery({
    queryKey: ['admin-users', q],
    queryFn: async () => {
      const res = await apiClient.get('/api/admin/users', { params: q ? { q } : {} });
      return res.data as AdminUser[];
    },
  });

  const { data: roles } = useQuery({
    queryKey: ['admin-roles'],
    queryFn: async () => {
      const res = await apiClient.get('/api/admin/roles');
      return res.data as RoleRow[];
    },
  });

  const setActive = useMutation({
    mutationFn: async (u: AdminUser) => {
      await apiClient.patch(`/api/admin/users/${u.id}/active`, { isActive: !u.isActive });
    },
    onSuccess: () => {
      toast.success('계정 상태를 변경했습니다.');
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.message ?? '변경에 실패했습니다.'),
  });

  const rows = useMemo(() => users ?? [], [users]);

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <div className="flex-1 min-w-56">
          <label htmlFor="admin-user-search" className="block text-xs font-medium text-gray-600 mb-1">
            사용자 검색
          </label>
          <input
            id="admin-user-search"
            type="search"
            className="input w-full"
            placeholder="이름·이메일·부서"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <p role="status" className="text-sm text-gray-500">
          {rows.length}명
        </p>
      </div>

      {isLoading ? (
        <p role="status">Loading...</p>
      ) : (
        <DataTable
          caption="사용자 목록"
          rowKey={(u: AdminUser) => u.id}
          rows={rows}
          rowHeader={(u: AdminUser) => (
            <span>
              {u.displayName}
              <span className="block text-xs text-gray-400">{u.email}</span>
            </span>
          )}
          columns={[
            {
              key: 'kind',
              header: '구분',
              value: (u) => (u.isInternal ? '내부' : '외부'),
              render: (u) => (
                <span className={`badge ${u.isInternal ? 'badge-approved' : 'badge-open'}`}>
                  {u.isInternal ? '내부' : '외부'}
                </span>
              ),
            },
            {
              key: 'roles',
              header: '역할',
              value: (u) => u.roles.join(', '),
              render: (u) =>
                u.roles.length ? (
                  <span className="text-xs">{u.roles.join(', ')}</span>
                ) : (
                  <span className="text-xs text-gray-400">없음</span>
                ),
            },
            {
              key: 'spaceRoles',
              header: '프로젝트 역할',
              value: (u) => u.spaceRoles.map((s) => `${s.spaceKey}:${s.role}`).join(', '),
              render: (u) =>
                u.spaceRoles.length ? (
                  <span className="text-xs">
                    {u.spaceRoles.map((s, i) => (
                      <span key={i} className="inline-block mr-2">
                        {s.spaceKey} · {s.role}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="text-xs text-gray-400">—</span>
                ),
            },
            {
              key: 'status',
              header: '상태',
              value: (u) => (u.isActive ? 'active' : 'inactive'),
              render: (u) => (
                <span className={`badge ${u.isActive ? 'badge-approved' : 'badge-obsolete'}`}>
                  {u.isActive ? '활성' : '비활성'}
                </span>
              ),
            },
            {
              key: 'last',
              header: '최근 로그인',
              value: (u) => u.lastLoginAt ?? '',
              render: (u) => (
                <span className="text-xs text-gray-500">
                  {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : '—'}
                </span>
              ),
            },
            {
              key: 'actions',
              header: '작업',
              render: (u) => (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setRoleModal(u)}
                  >
                    역할
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${u.isActive ? 'btn-danger' : 'btn-primary'}`}
                    disabled={setActive.isPending}
                    onClick={() => setActive.mutate(u)}
                  >
                    {u.isActive ? '비활성화' : '활성화'}
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      <RoleModal user={roleModal} roles={roles ?? []} onClose={() => setRoleModal(null)} />
    </div>
  );
}

function RoleModal({
  user,
  roles,
  onClose,
}: {
  user: AdminUser | null;
  roles: RoleRow[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [roleId, setRoleId] = useState('');

  const grant = useMutation({
    mutationFn: async () => {
      await apiClient.post(`/api/admin/users/${user!.id}/roles`, { roleId });
    },
    onSuccess: () => {
      toast.success('역할을 부여했습니다.');
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setRoleId('');
    },
    onError: (e: any) => toast.error(e?.response?.data?.message ?? '부여에 실패했습니다.'),
  });

  const revoke = useMutation({
    mutationFn: async (roleName: string) => {
      const role = roles.find((r) => r.name === roleName);
      if (!role) throw new Error('역할을 찾을 수 없습니다.');
      await apiClient.delete(`/api/admin/users/${user!.id}/roles/${role.id}`);
    },
    onSuccess: () => {
      toast.success('역할을 회수했습니다.');
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.message ?? '회수에 실패했습니다.'),
  });

  if (!user) return null;

  return (
    <Modal open={!!user} onClose={onClose} title={`역할 관리 — ${user.displayName}`}>
      <div className="space-y-4">
        <div>
          <p className="text-sm font-medium mb-2">현재 전역 역할</p>
          {user.roles.length === 0 ? (
            <p className="text-sm text-gray-500">없음</p>
          ) : (
            <ul className="space-y-2">
              {user.roles.map((r) => (
                <li key={r} className="flex items-center justify-between border rounded px-3 py-2">
                  <span className="text-sm">{r}</span>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(r)}
                  >
                    회수
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <label htmlFor="role-select" className="block text-sm font-medium mb-1">
            역할 추가
          </label>
          <div className="flex gap-2">
            <select
              id="role-select"
              className="input flex-1"
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
            >
              <option value="">선택…</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id} disabled={user.roles.includes(r.name)}>
                  {r.name} ({r.permissionCount}개 권한)
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!roleId || grant.isPending}
              onClick={() => grant.mutate()}
            >
              부여
            </button>
          </div>
          <p className="text-xs text-gray-500 mt-2">
            외부 사용자에게는 관리자 역할을 부여할 수 없습니다.
          </p>
        </div>

        <div className="flex justify-end">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            닫기
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ─────────────────────────────────────────────────────────
// 조직/부서
// ─────────────────────────────────────────────────────────
function DepartmentsTab() {
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [parentId, setParentId] = useState('');

  const { data: depts, isLoading } = useQuery({
    queryKey: ['admin-departments'],
    queryFn: async () => {
      const res = await apiClient.get('/api/admin/departments');
      return res.data as Department[];
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      await apiClient.post('/api/admin/departments', {
        name,
        key: key || undefined,
        parentId: parentId || null,
      });
    },
    onSuccess: () => {
      toast.success('부서를 추가했습니다.');
      qc.invalidateQueries({ queryKey: ['admin-departments'] });
      setCreateOpen(false);
      setName('');
      setKey('');
      setParentId('');
    },
    onError: (e: any) => toast.error(e?.response?.data?.message ?? '추가에 실패했습니다.'),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/api/admin/departments/${id}`);
    },
    onSuccess: () => {
      toast.success('부서를 삭제했습니다.');
      qc.invalidateQueries({ queryKey: ['admin-departments'] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.message ?? '삭제에 실패했습니다.'),
  });

  // 계층 트리 구성
  const tree = useMemo(() => {
    const list = depts ?? [];
    const byParent = new Map<string | null, Department[]>();
    for (const d of list) {
      const arr = byParent.get(d.parentId) ?? [];
      arr.push(d);
      byParent.set(d.parentId, arr);
    }
    return byParent;
  }, [depts]);

  const renderLevel = (parent: string | null, depth: number): JSX.Element[] => {
    const children = tree.get(parent) ?? [];
    return children.flatMap((d) => [
      <li key={d.id} style={{ marginLeft: depth * 20 }} className="py-1.5 flex items-center gap-2">
        <span className="text-sm">
          {depth > 0 && <span aria-hidden="true" className="text-gray-300 mr-1">└</span>}
          {d.name}
          {d.key && <span className="ml-2 text-xs text-gray-400">[{d.key}]</span>}
          <span className="ml-2 text-xs text-gray-400">인원 {d.memberCount}</span>
        </span>
        <button
          type="button"
          className="btn btn-danger btn-sm ml-auto"
          disabled={remove.isPending}
          onClick={() => {
            if (confirm(`'${d.name}' 부서를 삭제할까요?`)) remove.mutate(d.id);
          }}
        >
          삭제
        </button>
      </li>,
      ...renderLevel(d.id, depth + 1),
    ]);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500">
          전사 &gt; 부서 &gt; 팀 순서로 계층을 만들 수 있습니다. 인원이 있거나 하위 부서가 있는
          부서는 삭제되지 않습니다.
        </p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
          부서 추가
        </button>
      </div>

      {isLoading ? (
        <p role="status">Loading...</p>
      ) : (depts ?? []).length === 0 ? (
        <p className="text-sm text-gray-500">아직 부서가 없습니다. "부서 추가"로 시작하세요.</p>
      ) : (
        <ul className="border rounded divide-y">{renderLevel(null, 0)}</ul>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="부서 추가">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <div>
            <label htmlFor="dept-name" className="block text-sm font-medium mb-1">
              이름
            </label>
            <input
              id="dept-name"
              className="input w-full"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="dept-key" className="block text-sm font-medium mb-1">
              키 (선택)
            </label>
            <input
              id="dept-key"
              className="input w-full"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="예: DEV"
            />
          </div>
          <div>
            <label htmlFor="dept-parent" className="block text-sm font-medium mb-1">
              상위 부서 (선택)
            </label>
            <select
              id="dept-parent"
              className="input w-full"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
            >
              <option value="">없음 (최상위)</option>
              {(depts ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>
              취소
            </button>
            <button type="submit" className="btn btn-primary" disabled={create.isPending || !name}>
              추가
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// 가입 승인
// ─────────────────────────────────────────────────────────
interface RegistrationRequest {
  id: string;
  email: string;
  displayName: string;
  requestedRole: string | null;
  reason: string | null;
  isEmailVerified: boolean;
  status: string;
  createdAt: string;
}

function RequestsTab() {
  const qc = useQueryClient();
  const [comment, setComment] = useState('');

  const { data: requests, isLoading } = useQuery({
    queryKey: ['admin-reg-requests'],
    queryFn: async () => {
      const res = await apiClient.get('/api/auth/registration-requests', { params: { status: 'pending' } });
      return res.data as RegistrationRequest[];
    },
  });

  const decide = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) => {
      await apiClient.post('/api/auth/registration-requests/decide', {
        requestId: id,
        decision,
        comment: comment || undefined,
      });
    },
    onSuccess: (_d, v) => {
      toast.success(v.decision === 'approved' ? '승인했습니다.' : '거부했습니다.');
      qc.invalidateQueries({ queryKey: ['admin-reg-requests'] });
      setComment('');
    },
    onError: (e: any) => toast.error(e?.response?.data?.message ?? '처리에 실패했습니다.'),
  });

  const rows = requests ?? [];

  return (
    <div>
      <p role="status" className="text-sm text-gray-500 mb-3">
        승인 대기 {rows.length}건. 이메일 인증이 끝난 요청만 승인할 수 있습니다.
      </p>

      {isLoading ? (
        <p role="status">Loading...</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-gray-500">대기 중인 가입 요청이 없습니다.</p>
      ) : (
        <div className="space-y-3">
          <div>
            <label htmlFor="decide-comment" className="block text-xs font-medium text-gray-600 mb-1">
              처리 의견 (선택, 모든 결정에 함께 기록됩니다)
            </label>
            <input
              id="decide-comment"
              className="input w-full"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>

          <DataTable
            caption="가입 승인 대기 목록"
            rowKey={(r: RegistrationRequest) => r.id}
            rows={rows}
            rowHeader={(r) => (
              <span>
                {r.displayName}
                <span className="block text-xs text-gray-400">{r.email}</span>
              </span>
            )}
            columns={[
              {
                key: 'verified',
                header: '이메일 인증',
                value: (r) => (r.isEmailVerified ? 'verified' : 'pending'),
                render: (r) => (
                  <span className={`badge ${r.isEmailVerified ? 'badge-approved' : 'badge-obsolete'}`}>
                    {r.isEmailVerified ? '완료' : '미완료'}
                  </span>
                ),
              },
              {
                key: 'requestedRole',
                header: '요청 역할',
                value: (r) => r.requestedRole ?? '',
                render: (r) => <span className="text-xs">{r.requestedRole ?? '—'}</span>,
              },
              {
                key: 'reason',
                header: '사유',
                value: (r) => r.reason ?? '',
                render: (r) => <span className="text-xs text-gray-600">{r.reason ?? '—'}</span>,
              },
              {
                key: 'createdAt',
                header: '신청일',
                value: (r) => r.createdAt,
                render: (r) => (
                  <span className="text-xs text-gray-500">
                    {new Date(r.createdAt).toLocaleDateString()}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: '결정',
                render: (r) => (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={decide.isPending || !r.isEmailVerified}
                      title={!r.isEmailVerified ? '이메일 인증 후 승인할 수 있습니다' : undefined}
                      onClick={() => decide.mutate({ id: r.id, decision: 'approved' })}
                    >
                      승인
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={decide.isPending}
                      onClick={() => decide.mutate({ id: r.id, decision: 'rejected' })}
                    >
                      거부
                    </button>
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}
    </div>
  );
}
