/** Where a block that is moved, dropped, removed or copied goes. */
import { groups, isQuestion, nameOf, newId, ownerOf } from '../../model/blocks';
import type { Block } from '../../model/types';

/** A dragged Section lands before a Section: the first one at or after `before`, or the end. */
export function nextSection(blocks: Block[], before: string | null): string | null {
  if (before === null) return null;
  const at = blocks.findIndex((b) => b.id === before);
  return blocks.slice(at).find((b) => b.kind === 'section')?.id ?? null;
}

/** The Section a drop before `id` lands in. Before a heading, that is the Section above it. */
export function landsIn(blocks: Block[], id: string | null): string {
  const at = id === null ? blocks.length : blocks.findIndex((b) => b.id === id);
  const section = blocks.slice(0, at).reverse().find((b) => b.kind === 'section');
  return section ? nameOf(section) : 'the opening';
}

/** The nearest block before `id` in `was` that is still in the form; null when there is none. */
export function keptBefore(was: Block[], blocks: Block[], id: string): string | null {
  const at = was.findIndex((b) => b.id === id);
  return was.slice(0, Math.max(at, 0)).reverse().find((b) => blocks.some((x) => x.id === b.id))?.id ?? null;
}

/** Puts a removed block back where it stood in `was`, and changes nothing else. */
export function putBack(was: Block[], blocks: Block[], id: string): Block[] {
  const block = was.find((b) => b.id === id);
  if (!block || blocks.some((b) => b.id === id)) return blocks;
  const before = keptBefore(was, blocks, id);
  const at = before === null ? 0 : blocks.findIndex((b) => b.id === before) + 1;
  return [...blocks.slice(0, at), structuredClone(block), ...blocks.slice(at)];
}

/** The same block with ids of its own: answers belong to the first. */
export function copyOf(block: Block): Block {
  const copy = { ...structuredClone(block), id: newId() };
  if (isQuestion(copy) && copy.options) copy.options = copy.options.map((o) => ({ ...o, id: newId() }));
  return copy;
}

/** A copy of a block, or of a Section with its blocks, and where it goes: right after what it copies. */
export function duplicateOf(blocks: Block[], id: string): { copies: Block[]; at: number } {
  const at = blocks.findIndex((b) => b.id === id);
  if (at < 0) return { copies: [], at: blocks.length };
  const block = blocks[at];
  const carried = block.kind === 'section' ? [block, ...(ownerOf(blocks, id)?.items ?? [])] : [block];
  return { copies: carried.map(copyOf), at: at + carried.length };
}

export const sectionIds = (blocks: Block[]): string[] => groups(blocks).flatMap((g) => (g.section ? [g.section.id] : []));
