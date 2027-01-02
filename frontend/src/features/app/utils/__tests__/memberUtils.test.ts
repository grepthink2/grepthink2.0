import { canUnseatProductOwner, emailToDisplayName, getInitials, getMemberCopyEmail, personName, projectRoleLabel } from '../memberUtils';

describe('emailToDisplayName', () => {
  it('falls back to "Unknown" when email is missing', () => {
    expect(emailToDisplayName(undefined)).toBe('Unknown');
  });

  it('title-cases the local part, splitting on dots and underscores', () => {
    expect(emailToDisplayName('ada.lovelace@ucsc.edu')).toBe('Ada Lovelace');
    expect(emailToDisplayName('grace_hopper@navy.mil')).toBe('Grace Hopper');
  });

  it('handles a single-token local part', () => {
    expect(emailToDisplayName('turing@kingscollege.ac.uk')).toBe('Turing');
  });
});

describe('personName', () => {
  it('is the first and last name, with an email or without one', () => {
    expect(personName({ first_name: 'Olive', last_name: 'Older', email: 'oo@ucsc.edu' })).toBe('Olive Older');
    expect(personName({ first_name: 'Olive', last_name: 'Older', email: null })).toBe('Olive Older');
    expect(personName({ first_name: ' Olive ', last_name: ' ' })).toBe('Olive');
  });

  it('comes from the email for someone who gave none', () => {
    expect(personName({ first_name: '', last_name: null, email: 'ada.lovelace@ucsc.edu' })).toBe('Ada Lovelace');
    expect(personName({})).toBe('Unknown');
  });
});

describe('getInitials', () => {
  it('uses first + last initial for multi-word names', () => {
    expect(getInitials('Ada Lovelace', 'ada@x.com')).toBe('AL');
  });

  it('uses the first two letters for a single-word name', () => {
    expect(getInitials('Ada', 'ada@x.com')).toBe('AD');
  });

  it('falls back to the email when the name is missing or "Unknown"', () => {
    expect(getInitials('Unknown', 'bob@x.com')).toBe('BO');
    expect(getInitials('', 'cy@x.com')).toBe('CY');
  });

  it('returns "?" when there is no name and no email', () => {
    expect(getInitials('', '')).toBe('?');
  });
});

describe('getMemberCopyEmail', () => {
  it('prefers the verified .edu email', () => {
    expect(getMemberCopyEmail({ edu_email: 'a@ucsc.edu', email: 'a@gmail.com' })).toBe('a@ucsc.edu');
  });

  it('falls back to the primary email when no edu email', () => {
    expect(getMemberCopyEmail({ edu_email: null, email: 'a@gmail.com' })).toBe('a@gmail.com');
  });

  it('returns null when neither is present', () => {
    expect(getMemberCopyEmail({ edu_email: '  ', email: null })).toBeNull();
  });
});

describe('canUnseatProductOwner', () => {
  it('lets the class instructor, whatever their role on the team', () => {
    for (const role of ['admin', 'member', null, undefined]) expect(canUnseatProductOwner(true, role)).toBe(true);
  });

  it("lets the team's owner and the Product Owner", () => {
    expect(canUnseatProductOwner(false, 'owner')).toBe(true);
    expect(canUnseatProductOwner(false, 'product owner')).toBe(true);
  });

  it('refuses an admin, a member and someone off the team', () => {
    for (const role of ['admin', 'member', null, undefined]) expect(canUnseatProductOwner(false, role)).toBe(false);
  });
});

describe('projectRoleLabel', () => {
  it('reads both "scrum master" and "scrum_master" as Scrum Master', () => {
    expect(projectRoleLabel('scrum master')).toBe('Scrum Master');
    expect(projectRoleLabel('scrum_master')).toBe('Scrum Master');
  });

  it('labels a product owner', () => {
    expect(projectRoleLabel('product owner')).toBe('Product Owner');
  });

  it('ignores surrounding whitespace and case', () => {
    expect(projectRoleLabel(' Admin ')).toBe('Admin');
    expect(projectRoleLabel('PRODUCT OWNER')).toBe('Product Owner');
  });

  it('labels the project creator "Owner", not "Product Owner"', () => {
    expect(projectRoleLabel('owner')).toBe('Owner');
  });

  it('labels a plain member', () => {
    expect(projectRoleLabel('member')).toBe('Member');
  });

  it('falls back to "Member" when the role is missing or blank', () => {
    expect(projectRoleLabel(undefined)).toBe('Member');
    expect(projectRoleLabel('')).toBe('Member');
  });

  it('capitalises every word of a role it does not know', () => {
    expect(projectRoleLabel('tech lead')).toBe('Tech Lead');
  });
});
