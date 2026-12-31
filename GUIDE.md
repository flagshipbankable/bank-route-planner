# Changing the app yourself

For small changes you don't need to know how to code. You need a web browser, and Gemini or the free version of Claude if you'd like a hand.

## The two-file rule

Almost every small change is one edit in `settings.js`, plus one edit in `sw.js`.

1. On GitHub, open **settings.js** and tap the pencil.
2. Change only what comes after a colon. Keep the quotes and commas.
3. Tap **Commit changes**.
4. Open **sw.js**, tap the pencil, and raise the last number in `const VERSION = '1.0.0';` by one (`'1.0.1'`). Commit.
5. Wait two minutes, then open the app. It says "A new version is ready. Tap to update."

If you skip step 4, your phone keeps the old copy.

## What you can change in settings.js

| To change | Edit |
| --- | --- |
| When you usually leave and get back | `leave`, `back` |
| How long a drop-in takes, and the meeting lengths to choose from | `visitMinutes`, `meetingLengths` |
| How far is too far for a normal trip | `nearMinutes`, plus `giveOrTake` for the wiggle room |
| Lunch | `lunchAt`, `lunchMinutes` |
| Your usual trip days | `usualDays` (1 is Monday, 5 is Friday) |
| How soon a visited branch comes back into suggestions | `revisitMonths` |
| Banks you never want suggested | `leaveOut` |
| How early a partner alert shows | `partnerNoticeDays` |
| The quick buttons on a visit note or a call | `noteTags`, `callTags` |
| The groups under “What I’m taking” | `takeKinds` |

Colors are at the top of `css/app.css`. Raise the version after changing those too.

## Asking Gemini or free Claude for help

Paste the file, then say something like this:

> This is settings.js from my route planner app. Change my lunch to 12:00 for 45 minutes. Change nothing else, and give me the whole file back.

For anything bigger, also tell it: "The app is plain HTML, CSS and JavaScript with no build step. Raise VERSION in sw.js with every change. Never add names, notes, passwords or tokens to this repository."

Only paste files from this repository. **Never paste a backup file or your notes**, because they hold people's names.

## Fixing one branch

A branch that's in the wrong spot, has closed, or is missing goes in `tools/corrections.json`. Your fixes survive every monthly refresh.

1. Find the branch in `data/branches.json` and copy its id (it looks like `f227994` or `c12345-2`).
2. Edit `tools/corrections.json`:
   - Closed: `"remove": ["f227994"]`
   - Wrong spot: `"change": { "c12345-2": { "lat": 39.8006, "lon": -85.7708 } }`
   - Missing: `"add": [{ "id": "x-1", "name": "Sample Bank", "addr": "100 Main St", "city": "Pendleton", "zip": "46064", "county": "Madison", "lat": 39.9975, "lon": -85.7466 }]`
3. Go to **Actions → Refresh bank list → Run workflow**.

In Apple Maps, press and hold on a place to drop a pin, then scroll down to see its latitude and longitude.

## If something breaks

Every change can be undone. Open the file on GitHub, tap **History**, open the version before the change, copy it, and paste it back. Your trips and notes aren't in this repository, so a bad edit can't touch them.

## For whoever works on the code next

- `js/engine.js` works out routes, `js/data.js` holds the bank list and road times, `js/state.js` is what the screens ask questions of, `js/screens/` draws them.
- A "visit" record can also be a phone call, a video call or a halfway meeting (`how`). What you take is on the trip record (`took`), and the saved list is the `kit` preference.
- `js/store.js` is the only file that saves anything. `js/sync.js` and `js/crypto.js` handle sync.
- Run `npm test` before publishing. `node tools/make-sample.mjs` makes stand-in data for tests.
- Times are minutes after midnight on the office clock (Eastern). Twelve counties are on Central Time: each branch has `z`, the minutes to subtract to get its own clock.
- The page's Content-Security-Policy only allows this site and api.github.com. Keep it that way.
