/* Sample profile answers for the people galleries and screens (2026-11-19). Not ported. The shape is the brief's §7 answer
   plus `term` and `viewer_role` on each shared class (design_handoff_notifications_and_profiles/NOTES.md §4). Each viewer's
   answer carries only what brief §4 lets that viewer see: the school email only for a TA or instructor of a shared class and
   for the person themself, `staff_links` only for staff. Invented names; example.edu-style addresses on ucsc.edu. */
(function () {
  const m = (id, name) => ({ id, name, image_url: null });
  const MAYA = m('u-maya', 'Maya Chen');
  const ASHTON = m('u-ashton', 'Ashton Liu');
  const RAVI = m('u-ravi', 'Ravi Patel');
  const NINA = m('u-nina', 'Nina Kowalski');
  const OMAR = m('u-omar', 'Omar Haddad');
  const JORDAN = m('u-jordan', 'Jordan Lee');
  const TRAILHEAD = { project_id: 'p-trailhead', name: 'Trailhead', project_role: 'product owner', members: [MAYA, ASHTON, RAVI, NINA, OMAR] };
  const C115A = { class_id: 'c-115a', class_name: 'CSE 115A', term: 'Fall 2026', role: 'student' };
  const C30 = { class_id: 'c-30', class_name: 'CSE 30', term: 'Fall 2026', role: 'ta', team: null };
  const MAYA_PERSON = { id: MAYA.id, name: 'Maya Chen', image_url: null, school: 'UC Santa Cruz', github: 'mchen-dev', linkedin: 'maya-chen' };

  const PROFILES = {
    /* A classmate on her team (Ashton Liu) — name, school, the shared class with her role, her team, GitHub and LinkedIn. */
    student: { person: MAYA_PERSON, shared: [{ ...C115A, viewer_role: 'student', team: TRAILHEAD }], is_self: false, staff_links: false },
    /* Trailhead's Meeting TA (Lena Park) — the same, plus the school email and the staff links. */
    ta: { person: { ...MAYA_PERSON, school_email: 'mchen@ucsc.edu' }, shared: [{ ...C115A, viewer_role: 'ta', team: TRAILHEAD }], is_self: false, staff_links: true },
    /* The instructor of both CSE 115A and CSE 30 (Priya Raman) — two shared classes, a different role in each: one list. */
    instructor: { person: { ...MAYA_PERSON, school_email: 'mchen@ucsc.edu' }, shared: [{ ...C115A, viewer_role: 'instructor', team: TRAILHEAD }, { ...C30, viewer_role: 'instructor' }], is_self: false, staff_links: true },
    /* Maya on her own page — every class she is in, her school email, "Edit profile". */
    self: { person: { ...MAYA_PERSON, school_email: 'mchen@ucsc.edu' }, shared: [{ ...C115A, viewer_role: 'student', team: TRAILHEAD }, { ...C30, viewer_role: 'ta' }], is_self: true, staff_links: false },
    /* Almost nothing filled in: a classmate (Jordan Lee) with no photo, school, links or team. */
    sparse: { person: { id: JORDAN.id, name: 'Jordan Lee', image_url: null, school: null, github: null, linkedin: null }, shared: [{ ...C115A, viewer_role: 'student', team: null }], is_self: false, staff_links: false },
    /* Jordan on his own page: the nudge to fill it in. */
    sparseSelf: { person: { id: JORDAN.id, name: 'Jordan Lee', image_url: null, school: null, github: null, linkedin: null, school_email: 'jlee42@ucsc.edu' }, shared: [{ ...C115A, viewer_role: 'student', team: null }], is_self: true, staff_links: false },
    /* Stress: a long name, a long school, a long team. */
    long: { person: { id: 'u-alex', name: 'Alexandria Montgomery-Okonkwo', image_url: null, school: 'University of California, Santa Cruz — Baskin School of Engineering', github: 'alexandria-montgomery-okonkwo', linkedin: 'alexandria-montgomery-okonkwo-ucsc' },
      shared: [{ class_id: 'c-long', class_name: 'CSE 115A · Introduction to Software Engineering (Section 2)', term: 'Fall 2026', role: 'student', viewer_role: 'student',
        team: { project_id: 'p-long', name: 'The Extraordinarily Long-Named Accessibility Research Collective', project_role: 'scrum master', members: [m('u-alex', 'Alexandria Montgomery-Okonkwo'), ASHTON, RAVI, NINA, OMAR, m('u-p', 'Pat Quinn'), m('u-q', 'Quinn Rivera')] } }],
      is_self: false, staff_links: false },
  };

  const VIEWERS = {
    student: { name: 'Ashton Liu', role: 'student', classRole: 'Student' },
    ta: { name: 'Lena Park', role: 'ta', classRole: 'TA' },
    instructor: { name: 'Priya Raman', role: 'instructor', classRole: 'Instructor' },
    self: { name: 'Maya Chen', role: 'student', classRole: 'Student' },
  };

  /* Where names appear today (brief §5, entry points): rows for the four compositions. */
  const ROSTER = [
    { person: MAYA, email: 'mchen@ucsc.edu', team: 'Trailhead', role: 'Product Owner' },
    { person: ASHTON, email: 'aliu12@ucsc.edu', team: 'Trailhead', role: 'Member' },
    { person: JORDAN, email: 'jlee42@ucsc.edu', team: null, role: null },
    { person: m('u-priya-n', 'Priya Nair'), email: 'pnair@ucsc.edu', team: 'Campus Eats', role: 'Product Owner' },
  ];
  const DOCUMENT = { title: 'Sprint 2 report', team: 'Trailhead', saved_at: '2026-11-19T05:42:00.000Z', saved_by: MAYA };

  window.GT_PEOPLE = { PROFILES, VIEWERS, ROSTER, DOCUMENT, TRAILHEAD, MAYA, JORDAN, CURRENT_CLASS_ID: 'c-115a' };
})();
