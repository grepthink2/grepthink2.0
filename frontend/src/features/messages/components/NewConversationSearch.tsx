import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { PencilLine as PencilLineIcon, Search as SearchIcon, X as XIcon } from 'lucide-react';
import { api } from '@/lib/api';
import type { ApiContact } from '@/lib/api';
import { emailToDisplayName } from '@features/app/utils/memberUtils';
import { Avatar } from '@/components/Avatar/Avatar';
import { Popover } from '@/components/Popover/Popover';
import { Skeleton } from '@/components/Skeleton/Skeleton';
import { useStagger } from '@/components/hooks/useStagger';
import { touchScreen } from '@/lib/touchScreen';

/**
 * Button + Popover in the messages left-pane header that lets the user
 * find and start a conversation with anyone they're allowed to message
 * (peers across their enrolled/owned classes).
 *
 * Clicking the pencil icon opens a search panel. Results come from a
 * debounced GET /api/messages/contacts?q= call — the backend already
 * excludes the caller and enforces messaging eligibility (anyone who
 * shares a class, including two instructors), so no client-side
 * filtering is needed.
 * Clicking a result navigates to /app/messages/compose?to={userId}&name={displayName}.
 */
export const NewConversationSearch: React.FC = () => {
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState<ApiContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // How many times it has opened: the people arrive in turn once in each.
  const [openings, setOpenings] = useState(0);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const resultsRef = useRef<HTMLUListElement>(null);
  useStagger(resultsRef, open && !loading && !error, { arrivalKey: String(openings) });

  // Debounced server-side search. Only runs while the panel is open, and
  // re-fetches whenever the query changes (including the empty-query fetch
  // that shows the full contact list right after opening). `loading` is
  // flipped on synchronously by the triggering event handlers below
  // (handleOpen / handleQueryChange), not here — setting state directly in
  // an effect body causes an extra cascading render.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const res = await api.getContacts(query);
        if (!cancelled) {
          setContacts(res.contacts);
          setError(null);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          // Not the last search's people: Enter would write to one of them.
          setContacts([]);
          setError((err as Error).message);
          setLoading(false);
        }
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [open, query]);

  // On a touch screen the panel takes focus, not the search: the people are listed to pick from, and the keyboard would
  // cover them.
  useEffect(() => {
    if (open && touchScreen()) resultsRef.current?.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
  }, [open]);

  // The last search is cleared here, not on closing: the panel shows it until it has gone.
  const handleOpen = () => {
    setOpen(true);
    setOpenings((n) => n + 1);
    setQuery('');
    setLoading(true);
  };

  // Focus in the panel would go down with it, so it goes back to the trigger first. Stable, so Popover keeps its
  // listeners.
  const handleClose = useCallback(() => {
    if (document.activeElement?.closest('.new-conv-search__panel')) triggerRef.current?.focus({ preventScroll: true });
    setOpen(false);
  }, []);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    setLoading(true);
  };

  const contactName = (c: ApiContact) => c.name || emailToDisplayName(c.email ?? undefined);

  const handleSelect = (c: ApiContact) => {
    handleClose();
    navigate(
      `/app/messages/compose?to=${c.id}&name=${encodeURIComponent(contactName(c))}`,
      { viewTransition: true },
    );
  };

  return (
    <Popover
      open={open}
      onClose={handleClose}
      align="end"
      padded={false}
      className="new-conv-search__panel"
      role="dialog"
      aria-label="New conversation"
      tabIndex={-1}
      anchor={(
        <button
          ref={triggerRef}
          type="button"
          className="new-conv-search__trigger"
          aria-label="New conversation"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={open ? handleClose : handleOpen}
        >
          {open ? <XIcon size={18} /> : <PencilLineIcon size={18} />}
        </button>
      )}
    >
      <div className="new-conv-search__input-row">
        <SearchIcon size={15} className="new-conv-search__icon" />
        <input
          autoFocus={!touchScreen()}
          type="text"
          className="new-conv-search__input"
          placeholder="Search classmates…"
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !loading && contacts.length === 1)
              handleSelect(contacts[0]);
          }}
        />
      </div>

      <ul ref={resultsRef} className="new-conv-search__results" aria-busy={loading}>
        {loading &&
          Array.from({ length: 3 }).map((_, i) => (
            <li key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px' }}>
              <Skeleton circle height={36} />
              <Skeleton width="55%" height={13} />
            </li>
          ))}
        {error && !loading && (
          <li className="new-conv-search__status new-conv-search__status--error">
            {error}
          </li>
        )}
        {!loading && !error && contacts.length === 0 && (
          <li className="new-conv-search__status">
            {query ? 'No results.' : 'No classmates found.'}
          </li>
        )}
        {!loading &&
          contacts.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="new-conv-search__result"
                onClick={() => handleSelect(c)}
              >
                {/* The contact's own name or email, as the inbox's DM rows use, so a person keeps
                    one colour; with neither, "?" rather than the initials of "Unknown". */}
                <Avatar name={c.name || c.email || undefined} src={c.image_url ?? undefined} size="md" decorative />
                <div className="new-conv-search__result-text">
                  <span className="new-conv-search__result-name">
                    {contactName(c)}
                  </span>
                </div>
              </button>
            </li>
          ))}
      </ul>
    </Popover>
  );
};
