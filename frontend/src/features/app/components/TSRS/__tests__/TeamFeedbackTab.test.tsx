import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TeamFeedbackTab from '../TeamFeedbackTab';

describe('TeamFeedbackTab', () => {
  it('labels each teammate with their project role', () => {
    render(
      <TeamFeedbackTab
        members={[
          { id: 'u-ana', name: 'Ana Lopez', role: 'owner', isCurrentUser: true },
          { id: 'u-ben', name: 'Ben Okafor', role: 'scrum master', isCurrentUser: false },
          { id: 'u-cai', name: 'Cai Nguyen', role: 'admin', isCurrentUser: false },
        ]}
        feedback={{}}
        onFeedbackChange={vi.fn()}
        onBack={vi.fn()}
        onNext={vi.fn()}
        isFinalStep={false}
      />,
    );

    expect(screen.getByText('Owner')).toBeInTheDocument();
    expect(screen.getByText('Scrum Master')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
  });

  it('asks about each person what went well and what to improve', () => {
    render(
      <TeamFeedbackTab
        members={[
          { id: 'u-ana', name: 'ana@ucsc.edu', firstName: 'Ana', role: 'owner', isCurrentUser: true },
          { id: 'u-ben', name: 'ben@ucsc.edu', firstName: 'Ben', role: 'member', isCurrentUser: false },
          { id: 'u-cai', name: 'cai@ucsc.edu', role: 'member', isCurrentUser: false },
        ]}
        feedback={{
          'u-ana': { contribution: 'Led the demo', improvement: 'Open PRs earlier' },
          'u-ben': { contribution: 'Built search', improvement: 'Write more tests' },
        }}
        onFeedbackChange={vi.fn()}
        onBack={vi.fn()}
        onNext={vi.fn()}
        isFinalStep={false}
      />,
    );

    const answer = (name: string) => screen.getByRole<HTMLTextAreaElement>('textbox', { name }).value;
    expect(answer('Went well What did you do well this week?')).toBe('Led the demo');
    expect(answer('To improve What is one thing you can improve for next week?')).toBe('Open PRs earlier');
    expect(answer('Went well What did Ben do well this week?')).toBe('Built search');
    expect(answer('To improve What is one thing Ben can improve for next week?')).toBe('Write more tests');
    // A teammate whose profile has no first name.
    expect(answer('Went well What did this person do well this week?')).toBe('');
    expect(answer('To improve What is one thing this person can improve for next week?')).toBe('');
  });
});
