/** The invented class, team and people that every scene draws from. No scene shows anyone or anything real. */
export const sample = {
  team: 'Tidepool',
  /** The first is the reader. */
  members: ['Rhea Castellanos', 'Jonah Whitfield', 'Mei Okafor', 'Tomas Lindqvist'],
  ta: 'Priya Raman',
  /** The team's weekly TA meeting. */
  meeting: { url: 'https://ucsc.zoom.us/j/0000000000', day: 'Tuesday', time: '2:00–2:30 PM' },
  /** A project of another team, with room for two more. */
  project: { name: 'Trailhead', members: 3, size: 5 },
  class: {
    name: 'CSE 115A',
    school: 'UC Santa Cruz',
    term: 'Winter',
    code: 'K7QM2XPD',
    firstWeek: '2027-01-04',
    lastDay: '2027-03-12',
  },
} as const;
