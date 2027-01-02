import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiInstitution } from '@/lib/api';
import { uploadAnswer } from '@/test/rosterUpload';
import { Where } from '@/test/Where';

const UCSC: ApiInstitution = { id: 'ucsc', name: 'UC Santa Cruz', slug: 'ucsc', email_domains: ['ucsc.edu'], timezone: 'America/Los_Angeles' };
const ISTINYE: ApiInstitution = { id: 'ist', name: 'İstinye University', slug: 'istinye', email_domains: ['istinye.edu.tr'], timezone: 'Europe/Istanbul' };
const AT_UCSC = { id: 'ucsc', name: 'UC Santa Cruz', slug: 'ucsc' };
const AT_ISTINYE = { id: 'ist', name: 'İstinye University', slug: 'istinye' };

type School = typeof AT_UCSC;
type ClassRow = { id: string; my_role: 'instructor' | 'ta' | 'student'; institution: School | null };

const state = vi.hoisted(() => ({
  institutions: undefined as ApiInstitution[] | null | undefined,
  currentSchool: null as School | null,
  classes: [] as ClassRow[],
}));
// The day each mocked picker picks when clicked: the first week of term, the last day of classes, and
// the day the first sprint starts.
const picks = vi.hoisted(() => ({ start: '', end: '', sprints: '' }));
type PickerProps = { label: string; value: string; onChange: (value: string) => void; disabledBefore?: Date };
// The props each mocked picker last rendered with, by label.
const pickers = vi.hoisted(() => ({}) as Record<string, PickerProps>);
const refreshClasses = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock('@/lib/institutions', () => ({
  useInstitutionsWithRetry: () => ({ institutions: state.institutions, retry: vi.fn() }),
}));
vi.mock('@/lib/classContext', () => ({
  useClass: () => ({
    refreshClasses,
    currentSchool: state.currentSchool,
    classes: state.classes,
  }),
}));
vi.mock('@/lib/api', () => ({ api: { createClass: vi.fn(), uploadClassRoster: vi.fn() } }));
// The real picker is a calendar popover; a button that picks a date is enough here.
vi.mock('@/components/DatePickerField/DatePickerField', () => ({
  DatePickerField: (props: PickerProps) => {
    pickers[props.label] = props;
    const day = () =>
      props.label === 'Last Day of Classes' ? picks.end : props.label === 'First sprint starts' ? picks.sprints : picks.start;
    return (
      <button type="button" onClick={() => props.onChange(day())}>
        {props.label}
      </button>
    );
  },
}));

import { api } from '@/lib/api';
import CreateClassModal from '../CreateClassModal';

function renderModal() {
  const modal = (onClose: () => void, isOpen = true) => (
    <MemoryRouter>
      <CreateClassModal isOpen={isOpen} onClose={onClose} />
    </MemoryRouter>
  );
  const onClose = vi.fn();
  const { rerender } = render(modal(onClose));
  /** Once it has asked to close: closes it, and opens it again for the next class. */
  const reopen = async () => {
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    rerender(modal(onClose, false));
    rerender(modal(onClose));
  };
  return { reopen };
}

async function fillCourse(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByPlaceholderText('e.g., CSE 115A'), 'SE 301');
  await user.click(screen.getByRole('button', { name: 'First Week of Term' }));
  await user.click(screen.getByRole('button', { name: 'Last Day of Classes' }));
}

const submit = () => screen.getByRole('button', { name: 'Create Class' });

/** What a roster upload answers when every row has an email. */
const UPLOADED = uploadAnswer({ inserted_count: 1, sections: [{ name: null, students: 1 }] });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.uploadClassRoster).mockResolvedValue(UPLOADED);
  // The class row itself, as POST /api/classes answers.
  vi.mocked(api.createClass).mockResolvedValue({ id: 'new', name: 'SE 301', created_by: 'me', created_at: '' });
  state.institutions = undefined;
  state.currentSchool = null;
  state.classes = [];
  picks.start = '2026-09-28';
  // Ten weeks and four days on: room for the five two-week sprints the form starts with, which end on Dec 6.
  picks.end = '2026-12-11';
  picks.sprints = '';
});

