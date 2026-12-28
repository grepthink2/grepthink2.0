import { describe, expect, it } from 'vitest';
import { arrivalFor, type Arrival, type PressOrigin } from '../pageArrival';

type Row = [from: string, to: string, origin: PressOrigin, arrival: Arrival];

describe('arrivalFor', () => {
  it.each<Row>([
    ['/app/home', '/app/projects', 'elsewhere', 'across'],
    ['/app/projects', '/app/projects/1', 'page', 'deeper'],
    ['/app/projects/1', '/app/projects/1/board', 'page', 'deeper'],
    ['/app/projects/1/board', '/app/projects/1/documents/2', 'page', 'deeper'],
    ['/app/home', '/app/projects/1', 'page', 'deeper'],
    ['/app/home', '/app/projects/1', 'elsewhere', 'across'],
    ['/app/projects/1/board', '/app/projects/1', 'title', null],
    ['/app/projects/1', '/app/dashboard', 'title', null],
    ['/app/assignments/1', '/app/assignments', 'page', null],
    ['/app/projects/1/documents/2', '/app/projects/1/board', 'page', null],
    ['/app/projects/1', '/app/projects', 'elsewhere', 'across'],
    ['/app/projects/1', '/app/projects/2', 'page', 'across'],
    ['/app/projects/1/board', '/app/people/1', 'page', 'across'],
    ['/app/dashboard', '/app/roster', 'page', 'across'],
  ])('%s to %s, pressed in: %s, arrives: %s', (from, to, origin, arrival) => {
    expect(arrivalFor({ from, to, type: 'PUSH', origin })).toBe(arrival);
  });

  it.each<Row>([
    ['/app/modules', '/app/modules/tsr/1', 'page', null],
    ['/app/modules/tsr/1', '/app/modules/tsr/2', 'page', null],
    ['/app/modules', '/app/modules/feedback/1', 'page', 'deeper'],
    ['/app/ta-review', '/app/ta-review/1', 'page', null],
    ['/app/ta-review', '/app/ta-review/final-reviews', 'elsewhere', 'across'],
    ['/app/ta-review/final-reviews', '/app/ta-review', 'elsewhere', 'across'],
    ['/app/ta-review/final-reviews', '/app/ta-review/final-reviews/1', 'page', 'deeper'],
    ['/app/ta-review/final-reviews/1', '/app/ta-review/final-reviews', 'page', null],
    ['/app/messages/1', '/app/messages/2', 'page', null],
    ['/app/messages', '/app/messages/compose', 'elsewhere', null],
    ['/app/help-center', '/app/help-center/join-class', 'page', null],
    ['/app/help-center/join-class', '/app/assignments', 'elsewhere', 'across'],
    ['/app/projects', '/app/projects', 'elsewhere', null],
    ['/app/projects', '/app/projects/', 'elsewhere', null],
  ])('knows the addresses that are one page: %s to %s, pressed in: %s, arrives: %s', (from, to, origin, arrival) => {
    expect(arrivalFor({ from, to, type: 'PUSH', origin })).toBe(arrival);
  });

  it.each(['POP', 'REPLACE'] as const)('shows the page at once on a %s', (type) => {
    expect(arrivalFor({ from: '/app/my-project', to: '/app/projects/1', type, origin: 'elsewhere' })).toBeNull();
    expect(arrivalFor({ from: '/app/projects', to: '/app/projects/1', type, origin: 'page' })).toBeNull();
  });
});
