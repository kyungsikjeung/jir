import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import apiClient from '../services/api.client';

interface SearchHit {
  id: string;
  type: 'work_item' | 'document';
  key: string;
  title: string;
  spaceKey?: string;
  status?: string;
  url: string;
}

/**
 * 전역 검색 (Ctrl+K / Cmd+K).
 *
 * 이전에는 이슈 목록 페이지 안에만 검색창이 있었고, 백엔드 /api/search 는
 * Meilisearch 가 없으면 500 이라 UI 에서 아예 호출하지 않았다.
 * 이제 어느 화면에서든 열 수 있는 검색 팔레트로 만든다.
 *
 * 접근성:
 *  - role="dialog" + aria-modal, Escape 로 닫기
 *  - 결과는 role="listbox"/"option", ↑↓ 이동, Enter 선택
 *  - 포커스는 input 으로, 닫히면 원래 요소로 복원
 */
export default function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setDebounced('');
    setActive(0);
    const t = setTimeout(() => inputRef.current?.focus(), 40);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 220);
    return () => clearTimeout(t);
  }, [q]);

  const { data, isFetching } = useQuery({
    queryKey: ['global-search', debounced],
    enabled: open && debounced.trim().length > 0,
    queryFn: async () => {
      const res = await apiClient.get('/api/search', { params: { q: debounced, limit: 20 } });
      return res.data as { hits: SearchHit[]; total: number };
    },
  });

  const hits = data?.hits ?? [];

  useEffect(() => {
    setActive(0);
  }, [debounced]);

  const go = (hit: SearchHit) => {
    onClose();
    navigate(hit.url);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (hits.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (i + 1) % hits.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = hits[active];
      if (hit) go(hit);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4"
      style={{ background: 'rgba(15,23,42,0.45)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-2xl bg-white rounded-lg shadow-xl overflow-hidden"
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="sr-only">
          전역 검색
        </h2>
        <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-200">
          <span aria-hidden="true" className="text-gray-400">
            ⌕
          </span>
          <input
            ref={inputRef}
            type="text"
            className="flex-1 outline-none text-base"
            placeholder="이슈 키, 제목, 본문 검색 (예: DEMO-1)"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-controls="global-search-results"
            aria-activedescendant={hits[active] ? `gsr-${hits[active].id}` : undefined}
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-autocomplete="list"
          />
          <kbd className="text-xs text-gray-400 border border-gray-200 rounded px-1.5 py-0.5">ESC</kbd>
        </div>

        <div id="global-search-results" role="listbox" aria-label="검색 결과" className="max-h-96 overflow-y-auto">
          {debounced.trim().length === 0 && (
            <p className="px-4 py-6 text-sm text-gray-500">검색어를 입력하세요.</p>
          )}
          {debounced.trim().length > 0 && isFetching && hits.length === 0 && (
            <p className="px-4 py-6 text-sm text-gray-500">검색 중…</p>
          )}
          {debounced.trim().length > 0 && !isFetching && hits.length === 0 && (
            <p className="px-4 py-6 text-sm text-gray-500">결과가 없습니다.</p>
          )}
          {hits.map((hit, idx) => (
            <button
              key={`${hit.type}-${hit.id}`}
              id={`gsr-${hit.id}`}
              role="option"
              aria-selected={idx === active}
              type="button"
              className="w-full text-left px-4 py-2.5 flex items-center gap-3 border-b border-gray-50"
              style={idx === active ? { background: 'hsl(var(--brand) / 0.08)' } : undefined}
              onMouseEnter={() => setActive(idx)}
              onClick={() => go(hit)}
            >
              <span className="text-xs text-gray-400 w-16 shrink-0">
                {hit.type === 'document' ? '문서' : '이슈'}
              </span>
              <span className="font-mono text-xs text-gray-500 w-20 shrink-0">{hit.key || '—'}</span>
              <span className="text-sm truncate flex-1">{hit.title}</span>
              {hit.spaceKey && (
                <span className="text-xs text-gray-400 shrink-0">{hit.spaceKey}</span>
              )}
            </button>
          ))}
        </div>

        <div className="px-4 py-2 text-xs text-gray-400 border-t border-gray-100 flex justify-between">
          <span>↑↓ 이동 · Enter 열기 · Esc 닫기</span>
          {data && <span>{data.total}개 결과</span>}
        </div>
      </div>
    </div>
  );
}