describe('CreateClassModal — school', () => {
  it('asks for a school when there are several and sends the one picked', async () => {
    const user = userEvent.setup();
    state.institutions = [UCSC, ISTINYE];
    renderModal();
    await fillCourse(user);

    const school = screen.getByLabelText('School');
    expect(school).toHaveValue('');
    expect(submit()).toBeDisabled();

    await user.selectOptions(school, 'ist');
    await user.click(submit());
    expect(api.createClass).toHaveBeenCalledWith(expect.objectContaining({ name: 'SE 301', institution_id: 'ist' }));
  });

  it('does not default to the current school when you only TA or study there', () => {
    // Scott with a UCSC class selected: a TA there, the instructor only at İstinye.
    state.institutions = [UCSC, ISTINYE];
    state.currentSchool = AT_UCSC;
    state.classes = [
      { id: 'cse115c', my_role: 'ta', institution: AT_UCSC },
      { id: 'cse101', my_role: 'student', institution: AT_UCSC },
      { id: 'se301', my_role: 'instructor', institution: AT_ISTINYE },
    ];
    renderModal();
    expect(screen.getByLabelText('School')).toHaveValue('');
    expect(submit()).toBeDisabled();
  });

  it('defaults to the current school when you teach a class there', () => {
    state.institutions = [UCSC, ISTINYE];
    state.currentSchool = AT_ISTINYE;
    state.classes = [
      { id: 'cse115c', my_role: 'ta', institution: AT_UCSC },
      { id: 'se301', my_role: 'instructor', institution: AT_ISTINYE },
    ];
    renderModal();
    expect(screen.getByLabelText('School')).toHaveValue('ist');
  });

  it('defaults to the only school, even one where you do not teach', () => {
    state.institutions = [UCSC];
    state.currentSchool = AT_UCSC;
    state.classes = [{ id: 'cse115c', my_role: 'ta', institution: AT_UCSC }];
    renderModal();
    expect(screen.getByLabelText('School')).toHaveValue('ucsc');
  });

  it('waits for the list of schools before it can create a class', async () => {
    const user = userEvent.setup();
    renderModal();
    await fillCourse(user);
    expect(screen.getByText('Loading schools…')).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });

  it('says so when the list could not be loaded, and keeps the form closed to submission', async () => {
    const user = userEvent.setup();
    state.institutions = null;
    renderModal();
    await fillCourse(user);
    expect(screen.getByText(/couldn.t load the list of schools/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('School')).not.toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });

  it('with no schools yet, shows no field and creates the class without one', async () => {
    const user = userEvent.setup();
    state.institutions = [];
    renderModal();
    await fillCourse(user);
    expect(screen.queryByLabelText('School')).not.toBeInTheDocument();

    await user.click(submit());
    expect(api.createClass).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.createClass).mock.calls[0][0].institution_id).toBeUndefined();
  });
});

describe('CreateClassModal — the class just created', () => {
  beforeEach(() => {
    state.institutions = []; // no school to pick
  });

  it('uploads the roster to the class the API answers with, and selects that class', async () => {
    const user = userEvent.setup();
    const roster = new File(['Student Name,Email\n'], 'roster.csv', { type: 'text/csv' });
    render(
      <MemoryRouter>
        <CreateClassModal isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    await fillCourse(user);
    await user.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, roster);
    await user.click(submit());

    await waitFor(() => expect(api.uploadClassRoster).toHaveBeenCalledWith('new', roster));
    expect(refreshClasses).toHaveBeenCalledWith(false, 'new');
  });
});

