import './item.js';
import dataUrl from '../data/index.json?url';
import infoUrl from '../data/info.json?url';
import { helpers, esc, status } from '../lib/view.js';
import { getCompare, setCompare } from './saved.js';

const $ = (id) => document.getElementById(id), base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const [d, info] = await Promise.all([dataUrl, infoUrl].map((u) => fetch(u).then((r) => r.json()))).catch(() => []);
if (!d) { $('lead').textContent = "The index didn't load. Check your connection and reload the page."; throw new Error('index data failed to load'); }
const v = helpers(d, base), NONE = '<span class="none">–</span>';
// Only the rules, without flavour text, when a doc separates them.
const rules = (x) => { const p = x.h.match(/<p class="rule">[\s\S]*?<\/p>/g); return p ? p.join('') : x.h.replace(/<details[\s\S]*<\/details>/, ''); };

function render() {
  const its = getCompare().map((id) => v.byId.get(id)).filter(Boolean);
  $('none').hidden = its.length > 1; $('table').hidden = !its.length;
  $('none').firstElementChild.textContent = its.length ? 'Add at least one more item to compare.' : 'Nothing to compare yet.';
  const facts = its.map((i) => new Map(info[i.id]?.f ?? [])), keys = [...new Set(facts.flatMap((f) => [...f.keys()]))].filter((k) => !/^cost$/i.test(k));
  const row = (label, cell, cls = () => '') => `<tr><th scope="row">${esc(label)}</th>${its.map((i, n) => `<td class="${cls(i)}">${cell(i, n) || NONE}</td>`).join('')}</tr>`;
  const official = its.filter((i) => !info[i.id]);
  $('table').innerHTML = `<table class="compare"><thead><tr><th><span class="vh">Detail</span></th>${its.map((i) => `<th scope="col"><a href="${v.itemUrl(i.id)}">${esc(i.n)}</a><button type="button" data-drop="${i.id}" aria-label="Remove ${esc(i.n)}">Remove</button></th>`).join('')}</tr></thead><tbody>
${row('Price', (i) => esc([i.cost, i.per].filter(Boolean).join(' ')))}${its.every((i) => i.st === 'ok') ? '' : row('On RUSH', (i) => status(i)[0].replace(' on RUSH', '') || 'Allowed', (i) => i.st)}
${keys.map((k) => row(k, (_, n) => facts[n].get(k))).join('')}${row('Category', (i) => esc(v.place.get(i.in[0]).s.label))}
${row('Rules', (i) => (info[i.id] ? rules(info[i.id]) : i.src.map((s) => { const u = v.sourceUrl(s), t = `${esc(d.books[s.c].t)}${s.p ? `, p. ${s.p.join(', ')}` : ''}`; return `<p>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>` : t}</p>`; }).join('')), () => 'prose')}</tbody></table>`;
  $('note').hidden = !official.length;
}
$('table').addEventListener('click', (e) => { const id = e.target.closest('[data-drop]')?.dataset.drop; if (id) { setCompare(getCompare().filter((x) => x !== id)); render(); $('title').focus(); } });
addEventListener('storage', render); render();
