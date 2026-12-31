import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { forgetOpenGroups, keepOpenGroups, readOpenGroups } from '../sidebarGroups';

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

it('gives back what a person left open, none included, until it is forgotten', () => {
  expect(readOpenGroups('ann')).toBeNull();
  keepOpenGroups('ann', ['team', 'coursework']);
  expect(readOpenGroups('ann')).toEqual(['team', 'coursework']);
  keepOpenGroups('ann', []);
  expect(readOpenGroups('ann')).toEqual([]);
  forgetOpenGroups();
  expect(readOpenGroups('ann')).toBeNull();
});

it("does not give one person another's", () => {
  keepOpenGroups('ann', ['team']);
  expect(readOpenGroups('ben')).toBeNull();
});

it.each(['{', 'null', '[]', '"team"', '{"userId":"ann"}', '{"userId":"ann","open":"team"}', '{"userId":"ann","open":[1]}'])(
  'reads %s as nothing kept', (text) => {
    sessionStorage.setItem('gt:sidebar:open-groups', text);
    expect(readOpenGroups('ann')).toBeNull();
  },
);

it('never throws where the browser blocks storage', () => {
  vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  expect(() => keepOpenGroups('ann', ['team'])).not.toThrow();
  expect(readOpenGroups('ann')).toBeNull();
  expect(() => forgetOpenGroups()).not.toThrow();
});
