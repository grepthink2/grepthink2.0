import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Class } from '@/lib/classContext';

const ctx = vi.hoisted(() => ({ classes: [] as unknown[], setClassImage: vi.fn() }));
const toBannerImage = vi.hoisted(() => vi.fn());
vi.mock('@/lib/classContext', () => ({ useClass: () => ctx }));
vi.mock('@/lib/bannerImage', () => ({ BANNER_IMAGE_TYPES: ['image/jpeg', 'image/png'], toBannerImage }));

import { ClassImageSection } from '../ClassImageSection';

const UPLOADED = 'https://x.supabase.co/class/a/1.jpg';
const cls = (id: string, image_url: string | null): Class => ({
  id, name: id, created_by: 'me', created_at: '', my_role: 'instructor', institution: null, image_url,
});
const section = (classItem: Class) => <ClassImageSection key={classItem.id} classItem={classItem} />;
const picture = new File(['x'], 'photo.png', { type: 'image/png' });
const banner = new Blob(['banner'], { type: 'image/jpeg' });
const pick = () => userEvent.upload(screen.getByLabelText('Class image file'), picture);
const button = (name: string) => screen.getByRole('button', { name });
const preview = () => screen.getByRole('img').style.backgroundImage;

/** The class context's part: a save changes the list's row, not the one the dialog opened with. */
const saves = (url: string | null) => async (id: string) => {
  ctx.classes = [cls(id, url)];
};
/** A save that waits for `finish`. */
const slowSave = () => {
  let finish!: () => void;
  ctx.setClassImage.mockImplementationOnce(async (id: string) => {
    await new Promise<void>((resolve) => (finish = resolve));
    await saves(UPLOADED)(id);
  });
  return () => act(async () => finish());
};

beforeEach(() => {
  vi.resetAllMocks();
  ctx.classes = [];
  toBannerImage.mockResolvedValue(banner);
  ctx.setClassImage.mockImplementation(saves(UPLOADED));
});

it('uploads the picked picture as a banner, shows it and says so', async () => {
  render(section(cls('a', 'https://x.supabase.co/class/a/banner.svg')));
  expect(screen.queryByRole('button', { name: 'Remove image' })).not.toBeInTheDocument();
  await pick();
  expect(toBannerImage).toHaveBeenCalledWith(picture);
  expect(ctx.setClassImage).toHaveBeenCalledWith('a', banner);
  expect(await screen.findByRole('status')).toHaveTextContent('Image saved.');
  expect(preview()).toContain(UPLOADED);
  expect(button('Change image')).toBeInTheDocument();
  expect(button('Remove image')).toBeInTheDocument();
});

it('removes the image and leaves the keyboard on Upload', async () => {
  ctx.setClassImage.mockImplementation(saves(null));
  render(section(cls('a', UPLOADED)));
  await userEvent.click(button('Remove image'));
  expect(ctx.setClassImage).toHaveBeenCalledWith('a', null);
  expect(screen.getByRole('status')).toHaveTextContent('Image removed.');
  expect(preview()).not.toContain(UPLOADED);
  expect(screen.queryByRole('button', { name: 'Remove image' })).not.toBeInTheDocument();
  expect(button('Upload image')).toHaveFocus();
});

it('says why a file or a save was refused, and keeps the image', async () => {
  render(section(cls('a', UPLOADED)));
  toBannerImage.mockRejectedValueOnce(new Error("This file can't be used."));
  await pick();
  expect(await screen.findByRole('alert')).toHaveTextContent("This file can't be used.");
  expect(ctx.setClassImage).not.toHaveBeenCalled();

  ctx.setClassImage.mockRejectedValueOnce(new Error('Failed to save the class image'));
  await pick();
  expect(await screen.findByText('Failed to save the class image')).toBeInTheDocument();
  expect(preview()).toContain(UPLOADED);
});

it('holds the other button while it saves', async () => {
  const finish = slowSave();
  render(section(cls('a', UPLOADED)));
  await pick();
  expect(button('Remove image')).toBeDisabled();
  await pick();
  expect(ctx.setClassImage).toHaveBeenCalledTimes(1);
  await finish();
  expect(button('Remove image')).toBeEnabled();
});

it('an answer for a class the dialog has left changes nothing in the next one', async () => {
  const finish = slowSave();
  const { rerender } = render(section(cls('a', null)));
  await pick();
  rerender(section(cls('b', null)));
  await finish();
  expect(preview()).not.toContain(UPLOADED);
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  expect(button('Upload image')).toBeEnabled();
});

it('shows the image when the dialog is closed and opened again before the upload ends', async () => {
  const finish = slowSave();
  const { unmount } = render(section(cls('a', null)));
  await pick();
  unmount();
  const { rerender } = render(section(cls('a', null)));
  await finish();
  rerender(section(cls('a', null))); // the context renders its readers again
  expect(preview()).toContain(UPLOADED);
  expect(button('Remove image')).toBeInTheDocument();
});