describe('CreateClassModal — a roster that fails to upload', () => {
  const fileInput = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const roster = () => new File(['Student Name,Email\n'], 'roster.csv', { type: 'text/csv' });

  function Harness({ onClose }: { onClose: () => void }) {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open again
        </button>
        <CreateClassModal
          isOpen={open}
          onClose={() => {
            setOpen(false);
            onClose();
          }}
        />
        <Where />
      </>
    );
  }

  function renderHarness(onClose = vi.fn()) {
    return render(
      <MemoryRouter initialEntries={['/app/my-classes']}>
        <Harness onClose={onClose} />
      </MemoryRouter>,
    );
  }

  beforeEach(() => {
    state.institutions = []; // no school to pick
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.uploadClassRoster).mockRejectedValue(new Error('Row 3 has no email'));
  });
  afterEach(() => vi.restoreAllMocks()); // the console spy

  it('says the class was created and the roster did not upload, and offers no second Create Class', async () => {
    const user = userEvent.setup();
    renderHarness();
    await fillCourse(user);
    await user.upload(fileInput(), roster());
    await user.click(submit());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("SE 301 was created, but its roster didn't upload");
    expect(alert).toHaveTextContent('Row 3 has no email');
    expect(alert).toHaveTextContent('Open Roster and choose Upload Roster');
    expect(screen.queryByRole('button', { name: 'Create Class' })).not.toBeInTheDocument();
    expect(api.createClass).toHaveBeenCalledTimes(1);
    expect(refreshClasses).toHaveBeenCalledWith(false, 'new'); // the new class is selected all the same
  });

  it('still says so at the next open when a page change closed it during the upload', async () => {
    const user = userEvent.setup();
    let refuse!: (err: Error) => void;
    vi.mocked(api.uploadClassRoster).mockReturnValue(new Promise((_, reject) => { refuse = reject; }));
    const modal = (isOpen: boolean) => (
      <MemoryRouter><CreateClassModal isOpen={isOpen} onClose={() => {}} /></MemoryRouter>
    );
    const { rerender } = render(modal(true));
    await fillCourse(user);
    await user.upload(fileInput(), roster());
    await user.click(submit());
    await waitFor(() => expect(api.uploadClassRoster).toHaveBeenCalled());
    rerender(modal(false));
    rerender(modal(true));
    expect(screen.getByRole('button', { name: 'Creating...' })).toHaveAttribute('aria-disabled', 'true'); // no second class
    rerender(modal(false));
    await act(async () => refuse(new Error('Row 3 has no email')));
    rerender(modal(true));
    expect(screen.getByRole('alert')).toHaveTextContent('Row 3 has no email');

    // Closed by the person, it is done with.
    await user.click(screen.getByRole('button', { name: 'Close' }));
    rerender(modal(false));
    rerender(modal(true));
    expect(submit()).toBeDisabled();
    expect(screen.getByPlaceholderText('e.g., CSE 115A')).toHaveValue('');
  });

  it('Open Roster closes the modal and goes to Roster', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderHarness(onClose);
    await fillCourse(user);
    await user.upload(fileInput(), roster());
    await user.click(submit());
    await user.click(await screen.findByRole('button', { name: 'Open Roster' }));

    expect(screen.getByTestId('where')).toHaveTextContent('/app/roster');
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('Done closes the modal, and the next open is a new, empty form', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderHarness(onClose);
    await fillCourse(user);
    await user.upload(fileInput(), roster());
    await user.click(submit());
    await user.click(await screen.findByRole('button', { name: 'Done' }));

    expect(screen.getByTestId('where')).toHaveTextContent('/app/dashboard');
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(screen.queryByPlaceholderText('e.g., CSE 115A')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open again' }));
    expect(screen.getByPlaceholderText('e.g., CSE 115A')).toHaveValue('');
    expect(screen.getByText('Choose CSV File')).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    expect(screen.queryByText(/was created, but its roster/)).not.toBeInTheDocument();
    expect(api.createClass).toHaveBeenCalledTimes(1);
  });
});

describe('CreateClassModal — a roster with rows that have no email', () => {
  it('says who was left out before it closes, and leads to the roster', async () => {
    state.institutions = []; // no school to pick
    vi.mocked(api.uploadClassRoster).mockResolvedValue({
      ...UPLOADED,
      inserted_count: 3, // one of them in two sections
      student_count: 2,
      skipped_rows: [{ row: 3, name: 'Nora Mail' }],
    });
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <MemoryRouter initialEntries={['/app/my-classes']}>
        <CreateClassModal isOpen onClose={onClose} />
        <Where />
      </MemoryRouter>,
    );
    await fillCourse(user);
    await user.upload(
      document.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(['x'], 'roster.csv', { type: 'text/csv' }),
    );
    await user.click(submit());

    expect(await screen.findByText('SE 301 was created with 2 students.')).toBeInTheDocument();
    expect(screen.getByText('1 row was skipped: no email')).toBeInTheDocument();
    expect(screen.getByText('Nora Mail (row 3)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create Class' })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Open Roster' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/app/roster');
  });
});

