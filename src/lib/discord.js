// The preview Discord draws when someone posts an item's link: the whole entry, rules in italics, as on the site.
// Format: https://docs.discord.com/developers/link-previews/component-embeds. Discord ignores anything over 3,000 bytes.
import { isHomebrew, status } from './view.js';

export const MAX_BYTES = 3000;
const bytes = (s) => new TextEncoder().encode(s).length;
export const toJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, e) => ENT[e]);
// Characters Discord would read as formatting.
const literal = (s) => decode(s).replace(/\s+/g, ' ').replace(/[\\*_~`|]/g, '\\$&').replace(/\](?=\()/g, '\\]');
const lineStart = (s) => s.replace(/^(\s*)([#>-]|\d+(?=[.)]))/, (_, sp, c) => (/\d/.test(c) ? `${sp}${c}\\` : `${sp}\\${c}`));

// Bold, italics and links inside one paragraph. `whole` means the paragraph gets its italics from the outside.
function inline(html, whole) {
  let out = '', bold = false, em = false, href = null;
  for (const [, tag, text] of html.matchAll(/(<[^>]+>)|([^<]+)/g)) {
    if (text) {
      const [, a, mid, z] = literal(text).match(/^(\s*)([\s\S]*?)(\s*)$/);
      if (!mid) { out += a; continue; }
      const m = `${bold ? '**' : ''}${em && !whole ? '*' : ''}`;
      const t = `${m}${mid}${[...m].reverse().join('')}`;
      out += a + (href ? `[${t}](${href})` : t) + z;
    } else if (/^<\/?(strong|b)\b/.test(tag)) bold = tag[1] !== '/';
    else if (/^<\/?(em|i)\b/.test(tag)) em = tag[1] !== '/';
    else if (tag.startsWith('<a ')) href = decode(tag.match(/href="([^"]+)"/)?.[1] ?? '') || null;
    else if (tag === '</a>') href = null;
    else if (/^<br/.test(tag)) out += '\n';
  }
  return out.replace(/\*\*(\s*)\*\*/g, '$1').replace(/ *\n */g, '\n').replace(/ {2,}/g, ' ').trim();
}

// An entry's HTML as blocks of Discord text. A block that `it` marks is in italics.
export function toBlocks(html) {
  const out = [], lists = []; // open lists: the next number, or 0 for bullets
  for (const m of html.matchAll(/<(p|h3|summary|li|tr)\b([^>]*)>([\s\S]*?)(?=<\/\1>|<ul|<ol|<li|<\/li>)|<(\/?)([uo])l\b[^>]*>/g)) {
    const [, tag, attrs, body, close, kind] = m;
    if (!tag) { if (close) lists.pop(); else lists.push(kind === 'o' ? 1 : 0); continue; }
    if (tag === 'tr') {
      const cells = [...body.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => inline(c[1]).replace(/\n/g, ' ')).filter(Boolean);
      if (cells.length) out.push({ s: lineStart(cells.join(' · ').replace(/:(\**) · /g, ':$1 ')), tight: true, row: true });
      continue;
    }
    const it = /class="rule"/.test(attrs), s = inline(body, it);
    if (!s) continue;
    if (tag === 'li') out.push({ s: `${'  '.repeat(Math.max(0, lists.length - 1))}${lists.at(-1) ? `${lists[lists.length - 1]++}.` : '-'} ${s}`, tight: true });
    else if (tag === 'h3' || tag === 'summary') out.push({ s: `**${s.replace(/\*\*/g, '')}**`, head: true });
    else out.push({ s: it ? s : s.split('\n').map(lineStart).join('\n'), it });
  }
  return out;
}
const show = (b) => (b.it ? `*${b.s}*` : b.s);
const join = (blocks) => blocks.map((b, n) => (n ? (blocks[n - 1].head || (b.tight && blocks[n - 1].tight) ? '\n' : '\n\n') : '') + show(b)).join('');
// The longest run of whole sentences that fits, without splitting bold text.
function trim(b, room) {
  if (b.head || b.row) return null;
  let best = 0, end = '';
  for (const m of b.s.matchAll(/[.!?][”"’)]*(?=\s)/g)) {
    const at = m.index + m[0].length, part = b.s.slice(0, at);
    if (bytes(JSON.stringify(part)) > room) break;
    const marks = part.replace(/\\./g, '');
    if ((marks.match(/\*\*/g) ?? []).length % 2 === 0 && !/\[[^\]]*$|\]\([^)]*$/.test(marks)) { best = at; end = marks.split('*').length % 2 ? '' : '*'; } // close italics left open
  }
  return best ? { ...b, s: b.s.slice(0, best) + end } : null;
}

export function discordCard({ item: i, info, tags, d, v, url, color }) {
  const upgrade = i.in[0].startsWith('upgrades/'), book = (s) => d.books[s.c];
  const hb = i.t && info && (i.src.find((s) => s.c === info.c) ?? i.src.find((s) => isHomebrew(s.c)));
  const price = i.cost ? `**${literal(i.cost)}**${i.per ? ` ${literal(i.per)}` : ''}${i.tier ? ` (${i.tier})` : ''}${upgrade ? ' in materials' : ''}` : 'No price listed';
  const top = [`## [${literal(i.n).replace(/[[\]]/g, '\\$&')}](${url})`, `${price} · ${literal(v.place.get(i.in[0]).s.label)}`];
  if (i.st !== 'ok') top.push(`**${status(i)[0]}**${i.note ? `: ${literal(i.note)}` : ''}`);

  const facts = (info?.f ?? []).map(([k, x]) => `**${literal(k)}:** ${inline(x).replace(/\n/g, ', ')}`);
  if (i.fits && !info?.f?.some(([k]) => /^eligib/i.test(k))) facts.push(`**Fits:** ${literal(i.fits)}`);
  const server = (i.g ?? []).map((g) => tags[g]).filter((t) => t?.k).map((t) => t.l);
  const from = i.src.map((s) => `${literal(book(s).t)}${s.p ? ` p. ${s.p.join(', ')}` : ''}`).join(', ');
  const small = [...(server.length ? [`-# Server rules: ${literal(server.join(', '))}`] : []), `-# ${from}`];

  const link = hb ?? i.src.find((s) => book(s).u), to = link && v.sourceUrl(link);
  const buttons = [{ type: 2, style: 5, label: 'Open in RUSH Index', url }, ...(to ? [{ type: 2, style: 5, label: `Open in ${book(link).t}`.slice(0, 80), url: to }] : [])];
  const build = (body, cut) => ({ component: { type: 17, accent_color: parseInt(color.slice(1), 16), components: [
    { type: 10, content: top.join('\n') },
    ...(facts.length || body ? [{ type: 14 }] : []),
    ...(facts.length ? [{ type: 10, content: facts.join('\n') }] : []),
    ...(body ? [{ type: 10, content: body }] : []),
    { type: 14 },
    { type: 10, content: [...(cut ? ['-# This entry is too long for Discord. The rest is on the site.'] : []), ...small].join('\n') },
    { type: 1, components: buttons },
  ] } });

  const all = info ? toBlocks(info.h) : [], size = (blocks, cut) => bytes(toJson(build(join(blocks), cut)));
  if (size(all, false) <= MAX_BYTES) return { card: build(join(all), false), cut: false };
  const kept = [];
  for (const b of all) {
    if (size([...kept, b], true) <= MAX_BYTES) { kept.push(b); continue; }
    const part = trim(b, MAX_BYTES - size(kept, true) - 8);
    if (part && size([...kept, part], true) <= MAX_BYTES) kept.push(part);
    break;
  }
  while (kept.at(-1)?.head || (kept.at(-1)?.row && !/\d|: /.test(kept.at(-1).s) && kept.at(-1).s.split(' · ').every((c) => /^\*\*.*\*\*$/.test(c)))) kept.pop(); // no heading left without its text
  return { card: build(join(kept), true), cut: true };
}
