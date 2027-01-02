import { describe, expect, it } from 'vitest';
import { fieldRefusal, fullLink, isHttpLink, LINK_ERROR } from '../links';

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

describe('fullLink', () => {
  it.each([
    ['docs.example.edu/syllabus', 'https://docs.example.edu/syllabus'],
    [' docs.example.edu ', 'https://docs.example.edu'],
    ['docs.example.edu:8443/a?b=1#c', 'https://docs.example.edu:8443/a?b=1#c'],
    ['https://docs.example.edu/a', 'https://docs.example.edu/a'],
    ['http://localhost:3000', 'http://localhost:3000'],
    ['ta@ucsc.edu', 'mailto:ta@ucsc.edu'],
    // Typed or pasted after the https:// the box opens with.
    ['https://https://docs.example.edu/a', 'https://docs.example.edu/a'],
    ['https://ta@ucsc.edu', 'mailto:ta@ucsc.edu'],
    ['https://mailto:ta@ucsc.edu', 'mailto:ta@ucsc.edu'],
    ['mailto:ta@ucsc.edu?subject=Hi', 'mailto:ta@ucsc.edu?subject=Hi'],
  ])('reads %j as %s', (typed, link) => {
    expect(fullLink(typed)).toBe(link);
  });

  it.each([
    '', ' ', 'https://', 'http:docs.example.edu', 'syllabus', 'the syllabus.pdf', '/syllabus', '//docs.example.edu',
    'javascript:alert(1)', 'ftp://docs.example.edu', 'mailto:', 'mailto:ta', 'docs.example.edu/the syllabus',
  ])('refuses %j', (typed) => {
    expect(fullLink(typed)).toBeNull();
  });
});
