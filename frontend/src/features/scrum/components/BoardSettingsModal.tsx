import { useEffect, useRef, useState } from 'react';
import { FolderGit2, Loader2, Trash2 } from 'lucide-react';
import { FoldList } from '@components/Fold/Fold';
import { useStagger } from '@components/hooks/useStagger';
import { Modal } from '@components/Modal/Modal';
import { api } from '@/lib/api';
import type { ApiScrumRepo } from '@/lib/api';
import type { EstimateScale } from '../config/scrumTags';
import { ScalePicker } from './ScalePicker';
import './BoardSettingsModal.scss';

interface Props {
  /** False while it leaves: the page keeps it until it has gone. @default true */
  open?: boolean;
  projectId: string;
  scale: EstimateScale;
  canWrite: boolean;
  onClose: () => void;
  onChangeScale: (scale: EstimateScale) => void;
  onNotice: (kind: 'error' | 'success', message: string) => void;
}

/**
 * Board settings — the project's estimate scale and its repo registry.
 *
 * Repo tokens are write-only by design: the API returns `has_token` and never
 * the credential, so this panel can show that a token is set but can never
 * display or pre-fill one.
 *
 * The page gives it a new key at each opening, so the repositories are read each time it opens. The sheet
 * itself takes focus: the first field is far down, for a token few boards need.
 */
export default function BoardSettingsModal({
  open = true, projectId, scale, canWrite, onClose, onChangeScale, onNotice,
}: Props) {
  const [repos, setRepos] = useState<ApiScrumRepo[] | null>(null);
  const [repoUrl, setRepoUrl] = useState('');
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const reposRef = useRef<HTMLDivElement>(null);
  useStagger(reposRef, repos !== null, { items: 'li' });

  useEffect(() => {
    let alive = true;
    api.getScrumRepos(projectId)
      .then(({ repos: rows }) => { if (alive) setRepos(rows); })
      .catch(() => { if (alive) setRepos([]); });
    return () => { alive = false; };
  }, [projectId]);

  const addRepo = async () => {
    const url = repoUrl.trim();
    if (!url || saving) return;
    setSaving(true);
    try {
      const { repo } = await api.addScrumRepo(projectId, {
        repo_url: url,
        ...(token.trim() ? { access_token: token.trim() } : {}),
      });
      // An address saved again only replaces its token: it keeps its place, as the API lists it.
      setRepos((prev) => (prev?.some((r) => r.id === repo.id)
        ? prev.map((r) => (r.id === repo.id ? repo : r))
        : [...(prev ?? []), repo]));
      setRepoUrl('');
      setToken('');
      onNotice('success', 'Repository saved');
    } catch (err) {
      onNotice('error', err instanceof Error ? err.message : 'Couldn’t save the repository');
    } finally {
      setSaving(false);
    }
  };

  const removeRepo = async (repo: ApiScrumRepo) => {
    try {
      await api.deleteScrumRepo(repo.id);
      setRepos((prev) => (prev ?? []).filter((r) => r.id !== repo.id));
      onNotice('success', 'Repository removed');
    } catch (err) {
      onNotice('error', err instanceof Error ? err.message : 'Couldn’t remove the repository');
    }
  };

  return (
    <Modal
      ref={sheetRef}
      open={open}
      onClose={onClose}
      title="Board settings"
      className="board-settings"
      initialFocusRef={sheetRef}
      glideKey={repos === null ? 'loading' : 'ready'}
    >
      <section className="board-settings__section">
        <h3 className="board-settings__section-title">Estimate scale</h3>
        <p className="board-settings__hint">
          Changing the scale only changes the values offered from now on — points already
          on stories and tasks stay as they are.
        </p>
        <ScalePicker value={scale} onChange={canWrite ? onChangeScale : undefined} />
      </section>

      <section className="board-settings__section">
        <h3 className="board-settings__section-title">Repositories</h3>
        <p className="board-settings__hint">
          Link the team’s repositories so pull requests show their status on task cards.
          Public GitHub repositories need no token. For a private one, create a fine-grained
          personal access token limited to that repository with read-only access to pull
          requests. git.ucsc.edu works the same way with a token that has the read_api scope.
          Tokens are write-only: never shown again, and adding the same repository replaces
          its token.
        </p>

        <div ref={reposRef}>
          {repos === null ? <p className="board-settings__loading">Loading repositories…</p> : (
            <FoldList
              className="board-settings__repos"
              items={repos}
              itemKey={(r) => r.id}
              empty={<p className="board-settings__empty">No repositories linked yet.</p>}
              renderItem={(r) => (
                <div className="board-settings__repo">
                  {/* One glyph for both providers, as the design's PR chip does: lucide
                      1.x dropped brand logos, and the URL beside it names the host. */}
                  <FolderGit2 size={14} aria-hidden="true" />
                  <span className="board-settings__repo-url">{r.repo_url}</span>
                  {r.has_token && <span className="board-settings__token-chip">Token set</span>}
                  {canWrite && (
                    <button
                      type="button"
                      className="board-settings__repo-remove"
                      aria-label={`Remove ${r.repo_url}`}
                      onClick={() => removeRepo(r)}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              )}
            />
          )}
        </div>

        {canWrite && (
          <div className="board-settings__add">
            <label>
              <span className="board-settings__label">Repository URL</span>
              <input
                type="url"
                value={repoUrl}
                placeholder="https://github.com/team/project"
                onChange={(e) => setRepoUrl(e.target.value)}
              />
            </label>
            <label>
              <span className="board-settings__label">Access token (optional)</span>
              <input
                type="password"
                value={token}
                autoComplete="off"
                placeholder="Only for private repositories"
                onChange={(e) => setToken(e.target.value)}
              />
            </label>
            {/* Busy is not disabled: addRepo()'s in-flight guard ignores a second click. */}
            <button
              type="button"
              className="board-settings__add-button"
              onClick={addRepo}
              disabled={!repoUrl.trim()}
              aria-busy={saving}
            >
              {saving && <Loader2 className="board-settings__spinner" size={14} aria-hidden="true" />}
              {saving ? 'Saving…' : 'Add repository'}
            </button>
          </div>
        )}
      </section>
    </Modal>
  );
}
