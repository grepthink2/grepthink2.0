import { describe, expect, it } from 'vitest';
import { fieldRefusal, isHttpLink, LINK_ERROR } from '../links';

// Built in code, so this file holds no invisible character.
const ZERO_WIDTH_SPACE = String.fromCharCode(0x200b);
const NO_BREAK_SPACE = String.fromCharCode(0xa0);

describe('isHttpLink', () => {
  it.each(['https://ucsc.zoom.us/j/123', 'http://example.org/a?b=1'])('accepts %s', (url) => {
    expect(isHttpLink(url)).toBe(true);
  });

  it.each([
    'zoom room 5',
    'ucsc.zoom.us/j/1',
    'javascript:alert(1)',
    'data:text/html,hi',
    'https:example.org',
    'https://',
    'https://a b.org',
    'https://example.org/a\nb',
    `https://exa${ZERO_WIDTH_SPACE}mple.org`,
    `https://example.org/${NO_BREAK_SPACE}`,
    'https://example.org:99999/',
    ' https://example.org',
    'https://example.org ',
    '',
  ])('refuses %j', (url) => {
    expect(isHttpLink(url)).toBe(false);
  });

  it('refuses what is not text', () => {
    expect(isHttpLink(null as unknown as string)).toBe(false);
    expect(isHttpLink(undefined as unknown as string)).toBe(false);
  });
});

describe('fieldRefusal', () => {
  const refusal = (loc: unknown[], msg: unknown) => ({ status: 422, detail: [{ type: 'value_error', loc, msg }] });

  it("answers the API's words for the field, without FastAPI's prefix", () => {
    expect(fieldRefusal(refusal(['body', 'zoom_url'], `Value error, ${LINK_ERROR}`), 'zoom_url')).toBe(LINK_ERROR);
    expect(fieldRefusal(refusal(['body', 'zoom_url'], 'String should have at most 500 characters'), 'zoom_url'))
      .toBe('String should have at most 500 characters');
  });

  it('falls back on the link message when the issue has no words', () => {
    expect(fieldRefusal(refusal(['body', 'zoom_url'], null), 'zoom_url')).toBe(LINK_ERROR);
  });

  it('answers null for another field, another status, or no list', () => {
    expect(fieldRefusal(refusal(['body', 'meeting_day'], 'Value error, no'), 'zoom_url')).toBeNull();
    expect(fieldRefusal({ status: 400, detail: [{ loc: ['body', 'zoom_url'], msg: 'no' }] }, 'zoom_url')).toBeNull();
    expect(fieldRefusal({ status: 422, detail: 'no' }, 'zoom_url')).toBeNull();
    expect(fieldRefusal(new Error('offline'), 'zoom_url')).toBeNull();
    expect(fieldRefusal(null, 'zoom_url')).toBeNull();
  });
});
