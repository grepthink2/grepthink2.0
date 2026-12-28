import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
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
  if (target.closest('.app-header__page-title')) return { origin: 'title', switchesClass };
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
  const { pathname } = useLocation();
  const type = useNavigationType();
  const classId = useClass().selectedClass?.id;
  const shown = useRef<{ pathname: string; classId: string | undefined } | null>(null);
  const press = useRef(NO_PRESS);
  /** The arrival of a page that only redirected: the page it leads to makes it. */
  const owed = useRef<Arrival>(null);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    // Before the press is handled, and whatever stops it on its way.
    const onClick = (event: MouseEvent) => {
      press.current = pressOn(event.target, mainRef.current);
    };
    // Enter picks a search result without a click.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Enter') press.current = pressOn(event.target, mainRef.current);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [mainRef]);

  useLayoutEffect(() => {
    const was = shown.current;
    shown.current = { pathname, classId };
    if (!was) return;
    const moved = was.pathname !== pathname;
    const switched = was.classId !== classId && press.current.switchesClass;
    if (!moved && !switched) return;

    let arrival = moved ? arrivalFor({ from: was.pathname, to: pathname, type, origin: press.current.origin }) : null;
    if (switched) arrival ??= 'across';
    if (moved && type === 'REPLACE') arrival ??= owed.current;
    owed.current = null;
    press.current = NO_PRESS;

    // An earlier arrival never goes on over this page.
    stop.current?.();
    stop.current = null;
    const main = mainRef.current;
    if (!arrival || !main) return;
    const pages = Array.from(main.children).filter((child) => !child.classList.contains('app-header'));
    if (pages.length === 0) owed.current = arrival;
    else stop.current = arrive(main, pages, arrival);
  }, [pathname, type, classId, mainRef]);

  useLayoutEffect(() => () => stop.current?.(), []);
}
