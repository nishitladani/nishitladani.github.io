import './item.js';
import dataUrl from '../data/index.json?url';
import { helpers, esc, status } from '../lib/view.js';
import { each, totals, num } from '../lib/cart.js';
import { getList, setList, getHave, setHave } from './saved.js';

const $ = (id) => document.getElementById(id), nf = (n) => n.toLocaleString('en-US'), eb = (n) => `${nf(n)}eb`;
const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const d = await fetch(dataUrl).then((r) => r.json()).catch(() => null);
if (!d) { $('lead').textContent = "The index didn't load. Check your connection and reload the page."; throw new Error('index data failed to load'); }
const v = helpers(d, base);
let lines = [];

function sums() {
  const t = totals(lines, v.byId, getHave());
  for (const li of $('cart').children) { const l = lines[li.dataset.i], p = each(l, v.byId.get(l.id)); li.querySelector('.line').textContent = p === null ? 'No price' : eb(p * l.q); }
  $('total').textContent = eb(t.total);
  $('left-label').textContent = t.left !== null && t.left < 0 ? 'Short by' : 'Left over';
  $('left').textContent = t.left === null ? '–' : eb(Math.abs(t.left));
  const out = lines.map((l) => v.byId.get(l.id)).filter((i) => i.st === 'banned'), banned = out.length;
  $('notes').textContent = [banned && `${banned === 1 ? '1 item is' : `${banned} items are`} banned ${out.every((i) => i.players) ? 'for players' : 'on RUSH'}.`, t.unpriced && `${t.unpriced === 1 ? "1 item has no set price, so it isn't" : `${t.unpriced} items have no set price, so they aren't`} counted. Type in what you'd pay.`].filter(Boolean).join(' ');
}
function render() {
  lines = getList().filter((l) => v.byId.has(l.id));
  $('has').hidden = !lines.length; $('none').hidden = !!lines.length;
  $('cart').innerHTML = lines.map((l, n) => {
    const i = v.byId.get(l.id), flag = status(i)[1], p = each(l, i), note = !i.cost || i.cost !== eb(i.eb ?? -1) || i.per ? `Listed as ${i.cost ?? 'no price'}${i.per ? ` ${i.per}` : ''}` : '';
    return `<li data-i="${n}" class="${i.st}"><div class="what"><a href="${v.itemUrl(i.id)}">${esc(i.n)}</a>${flag ? `<em>${flag}</em>` : ''}${note ? `<small>${esc(note)}</small>` : ''}</div>
<label class="field"><span class="vh">How many ${esc(i.n)}</span><b>×</b><input data-k="q" inputmode="numeric" value="${l.q}"></label>
<label class="field"><span class="vh">Price each for ${esc(i.n)}</span><input data-k="p" inputmode="numeric" value="${p === null ? '' : nf(p)}" placeholder="any"><b>eb</b></label>
<span class="line num"></span><button type="button" data-drop="${n}" aria-label="Remove ${esc(i.n)}">Remove</button></li>`;
  }).join('');
  $('have').value = getHave() ? nf(getHave()) : ''; sums();
}
$('cart').addEventListener('input', (e) => {
  const k = e.target.dataset.k, l = lines[e.target.closest('li')?.dataset.i]; if (!k || !l) return;
  const n = num(e.target.value);
  if (k === 'q') l.q = Math.min(Math.max(n ?? 1, 1), 999); else if (n === null) delete l.p; else l.p = n;
  setList(lines); sums();
});
$('cart').addEventListener('change', render);
$('cart').addEventListener('click', (e) => {
  const n = e.target.closest('[data-drop]')?.dataset.drop; if (n === undefined) return;
  setList(lines.filter((_, i) => i !== +n)); render(); ($('cart').children[Math.min(+n, lines.length - 1)]?.querySelector('button') ?? $('title')).focus();
});
$('have').addEventListener('input', () => { setHave(num($('have').value) ?? 0); sums(); });
$('have').addEventListener('change', render);
$('copy').addEventListener('click', async () => {
  const t = totals(lines, v.byId, getHave());
  const s = [...lines.map((l) => { const i = v.byId.get(l.id), p = each(l, i); return `${l.q > 1 ? `${l.q}× ` : ''}${i.n}: ${p === null ? 'no set price' : eb(p * l.q)}${status(i)[1] ? ` (${status(i)[1]})` : ''}`; }), `Total: ${eb(t.total)}`].join('\n');
  try { await navigator.clipboard.writeText(s); $('copy').textContent = 'List copied'; setTimeout(() => { $('copy').textContent = 'Copy as text'; }, 2000); } catch { prompt('Copy this list', s); }
});
let sure; $('clear').addEventListener('click', () => {
  if (!sure) { $('clear').textContent = 'Clear all items?'; sure = setTimeout(() => { sure = 0; $('clear').textContent = 'Clear list'; }, 4000); return; }
  clearTimeout(sure); sure = 0; $('clear').textContent = 'Clear list'; setList([]); render(); $('title').focus();
});
addEventListener('storage', render); render();
