import { afterEach, describe, expect, it, vi } from 'vitest';
import { BANNER_IMAGE_REFUSED, bannerCrop, toBannerImage } from '../bannerImage';
import { classBannerStyle, hasOwnClassImage } from '../classBannerGradients';

describe('bannerCrop', () => {
  it.each([
    ['a landscape photo loses its top and bottom', 4000, 3000, [0, 833.33, 4000, 1333.33, 1200, 400]],
    ['an upright photo too', 3000, 4000, [0, 1500, 3000, 1000, 1200, 400]],
    ['a wider strip loses its sides', 5000, 1000, [1000, 0, 3000, 1000, 1200, 400]],
    ['a small picture is not enlarged', 300, 200, [0, 50, 300, 100, 300, 100]],
    ['a single pixel still gives a picture', 1, 1, [0, 0.33, 1, 0.33, 3, 1]],
  ])('%s', (_name, width, height, expected) => {
    const c = bannerCrop(width, height);
    [c.x, c.y, c.cropWidth, c.cropHeight, c.outWidth, c.outHeight].forEach((n, i) => expect(n).toBeCloseTo(expected[i], 1));
  });
});

describe('toBannerImage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const file = (type: string) => new File(['x'], 'x', { type });

  it('refuses a type the picker does not offer without opening it, and a file the browser cannot open', async () => {
    const open = vi.fn().mockRejectedValue(new DOMException('no'));
    vi.stubGlobal('createImageBitmap', open);
    await expect(toBannerImage(file('image/svg+xml'))).rejects.toThrow(BANNER_IMAGE_REFUSED);
    expect(open).not.toHaveBeenCalled();
    await expect(toBannerImage(file('image/png'))).rejects.toThrow(BANNER_IMAGE_REFUSED);
  });

  it('draws the middle on white and gives a JPEG', async () => {
    const picture = { width: 4000, height: 3000, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(picture));
    const drawn: unknown[] = [];
    const context = {
      fillStyle: '',
      fillRect: (...args: number[]) => drawn.push([context.fillStyle, ...args]),
      drawImage: (...args: unknown[]) => drawn.push(args.map((n) => (typeof n === 'number' ? Math.round(n) : n))),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob(['jpeg'], { type })));
    const blob = await toBannerImage(file('image/png'));
    expect(blob.type).toBe('image/jpeg');
    expect(drawn).toEqual([['white', 0, 0, 1200, 400], [picture, 0, 833, 4000, 1333, 0, 0, 1200, 400]]);
    expect(picture.close).toHaveBeenCalled();
  });
});

describe('a class banner', () => {
  it('tells an uploaded image from the generated gradient', () => {
    expect(hasOwnClassImage('https://x.supabase.co/storage/v1/object/public/class/c/abc.jpg')).toBe(true);
    for (const none of [null, undefined, '', 'https://x.co/class/c/banner.svg', 'https://x.co/class/c/banner.svg?']) {
      expect(hasOwnClassImage(none)).toBe(false);
    }
  });

  it('shows the image, or the gradient without one', () => {
    expect(classBannerStyle('c', 'https://x.co/a.jpg').backgroundImage).toBe('url(https://x.co/a.jpg)');
    expect(classBannerStyle('c', null).background).toContain('radial-gradient');
  });
});
