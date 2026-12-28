import { SwapLabel } from '@components/SwapLabel/SwapLabel';

const LABELS = ['Copy the prompt', 'Copied'];

/** What the button that copies the move-in prompt says, at one width. */
export default function CopyPromptLabel({ copied }: { copied: boolean }) {
  return (
    <SwapLabel name={copied ? 'copied' : 'copy'} widest={LABELS}>
      {copied ? 'Copied' : 'Copy the prompt'}
    </SwapLabel>
  );
}
