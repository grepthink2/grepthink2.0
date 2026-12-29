import { describe, expect, it } from 'vitest';
import { generateTemplateMarkdown, publishedDescription } from '../projectDescriptionTemplate';

describe('publishedDescription', () => {
  it('is empty for a template nobody filled in', () => {
    expect(publishedDescription(generateTemplateMarkdown('', '', '', ''))).toBe('');
  });

  it('keeps the written sections, in order, and drops the others with their headings', () => {
    const text = publishedDescription(generateTemplateMarkdown('Tides', '', 'A map', ''));
    expect(text).toMatch(/#### Problem Statement\n\nTides\s+#### Scope of Work\n\nA map$/);
    expect(text).not.toMatch(/Project Goals|Tech Stack|\{\{/);
  });

  it('leaves a person\'s own markdown alone, double braces included', () => {
    const own = '# Ours\n\nWe render `{{ name }}` templates.';
    expect(publishedDescription(own)).toBe(own);
  });

  it('drops a placeholder whose heading was rewritten', () => {
    expect(publishedDescription('## Stack\n\n{{tech_stack}}\n\nMore')).not.toContain('{{');
  });
});
