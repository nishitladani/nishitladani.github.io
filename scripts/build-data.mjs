// data/*  ->  src/data/index.json (what the site ships) + src/data/report.txt (things worth fixing in the doc)
import fs from 'node:fs';
import { parseIndex, docCost, norm, slugify, GROUPS } from './parse-index.mjs';
import { makeHomebrew, COST } from './homebrew.mjs';
import { text } from './doc-html.mjs';

const read = (f) => JSON.parse(fs.readFileSync(`data/${f}.json`, 'utf8'));
const corrections = read('corrections'), rulings = read('rulings');
const { books, rows, problems } = parseIndex(fs.readFileSync('data/INDEX.md', 'utf8'), corrections.sourceCodes);

// Homebrew items the index forgot. Each goes at the end of its section.
for (const a of corrections.added) {
  if (rows.some((r) => norm(r.name) === norm(a.name))) continue;
  const at = rows.findLastIndex((r) => r.group === a.group && r.sub === a.sub);
  if (at < 0) throw new Error(`corrections.json adds ${a.name} to a section that doesn't exist: ${a.group}, ${a.sub}`);
  rows.splice(at + 1, 0, { line: 0, name: a.name, foundational: false, group: a.group, sub: a.sub, fits: null, eligible: null, cost: { min: null, text: null, tier: null, unit: null }, sources: [{ code: a.source, pages: [] }], added: true });
}
for (const a of corrections.alsoIn) {
  const row = rows.find((r) => norm(r.name) === norm(a.name));
  if (!row) throw new Error(`corrections.json lists ${a.name} in a second place, but the index has no such item`);
  rows.push({ ...row, group: a.group, sub: a.sub });
}

// 1. The doc repeats some items in several sections. Fold exact repeats into one item that knows every place it belongs.
const merged = new Map();
for (const r of rows) {
  const key = [norm(r.name), r.cost.text, r.sources.map((s) => s.code + s.pages).sort(), r.eligible].join('|');
  const hit = merged.get(key);
  if (!hit) { merged.set(key, { ...r, places: [[r.group, r.sub]], fits: r.fits ? [r.fits] : [] }); continue; }
  if (!hit.places.some(([g, s]) => g === r.group && s === r.sub)) hit.places.push([r.group, r.sub]);
  if (r.fits && !hit.fits.includes(r.fits)) hit.fits.push(r.fits);
  hit.foundational ||= r.foundational;
}
// Homebrew docs, and the items they've dropped that the index still lists.
const hbDocs = Object.fromEntries(fs.readdirSync('data/homebrew').filter((f) => f.endsWith('.json')).map((f) => [`RUSH:${f.slice(0, -5)}`, JSON.parse(fs.readFileSync(`data/homebrew/${f}`, 'utf8'))]));
hbDocs.rules = JSON.parse(fs.readFileSync('data/rules.json', 'utf8'));
const hb = makeHomebrew(hbDocs, corrections);
const removed = new Set(corrections.removed.map(norm)), hidden = [];
const isGone = (it) => removed.has(norm(it.name)) && it.sources.every((s) => s.code.startsWith('RUSH:') && !hb.has(s.code, it.name));
const items = [...merged.values()].filter((it) => !isGone(it) || !hidden.push(`${it.name} (${it.sources.map((s) => s.code).join(', ')})`));

