import { ExternalLink } from 'lucide-react';
import { InfoPopover } from '@/components/InfoPopover/InfoPopover';
import { HOW, HOW_CHECKED, MEANING } from './words';
import './HowShared.scss';

const MODEL_SPECS = 'https://developers.cloudflare.com/workers-ai/models/clef-2/';

interface HowSharedProps {
  /** The check on close calls is switched on: say which model reads them, and link to it. */
  checked: boolean;
  align?: 'start' | 'end';
}

/** ⓘ with what the labels mean and how they are found. */
export function HowShared({ checked, align = 'start' }: HowSharedProps) {
  return (
    <span className="how-shared">
      <InfoPopover
        title="How shared text is found"
        align={align}
        body={
          <>
            <p className="how-shared__text">{MEANING}</p>
            <p className="how-shared__text">{checked ? `${HOW} ${HOW_CHECKED}` : HOW}</p>
          </>
        }
      />
      {checked && (
        <a className="how-shared__model" href={MODEL_SPECS} target="_blank" rel="noopener noreferrer">
          Powered by Cloudflare Clef 2
          <ExternalLink size={12} aria-label="(opens in a new tab)" />
        </a>
      )}
    </span>
  );
}
