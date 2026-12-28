import { useRef, useState, type ChangeEvent } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/Button/Button';
import { BANNER_IMAGE_TYPES, toBannerImage } from '@/lib/bannerImage';
import { classBannerStyle, hasOwnClassImage } from '@/lib/classBannerGradients';
import { useClass, type Class } from '@/lib/classContext';
import { SavedNotice, SettingError } from './SettingNotes';

/** Class Settings' image: the banner as the card shows it, and the buttons that change it at once. Keyed by class. */
export function ClassImageSection({ classItem }: { classItem: Class }) {
  const { setClassImage } = useClass();
  // The row the dialog opened with keeps the old address.
  const [imageUrl, setImageUrl] = useState(classItem.image_url ?? null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadButton = useRef<HTMLButtonElement>(null);
  const hasImage = hasOwnClassImage(imageUrl);

  const save = async (action: 'upload' | 'remove', image: () => Promise<Blob | null>) => {
    if (busy) return;
    setBusy(action);
    setNotice(null);
    setError(null);
    try {
      const saved = await setClassImage(classItem.id, await image());
      flushSync(() => {
        setImageUrl(saved);
        setNotice(action === 'upload' ? 'Image saved.' : 'Image removed.');
        setBusy(null);
      });
      // Remove goes with the image: keep the keyboard on the button that stays.
      if (action === 'remove') uploadButton.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update the class image');
      setBusy(null);
    }
  };

  const handlePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be picked again
    if (file) void save('upload', () => toBannerImage(file));
  };

  return (
    <section className="class-settings-modal__section">
      <div className="class-settings-modal__section-heading">
        <h2 className="class-settings-modal__label">Class image</h2>
        <p className="class-settings-modal__hint">
          Everyone in the class sees it on their class card. Wide pictures work best: only the middle strip shows.
        </p>
      </div>
      <div
        className="class-settings-modal__image-preview"
        role="img"
        aria-label={hasImage ? 'The class image' : 'No class image: the card shows a gradient'}
        style={classBannerStyle(classItem.id, imageUrl)}
      />
      <div className="class-settings-modal__link-actions">
        <Button
          ref={uploadButton}
          variant="outline"
          onClick={() => fileInput.current?.click()}
          disabled={busy === 'remove'}
          loading={busy === 'upload'}
          loadingLabel="Uploading…"
        >
          {hasImage ? 'Change image' : 'Upload image'}
        </Button>
        {hasImage && (
          <Button
            variant="danger-ghost"
            onClick={() => void save('remove', async () => null)}
            disabled={busy === 'upload'}
            loading={busy === 'remove'}
            loadingLabel="Removing…"
            aria-label="Remove image"
          >
            Remove
          </Button>
        )}
        <input
          ref={fileInput}
          type="file"
          hidden
          accept={BANNER_IMAGE_TYPES.join(',')}
          aria-label="Class image file"
          onChange={handlePick}
        />
        <SavedNotice>{notice}</SavedNotice>
      </div>
      <SettingError>{error}</SettingError>
    </section>
  );
}