// 2. Is it allowed on RUSH?
const itemRules = new Map(Object.entries(rulings.items).map(([k, v]) => [norm(k), v]));
const ruleOf = (c) => { const r = c.startsWith('RUSH:') ? 'ok' : rulings.sources[c]; return typeof r === 'string' ? { status: r } : r; };
function rule(it) {
  const codes = it.sources.map((s) => s.code);
  const whole = it.places.map(([g, s]) => rulings.categories[`${g}/${slugify(s)}`]).find(Boolean);
  if (whole) return whole;
  const named = itemRules.get(norm(it.name));
  if (named && !(named.status === 'ok' && codes.some((c) => c.startsWith('RUSH:')))) return named;
  if (it.group === 'upgrades' && !codes.some((c) => c.startsWith('RUSH:'))) return rulings.officialUpgrades;
  const all = codes.map((c) => [c, ruleOf(c)]).filter(([, r]) => r);
  // Interface RED reprints DLC. The rules say a reprint follows its DLC's ruling, so Interface RED only decides when nothing else does.
  const own = all.filter(([c]) => !/^IR\d/.test(c)), pool = own.length ? own : all;
  for (const s of ['ok', 'banned', 'unlisted']) { const h = pool.find(([, r]) => r.status === s); if (h) return h[1]; }
  return { status: 'unlisted', note: rulings.unlisted };
}

// 3. Find each homebrew item's own text, so nobody has to leave the site to read it.
const hits = items.map((it) => it.sources.filter((s) => s.code.startsWith('RUSH:')).map((s) => ({ code: s.code, head: hb.find(s.code, it.name), row: hb.findRow(s.code, it.name), sec: hb.sectionFor(s.code, it), cover: hb.covered(s.code, corrections.coveredBy[it.name]) })));
const claimed = new Set(hits.flat().filter((h) => h.head).map((h) => `${h.code} ${h.head.i}`));
const isOther = (code, i) => claimed.has(`${code} ${i}`);

// Priced entries in the homebrew docs that no item on the site matches.
const known = new Set([...items.map((it) => it.name), ...Object.values(corrections.headings), ...corrections.notItems, ...corrections.removed].map(norm)), unlistedHb = [];
for (const [code, ss] of Object.entries(hbDocs)) if (code !== 'rules') ss.forEach((s, i) => {
  if (!known.has(norm(s.title)) && !isOther(code, i) && s.blocks.some((b) => typeof b === 'string' && /<strong>\s*(Material )?(Cost|Price)\b/i.test(b))) unlistedHb.push(`${s.title} (${books[code].title})`);
});

// 4. Stable, readable addresses.
const used = new Set();
for (const it of items) {
  const base = slugify(it.name) || `item-${it.line}`;
  const slug = [base, `${base}-${slugify(it.sub)}`, `${base}-${slugify(it.sources[0]?.code ?? '')}`, `${base}-${it.line}`].find((s) => !used.has(s));
  used.add(slug); it.slug = slug;
}

// 5. "What fits this?" Match each upgrade's eligible items back to the items themselves.
const byName = new Map(); items.forEach((it, i) => { const n = norm(it.name); byName.set(n, [...(byName.get(n) ?? []), i]); });
const mods = items.map(() => []), targets = items.map(() => []);
items.forEach((up, u) => {
  if (!up.eligible) return;
  for (const part of up.eligible.split(/,| or | & |;/).map((s) => norm(s)).filter((s) => s && !/^(any|all) /.test(s))) {
    let hit = byName.get(part) ?? byName.get(part.replace(/s$/, '')) ?? [];
    if (!hit.length && part.length >= 7) { const tail = items.flatMap((it, i) => (norm(it.name).endsWith(` ${part}`) ? [i] : [])); if (tail.length <= 2) hit = tail; }
    for (const i of hit) if (i !== u && items[i].group !== 'upgrades') { if (!mods[i].includes(u)) mods[i].push(u); if (!targets[u].includes(i)) targets[u].push(i); }
  }
});

const unusedRules = [...itemRules.keys()].filter((k) => !byName.has(k));
if (unusedRules.length) { console.error(`rulings.json names items that aren't in the index: ${unusedRules.join(', ')}`); process.exit(1); }

