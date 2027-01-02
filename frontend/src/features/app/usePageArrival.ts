import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router';
import { motionTokens, play } from '@/components/hooks/motion';
import { useClass } from '@/lib/classContext';
import { arrivalFor, type Arrival, type PressOrigin } from './pageArrival';

interface Press {
  origin: PressOrigin;
  /** On a row that picks a class (`data-switches-class`): the sidebar's class menu, the profile menu's schools. */
  switchesClass: boolean;
}

/** No press led here, or the last one has had its arrival. */
const NO_PRESS: Press = { origin: 'elsewhere', switchesClass: false };

function pressOn(target: EventTarget | null, main: HTMLElement | null): Press {
  if (!(target instanceof Element)) return NO_PRESS;
  const switchesClass = target.closest('[data-switches-class]') !== null;
  // A dialog is over the page, whether or not it is drawn inside it.
  if (!main?.contains(target) || target.closest('[role="dialog"], [role="alertdialog"]')) {
    return { origin: 'elsewhere', switchesClass };
  }
  if (target.closest('.app-header__page-title, .app-header__back')) return { origin: 'title', switchesClass };
  return { origin: target.closest('.app-header') ? 'elsewhere' : 'page', switchesClass };
}

/** Plays the arrival on the page's own elements, so that nothing wraps the page. Returns its end. */
function arrive(main: HTMLElement, pages: Element[], arrival: 'across' | 'deeper'): () => void {
  const { on, ms, ease, travel } = motionTokens();
  const moves = arrival === 'deeper' && on === 1;
  // `offset`: a lone keyframe is otherwise the last one. Backwards only: a `translate` that stayed on the page would
  // become the frame of everything `position: fixed` in it.
  const frame: Keyframe = moves ? { offset: 0, opacity: 0, translate: `${travel}px 0px` } : { offset: 0, opacity: 0 };
  const timing: KeyframeAnimationOptions = {
    duration: moves ? ms.base : ms.fast,
    easing: moves ? ease.settle : 'linear',
    fill: 'backwards',
  };
  const animations = pages.map((page) => play(page, [frame], timing)).filter((animation) => animation !== null);
  // For the time of it AppView.scss clips what the travel puts past the right edge.
  if (moves) main.setAttribute('data-arriving', '');
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    main.removeAttribute('data-arriving');
  };
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(end);
  return () => {
    end();
    animations.forEach((animation) => animation.cancel());
  };
}

/**
 * Plays a page's arrival (pageArrival.ts) as its address commits: its code is loaded by then, so the move starts with
 * its first frame. The page is every child of `<main>` but the header. A class picked from a menu on the same page
 * fades it in too; a class the page selects for itself does not. The first page shown does not arrive.
 */
export function usePageArrival(mainRef: RefObject<HTMLElement | null>): void {
  const { pathname, key } = useLocation();
  const type = useNavigationType();
  const classId = useClass().selectedClass?.id;
  const shown = useRef<{ pathname: string; classId: string | undefined } | null>(null);
  const press = useRef(NO_PRESS);
  /** The router's key for what is shown, and the press that led to an address whose page is still loading. */
  const shownKey = useRef(key);
  const waiting = useRef<{ key: string; press: Press } | null>(null);
  /** The arrival of a page that only redirected: the page it leads to makes it. */
  const owed = useRef<Arrival>(null);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    // Before the press is handled, and whatever stops it on its way.
    const onPress = (event: Event) => {
      // The old page stays, and can be pressed, while the next one's code loads. The address has its new key by
      // then, so the press that led there is kept for it.
      const next = (window.history.state as { key?: string } | null)?.key;
      if (next !== undefined && next !== shownKey.current && next !== waiting.current?.key) {
        waiting.current = { key: next, press: press.current };
      }
      press.current = pressOn(event.target, mainRef.current);
    };
    // Enter picks a search result without a click.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Enter') onPress(event);
    };
    document.addEventListener('click', onPress, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('click', onPress, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [mainRef]);

  useLayoutEffect(() => {
    const was = shown.current;
    shown.current = { pathname, classId };
    shownKey.current = key;
    const waited = waiting.current?.key === key ? waiting.current.press : null;
    const led = waited ?? press.current;
    if (!was) return;
    const moved = was.pathname !== pathname;
    const switched = was.classId !== classId && led.switchesClass;
    if (!moved && !switched) return;

    let arrival = moved ? arrivalFor({ from: was.pathname, to: pathname, type, origin: led.origin }) : null;
    if (switched) arrival ??= 'across';
    if (moved && type === 'REPLACE') arrival ??= owed.current;
    owed.current = null;
    waiting.current = null;
    // One made while this page loaded may have led on to another.
    if (!waited) press.current = NO_PRESS;

    // An earlier arrival never goes on over this page.
    stop.current?.();
    stop.current = null;
    const main = mainRef.current;
    if (!arrival || !main) return;
    const pages = Array.from(main.children).filter((child) => !child.classList.contains('app-header'));
    if (pages.length === 0) owed.current = arrival;
    else stop.current = arrive(main, pages, arrival);
  }, [pathname, key, type, classId, mainRef]);

  useLayoutEffect(() => () => stop.current?.(), []);
}
