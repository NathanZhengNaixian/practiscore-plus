# PractiScore Plus

A userscript that makes [PractiScore](https://practiscore.com) result and squadding pages easier to read.

It runs in your browser on top of the pages you already open. It makes no third-party requests.

## Install

1. Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/).
2. Open [PractiScore Plus on Greasy Fork](https://greasyfork.org/en/scripts/598787-practiscore-plus) and click **Install this script**.

Updates arrive through Greasy Fork automatically.

You can also install `practiscore-plus.user.js` from this repository by opening its raw file with Tampermonkey enabled.

## Features

### Every page

- **No ads**: the sponsor banner and background, shop offers and gun listings are hidden. The switch `Hide ads` in the site's gear menu turns this off.

### Results pages

Works in the new view of the site (on its `Leaderboard` tab) and in its classic view.

- **Highlight yourself** by name or member number (`I am`).
- **Match type detection**: USPSA, IDPA, IPSC, Steel Challenge (SCSA) and Time Plus (3-gun, night shoots, falling steel).
- **Division drawer and Class chips** to filter quickly.
- **Leave out**: pick Divisions you do not want to see in matches scored by hit factor (USPSA and others). They do not count, so places and % of the whole field are worked out without them. One click brings the official numbers back. The site's own list always stays official.
- **% range slider** to show only shooters inside a % band.
- **Rank + hits** chart with each shooter's hit distribution.
- **Stage heat map** across all Stages, in the order your squad shot them. Opens instantly.
- **Personal trend** of your Stage % through the match, your place after every Stage, and what misses, penalties and C / D hits cost you.
- **Time or points?** The five shooters right above you, and whether they are ahead on time or on hits.
- **Result card**: one match as a picture to download or copy.
- **What if**: change points and time on any Stage and see your new Overall, Division and Class rank right away.
- **One Reset** button for every view setting.

### Dashboard

- **Your Division, Class and squad** next to every upcoming event, so several entries in one match are easy to tell apart.
- **Your result on every recent match**, saved in your browser when you open the match, with a season chart, CSV export and backup.
- **Calendar**: one button puts all your squad times into one calendar file. It remembers what you added, so the next file holds only new or changed entries.

### Squadding page and your registration page

- **Division | Class tag** after every shooter's name.
- **Counts** of shooters, open slots and squads, plus Division and Class mix bars for each squad.
- **Highlighting** by Division and / or Class.
- **Squad suggestions**: the top 3 squads with open slots for your Division and Class.
- **Friends** list: friends and their squads are marked.
- **Open-slot watch**: watch a full squad and get an alert in the tab title when a slot opens.
- **Start Stage carry-over** from the squadding page to the results page.

The script never registers, squads or clicks anything for you.

## Privacy

Everything runs locally in your browser. Settings are kept in `localStorage` and `sessionStorage` on practiscore.com. On the Dashboard, the script reads your own registration pages on practiscore.com to find your Division; only the match name, Division and date of entries you put into the calendar are remembered. Your own results are saved only in your browser; you can export, delete or switch this off under `My results`. No data is sent anywhere.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## Development

`practiscore-plus.user.js` is built from `src/`.

```
npm install
npm run build
npm test
```

`docs/SITE.md` explains the data on practiscore.com. All shooters in the tests are invented.

## License

[GPL-3.0-or-later](LICENSE). You may use, change and share this script, but any version you distribute must stay open source under the same license.