// 6. Tags: how bioware works, the server rules for cyberpets, and so on.
const rulesUrl = `https://docs.google.com/document/d/${read('sources').rulesDoc}/edit`, tags = {}, tagTrouble = [];
const tagDefs = read('tags').tags.filter((t) => {
  try {
    const { html, anchor } = hb.ruleText(t), server = t.doc === 'rules', url = server ? rulesUrl : books[t.doc].url.replace(/\/edit.*$/, '/edit');
    tags[t.id] = { l: t.label, ...(server && { k: 1 }), s: server ? 'RUSH server rules' : books[t.doc].title, u: anchor ? `${url}#heading=${anchor}` : url, h: html };
    return true;
  } catch (e) { tagTrouble.push(`${t.label}: ${e.message}`); return false; }
});
for (const t of tagDefs) for (const n of t.names ?? []) if (!byName.has(norm(n))) tagTrouble.push(`${t.label}: no item called ${n}`);
const inAny = (it, list) => list?.some((c) => it.places.some(([g, s]) => c === g || c === `${g}/${slugify(s)}`));
const flat = (s) => s.toLowerCase().replace(/-/g, '');
const tagsFor = (it, own) => tagDefs.filter((t) => t.names?.some((n) => norm(n) === norm(it.name))
  || (inAny(it, t.in) && !inAny(it, t.not) && (!t.homebrewOnly || own) && (!t.text || (own && flat(text(own.h)).includes(flat(t.text)))))).map((t) => t.id);

// Smaller groups inside the long categories: light armorjack, helicopters, and so on.
const kinds = Object.fromEntries(Object.entries(read('kinds')).filter(([k]) => k !== '_about').map(([c, l]) => [c, l.map((k) => ({ ...k, id: slugify(k.label), set: new Set((k.names ?? []).map(norm)) }))])), unsorted = [];
const CALLED = 'Aerozep|AV-4|AV-9|Gyrocopter|Helicopter|Compact Groundcar|High Performance Groundcar|Super Groundcar|Roadbike|Superbike|Jetski|Speedboat|Cabin Cruiser|Yacht|Submarine';
function kindOf(it, own, c) {
  const list = kinds[c], n = norm(it.name), type = own?.f?.find(([k]) => /^armor type$/i.test(k))?.[1];
  const called = own && text(own.h).match(new RegExp(`\\bis an? (?:\\d+ SDP )?(${CALLED})\\b`, 'i'))?.[1].toLowerCase();
  const hit = list.find((k) => k.set.has(n)) ?? list.find((k) => k.starts?.some((s) => n.startsWith(`${norm(s)} `))) ?? list.find((k) => k.type && type && norm(text(type)) === norm(k.type)) ?? list.find((k) => k.says && called === k.says.toLowerCase());
  if (!hit) unsorted.push(`${it.name} (${c})`);
  return (hit ?? list.find((k) => k.other)).id;
}
for (const [c, l] of Object.entries(kinds)) for (const k of l) for (const n of k.names ?? []) if (!items.some((it) => norm(it.name) === norm(n) && inAny(it, [c]))) tagTrouble.push(`kinds.json, ${c}: no item called ${n}`);

// 7. The server rules set the price of the HQ improvements that come from official books.
const priceTrouble = [], setPrices = hbDocs.rules.find((s) => s.title === 'Purchasing Improvements')?.blocks.flatMap((b) => b.table?.slice(1) ?? []) ?? [];
for (const [name, cost, upgrade] of setPrices.map((r) => r.map((c) => text(c.h)))) {
  const it = items.find((x) => norm(x.name) === norm(corrections.rulesNames[name] ?? name) && inAny(x, ['home/hq-home-improvements']));
  if (it) it.cost = docCost(cost, upgrade, it.cost); else priceTrouble.push(`${name}: priced in the server rules but not in the index`);
}
if (!setPrices.length) priceTrouble.push('No price table under Purchasing Improvements in the server rules');

