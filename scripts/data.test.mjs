import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseCost, docCost, norm } from './parse-index.mjs';
import { makeSearch } from '../src/lib/search.js';
import { totals, num } from '../src/lib/cart.js';
import { discordCard, toJson, toBlocks, MAX_BYTES } from '../src/lib/discord.js';
import { helpers, esc } from '../src/lib/view.js';
import { inPrice, prices } from '../src/lib/price.js';

execFileSync(process.execPath, ['scripts/build-data.mjs']);
const d = JSON.parse(fs.readFileSync('src/data/index.json', 'utf8'));
const info = JSON.parse(fs.readFileSync('src/data/info.json', 'utf8'));
const get = (n) => { const i = d.items.find((x) => norm(x.n) === norm(n)); assert.ok(i, `${n} is missing`); return i; };
const find = makeSearch(d);
const top = (q, n = 5) => find(q).items.slice(0, n).map((i) => i.n);

test('every item has a name, a category, a source we can name, and its own address', () => {
  assert.ok(d.items.length > 1900);
  assert.equal(new Set(d.items.map((i) => i.id)).size, d.items.length);
  const subs = new Set(d.groups.flatMap((g) => g.subs.map((s) => `${g.id}/${s.id}`)));
  for (const i of d.items) { assert.ok(i.n && i.src.length, i.id); for (const p of i.in) assert.ok(subs.has(p), p); for (const s of i.src) assert.ok(d.books[s.c], s.c); }
});
test('cross-links point at real items', () => {
  const ids = new Set(d.items.map((i) => i.id));
  for (const i of d.items) for (const x of [...(i.on ?? []), ...(i.mods ?? [])]) assert.ok(ids.has(x), x);
  assert.ok(get('Malorian Arms 3516').mods.includes(get('Fox-Fire Retrofit').id));
});
test('rulings match the server rules', () => {
  for (const [n, s] of [['Cyberbear™', 'banned'], ['Obsidian Ocelot™', 'banned'], ['Cyberwolf™', 'ok'], ['HI Drink Master 5000', 'ok'], ['Shining Finger', 'ok'], ['VIC Jammer', 'ok'],
    ['Hammered Ind Cyberliver', 'ok'], ['Rocklin MIRD113 Gun Hand', 'ok'], ['Animal Behavior Chip', 'ok'], ['Signal Jammer', 'ok'], ['Bad Touch', 'banned'], ['Neuroport', 'banned'], ['Morale Boost', 'banned'],
    ['Punknaught Core', 'banned'], ['HusTool', 'ok'], ['Dayton M405 AdZep', 'ok'], ['Slam Dance Ballistic Harpoon', 'ok'], ['Garage', 'ok'], ['Roller Derby Skates', 'unlisted'], ['Heavy Pistol', 'ok']])
    assert.equal(get(n).st, s, n);
  for (const i of d.items) if (i.src.some((s) => s.c.startsWith('RUSH:'))) assert.equal(i.st, 'ok', i.n);
});
test('long categories are split, and every item has a group', () => {
  const at = (n, c) => d.items.find((i) => i.n === n && i.in.includes(c)).k[c];
  for (const g of d.groups) for (const s of g.subs) if (s.kinds) for (const i of d.items) if (i.in.includes(`${g.id}/${s.id}`)) assert.ok(s.kinds.some((k) => k.id === i.k?.[`${g.id}/${s.id}`]), i.n);
  for (const [n, k] of [['Kevlar®', 'kevlar'], ['Snake Suit', 'light-armorjack'], ['Skid Row Trench', 'flak'], ['EOD Suit', 'flak'], ['The Hellknight Armor', 'heavy-armorjack'], ['Gibson Battlegear Badlands Ranger Jacket', 'metalgear']]) assert.equal(at(n, 'armor/armor'), k, n);
  for (const [n, k] of [['Helicopter', 'helicopters'], ['Bell AH-101 Gunship', 'helicopters'], ['SovOil Mi-60', 'av-4-aerodynes'], ['Dayton M405 AdZep', 'aerozeps'], ['Militech Wasp', 'gyrocopters']]) assert.equal(at(n, 'vehicles/air-vehicles'), k, n);
  assert.ok(!d.groups.some((g) => g.subs.some((s) => /vehicle-types/.test(s.id))));
});
test('ACPAs are banned for players only, and Metalgear armor with the same name is not', () => {
  for (const i of d.items) if (i.in.some((c) => c.startsWith('armor/acpa'))) { assert.equal(i.st, 'banned', i.n); assert.ok(i.players, i.n); assert.match(i.note, /GMs are free to use them/); }
  assert.equal(d.items.find((i) => i.n === 'Metalgear®' && i.in.includes('armor/armor')).st, 'ok');
});
test('the price filter finds an exact price or anything up to it', () => {
  const at = (n, exact) => d.items.filter((i) => inPrice(i, n, exact));
  for (const n of [100, 1000, 5000]) { assert.ok(at(n, true).length > 50); for (const i of at(n, true)) assert.ok(prices(i).includes(n), i.n); assert.ok(at(n, true).length < at(n, false).length); }
  assert.equal(at(0, true).length, d.items.length);
  assert.deepEqual([500, 50, 5000, 100].map((n) => inPrice({ eb: 50, cost: '50eb or 500eb' }, n, true)), [true, true, false, false]);
  assert.deepEqual([1000, 5000].map((n) => inPrice({ eb: 1000, cost: '1,000eb, then 5,000eb to upgrade' }, n, true)), [true, false]);
  assert.ok(!inPrice({ eb: null, cost: null }, 1000, true));
});
test('hiding banned items keeps the categories on the front page', () => {
  const v = helpers(d, '/'), all = v.home(), hidden = v.home(true);
  for (const g of d.groups) { assert.ok(hidden.includes(`data-cat="${g.id}"`), g.id); assert.ok(v.countIn(g.id, true) > 0 && v.countIn(g.id, true) <= v.countIn(g.id)); }
  assert.notEqual(all, hidden);
});
test('pets and drones are separate categories', () => {
  const n = (id) => d.items.filter((i) => i.in.some((p) => p.startsWith(`${id}/`))).length;
  assert.deepEqual([d.groups.find((g) => g.id === 'pets').label, d.groups.find((g) => g.id === 'drones').label], ['Pets', 'Drones']);
  assert.ok(n('pets') >= 18 && n('drones') >= 13);
  assert.ok(!d.items.some((i) => i.in.some((p) => p.startsWith('drones/')) && i.in.some((p) => p.startsWith('pets/'))));
});
test('designer and therapy pets are listed under services and pets', () => {
  for (const n of ['Biotechnica Designer Pets', 'OK-9 Therapy Pets']) assert.deepEqual(d.items.find((i) => i.n === n).in, ['services/entertainment-services', 'pets/other-pets']);
});
test('every category has a tile with an icon on the front page', () => {
  const home = helpers(d, '/').home();
  assert.equal(home.match(/<path d="[Mm][^"]+"/g).length, d.groups.length);
  assert.ok(!home.includes('undefined'));
});
test('rules text is marked so it shows in italics, and doc disclaimers stay out', () => {
  assert.ok(Object.values(info).filter((x) => x.h.includes('<p class="rule">')).length > 550);
  for (const [id, x] of Object.entries(info)) assert.ok(!x.h.includes('homebrew supplement for the'), id);
});
test('every homebrew page links straight to its entry in the doc', () => {
  const v = helpers(d, '/');
  for (const i of d.items) if (i.t) {
    const s = i.src.find((x) => x.c === info[i.id].c), doc = JSON.parse(fs.readFileSync(`data/homebrew/${s.c.slice(5)}.json`, 'utf8'));
    assert.ok(s.a && doc.some((x) => x.id === s.a), i.n);
    assert.ok(v.detail(i, info[i.id], {}).includes(`<a href="${d.books[s.c].u}#heading=${s.a}" target="_blank" rel="noopener">Open in ${esc(d.books[s.c].t)} <i`), i.n);
  }
  assert.ok(!v.detail(get('Kevlar'), undefined, {}).includes('>Open in '));
  assert.equal(get('Minelayer').src.find((s) => s.a).sec, 'All Vehicles');
});
test('homebrew entries the index forgot are still on the site', () => {
  for (const [n, cost] of [['Grapple Gun Underbarrel (Handguns)', '500eb'], ['Rocklin "Juggernaut" Momentum Transfer System', '1,000eb'], ['FocusGold™ Cigarettes', '60eb']]) { const i = get(n); assert.equal(i.cost, cost); assert.equal(i.st, 'ok'); assert.ok(info[i.id].h.length > 100); }
  assert.match(fs.readFileSync('src/data/report.txt', 'utf8'), /Homebrew entries missing from the index[^\n]*\(0\)/);
});
test('items from published adventures say what the server rules say', () => {
  assert.equal(get('Militech Growler').st, 'unlisted'); assert.match(get('Militech Growler').note, /published adventure/);
  assert.equal(get('Breacher').st, 'ok'); assert.match(get('Sawtooth').note, /don't mention this source/);
});
test('the Interface RED 5 street drugs have their own group', () => {
  const c = 'drugs/street-drugs', drugs = d.items.filter((i) => i.in.includes(c));
  assert.equal(drugs.filter((i) => i.k[c] === 'offensive-street-drugs').length, 8);
  for (const i of drugs) assert.equal(i.k[c] === 'offensive-street-drugs', i.src.some((s) => s.c === 'IR5'), i.n);
});
test('only items with a restriction show a status box', () => {
  const v = helpers(d, '/');
  for (const i of d.items) { const h = v.detail(i, info[i.id], {}); assert.equal(h.includes('class="ruling'), i.st !== 'ok', i.n); assert.ok(!/Allowed on RUSH/.test(h + v.summary(i)), i.n); }
});
test('HQ improvements use the server rules prices', () => {
  const cost = (n) => d.items.find((i) => i.n === n && i.in.includes('home/hq-home-improvements'));
  for (const [n, eb, c] of [['Garage', 5000, '5,000eb, then 1,000eb to upgrade'], ['Evidence Wall', 1000, '1,000eb, then 5,000eb to upgrade'], ['Training Area', 5000, '5,000eb, then 1,000eb to upgrade'], ['Workstation', 5000, '5,000eb, then 5,000eb to upgrade']]) { assert.equal(cost(n).eb, eb, n); assert.equal(cost(n).cost, c, n); }
  for (const i of d.items) if (i.in.includes('home/hq-home-improvements') && i.st !== 'banned') assert.ok(i.eb, i.n);
});
test('prices read correctly', () => {
  assert.deepEqual(parseCost('1,000eb (V Expensive)'), { min: 1000, unit: null, text: '1,000eb', tier: 'Very Expensive' });
  assert.equal(parseCost('20eb (Everyday) to 50eb (Costly)').text, '20eb or 50eb');
  assert.equal(parseCost('5,000eb / 5,000eb').text, '5,000eb, then 5,000eb to upgrade');
  assert.equal(parseCost('1,500eb per month').unit, 'per month');
  assert.equal(parseCost('Varies').min, null);
  assert.equal(parseCost('0eb (Free)').text, 'Free');
});
test('the homebrew doc sets the price', () => {
  const ix = parseCost('1,000eb (V Expensive)');
  assert.deepEqual(docCost('500eb (Expensive)', null, ix), { min: 500, unit: null, text: '500eb', tier: 'Expensive' });
  assert.equal(docCost('Varies', null, ix), ix);
  assert.equal(docCost('1,000eb (or 500eb materials with DV17 Medical Tech) and 1 week downtime', null, ix).text, '1,000eb');
  assert.equal(docCost('1,800 (Very Expensive)', null, ix).min, 1800);
  assert.equal(docCost('1,000eb (Very Expensive) per room', null, ix).unit, 'per room');
  assert.equal(get('Masetto HoloWare').eb, 500);
  assert.equal(get('Stun Bunny').eb, 1000);
  assert.equal(get('Backup Generator').cost, '1,000eb or 2,500eb');
});
test('items covered by another entry show its rules but not its price or stats', () => {
  const c = get('Neurochemical Memory Compound'), v = get('Advanced Bioware Vat');
  assert.equal(c.cost, '100eb or 250eb'); assert.equal(v.eb, 10000);
  assert.match(info[c.id].h, /grants the user a Skill Level of 4/); assert.match(info[v.id].h, /DV21 Surgery/);
  assert.ok(!info[c.id].f && !info[v.id].f);
});
test('price categories follow the amount, even where a doc has a typo', () => {
  for (const [n, t] of [['Chalk Rounds', 'Everyday'], ['Shredding Ax', 'Premium'], ['Optimized Popup', 'Very Expensive']]) assert.equal(get(n).tier, t, n);
});
test('items dropped from their doc are hidden, and similar names are not', () => {
  for (const n of ['Counterweight', 'Biotechnica Real Flavor Cigarettes', 'SeaTech Sea Serpent', 'SeaTech War Serpent']) assert.ok(!d.items.some((i) => norm(i.n) === norm(n)), n);
  assert.equal(get('Counterweight System').eb, 500);
  assert.match(info[get('Radline Blitzkrieg Bolt Upgrade').id].h, /Arc-Thrower/);
});
test('search finds what people type', () => {
  assert.equal(top('heavy pistol')[0], 'Heavy Pistol');
  assert.ok(top('perseus').some((n) => /Perseus/.test(n)));
  assert.ok(top('fuma kotaro', 3).every((n) => /Fūma/.test(n)));
  assert.ok(top('usu').some((n) => /Ụsụ/.test(n)));
  assert.ok(top('constitution arms unity').includes('Con Arms Unity'));
  assert.ok(top('vhp', 40).some((n) => /Very Heavy Pistol/i.test(n)));
  const typo = find('malorain'); assert.ok(typo.fuzzy && typo.items.some((i) => /Malorian/.test(i.n)));
  assert.equal(find('zzzzqqq').items.length, 0);
});

test('homebrew items carry their own text, and only safe HTML', () => {
  const hb = d.items.filter((i) => i.src.some((s) => s.c.startsWith('RUSH:')));
  assert.ok(Object.keys(info).length > hb.length * 0.95, `only ${Object.keys(info).length} of ${hb.length}`);
  const ok = /^<\/?(p|strong|em|br|ul|ol|li|a|h3|details|summary|div|table|tr|td|th)( (class|href|colspan|tabindex|role|aria-label)="[^"<>]*")*>$/;
  for (const [id, x] of Object.entries(info)) {
    const html = x.h + (x.f ?? []).map((f) => f[1]).join(''), open = [];
    for (const [tag, close, name] of html.matchAll(/<(\/?)(\w+)[^>]*>/g)) {
      assert.match(tag, ok, id); if (name === 'br') continue;
      if (close) assert.equal(open.pop(), name, id); else open.push(name);
    }
    assert.equal(open.length, 0, id);
    for (const [, u] of html.matchAll(/href="([^"]*)"/g)) assert.match(u, /^https:/, id);
  }
});
test('homebrew text belongs to the right item', () => {
  const fact = (n, k) => info[get(n).id].f.find(([x]) => x === k)?.[1];
  assert.equal(fact('Constitution Arms Jackal', 'Damage'), '3d6');
  assert.equal(fact('Bleedwhacker', 'Features'), 'Cleave, Loud, Reach, Revved');
  for (const [id, x] of Object.entries(info)) assert.equal(x.h.includes('<details'), !!x.f?.some(([k]) => k === 'Features'), id);
  assert.equal(fact('Manhack', 'HP'), '15');
  assert.equal(fact('Bloodhound', 'REZ'), '20');
  assert.match(info[get('Bleedwhacker').id].h, /class="rule">The Bleedwhacker is an Excellent Quality/);
  assert.match(info[get('Triton Marine Assault Craft, Mk IV').id].h, /Mk IV/);
});
const tags = JSON.parse(fs.readFileSync('src/data/tags.json', 'utf8'));
test('rule tags have text and reach the right items', () => {
  const defs = JSON.parse(fs.readFileSync('data/tags.json', 'utf8')).tags, has = (n, t) => (get(n).g ?? []).includes(t);
  for (const t of defs) {
    assert.ok(tags[t.id]?.h.length > 60, `${t.id} has no text`);
    assert.ok(d.items.some((i) => i.g?.includes(t.id)), `${t.id} is on no item`);
    assert.match(tags[t.id].u, /^https:\/\/docs\.google\.com\/document\/d\/[\w-]+\/edit#heading=h\.\w+$/, t.id);
    const open = []; for (const [, close, tag, void_] of tags[t.id].h.matchAll(/<(\/)?([a-z0-9]+)[^>]*?(\/)?>/g)) { assert.match(tag, /^(p|strong|em|br|ul|ol|li|a|h3|details|summary|div|table|tr|td|th)$/, t.id); if (tag === 'br' || void_) continue; if (close) assert.equal(open.pop(), tag, t.id); else open.push(tag); }
    assert.equal(open.length, 0, t.id);
  }
  // Neighbours in a list match: a tag covers its whole category unless the doc's rule is about homebrew or a phrase in the text.
  for (const t of defs) if (t.in && !t.text && !t.homebrewOnly) for (const i of d.items) if (i.st !== 'banned' && i.in.some((c) => t.in.some((x) => c === x || c.startsWith(`${x}/`)) && !t.not?.includes(c)) && !i.in.some((c) => t.not?.includes(c))) assert.ok(i.g?.includes(t.id), `${i.n} is missing ${t.id}`);
  for (const n of ['Brainwasher', 'HusTool', 'Dayton M405 AdZep', 'Slam Dance Ballistic Harpoon', 'Garage', 'Lounge']) assert.ok(get(n).g?.some((g) => tags[g].k), `${n} has no server rule to open`);
  assert.ok(has('Healing Factor', 'advanced-bioware') && !has('Healing Factor', 'bioware'));
  assert.ok(has('Mood Skin', 'bioware') && !has('Mood Skin', 'advanced-bioware'));
  assert.ok(has('Cyberwolf™', 'cyberpets') && has('Brainwasher', 'no-effect'));
  assert.ok(!get('Cyberbear™').g, 'banned items need no rules');
});
test('official items never carry book text', () => {
  for (const i of d.items) if (!i.src.some((s) => s.c.startsWith('RUSH:'))) assert.ok(!info[i.id] && !i.t, i.n);
});
test('My list adds up, and keeps edited prices', () => {
  const byId = new Map(d.items.map((i) => [i.id, i])), id = (n) => get(n).id;
  const lines = [{ id: id('Heavy Pistol'), q: 2 }, { id: id('Masetto HoloWare'), q: 1, p: 400 }];
  assert.deepEqual(totals(lines, byId, 1000), { total: 600, unpriced: 0, left: 400 });
  assert.equal(totals(lines, byId, 500).left, -100);
  assert.equal(totals(lines, byId, 0).left, null);
  assert.equal(totals([{ id: d.items.find((i) => i.eb === null).id, q: 1 }], byId, 0).unpriced, 1);
  assert.equal(num('1,500eb'), 1500); assert.equal(num(''), null);
});
test('every item link has a Discord preview that Discord will accept, with the rules in italics', () => {
  const v = helpers(d, '/'), tags = JSON.parse(fs.readFileSync('src/data/tags.json', 'utf8'));
  const card = (item) => discordCard({ item, info: info[item.id], tags, d, v, color: '#2b1dff', url: `https://rush-index.github.io/item/${item.id}/` });
  let cut = 0;
  for (const i of d.items) {
    const c = card(i), json = toJson(c.card), { type, components: all } = c.card.component;
    assert.ok(Buffer.byteLength(json) <= MAX_BYTES, `${i.n} is too long`); assert.ok(!json.includes('</'), i.n);
    assert.equal(type, 17); cut += c.cut;
    for (const x of all) if (x.type === 10) assert.ok(x.content.trim(), i.n); else if (x.type === 1) for (const b of x.components) assert.ok(b.label.length <= 80 && /^https:/.test(b.url) && b.url.length <= 2048, i.n);
  }
  assert.ok(cut < 30, `${cut} previews are cut short`);
  const cloth = toJson(card(d.items.find((i) => i.id === 'equilibrium-cloth')).card);
  assert.ok(cloth.includes('*A top and pants of Kevlar') && cloth.includes('worn at a time.*') && cloth.includes('**SP:** 7'));
  assert.equal(toBlocks('<p class="rule">Roll <strong>1d6*</strong>.</p><ol><li>One</li><li>Two</li></ol>').map((b) => (b.it ? `*${b.s}*` : b.s)).join('|'), '*Roll **1d6\\***.*|1. One|2. Two');
});
