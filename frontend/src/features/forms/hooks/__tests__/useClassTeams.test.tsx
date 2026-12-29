import { renderHook, waitFor } from '@testing-library/react';
import { api, type ApiProject, type ApiStudent } from '@/lib/api';
import { deferred } from '@/test/deferred';
import { useClassTeams } from '../useClassTeams';

const project = (id: string, name: string) => ({ id, name }) as ApiProject;
const student = (user_id: string | undefined, project_id: string | null, rest: Partial<ApiStudent> = {}) =>
  ({ id: `e-${user_id}`, user_id, project_id, enrollment_role: 'student', first_name: 'Ada', last_name: user_id, ...rest }) as ApiStudent;

describe('useClassTeams', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('answers the teams with someone on them, by name', async () => {
    vi.spyOn(api, 'getClassProjectsOverview').mockResolvedValue({
      projects: [project('p-2', 'Tidepool'), project('p-3', 'Empty'), project('p-1', 'Driftwood')],
      students: [
        student('u-1', 'p-2'), student('u-2', 'p-1', { first_name: undefined, last_name: undefined }), student('u-3', null),
        student('u-4', 'p-3', { enrollment_role: 'ta' }), student(undefined, 'p-3'),
      ],
    });
    const { result } = renderHook(() => useClassTeams('c-1'));
    expect(result.current).toEqual({ teams: [], loading: true, failed: false });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.teams).toEqual([
      { id: 'p-1', name: 'Driftwood', members: [{ user_id: 'u-2', name: 'A student' }] },
      { id: 'p-2', name: 'Tidepool', members: [{ user_id: 'u-1', name: 'Ada u-1' }] },
    ]);
  });

  it('says when they could not be read, and forgets another class’s', async () => {
    const late = deferred<{ projects: ApiProject[]; students: ApiStudent[] }>();
    const read = vi.spyOn(api, 'getClassProjectsOverview').mockRejectedValueOnce(new Error('down')).mockReturnValueOnce(late.promise);
    const { result, rerender } = renderHook(({ id }: { id: string | null }) => useClassTeams(id), { initialProps: { id: 'c-1' as string | null } });
    await waitFor(() => expect(result.current.failed).toBe(true));
    rerender({ id: 'c-2' });
    expect(result.current).toEqual({ teams: [], loading: true, failed: false });
    rerender({ id: null });
    late.resolve({ projects: [project('p-1', 'Driftwood')], students: [student('u-1', 'p-1')] });
    await late.promise;
    expect(result.current).toEqual({ teams: [], loading: false, failed: false });
    expect(read).toHaveBeenCalledTimes(2);
  });
});
