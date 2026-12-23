# RUSH Index

A fast way to look up anything a character can buy, install, drive or drink on the Cyberpunk RUSH living community.

**Site:** https://rush-index.github.io/

## What it's for

People open the index in the middle of a game, or right after getting paid. They have four questions:

1. **Where are the rules for this?** Homebrew items show their full text, with credit to the doc and its contributors. For official items the site only links or gives a page number: DLC links open the PDF at the right page. Books show the page number.
2. **Can I afford it?** "Spend up to" hides everything over budget.
3. **Is it allowed on RUSH?** Banned items, special server rules, and sources the server rules don't mention are marked.
4. **What fits it?** Items list the Tech upgrades made for them, and upgrades list what they fit.

**My list** adds up what someone wants to buy against the eddies they have. **Compare** puts up to four items side by side. Both are saved only in that person's browser.

Anything added to the site should make one of those faster. Never add text from official books or DLC. Only RUSH homebrew is shown in full.

## Updating it

Once a day the site copies the index, the server rules and the homebrew docs from Google Docs, tests them, and publishes. To publish an edit sooner, open the Actions tab, choose Publish, then Run workflow. Changes to `main` publish by themselves too.

| To change | Edit |
| :-- | :-- |
| Items and sources, and prices of official items | The index Google Doc |
| Prices of homebrew items | The homebrew Google Doc. If the index has a different price, the site uses the doc's. |
| Tags such as "How bioware works" or "Server rules: Cyberpets" | The text comes from the docs. `data/tags.json` decides which section each tag opens and which items get it. |
| Groups inside long categories, such as Helicopters or Kevlar | `data/kinds.json`. Homebrew armor and vehicles sort themselves from their doc; other new items land in "Other" and are listed in `src/data/report.txt`. |
| Homebrew items that were cut | Remove them from the doc and the index. Until the index catches up, list them under `removed` in `data/corrections.json`. |
| Homebrew text | That item's homebrew Google Doc. Keep each item under its own heading, with the rules in italics. |
| A new homebrew doc | Share it so anyone with the link can view, and link to it from the index |
| What's allowed | `data/rulings.json`. Update `asOf` too, then run `npm run check-rules -- --accept`. |
| An item that belongs in two categories | Add it under `alsoIn` in `data/corrections.json` |
| Typos in source codes, or homebrew items named differently in the index and their doc | `data/corrections.json` |

Rulings are written by hand, because the server rules are prose. When the Approved Content part of those rules changes, the "rules" check in Actions fails and GitHub emails whoever last edited the schedule. The site still publishes.

If a doc can't be read, the site keeps its last good copy. If the index has a section the site doesn't know, more than 25 unreadable rows, or a ruling for an item that isn't in the index, publishing stops and the live site stays as it was.

`npm run data` writes `src/data/report.txt`, which lists things worth fixing in the doc: unknown sources, prices that don't match their category, prices that differ between the index and a homebrew doc, and homebrew items missing from their doc.

## Running it on your computer

Needs Node 22.12 or later.

```
npm install
npm run dev
npm test
```

## How it fits together

- `scripts/parse-index.mjs` reads the Markdown tables and decides which category each section belongs to.
- `scripts/build-data.mjs` merges repeated items, applies rulings, and works out links and upgrades.
- `scripts/sync.mjs` copies the Google Docs into `data/`. `scripts/doc-html.mjs` reduces them to plain, safe HTML.
- `scripts/homebrew.mjs` finds each item's own text and stats inside its doc.
- `scripts/check-rules.mjs` notices when the server rules change.
- `src/lib/view.js` draws an item. The app and the shareable item pages both use it.
- `src/styles/site.css` is the layout. `src/styles/look.css` is the cyberpunk layer on top: Rajdhani, clipped corners, stripes, glitch.
- `src/lib/discord.js` builds the preview Discord shows for an item link. Discord allows 3,000 bytes, so a few long entries are cut at the end of a sentence. Test a page with the [Embed Debugger](https://discord.com/developers/embeds).
- `src/lib/icons.js` holds the front page icons. A new category needs one here.
- `src/lib/search.js` is the search, including abbreviations such as "vhp".

## Notice

Category icons, recolored to match the site:

- Weapons, Ammo, Bioware, Home and Nightlife: [Material Design Icons](https://pictogrammers.com/library/mdi/) by Pictogrammers, Apache License 2.0.
- Armor (Skoll), Cyberware, Gear, Drones and Netrunning (Delapouite), Pets, Fashion and Tech upgrades (Lorc): [game-icons.net](https://game-icons.net), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
- Drugs and Vehicles: [Phosphor Icons](https://phosphoricons.com), MIT.

RUSH Index is unofficial content provided under the Homebrew Content Policy of R. Talsorian Games and is not approved or endorsed by RTG. This content references materials that are the property of R. Talsorian Games and its licensees.
