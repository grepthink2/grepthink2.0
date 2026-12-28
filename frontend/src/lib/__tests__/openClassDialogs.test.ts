import { expect, it, vi } from 'vitest';
import { OPEN_CREATE_CLASS_EVENT, OPEN_JOIN_CLASS_EVENT, openCreateClass, openJoinClass } from '../openClassDialogs';

it('asks the shell for one dialog or the other', () => {
  const heard = vi.fn();
  const listen = (event: Event) => heard(event.type);
  for (const type of [OPEN_JOIN_CLASS_EVENT, OPEN_CREATE_CLASS_EVENT]) window.addEventListener(type, listen);
  openJoinClass();
  openCreateClass();
  for (const type of [OPEN_JOIN_CLASS_EVENT, OPEN_CREATE_CLASS_EVENT]) window.removeEventListener(type, listen);
  expect(heard.mock.calls).toEqual([['gt:open-join-class'], ['gt:open-create-class']]);
});
