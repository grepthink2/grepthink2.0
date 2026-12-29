import { Fold } from '@/components/Fold/Fold';
import { DrawnCheck } from '@/components/SwapLabel/SwapLabel';
import { GapFold } from './GapFold';

/** What a save did, beside its button. The status line is always on the page, so a screen reader announces the text. */
export function SavedNotice({ children }: { children: string | null }) {
  return (
    <div className="class-settings-modal__link-notice" role="status">
      <Fold open={children !== null}>
        <span className="class-settings-modal__link-notice-text">
          <DrawnCheck size={14} />
          {children}
        </span>
      </Fold>
    </div>
  );
}

/** Why something could not be saved: it folds in under its control. */
export function SettingError({ id, children }: { id?: string; children: string | null }) {
  return (
    <GapFold open={children !== null}>
      <p id={id} className="class-settings-modal__export-error" role={id ? undefined : 'alert'}>
        {children}
      </p>
    </GapFold>
  );
}
