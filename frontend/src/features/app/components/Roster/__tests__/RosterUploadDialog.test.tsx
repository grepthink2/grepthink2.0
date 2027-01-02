/** The question before a roster upload: what it asks the API, and when Upload can be pressed. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '@/test/deferred';
import { uploadAnswer } from '@/test/rosterUpload';

vi.mock('@/lib/api', async () => {
  const { ApiError } = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return { ApiError, api: { previewClassRoster: vi.fn(), uploadClassRoster: vi.fn() } };
});

import { api, ApiError, type ApiRosterUploadResult } from '@/lib/api';
import RosterUploadDialog from '../RosterUploadDialog';

const FIRST = { name: '01', students: 149 };
const SECOND = { name: '02', students: 129 };
/** Section 01's new file, in a class that has 02 too: one of its students is Dropped. */
const ASKED = uploadAnswer({
  sections: [FIRST],
  replaced: [{ name: '01', students: 151 }],
  kept: [SECOND],
  leaving_teams: [{ name: 'Jonah Whitfield', project_name: 'Tidepool' }],
});
/** The same with 02 taken off: someone who was in both has nowhere else to be. */
const WITHOUT_SECOND = uploadAnswer({
  sections: [FIRST],
  replaced: [{ name: '01', students: 151 }, SECOND],
  leaving_teams: [...ASKED.leaving_teams, { name: 'Mei Okafor', project_name: 'Trailhead' }],
});

const preview = vi.mocked(api.previewClassRoster);
const upload = vi.mocked(api.uploadClassRoster);
const onClose = vi.fn();
const onUploaded = vi.fn<(result: ApiRosterUploadResult) => Promise<void>>();
let file: File;

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const click = async (el: HTMLElement) => {
  fireEvent.click(el);
  await settle();
};
const dialog = () => screen.getByRole('dialog', { name: 'Upload winter-01.csv?' });
const button = (name: string) => within(dialog()).getByRole('button', { name });
const remove = () => within(dialog()).getByRole('checkbox', { name: 'Section 02 Remove' });

async function open() {
  const view = render(<RosterUploadDialog open classId="c1" file={file} onClose={onClose} onUploaded={onUploaded} />);
  await settle();
  return view;
}

beforeEach(() => {
  vi.resetAllMocks();
  file = new File(['x'], 'winter-01.csv', { type: 'text/csv' });
  preview.mockResolvedValue(ASKED);
  upload.mockResolvedValue(ASKED);
  onUploaded.mockResolvedValue();
});
afterEach(() => vi.restoreAllMocks());