describe('CreateClassModal — the roster file', () => {
  const fileInput = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;

  beforeEach(() => {
    state.institutions = []; // no school to pick
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks()); // the alert spy

  it.each([
    ['application/vnd.ms-excel', 'as Windows reports one with Excel installed'],
    ['', 'with no type at all'],
  ])('takes a .csv file typed %j, %s', async (type) => {
    const user = userEvent.setup();
    const roster = new File(['Student Name,Email\n'], 'Roster.CSV', { type });
    render(
      <MemoryRouter>
        <CreateClassModal isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    await fillCourse(user);
    await user.upload(fileInput(), roster);
    expect(screen.getByText('Roster.CSV')).toBeInTheDocument();
    await user.click(submit());

    await waitFor(() => expect(api.uploadClassRoster).toHaveBeenCalledWith('new', roster));
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('refuses a file that is not a .csv in the form, not in a browser alert', async () => {
    // The picker's accept already hides other files; a drop or "All files" can still pick one.
    const user = userEvent.setup({ applyAccept: false });
    render(
      <MemoryRouter>
        <CreateClassModal isOpen onClose={() => {}} />
      </MemoryRouter>,
    );
    await fillCourse(user);
    await user.upload(fileInput(), new File(['x'], 'roster.xlsx', { type: 'application/vnd.ms-excel' }));

    // Announced at once, as the alert() it replaces was.
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a .csv file for the roster');
    expect(screen.getByText('Choose CSV File')).toBeInTheDocument();
    expect(window.alert).not.toHaveBeenCalled();

    const roster = new File(['Student Name,Email\n'], 'roster.csv', { type: 'text/csv' });
    await user.upload(fileInput(), roster);
    expect(screen.queryByText('Choose a .csv file for the roster')).not.toBeInTheDocument();
    await user.click(submit());
    await waitFor(() => expect(api.uploadClassRoster).toHaveBeenCalledWith('new', roster));
  });
});

describe('CreateClassModal — last day of classes', () => {
  const nameBox = () => screen.getByPlaceholderText('e.g., CSE 115A');

  beforeEach(() => {
    state.institutions = []; // no school to pick
  });

  it('asks for it with a hint, and creates the class with the day picked', async () => {
    const user = userEvent.setup();
    renderModal();
    expect(screen.getByText('Before finals week')).toBeInTheDocument();
    await fillCourse(user);
    await user.click(submit());
    expect(api.createClass).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'SE 301', start_date: '2026-09-28', end_date: '2026-12-11' }),
    );
  });

  it('keeps Create Class disabled until the day is set', async () => {
    const user = userEvent.setup();
    renderModal();
    await user.type(nameBox(), 'SE 301');
    await user.click(screen.getByRole('button', { name: 'First Week of Term' }));
    expect(submit()).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Last Day of Classes' }));
    expect(submit()).toBeEnabled();
  });

  it("refuses a day before the first week of term, says why, and creates nothing until it's fixed", async () => {
    const user = userEvent.setup();
    picks.end = '2026-09-21';
    renderModal();
    await fillCourse(user);
    // Every sprint ends after that day, but the sprints are not what is wrong: this error says what is.
    expect(screen.queryByText(/would end after the last day of classes/)).not.toBeInTheDocument();
    await user.click(submit());
    expect(await screen.findByText("The last day of classes can't be before the first week of term")).toBeInTheDocument();
    expect(api.createClass).not.toHaveBeenCalled();

    picks.end = '2026-12-11';
    await user.click(screen.getByRole('button', { name: 'Last Day of Classes' }));
    await user.click(submit());
    expect(api.createClass).toHaveBeenCalledWith(expect.objectContaining({ start_date: '2026-09-28', end_date: '2026-12-11' }));
    expect(screen.queryByText(/can't be before the first week of term/)).not.toBeInTheDocument();
  });

  it("refuses a day more than a year after the first week of term, says why, and creates nothing until it's fixed", async () => {
    const user = userEvent.setup();
    // The first week is Sep 28, 2026. Oct 4, 2027 is 371 days on: past week 53, so a mistyped year.
    picks.end = '2027-10-04';
    renderModal();
    await fillCourse(user);
    await user.click(submit());
    expect(
      await screen.findByText('The last day of classes must be within a year of the first week of term'),
    ).toBeInTheDocument();
    expect(api.createClass).not.toHaveBeenCalled();

    // Oct 3, 2027 is 370 days on, the end of week 53: the latest day the API takes.
    picks.end = '2027-10-03';
    await user.click(screen.getByRole('button', { name: 'Last Day of Classes' }));
    await user.click(submit());
    expect(api.createClass).toHaveBeenCalledWith(
      expect.objectContaining({ start_date: '2026-09-28', end_date: '2027-10-03' }),
    );
    expect(screen.queryByText(/within a year of the first week of term/)).not.toBeInTheDocument();
  });

  it('asks for the day again for the next class', async () => {
    const user = userEvent.setup();
    const { reopen } = renderModal();
    await fillCourse(user);
    await user.click(submit());
    await reopen();
    expect(nameBox()).toHaveValue('');

    await user.type(nameBox(), 'SE 302');
    await user.click(screen.getByRole('button', { name: 'First Week of Term' }));
    expect(submit()).toBeDisabled();
  });
});

describe('CreateClassModal — sprint schedule', () => {
  const howMany = () => screen.getByRole('spinbutton', { name: 'How many' });
  const every = () => screen.getByRole('combobox', { name: 'Every' });
  const firstSprint = () => screen.getByRole('button', { name: 'First sprint starts' });
  const preview = () => screen.getByRole('status');

  async function setCount(user: ReturnType<typeof userEvent.setup>, count: string) {
    await user.clear(howMany());
    await user.type(howMany(), count);
  }

  beforeEach(() => {
    state.institutions = []; // no school to pick
    picks.start = '2026-09-21';
    picks.end = '2026-12-04';
  });
  afterEach(() => vi.restoreAllMocks()); // the console spy

  it('asks how many sprints, how often and from when, starting at five every two weeks', () => {
    renderModal();
    const sprints = screen.getByRole('group', { name: 'Sprints' });
    expect(within(sprints).getByRole('spinbutton', { name: 'How many' })).toHaveValue(5);
    expect(howMany()).toHaveAccessibleDescription('1–20');
    expect(within(sprints).getByRole('combobox', { name: 'Every' })).toHaveDisplayValue('two weeks');
    expect(within(every()).getAllByRole('option').map((o) => o.textContent)).toEqual(['week', 'two weeks', 'month']);
    expect(within(sprints).getByRole('button', { name: 'First sprint starts' })).toBeInTheDocument();
    expect(preview()).toBeEmptyDOMElement(); // nothing to count from before the first week of term
  });

  it('shows the day the last sprint ends, and holds Create Class while it would end after the last day of classes', async () => {
    const user = userEvent.setup();
    renderModal();
    await fillCourse(user); // Sep 21 to Dec 4
    await setCount(user, '5');
    await user.selectOptions(every(), 'two weeks');
    // Five two-week sprints from Sep 21: the last runs from Nov 16 to Nov 29.
    expect(preview()).toHaveTextContent(/^Sprint 5 ends Nov 29$/);
    expect(submit()).toBeEnabled();

    picks.end = '2026-11-01';
    await user.click(screen.getByRole('button', { name: 'Last Day of Classes' }));
    expect(preview()).toHaveTextContent(/^Sprint 5 would end after the last day of classes$/);
    expect(submit()).toBeDisabled();
  });

  it('lets a term from Monday to Friday keep the sprints that end on its last Sunday, and no later', async () => {
    const user = userEvent.setup();
    picks.start = '2027-01-04';
    picks.end = '2027-03-12';
    renderModal();
    await fillCourse(user); // Mon Jan 4 to Fri Mar 12
    // Five two-week sprints, then ten one-week ones: both end on Sun Mar 14, two days after the last day.
    expect(preview()).toHaveTextContent(/^Sprint 5 ends Mar 14$/);
    expect(submit()).toBeEnabled();
    await user.selectOptions(every(), 'week');
    await setCount(user, '10');
    expect(preview()).toHaveTextContent(/^Sprint 10 ends Mar 14$/);
    expect(submit()).toBeEnabled();

    // From Tue Jan 5 they would end on Mon Mar 15, a day past that Sunday.
    picks.sprints = '2027-01-05';
    await user.click(firstSprint());
    expect(preview()).toHaveTextContent(/^Sprint 10 would end after the last day of classes$/);
    expect(submit()).toBeDisabled();
    // A last day of classes that is itself a Sunday ends its own week.
    picks.end = '2027-03-14';
    await user.click(screen.getByRole('button', { name: 'Last Day of Classes' }));
    expect(preview()).toHaveTextContent(/^Sprint 10 would end after the last day of classes$/);
    picks.sprints = '2027-01-04';
    await user.click(firstSprint());
    expect(preview()).toHaveTextContent(/^Sprint 10 ends Mar 14$/);

    await user.click(submit());
    await waitFor(() =>
      expect(api.createClass).toHaveBeenCalledWith(
        expect.objectContaining({
          start_date: '2027-01-04',
          end_date: '2027-03-14',
          sprint_count: 10,
          sprint_frequency: 'weekly',
          sprints_start_on: '2027-01-04',
        }),
      ),
    );
  });

  it('creates the class with the schedule, its first sprint starting with the first week of term', async () => {
    const user = userEvent.setup();
    renderModal();
    await fillCourse(user);
    await user.click(submit());
    await waitFor(() =>
      expect(api.createClass).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'SE 301',
          start_date: '2026-09-21',
          end_date: '2026-12-04',
          sprint_count: 5,
          sprint_frequency: 'biweekly',
          sprints_start_on: '2026-09-21',
        }),
      ),
    );
  });

  it('counts the sprints chosen, at the frequency chosen', async () => {
    const user = userEvent.setup();
    renderModal();
    await fillCourse(user);
    await user.selectOptions(every(), 'week');
    expect(preview()).toHaveTextContent(/^Sprint 5 ends Oct 25$/);

    await setCount(user, '2');
    await user.selectOptions(every(), 'month');
    expect(preview()).toHaveTextContent(/^Sprint 2 ends Nov 20$/);
    await user.click(submit());
    await waitFor(() =>
      expect(api.createClass).toHaveBeenCalledWith(expect.objectContaining({ sprint_count: 2, sprint_frequency: 'monthly' })),
    );
  });

  it('starts the first sprint with the first week of term until a day is picked for it', async () => {
    const user = userEvent.setup();
    renderModal();
    await fillCourse(user); // Sep 21
    picks.start = '2026-09-14';
    await user.click(screen.getByRole('button', { name: 'First Week of Term' }));
    expect(preview()).toHaveTextContent(/^Sprint 5 ends Nov 22$/); // followed it to Sep 14

    picks.sprints = '2026-09-21';
    await user.click(firstSprint());
    expect(preview()).toHaveTextContent(/^Sprint 5 ends Nov 29$/);
    picks.start = '2026-09-07';
    await user.click(screen.getByRole('button', { name: 'First Week of Term' }));
    expect(preview()).toHaveTextContent(/^Sprint 5 ends Nov 29$/); // picked: it stays

    await user.click(submit());
    await waitFor(() =>
      expect(api.createClass).toHaveBeenCalledWith(
        expect.objectContaining({ start_date: '2026-09-07', sprints_start_on: '2026-09-21' }),
      ),
    );
  });

  it('offers no day before the first week of term for the first sprint', async () => {
    const user = userEvent.setup();
    renderModal();
    expect(pickers['First sprint starts'].disabledBefore).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'First Week of Term' }));
    expect(pickers['First sprint starts'].disabledBefore).toEqual(new Date(2026, 8, 21)); // Sep 21, local midnight
  });

  it('takes a whole number of sprints from 1 to 20, and holds Create Class until it has one', async () => {
    const user = userEvent.setup();
    renderModal();
    await fillCourse(user);
    await user.clear(howMany());
    expect(submit()).toBeDisabled();
    expect(howMany()).not.toHaveAttribute('aria-invalid'); // an empty box is not an error yet
    expect(preview()).toBeEmptyDOMElement();

    await user.type(howMany(), '21');
    expect(howMany()).toHaveAttribute('aria-invalid', 'true');
    expect(howMany()).toHaveAccessibleDescription('Enter a whole number from 1 to 20');
    expect(preview()).toBeEmptyDOMElement();
    expect(submit()).toBeDisabled();

    await setCount(user, '4');
    expect(howMany()).not.toHaveAttribute('aria-invalid');
    expect(preview()).toHaveTextContent(/^Sprint 4 ends Nov 15$/);
    expect(submit()).toBeEnabled();
  });

  it('shows the API refusing the schedule in its own words', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const refusal = 'The first sprint starts before the class does';
    vi.mocked(api.createClass).mockRejectedValueOnce(Object.assign(new Error(refusal), { status: 422, detail: refusal }));
    renderModal();
    await fillCourse(user);
    await user.click(submit());
    expect(await screen.findByText(refusal)).toBeInTheDocument();
  });

  it('starts the next class with the schedule the form opened with', async () => {
    const user = userEvent.setup();
    const { reopen } = renderModal();
    await fillCourse(user);
    await setCount(user, '2');
    await user.selectOptions(every(), 'month');
    picks.sprints = '2026-09-28';
    await user.click(firstSprint());
    await user.click(submit());
    await reopen();
    expect(screen.getByPlaceholderText('e.g., CSE 115A')).toHaveValue('');

    expect(howMany()).toHaveValue(5);
    expect(every()).toHaveDisplayValue('two weeks');
    expect(preview()).toBeEmptyDOMElement();
    picks.start = '2026-09-14';
    await user.click(screen.getByRole('button', { name: 'First Week of Term' }));
    expect(preview()).toHaveTextContent(/^Sprint 5 ends Nov 22$/); // the first sprint follows the term again
  });
});

