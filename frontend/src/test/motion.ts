/// <reference types="vite/client" />
import { act } from '@testing-library/react';
import spacing from '@/styles/tokens/spacing.css?raw';

export interface PlayedAnimation {
  el: Element;
  frames: Keyframe[];
  timing: KeyframeAnimationOptions;
}

/** The motion tokens' names and values, as the first `:root` block of spacing.css gives them. */
function tokenValues(): [string, string][] {
  return Array.from(spacing.matchAll(/^\s*(--gt-(?:dur|ease|travel|stagger|motion)[\w-]*):\s*([^;]+);/gm))
    .filter(([, name], i, all) => all.findIndex((other) => other[1] === name) === i)
    .map(([, name, value]) => [name, value]);
}

class StubAnimation {
  readonly effect = { getComputedTiming: () => ({ endTime: 1 }) };
  readonly finished: Promise<unknown>;
  finish!: () => void;
  constructor() {
    this.finished = new Promise<void>((resolve) => {
      this.finish = resolve;
    });
  }
  cancel() {
    this.finish();
  }
}

/**
 * Animations for jsdom, which has none, so without this a leaving card goes at once. The document gets
 * the motion tokens (with `reduced`, --gt-motion is 0), and every element answers `getAnimations()` with
 * one finite animation that runs until `finish()`. Call `restore()` when the test ends.
 */
export function stubMotion({ reduced = false }: { reduced?: boolean } = {}): {
  /** Every element.animate() call so far. */
  played: PlayedAnimation[];
  /** Ends every animation under way, inside act(). */
  finish(): Promise<void>;
  restore(): void;
} {
  const root = document.documentElement;
  const values = tokenValues();
  for (const [name, value] of values) root.style.setProperty(name, value);
  if (reduced) root.style.setProperty('--gt-motion', '0');

  const played: PlayedAnimation[] = [];
  const own = new Map<Element, StubAnimation>();
  let running: StubAnimation[] = [];
  const start = () => {
    const animation = new StubAnimation();
    running.push(animation);
    return animation as unknown as Animation;
  };
  const original = (['animate', 'getAnimations'] as const).map(
    (name) => [name, Object.getOwnPropertyDescriptor(Element.prototype, name)] as const,
  );
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value(this: Element, frames: Keyframe[], timing: KeyframeAnimationOptions) {
      played.push({ el: this, frames, timing });
      return start();
    },
  });
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    writable: true,
    value(this: Element) {
      if (!own.has(this)) own.set(this, start() as unknown as StubAnimation);
      return [own.get(this)];
    },
  });

  return {
    played,
    finish: () =>
      act(async () => {
        const ending = running;
        running = [];
        own.clear();
        for (const animation of ending) animation.finish();
        // The promises built on `finished` settle over a few turns: let them all, then React.
        await new Promise((resolve) => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = () => {
            port1.close();
            resolve(undefined);
          };
          port2.postMessage(null);
        });
      }),
    restore() {
      for (const [name] of values) root.style.removeProperty(name);
      for (const [name, descriptor] of original) {
        if (descriptor) Object.defineProperty(Element.prototype, name, descriptor);
        else Reflect.deleteProperty(Element.prototype, name);
      }
    },
  };
}
