import { useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
// Not used here: every other page with a dialog imports Modal, whose code the entry chunk has. Without it, the bundler
// splits useDialog, which this page's Drawer needs, out of the entry into one more file for every visitor.
import '@components/Modal/Modal';
import { useAuth } from '@/lib/auth';
import { useClass, useSelectedClassRole } from '@/lib/classContext';
import { openCreateClass, openJoinClass } from '@/lib/openClassDialogs';
import { HelpCenter } from '../components/HelpCenter';
import { helpContent } from '../content';
import type { Guide } from '../guideTypes';
import { guideIn, guidePath, HELP_CENTER_PATH, listed, readerLabel, setFor, stepFromQuery } from '../helpModel';

const DIALOGS = { 'join-class': openJoinClass, 'create-class': openCreateClass };

/**
 * `/app/help-center/:guideId?step=`: short guides for the reader's role in the selected class. The address says which
 * guide is open, and at which step; one that is not the reader's opens nothing.
 *
 * Opening a guide from its card is a step in the browser's history, so Back closes it. Its own steps are not, and closing
 * it takes that one step back, so the page is in the history once.
 */
export default function HelpCenterPage() {
  const { guideId } = useParams();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const fromList = (state as { fromList?: boolean } | null)?.fromList === true;
  const { selectedClass } = useClass();
  const { canCreateClasses } = useAuth();
  const role = setFor(useSelectedClassRole(), canCreateClasses);

  const guides = useMemo(() => role && listed(helpContent.sets[role], helpContent.guides), [role]);
  const guide = guides ? guideIn(guides, guideId) : null;
  const opened = guide && { guide, step: stepFromQuery(query.get('step'), guide.steps.length) };

  // The shell closes its dialogs whenever the path changes, so one is asked for only once the guide's address has
  // gone. The player has given focus back to the card by then, and the dialog gives it back there too.
  const wanted = useRef<keyof typeof DIALOGS>(null);
  // Going back takes a moment, and a second close in it would go back twice.
  const closing = useRef(false);
  useEffect(() => {
    closing.current = false;
    if (guideId !== undefined || !wanted.current) return;
    const open = DIALOGS[wanted.current];
    wanted.current = null;
    open();
  }, [guideId]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (fromList) navigate(-1);
    else navigate(HELP_CENTER_PATH, { replace: true });
  };

  const go = ({ open }: Guide) => {
    if ('to' in open) {
      navigate(open.to);
      return;
    }
    wanted.current = open.dialog;
    close();
  };

  return (
    <HelpCenter
      reader={role && readerLabel(role, selectedClass?.name)}
      guides={guides}
      scenes={helpContent.scenes}
      opened={opened}
      onOpen={(id) => navigate(guidePath(id), { state: { fromList: true } })}
      onStep={(step) => guide && navigate(guidePath(guide.id, step), { replace: true, state })}
      onClose={close}
      onGo={go}
    />
  );
}