describe('CreateClassModal — Tasks - External link', () => {
  const linkBox = () => screen.getByLabelText(/Tasks - External link/i);

  beforeEach(() => {
    state.institutions = []; // no school to pick
  });
  afterEach(() => vi.restoreAllMocks()); // the console spies

  it('creates the class with the link as typed, less surrounding spaces', async () => {
    const user = userEvent.setup();
    renderModal();
    await fillCourse(user);
    await user.type(linkBox(), '  https://job191.yeterly.ai/ ');
    await user.click(submit());
    expect(api.createClass).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'SE 301', external_tasks_url: 'https://job191.yeterly.ai/' }),
    );
  });

  it('creates the class without a link when the box is left empty', async () => {
    const user = userEvent.setup();
    renderModal();
    await fillCourse(user);
    await user.click(submit());
    expect(api.createClass).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.createClass).mock.calls[0][0].external_tasks_url).toBeUndefined();
  });

  it('refuses a link that is not a full web address, says why, and creates nothing', async () => {
    const user = userEvent.setup();
    renderModal();
    await fillCourse(user);
    await user.type(linkBox(), 'job191.yeterly.ai');
    await user.click(submit());
    expect(api.createClass).not.toHaveBeenCalled();
    expect(linkBox()).toHaveAttribute('aria-invalid', 'true');
    expect(linkBox()).toHaveAccessibleDescription(/https:\/\//);
  });

  it('points at the link box, not an older error, when the link is what blocks the class', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.createClass).mockRejectedValueOnce(new Error('Failed to create class'));
    renderModal();
    await fillCourse(user);
    await user.click(submit());
    expect(await screen.findByText('Failed to create class')).toBeInTheDocument();

    await user.type(linkBox(), 'job191.yeterly.ai');
    await user.click(submit());
    expect(screen.queryByText('Failed to create class')).not.toBeInTheDocument();
    expect(linkBox()).toHaveFocus();
    expect(api.createClass).toHaveBeenCalledTimes(1);
  });

  it('shows the API refusing the link at the link box, not as a bare status code', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(api.createClass).mockRejectedValueOnce(
      Object.assign(new Error('Request failed with status 422'), {
        status: 422,
        detail: [{ type: 'value_error', loc: ['body', 'external_tasks_url'], msg: 'Value error, refused' }],
      }),
    );
    renderModal();
    await fillCourse(user);
    await user.type(linkBox(), 'https://job191.yeterly.ai/');
    await user.click(submit());
    await waitFor(() => expect(linkBox()).toHaveAttribute('aria-invalid', 'true'));
    expect(linkBox()).toHaveAccessibleDescription(/can't be used/);
    expect(linkBox()).toHaveFocus();
    expect(screen.queryByText('Request failed with status 422')).not.toBeInTheDocument();

    await user.type(linkBox(), 'x'); // editing the link clears the refusal
    expect(linkBox()).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('flags a bad link once you leave the box, and clears the flag once it is fixed', async () => {
    const user = userEvent.setup();
    renderModal();
    await user.type(linkBox(), 'javascript:alert(1)');
    expect(linkBox()).not.toHaveAttribute('aria-invalid', 'true'); // not while still typing
    await user.tab();
    expect(linkBox()).toHaveAttribute('aria-invalid', 'true');

    await user.clear(linkBox());
    await user.type(linkBox(), 'https://job191.yeterly.ai/');
    expect(linkBox()).not.toHaveAttribute('aria-invalid', 'true');
  });
});