// 8. Write it.
const subs = {}; for (const [g] of GROUPS) subs[g] = [];
for (const { group: g, sub: s } of rows) if (!subs[g].some((x) => x.label === s)) subs[g].push({ id: slugify(s), label: s });
const subId = (g, s) => `${g}/${slugify(s)}`;
const count = {}; const info = {}, noText = [], priceDiff = [], labels = []; let homebrew = 0;
const outItems = items.map((it, i) => {
  const r = rule(it); count[r.status] = (count[r.status] ?? 0) + 1;
  const sources = it.sources.map((s) => {
    const h = hits[i].find((x) => x.code === s.code), at = h?.head?.s ?? h?.row?.s ?? h?.cover?.s ?? h?.sec;
    return { c: s.code, ...(s.pages.length && { p: s.pages }), ...(at?.id && { a: at.id }), ...(at?.id && !h.head && { sec: at.title }) }; // sec: the item has no heading of its own, so the link opens at this one.
  });
  if (hits[i].length) {
    homebrew++;
    for (const h of hits[i]) {
      const x = hb.full(h.code, h.head, h.row, isOther);
      if (!x) continue;
      const cost = x.facts.find(([k]) => COST.test(k)), raw = cost && text(cost[1]);
      if (cost) {
        const upgrade = x.html.match(/<strong>Upgrade Cost:?\s*<\/strong>:?([^<]*)/i)?.[1];
        const next = docCost(raw, upgrade, it.cost);
        if (!it.added && (next.text !== it.cost.text || next.unit !== it.cost.unit)) priceDiff.push(`${it.name}: index says ${it.cost.text}, ${books[h.code].title} says ${raw}${upgrade ? `, upgrade ${upgrade.trim()}` : ''}`);
        const said = raw.match(/\(([^)]*)\)/)?.[1];
        if (next.text === it.cost.text && next.tier && said && docCost(raw, null, { text: '' }).tier !== next.tier && docCost(raw, null, { text: '' }).tier) labels.push(`${it.name}: ${books[h.code].title} says ${raw}, usually ${next.tier}`);
        it.cost = next;
      }
      // The price is already at the top of the page. Repeat the doc's line only when it says something more.
      const more = cost && raw !== it.cost.text && /[a-z]/i.test(raw.replace(/\((Dirt |Very |V |Super |S )?(Cheap|Everyday|Costly|Premium|Expensive|Luxury)\)|\d[\d,]*\s*eb|\bor\b|\bto\b/gi, '').replace(it.cost.unit ?? '', ''));
      const facts = x.facts.filter(([k]) => k !== cost?.[0] || more);
      info[it.slug] = { c: h.code, ...(facts.length && { f: facts }), h: x.html }; break;
    }
    const cover = !info[it.slug] && hits[i].find((h) => h.cover);
    if (cover) info[it.slug] = { c: cover.code, h: cover.cover.html };
    if (!info[it.slug]) noText.push(`${it.name} (${hits[i].map((h) => h.code).join(', ')})`);
  }
  const g = r.status === 'banned' ? [] : tagsFor(it, info[it.slug]);
  const k = Object.fromEntries(it.places.map(([a, b]) => subId(a, b)).filter((c) => kinds[c]).map((c) => [c, kindOf(it, info[it.slug], c)]));
  return { id: it.slug, n: it.name, ...(g.length && { g }), ...(Object.keys(k).length && { k }), in: it.places.map(([g, s]) => subId(g, s)), eb: it.cost.min, cost: it.cost.text, ...(it.cost.tier && { tier: it.cost.tier }), ...(it.cost.unit && { per: it.cost.unit }),
    src: sources, ...(info[it.slug] && { t: 1 }), st: r.status, ...(r.note && { note: r.note }), ...(r.playersOnly && { players: 1 }), ...(it.foundational && { base: 1 }),
    ...((it.eligible || it.fits.length) && { fits: it.eligible ?? it.fits.join('; ') }), ...(targets[i].length && { on: targets[i].map((x) => items[x].slug) }), ...(mods[i].length && { mods: mods[i].map((x) => items[x].slug) }) };
});
const usedBooks = new Set(outItems.flatMap((i) => i.src.map((s) => s.c)));
fs.mkdirSync('src/data', { recursive: true });
fs.writeFileSync('src/data/info.json', JSON.stringify(info));
fs.writeFileSync('src/data/tags.json', JSON.stringify(tags));
fs.writeFileSync('src/data/index.json', JSON.stringify({
  asOf: rulings.asOf, rules: rulesUrl, approved: `${rulesUrl}#heading=${hbDocs.rules.find((s) => s.title === 'Approved Content')?.id ?? ''}`, groups: GROUPS.map(([id, l]) => ({ id, label: l, subs: subs[id].map((s) => (kinds[`${id}/${s.id}`] ? { ...s, kinds: kinds[`${id}/${s.id}`].filter((k) => outItems.some((i) => i.k?.[`${id}/${s.id}`] === k.id)).map((k) => ({ id: k.id, label: k.label, ...(k.names && !k.other && { first: outItems.find((i) => norm(i.n) === norm(k.names[0]) && i.k?.[`${id}/${s.id}`] === k.id)?.id }), ...(k.other && { other: 1 }) })) } : s)) })),
  books: Object.fromEntries(Object.entries(books).filter(([c]) => usedBooks.has(c)).map(([c, b]) => [c, { t: b.title.replace(/^Cyberpunk: /, ''), ...(b.url && { u: b.url.replace(/\/edit.*$/, '/edit') }), ...(hb.credits(c) && { by: hb.credits(c) }) }])),
  items: outItems,
}));

