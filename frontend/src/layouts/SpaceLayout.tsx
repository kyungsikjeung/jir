import { useParams, Outlet, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import apiClient from '../services/api.client';
import SpaceNav from '../components/SpaceNav';

export default function SpaceLayout() {
  const { spaceKey } = useParams<{ spaceKey: string }>();
  const { data: space, isLoading, error } = useQuery({
    queryKey: ['space', spaceKey],
    queryFn: async () => {
      const res = await apiClient.get(`/api/spaces/${spaceKey}`);
      return res.data;
    },
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <p role="status">Loading...</p>
      </div>
    );
  }
  if (!space || error) {
    return (
      <div className="bg-white rounded-lg shadow p-8 text-center">
        <h1 className="text-xl font-bold mb-2">스페이스를 불러올 수 없습니다</h1>
        <p className="text-gray-500 mb-4">
          존재하지 않거나, 이 프로젝트에 접근 권한이 없습니다.
        </p>
        <Link to="/spaces" className="text-blue-600 hover:underline">
          스페이스 목록으로 →
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <header className="mb-4">
        <nav aria-label="위치" className="text-sm text-gray-500 mb-1">
          <Link to="/spaces" className="hover:underline">
            Spaces
          </Link>{' '}
          /{' '}
          <span aria-current="page" className="text-gray-800 font-medium">
            {space.key}
          </span>
        </nav>
        <div className="flex items-baseline gap-3 flex-wrap">
          <h1 className="text-xl font-bold">{space.name}</h1>
          {space.aspiceLevel && (
            <span className="text-xs text-gray-500">ASPICE CL{space.aspiceLevel}</span>
          )}
        </div>
        {space.description && <p className="text-sm text-gray-500 mt-0.5">{space.description}</p>}
      </header>

      <SpaceNav />

      <div className="flex-1 min-h-0 pt-4">
        <Outlet />
      </div>
    </div>
  );
}
