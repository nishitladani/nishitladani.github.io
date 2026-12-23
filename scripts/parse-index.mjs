// Turns the Google Doc export (data/INDEX.md) into clean item records.
export const norm = (s) => s.replace(/[®™©]/g, '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/['’‘`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const slugify = (s) => norm(s).replace(/σ/g, 'sigma').replace(/β/g, 'beta').replace(/ω/g, 'omega').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const plain = (s) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*+/g, '').replace(/\\(.)/g, '$1').replace(/\s+/g, ' ').trim();
const cells = (l) => l.trim().split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
const isRule = (l) => /^\|\s*:?-+/.test(l ?? '');

const KEEP = new Set(['SMG', 'MEC', 'ACPA', 'FBC', 'NET', 'ICE', 'DV', 'DVS']);
export const sentence = (s) => {
  const out = s.toLowerCase().replace(/[a-z®]+/g, (w) => (KEEP.has(w.toUpperCase()) ? w.toUpperCase() : w));
  return out.charAt(0).toUpperCase() + out.slice(1);
};

// Where each part of the doc lives on the site. Players look for "drones", not "GEAR > PERSONAL DRONES".
export const GROUPS = [
  ['weapons', 'Weapons'], ['ammo', 'Ammo & attachments'], ['armor', 'Armor'], ['cyberware', 'Cyberware'],
  ['bioware', 'Bioware'], ['gear', 'Gear'], ['drugs', 'Drugs & Pharma'], ['drones', 'Drones'], ['pets', 'Pets'],
  ['fashion', 'Fashion'], ['vehicles', 'Vehicles'], ['netrunning', 'Netrunning'], ['upgrades', 'Tech upgrades'],
  ['home', 'Home & lifestyle'], ['services', 'Nightlife & services'],
];
const H2 = {
  'WEAPONS, AMMUNITION, AND ATTACHMENTS': 'weapons', ARMOR: 'armor', FASHION: 'fashion', GEAR: 'gear', CYBERWARE: 'cyberware',
  BIOWARE: 'bioware', VEHICLES: 'vehicles', 'NET STUFF': 'netrunning', 'INVENTED UPGRADES': 'upgrades', RETROFITS: 'upgrades',
  'LIFESTYLE AND HOUSING': 'home', 'ENTERTAINMENT AND SERVICES': 'services',
};
const H3_GROUP = {
  AMMUNITION: 'ammo', 'WEAPON ATTACHMENTS': 'ammo', 'PERSONAL DRONES': 'drones', CYBERPETS: 'pets',
  'DRUGS, POISONS, & PHARMACEUTICALS': 'drugs',
};
const LABEL = {
  'POWERED ARMOR (MEC)': 'Powered armor (MEC)', 'POWERED ARMOR (ACPA)': 'Powered armor (ACPA)', CYBERPETS: 'Cyberpets',
  'SPECIFIC FASHIONS & ACCESSORIES': 'Clothing & accessories', 'APPS & SOFTWARE': 'Apps & software',
  'ACTIVE DEFENSES (COSTS CAN CHANGE IF DVS CHANGE)': 'Active defenses', 'BLACK ICE': 'Black ICE', DEMONS: 'Demons',
  'DRINKS (AND SIMILAR SUBSTANCES SERVED IN BARS AND PUBS)': 'Drinks', 'GENERAL/services': 'Entertainment & services',
  'PUNKNAUGHT PARTS': 'Punknaught parts', 'HEADQUARTERS IMPROVEMENTS': 'HQ & home improvements',
};
const label = (h, g) => LABEL[`${h}/${g}`] ?? LABEL[h] ?? sentence(h);

function place(h2, h3, h4) {
  if (!H2[h2]) throw new Error(`New top-level section "${h2}" in INDEX.md. Add it to H2 in scripts/parse-index.mjs.`);
  const group = H3_GROUP[h3] ?? H2[h2];
  if (h2 === 'RETROFITS') return { group, sub: 'Retrofits' };
  if (h3 === 'VEHICLE UPGRADES' && group === 'vehicles')
    return { group, sub: 'Vehicle upgrades', fits: !h4 || /UNCATEGORI/.test(h4) ? null : sentence(h4) };
  const types = h3.match(/^(AIR|GROUND|SEA) VEHICLE TYPES$/); // The base models sit with the vehicles built on them.
  if (types) return { group, sub: label(`${types[1]} VEHICLES`, group) };
  if (h3 === 'CYBERLIMBS') return { group, sub: h4.toLowerCase() === 'foundational' ? 'Cyberlimbs' : 'Cyberlimb options' };
  if (h3 === 'BRAND-NAME PACKAGES') return { group, sub: 'Brand-name packages' };
  if (h3.startsWith('POWERED ARMOR (ACPA)') && h4) return { group, sub: sentence(h4) };
  if (group === 'drugs' && h4) return { group, sub: label(h4, group) };
  return { group, sub: label(h3, group) };
}

const TIERS = [[/^dirt cheap$/i, 'Dirt Cheap'], [/^free$/i, 'Free'], [/^cheap$/i, 'Cheap'], [/^ever[ey]+day$/i, 'Everyday'], [/^costly$/i, 'Costly'],
  [/^premium$/i, 'Premium'], [/^(expensive|exp)$/i, 'Expensive'], [/^(v|very) (expensive|exp)$/i, 'Very Expensive'], [/^luxury$/i, 'Luxury'], [/^(s|super) luxury$/i, 'Super Luxury']];
const tier = (t) => TIERS.find(([re]) => re.test(t.trim()))?.[1];

export function parseCost(raw) {
  const amounts = [...raw.matchAll(/\d[\d,]*/g)].map((m) => +m[0].replace(/,/g, ''));
  const tiers = [...raw.matchAll(/\(([^)]*)\)/g)].map((m) => tier(m[1]) ?? m[1]);
  if (!amounts.length) return { min: null, text: raw || null, tier: null };
  const unit = raw.match(/\bper [\w ]+$/)?.[0] ?? null;
  const eb = (n) => (n === 0 ? 'Free' : `${n.toLocaleString('en-US')}eb`);
  const two = amounts.length > 1;
  const slash = two && !tiers.length; // HQ improvements: "base / upgraded"
  return {
    min: slash ? amounts[0] : Math.min(...amounts), unit, // An upgrade comes after the base, even when it costs less.
    text: slash ? `${eb(amounts[0])}, then ${eb(amounts[1])} to upgrade` : two ? `${eb(amounts[0])} or ${eb(amounts[1])}` : eb(amounts[0]),
    tier: two || tiers[0] === 'Free' ? null : tiers[0] ?? null,
  };
}

// A homebrew doc's price beats the index's. Returns the index's own cost when the doc agrees or gives no number.
export function docCost(raw, upgradeRaw, index) {
  const amounts = (s) => { const t = s.replace(/\([^)]*\)/g, ' '), eb = [...t.matchAll(/(\d[\d,]*)\s*eb/g)].map((m) => m[1]); return eb.length ? eb : t.match(/^\s*\d[\d,]*/)?.map((x) => x.trim()) ?? []; };
  const main = amounts(raw), up = upgradeRaw ? amounts(upgradeRaw) : [];
  if (!main.length) return index;
  const unit = raw.replace(/\([^)]*\)/g, ' ').match(/\bper (?!single\b)\w+/)?.[0] ?? null;
  const tiers = [...raw.matchAll(/\(([^)]*)\)/g)].map((m) => tier(m[1])).filter(Boolean);
  const doc = parseCost(up.length ? `${main[0]}eb / ${up[0]}eb` : main.map((n, i) => `${n}eb (${tiers[i] ?? ''})`).join(' or '));
  doc.tier ||= null;
  return doc.text === index.text ? { ...index, unit: index.unit ?? unit } : { ...doc, unit };
}

export function parseSources(raw, known, fixes) {
  const codes = [...Object.keys(fixes), ...known].sort((a, b) => b.length - a.length);
  const out = [], unknown = [];
  for (const part of plain(raw).split(',').map((s) => s.trim()).filter(Boolean)) {
    const hit = codes.find((c) => part.startsWith(c));
    if (!hit) {
      if (/^[\d\s&-]+$/.test(part) && out.length) out.at(-1).pages.push(...(part.match(/\d+/g) ?? []).map(Number)); else unknown.push(part);
      continue;
    }
    out.push({ code: fixes[hit] ?? hit, pages: (part.slice(hit.length).match(/\d+/g) ?? []).map(Number) });
  }
  return { sources: out, unknown };
}

export function parseIndex(md, fixes = {}) {
  const lines = md.split(/\r?\n/);
  const books = {}, rows = [], problems = [];
  let h2 = '', h3 = '', h4 = '', cols = null;
  lines.forEach((l, i) => {
    const h = l.match(/^(#{1,4})\s*(.*)$/);
    if (h) {
      const t = plain(h[2]).replace(/[®™]/g, '').trim(), up = t.toUpperCase();
      cols = null;
      if (h[1].length === 2 && t) [h2, h3, h4] = [up, '', '']; else if (h[1].length === 3) [h3, h4] = [up, '']; else if (h[1].length === 4) h4 = up;
      return;
    }
    if (!l.startsWith('|') || isRule(l)) return;
    if (isRule(lines[i + 1])) { cols = cells(l).map(plain); return; }
    const c = cells(l);
    if (cols?.[0] === 'Code') {
      const code = plain(c[0]);
      books[code] = { title: plain(c[1]), url: c[0].match(/\((https?:[^)\s]+)\)/)?.[1] ?? null };
      return;
    }
    if (!cols || c.length !== cols.length) { problems.push(`line ${i + 1}: expected ${cols?.length} columns, found ${c.length}`); return; }
    const get = (re) => c[cols.findIndex((x) => re.test(x))] ?? '';
    const name = plain(c[0]);
    if (!name) { problems.push(`line ${i + 1}: item has no name`); return; }
    const { sources, unknown } = parseSources(get(/source/i), Object.keys(books), fixes);
    if (unknown.length) problems.push(`line ${i + 1}: ${name}: unknown source "${unknown.join(', ')}"`);
    if (!sources.length) problems.push(`line ${i + 1}: ${name}: no usable source`);
    const where = place(h2, h3, h4);
    rows.push({ line: i + 1, name, foundational: where.group === 'cyberware' && /^\*[^*]/.test(c[0]), ...where,
      eligible: plain(get(/eligible/i)) || null, cost: parseCost(plain(get(/cost/i))), sources });
  });
  return { books, rows, problems };
}