const STANDARD = { 5: 'Dirt Cheap', 10: 'Cheap', 20: 'Everyday', 50: 'Costly', 100: 'Premium', 500: 'Expensive', 1000: 'Very Expensive', 5000: 'Luxury', 10000: 'Super Luxury' };
const tiers = rows.filter((r) => r.cost.tier && STANDARD[r.cost.min] && STANDARD[r.cost.min] !== r.cost.tier).map((r) => `line ${r.line}: ${r.name}: ${r.cost.text} is marked ${r.cost.tier}, usually ${STANDARD[r.cost.min]}`);
const section = (t, l) => `${t} (${l.length})\n${l.map((x) => `  ${x}`).join('\n')}\n`;
const report = [`${rows.length} rows, ${items.length} items after folding repeats`, `Rulings: ${JSON.stringify(count)}`, `Homebrew items with their full text: ${Object.keys(info).length} of ${homebrew}`, '',
  section('Server rules prices that found no item', priceTrouble), section('Homebrew entries missing from the index (add them there, or in data/corrections.json)', unlistedHb), section('Added by the site because the index is missing them', corrections.added.map((a) => `${a.name} (${a.source})`)), section('Tags or groups that need a fix (data/tags.json, data/kinds.json)', tagTrouble), section('Not in a group yet, shown under Other (data/kinds.json)', unsorted), section('Problems in the index', problems), section('Price and price category disagree', tiers), section('Index prices to update (the site already uses the homebrew doc\'s price)', priceDiff), section('Homebrew price labels that don\'t match the amount', labels), section('Homebrew items not found in their doc', noText), section('Hidden: removed from their doc but still in the index', hidden)].join('\n');
fs.writeFileSync('src/data/report.txt', report);
console.log(report.split('\n').slice(0, 3).join('\n') + `\n${problems.length} problems, ${tiers.length + priceDiff.length} price mismatches (src/data/report.txt)`);
for (const t of priceTrouble) console.log(`::warning::${t}`);
for (const t of tagTrouble) console.log(`::warning::${t}`);
for (const t of unlistedHb) console.log(`::warning::In a homebrew doc but not in the index: ${t}`);
if (problems.length > 25) { console.error('Too many problems to publish safely. See src/data/report.txt'); process.exit(1); }