describe('RosterUploadDialog', () => {
  it('asks once what the file would do, and then uploads the same file', async () => {
    await open();
    expect(preview).toHaveBeenCalledExactlyOnceWith('c1', file, { removeSections: [] });
    expect(upload).not.toHaveBeenCalled();
    expect(dialog()).toHaveTextContent('Jonah Whitfield (Tidepool)');
    expect(button('Cancel')).toHaveFocus();

    await click(button('Upload'));
    expect(preview).toHaveBeenCalledOnce();
    expect(upload).toHaveBeenCalledExactlyOnceWith('c1', file, { removeSections: [] });
    expect(onUploaded).toHaveBeenCalledExactlyOnceWith(ASKED);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('waits for the answer, and says it is reading', async () => {
    const asked = deferred<ApiRosterUploadResult>();
    preview.mockReturnValue(asked.promise);
    await open();
    expect(dialog()).toHaveAccessibleDescription('Reading the file…');
    expect(button('Upload')).toBeDisabled();

    asked.resolve(ASKED);
    await settle();
    expect(within(dialog()).queryByText('Reading the file…')).not.toBeInTheDocument();
    expect(button('Upload')).toBeEnabled();
  });

  it('asks again when a section is to come off, and uploads what was asked', async () => {
    await open();
    const again = deferred<ApiRosterUploadResult>();
    preview.mockReturnValue(again.promise);
    await click(remove());
    expect(preview).toHaveBeenLastCalledWith('c1', file, { removeSections: ['02'] });
    expect(remove()).toBeChecked();
    expect(dialog()).toHaveTextContent('Comes off the roster');
    expect(button('Upload')).toBeDisabled();

    again.resolve(WITHOUT_SECOND);
    await settle();
    expect(screen.getByText('Jonah Whitfield (Tidepool), Mei Okafor (Trailhead)').closest('[aria-live="polite"]')).not.toBeNull();

    await click(button('Upload'));
    expect(upload).toHaveBeenCalledExactlyOnceWith('c1', file, { removeSections: ['02'] });
  });

  it('asks without the section once it is unticked', async () => {
    await open();
    preview.mockResolvedValueOnce(WITHOUT_SECOND);
    await click(remove());
    await click(remove());
    expect(preview).toHaveBeenLastCalledWith('c1', file, { removeSections: [] });
    expect(dialog()).toHaveTextContent('Stays as it is');
    expect(dialog()).not.toHaveTextContent('Mei Okafor');
  });

  it('ignores an answer that comes after a later one', async () => {
    await open();
    const ticked = deferred<ApiRosterUploadResult>();
    preview.mockReturnValueOnce(ticked.promise);
    await click(remove());
    await click(remove());
    expect(button('Upload')).toBeEnabled();

    ticked.resolve(WITHOUT_SECOND);
    await settle();
    expect(dialog()).not.toHaveTextContent('Mei Okafor');
    expect(button('Upload')).toBeEnabled();
  });

  it('says why a file is refused, and uploads nothing', async () => {
    preview.mockRejectedValue(new ApiError(400, "Row 2: Unknown section: '01/02'", 'Request failed'));
    await open();
    expect(within(dialog()).getByRole('alert')).toHaveTextContent("Row 2: Unknown section: '01/02'");
    expect(within(dialog()).queryByText('Reading the file…')).not.toBeInTheDocument();
    expect(button('Upload')).toBeDisabled();

    await click(button('Cancel'));
    expect(onClose).toHaveBeenCalledOnce();
    expect(upload).not.toHaveBeenCalled();
  });

  it('keeps the sections when asking again fails, so that the tick can be taken back', async () => {
    await open();
    preview.mockRejectedValueOnce(new ApiError(503, 'The database is unavailable', 'Request failed'));
    await click(remove());
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('The database is unavailable');
    expect(button('Upload')).toBeDisabled();

    await click(remove());
    expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument();
    expect(button('Upload')).toBeEnabled();
  });

  it('stays open with the reason when the upload fails, and can try again', async () => {
    await open();
    upload.mockRejectedValueOnce(new ApiError(503, 'The database is unavailable', 'Request failed'));
    await click(button('Upload'));
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('The database is unavailable');
    expect(onClose).not.toHaveBeenCalled();

    await click(button('Upload'));
    expect(onUploaded).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('uploads once when Upload is pressed twice, and holds the dialog open until the page is done', async () => {
    await open();
    const uploaded = deferred<ApiRosterUploadResult>();
    const shown = deferred<void>();
    upload.mockReturnValue(uploaded.promise);
    onUploaded.mockReturnValue(shown.promise);
    await click(button('Upload'));
    await click(button('Uploading…'));
    expect(upload).toHaveBeenCalledOnce();
    expect(button('Close')).toBeDisabled();
    expect(remove()).toBeDisabled();

    uploaded.resolve(ASKED);
    await settle();
    expect(onClose).not.toHaveBeenCalled();
    shown.resolve();
    await settle();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each(['asking', 'uploading'])('asks for the file again when it changed before %s', async (when) => {
    if (when === 'uploading') await open();
    for (const call of [preview, upload]) call.mockRejectedValue(new TypeError('Failed to fetch'));
    vi.spyOn(file, 'slice').mockReturnValue({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) } as unknown as Blob);
    if (when === 'asking') await open();
    else await click(button('Upload'));
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('The file has changed since you chose it. Cancel, and choose it again.');
  });
});
