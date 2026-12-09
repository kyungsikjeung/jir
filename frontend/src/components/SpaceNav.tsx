import { useEffect, useId, useRef, useState } from 'react';
import { NavLink, useParams, useLocation } from 'react-router-dom';

/**
 * 스페이스 섹션 네비게이션.
 *
 * 이전: 13개 탭이 한 줄에 나열되어 1200px 화면에서도 헤더가 235px를 차지했다.
 *       (WCAG 2.2 1.4.10 리플로우 위반 소지, 좁은 화면에서 가로 스크롤)
 * 이후: 매일 쓰는 4개(대시보드/Issues/Docs/My Work)를 앞에 두고,
 *       나머지는 "더보기" 메뉴에서 업무 영역별로 묶어 보여준다.
 *       → 기본 헤더 높이가 절반 이하로 줄고, 자주 쓰는 것은 클릭 1회 유지.
 */

type Item = { to: string; label: string; end?: boolean };

const PRIMARY: Item[] = [
  { to: '', label: '대시보드', end: true },
  { to: 'issues', label: 'Issues' },
  { to: 'docs', label: 'Docs' },
  { to: 'mywork', label: 'My Work' },
];

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: '계획',
    items: [
      { to: 'wbs', label: 'WBS' },
      { to: 'rr', label: 'R&R' },
    ],
  },
  {
    title: '품질',
    items: [
      { to: 'reviews', label: 'Reviews' },
      { to: 'approvals', label: 'Approvals' },
      { to: 'trace', label: 'Traceability' },
      { to: 'compliance', label: 'Compliance' },
    ],
  },
  {
    title: '증적',
    items: [
      { to: 'signatures', label: '전자서명' },
      { to: 'audit', label: '감사' },
      { to: 'export', label: 'Export' },
    ],
  },
];

const ALL_TABS = [...PRIMARY, ...GROUPS.flatMap((g) => g.items)];

export default function SpaceNav() {
  const { spaceKey } = useParams<{ spaceKey: string }>();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // 경로가 바뀌면 더보기 메뉴를 닫는다
  useEffect(() => setOpen(false), [location.pathname]);

  // 바깥 클릭 / Escape 로 닫기
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const href = (to: string) => (to ? `/spaces/${spaceKey}/${to}` : `/spaces/${spaceKey}`);

  // 현재 경로가 "더보기" 그룹 안에 있는지 — 있으면 버튼을 강조하고 라벨을 바꾼다
  const current = ALL_TABS.find((t) => {
    if (t.end) return location.pathname === href(t.to);
    return location.pathname.startsWith(href(t.to));
  });
  const inMore = !!current && !PRIMARY.some((p) => p.to === current.to);

  return (
    <nav aria-label="스페이스 섹션" className="space-nav-wrap">
      <div className="space-nav" role="list">
        {PRIMARY.map((tab) => (
          <NavLink
            key={tab.to}
            to={href(tab.to)}
            end={tab.end}
            role="listitem"
            className={({ isActive }) => `space-nav-link${isActive ? ' is-active' : ''}`}
          >
            {tab.label}
          </NavLink>
        ))}

        <div className="space-more" ref={wrapRef}>
          <button
            type="button"
            className={`space-nav-link space-more-btn${inMore ? ' is-active' : ''}`}
            aria-expanded={open}
            aria-controls={menuId}
            aria-haspopup="true"
            onClick={() => setOpen((v) => !v)}
          >
            {inMore ? current!.label : '더보기'}
            <span aria-hidden="true" className="ml-1 text-[10px]">
              ▾
            </span>
          </button>

          {open && (
            <div id={menuId} className="space-more-menu" role="menu" aria-label="추가 섹션">
              {GROUPS.map((group) => (
                <div key={group.title} className="space-more-group">
                  <p className="space-more-title">{group.title}</p>
                  {group.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={href(item.to)}
                      role="menuitem"
                      className={({ isActive }) =>
                        `space-more-item${isActive ? ' is-active' : ''}`
                      }
                    >
                      {item.label}
                    </NavLink>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
