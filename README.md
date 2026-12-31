# Bank route planner

Plans day-long visit routes to bank and credit union branches in Indiana, guides the day on the road, and keeps notes, partner reminders and mileage.

**Open the app:** https://flagshipbankable.github.io/bank-route-planner/

**On iPhone:** open that link in Safari, tap Share, then Add to Home Screen. Use it from the Home Screen from then on. The iPhone keeps that copy's data separate from Safari's.

**Small changes:** see [GUIDE.md](GUIDE.md).

## What's public and what isn't

This repository is public. It holds the app's code and a list of bank branches made from public sources, nothing else. Trips, notes, names and partners stay on your own devices. Never put them in this repository, and never put a password or token here.

Optional sync goes through a separate **private** repository. Everything is encrypted on the device first (AES-GCM, with a key made from your passphrase), so GitHub only ever holds scrambled files.

## Where the bank list comes from

| What | Source |
| --- | --- |
| Bank branches | FDIC location list |
| Credit unions | NCUA quarterly call report files |
| Locations for addresses without one | U.S. Census Bureau address lookup, exact matches only |
| Road times and miles | OSRM with OpenStreetMap roads |

GitHub rebuilds it on the 3rd of each month (Actions tab, "Refresh bank list"). If a source is down or the numbers look wrong, the last good list stays.

## Credits

Roads © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL. Font: Overpass (SIL Open Font License, in `fonts/`). Rendering: [htm](https://github.com/developit/htm) and [Preact](https://preactjs.com) (Apache 2.0 and MIT). ZIP code centers: [zip package](https://www.npmjs.com/) data, BSD License, © Dav Glass. Built with Claude.
