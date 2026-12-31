// ─────────────────────────────────────────────────────────────────────────
//  THE SETTINGS FILE
//
//  These are the numbers and words that are safe to change. Change only what
//  comes after a colon, keep the commas and quotes, and save. The app picks
//  the change up the next time it updates (a minute or two after saving).
//  Then raise VERSION by one in sw.js, or phones will keep the old copy.
//  GUIDE.md explains each change step by step.
// ─────────────────────────────────────────────────────────────────────────
export const SETTINGS = {
  appName: 'Routes',

  // Where every trip starts and ends. If you move this, also run
  // "Refresh bank list" on GitHub (Actions tab) so the road times match.
  office: { address: '2701 Enterprise Dr, Anderson, IN 46013', lat: 40.0392, lon: -85.7232 },

  // The usual day
  leave: '8:30',            // when you leave the office
  back: '17:00',            // when you want to be back (24-hour clock)
  visitMinutes: 15,         // a normal drop-in
  meetingLengths: [45, 60], // sit-down meetings, like coffee with a partner
  parkMinutes: 2,           // parking and walking in, for each stop
  lunchAt: '11:30',         // lunch goes in at the first drive after this
  lunchMinutes: 30,

  // Branch hours, in each branch's own local time
  doorsOpen: '9:00',        // no visit is planned before this
  lastVisit: '16:45',       // no visit starts after this

  // Trips in person are for places within about this many minutes of the
  // office. The "give or take" is how far past that still counts. Anything
  // farther is listed separately, for calls, video calls and meeting halfway.
  nearMinutes: 120,
  giveOrTake: 20,

  // Banks to leave out of suggestions, by name. You can still look them up.
  // Example: ['Woodforest National Bank']
  leaveOut: [],

  // A branch you've visited comes back into suggestions after this long
  revisitMonths: 12,

  // A partner due within this many days shows up as an alert
  partnerNoticeDays: 14,
  // How strongly a due partner pulls a route toward them (in stops)
  partnerWeight: 3,

  // The days you usually go out (1 = Monday … 5 = Friday)
  usualDays: [2, 4],

  // Which region comes up first each month. You can also change these in the
  // app under Plan → Year plan, which wins over this list.
  focus: ['Aviary', 'Hamilton', 'Brickyard', 'The Fort', 'Boilermaker', 'Crimson',
    'Crimson', 'Boilermaker', 'The Fort', 'Dunes', 'Falls', 'The Circle'],

  // Counties along the Illinois line, for the "Only near the Illinois line" box
  illinoisLine: {
    Crimson: ['Vermillion', 'Vigo', 'Sullivan', 'Knox', 'Gibson', 'Posey'],
    Boilermaker: ['Benton', 'Warren', 'Fountain'],
  },

  // Quick buttons on a visit note
  noteTags: ['Met the manager', 'Left materials', 'Come back later', 'Not a fit'],
  callTags: ['Talked with them', 'Left a message', 'Set up a meeting', 'Not a fit'],

  // Groups for what you take on a trip
  takeKinds: ['Materials', 'Merch', 'Treats', 'Gifts'],
};
