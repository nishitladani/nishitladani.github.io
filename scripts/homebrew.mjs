// Finds each homebrew item's own text inside its doc.
import { norm } from './parse-index.mjs';
import { text } from './doc-html.mjs';

const lev = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; } return p[b.length]; };
const words = (s) => norm(s).split(' ').filter((w) => w !== 'and').map((w) => w.replace(/s$/, '')).sort().join(' ');
export const COST = /^(material )?(cost|price)$/i;
const bare = (h) => h.replace(/^<p>([\s\S]*)<\/p>$/, '$1');

export function makeHomebrew(docs, { headings: renamed = {}, sections: named = {} }) {
  const heads = Object.fromEntries(Object.entries(docs).map(([c, ss]) => [c, ss.map((s, i) => ({ t: norm(s.title), i, s })).filter((x) => x.t)]));

  function find(code, name) {
    const hs = heads[code] ?? [], n = norm(renamed[name] ?? name);
    const full = (x) => x.s.blocks.length > 0;
    const exact = hs.filter((x) => x.t === n); if (exact.length) return exact.find(full) ?? exact[0];
    const near = hs.filter(({ t }) => Math.min(t.length, n.length) >= 7 && (` ${t} `.includes(` ${n} `) || ` ${n} `.includes(` ${t} `)));
    if (near.length === 1) return near[0];
    const typo = hs.map((x) => [lev(x.t, n), x]).sort((a, b) => a[0] - b[0])[0];
    return n.length >= 8 && typo && typo[0] <= 2 ? typo[1] : null;
  }
  // Some items only exist as a row in a table: programs, vehicle upgrades.
  function findRow(code, name) {
    const n = norm(renamed[name] ?? name), title = find(code, name)?.t;
    for (const s of docs[code] ?? []) for (const { table } of s.blocks) {
      if (!table) continue;
      const cols = table[0].map((c) => text(c.h));
      if (cols.length < 3) continue;
      for (let r = 1; r < table.length; r++) {
        const row = table[r]; if (row.length !== cols.length || ![n, title].includes(norm(text(row[0].h)))) continue;
        const after = table[r + 1]?.length === 1 ? table[r + 1][0].h.replace(/⮡\s*/, '') : null;
        return { s, cols, row, after };
      }
    }
    return null;
  }
  const sectionFor = (code, it) => {
    for (const f of it.fits) { const h = heads[code]?.find((x) => words(x.s.title) === words(f)); if (h) return h.s; }
    const s = named[code]?.[it.sub]; return s ? docs[code]?.find((x) => x.title === s) ?? null : null;
  };

  const tableHtml = (t) => `<div class="scroll" tabindex="0" role="region" aria-label="Table"><table>${t.map((r, i) => `<tr>${r.map((c) => { const g = i === 0 ? 'th' : 'td'; return `<${g}${c.span > 1 ? ` colspan="${c.span}"` : ''}>${c.h}</${g}>`; }).join('')}</tr>`).join('')}</table></div>`;
  // The docs write rules in italics and flavour in plain text. Mark the rules so the site can bring them forward.
  const LABEL = /^<strong>([^<]{2,40}?)\s*:?\s*<\/strong>\s*:?\s*(.*)$/s;
  function shape(blocks) {
    const facts = [], out = []; let intro = true;
    for (const b of blocks) {
      if (b.table) { intro = false; out.push(tableHtml(b.table)); continue; }
      if (intro && b.startsWith('<p>')) {
        // "Cost: 100eb Ammo Types Available: Bolas" is two facts on one line.
        const src = LABEL.test(bare(b)) ? bare(b).replace(/([^>\s])\s*<strong>([A-Z][^<]{2,38}:\s*)<\/strong>/g, '$1<br><strong>$2</strong>') : bare(b);
        const lines = src.split('<br>'); let k = 0;
        for (; k < lines.length; k++) { const l = lines[k].trim(), m = l.match(LABEL); if (!l) continue; if (!m || !/:/.test(l.slice(0, m[1].length + 22)) || text(m[2]).length > 90) break; const [label, ...more] = text(m[1]).replace(/:$/, '').split(/:\s+/); facts.push([label, [...more, m[2].trim()].filter(Boolean).join(' ')]); }
        if (k >= lines.length) continue;
        intro = false; const rest = lines.slice(k).join('<br>').trim(); if (rest) out.push(...paras(rest)); continue;
      }
      out.push(...(b.startsWith('<p>') ? paras(bare(b)) : [b]));
    }
    return { facts, html: out.join('') };
  }
  const paras = (h) => h.replace(/<em>((?:(?!<\/em>)[\s\S])*?<br>\s*<br>[\s\S]*?)<\/em>/g, (_, x) => x.split(/<br>\s*<br>/).map((y) => `<em>${y}</em>`).join('<br><br>'))
    .split(/<br>\s*<br>/).map((x) => x.replace(/^(\s*<br>)+|(<br>\s*)+$/g, '').trim()).filter((x) => text(x) && !/^This document is a Cyberpunk RED homebrew supplement/.test(text(x))).map((x) => {
      const plain = text(x.replace(/<em>[\s\S]*?<\/em>/g, ''));
      return plain.length <= text(x).length * 0.1 ? `<p class="rule">${x.replace(/<\/?em>/g, '')}</p>` : `<p>${x}</p>`;
    });

  function info(code, hit, isOther) {
    if (hit.row) {
      const facts = [], html = [];
      hit.cols.forEach((c, k) => { const h = hit.row[k].h; if (!k || !text(h)) return; if (text(h).length > 60 || /^(effect|description)$/i.test(c)) html.push(`<p class="rule">${h.replace(/<\/?em>/g, '')}</p>`); else facts.push([c, h]); });
      if (hit.after) html.push(`<p>${hit.after.replace(/<\/?em>/g, '')}</p>`);
      return { facts, html: html.join('') };
    }
    const ss = docs[code], { i, s } = hit, first = shape(s.blocks); let html = first.html;
    for (let k = i + 1; k < ss.length && ss[k].level > s.level && !isOther(code, k); k++) {
      const sub = shape(ss[k].blocks);
      html += `<h3>${ss[k].title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</h3>${sub.facts.length ? `<p>${sub.facts.map(([a, b]) => `<strong>${a}:</strong> ${b}`).join('<br>')}</p>` : ''}${sub.html}`;
    }
    return { facts: first.facts, html };
  }
  // An item's own entry, plus any stats its doc only gives in a summary table (damage, magazine, rate of fire).
  const same = (k) => ({ hl: 'humanity loss', 'weapon type': 'type' })[norm(k)] ?? norm(k);
  function full(code, head, row, isOther) {
    const a = head && info(code, head, isOther), b = row && info(code, row, isOther), usable = (x) => x && (x.html || x.facts.length);
    const out = usable(a) ? { facts: [...a.facts], html: a.html } : usable(b) ? b : null;
    if (!out) return null;
    if (out !== b && b) for (const [k, v] of b.facts) if (!out.facts.some(([x]) => same(x) === same(k)) && !(COST.test(k) && out.facts.some(([x]) => COST.test(x))) && text(v).length <= 40) out.facts.push([k, v]);
    const SHORT = { 'Single Shot Damage': 'Damage', 'Standard Magazine': 'Magazine', 'Hands Required': 'Hands', 'Can Be Concealed?': 'Concealable', HL: 'Humanity Loss', Installation: 'Install' };
    // "Bleedwhacker (Cleave, Loud, Reach, Revved)": name the features and explain the ones this doc defines.
    const names = (head?.s.title.match(/\(([^)]+)\)\s*$/)?.[1] ?? '').split(/,\s*/).filter(Boolean).map((x) => [x, docs[code].find((s) => s.title === x)]);
    if (names.some(([, s]) => s)) {
      out.facts = [...out.facts, ['Features', names.map(([x]) => x).join(', ')]];
      out.html += `<details><summary>What these features do</summary>${names.filter(([, s]) => s).map(([x, s]) => `<h3>${x}</h3>${shape(s.blocks).html}`).join('')}</details>`;
    }
    out.facts = out.facts.map(([k, v]) => [SHORT[k] ?? k.replace(/\s*\(ROF\)/, ''), v.replace(/<\/?(strong|em)>/g, '').replace(/<br>/g, ' ')]).filter(([, v]) => text(v) && text(v) !== '?');
    // When an entry separates rules from flavour, mark the flavour so it can sit back.
    if (out.html.includes('class="rule"')) out.html = out.html.replace(/<p>((?:(?!<\/p>)[\s\S])*)<\/p>/g, (m, x) => (x.includes('<strong>') ? m : `<p class="flavor">${x}</p>`));
    return out;
  }
  const credits = (code) => { const s = docs[code]?.find((x) => /^contributors$/i.test(x.title)); return s ? text(s.blocks.filter((b) => !b.table).join(' ')).replace(/\.$/, '') : ''; };
  // Only the text: the stats and price at the top of that entry belong to the other item.
  const covered = (code, title) => { const s = docs[code]?.find((x) => x.title === title); return s ? { s, html: `<p>From the “${title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}” entry:</p>${shape(s.blocks).html}` } : null; };
  // The text behind a tag in data/tags.json. Throws when the doc no longer has it.
  function ruleText(tag) {
    const ss = docs[tag.doc], esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;'), parts = []; let first = null;
    // A short line on its own, in italics, is a heading typed into the text.
    const own = (blocks) => (tag.doc === 'rules' ? blocks : blocks.filter((b) => !b.table)).map((b) => (b.table ? b : b.replace(/<br>\s*(<(?:em|strong)>[^<.]{3,48}<\/(?:em|strong)>)\s*(?=<br>|<\/p>)/g, '<br><br>$1<br><br>')));
    const body = (blocks) => { const x = shape(own(blocks)); return (x.facts.length ? `<p>${x.facts.map(([a, b]) => `<strong>${a}:</strong> ${b}`).join('<br>')}</p>` : '') + x.html.replace(/<p(?: class="rule")?>(?:<strong>)?([^<.:]{3,48})(?:<\/strong>)?<\/p>/g, '<h3>$1</h3>').replace(/ class="rule"/g, ''); };
    for (const title of tag.sections) {
      const i = ss?.findIndex((s) => s.title === title && (s.blocks.length || tag.deep)) ?? -1;
      if (i < 0) throw new Error(`no “${title}” in ${tag.doc}`);
      first ??= ss[i];
      if (tag.pick) {
        const bs = ss[i].blocks;
        for (let b = 0; b < bs.length; b++) {
          const lis = typeof bs[b] === 'string' ? [...bs[b].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1]) : [], k = lis.findIndex((l) => text(l).startsWith(tag.pick));
          if (k < 0) continue;
          let html = `<p>${lis[k]}</p>`;
          if (k === lis.length - 1) for (let n = b + 1; /^<ul class="in"/.test(bs[n]); n++) html += /^<ul class="in"><li>[^<]{3,40}<\/li><\/ul>$/.test(bs[n]) ? `<h3>${bs[n].replace(/<[^>]+>/g, '')}</h3>` : bs[n].replace(' class="in"', '');
          parts.push(html); break;
        }
        if (!parts.length) throw new Error(`no bullet “${tag.pick}” in ${title}`);
        continue;
      }
      let html = body(ss[i].blocks);
      if (tag.part) {
        const [from, to] = tag.part.map((x) => x && `<h3>${esc(x)}</h3>`), a = html.indexOf(from), z = to ? html.indexOf(to, a) : html.length;
        if (a < 0 || z < 0) throw new Error(`no “${tag.part.join('” to “')}” in ${title}`);
        html = html.slice(a + (tag.part[0] === 'Driving and Watercraft Licenses' ? 0 : from.length), z);
      }
      if (tag.deep) for (let k = i + 1; k < ss.length && ss[k].level > ss[i].level && ss[k].title !== tag.until; k++) { const b = body(ss[k].blocks); html += b ? `<details><summary>${esc(ss[k].title)}</summary>${b}</details>` : `<h3>${esc(ss[k].title)}</h3>`; }
      parts.push((tag.sections.length > 1 && parts.length ? `<h3>${esc(title)}</h3>` : '') + html);
    }
    return { html: parts.join(''), anchor: first.id };
  }
  const has = (code, name) => !!(find(code, name) ?? findRow(code, name));
  return { has, ruleText, covered, find, findRow, sectionFor, full, credits };
}
