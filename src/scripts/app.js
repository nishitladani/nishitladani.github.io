import './item.js';
import dataUrl from '../data/index.json?url';
import infoUrl from '../data/info.json?url';
import tagsUrl from '../data/tags.json?url';
import { helpers, isHomebrew, esc } from '../lib/view.js';
import { makeSearch } from '../lib/search.js';
import { inPrice } from '../lib/price.js';
import { syncSaved } from './saved.js';

const $ = (id) => document.getElementById(id);
const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const el = { q: $('q'), cat: $('f-cat'), max: $('f-max'), exact: $('f-exact'), src: $('f-src'), sort: $('f-sort'), ok: $('f-ok'), clear: $('f-clear'), more: $('f-more'), form: $('filters'), chips: $('chips'), rail: $('rail'), status: $('status'), results: $('results'), shell: $('shell'), detail: $('detail'), body: $('detail-body') };
const nf = (n) => n.toLocaleString('en-US'), many = (n, w = 'item') => `${nf(n)} ${w}${n === 1 ? '' : 's'}`;
const PAGE = 150;

// Someone can start typing before the data arrives; their input is kept.
const typedEarly = el.q.value;
const d = await fetch(dataUrl).then((r) => r.json()).catch(() => null);
if (!d) { el.status.textContent = "The index didn't load. Check your connection and reload the page."; throw new Error('index data failed to load'); }
const v = helpers(d, base), search = makeSearch(d);

// The homebrew text is bigger than the index, so it loads after the list is on screen.
let info = null, tags = null, infoLoad = null;
const loadInfo = () => (infoLoad ??= Promise.all([infoUrl, tagsUrl].map((u) => fetch(u).then((r) => { if (!r.ok) throw r; return r.json(); }))).then((x) => { [info, tags] = x; }).catch(() => { infoLoad = null; }));

let listTitle = 'RUSH Index', state = {}, open = null, pushed = false, lastFocus = null, limit = PAGE, shown = [];

const read = () => {
  const p = new URLSearchParams(location.search);
  if (p.get('s') === 'cyberpets') p.set('c', 'pets'); // links from when pets shared a category with drones
  return { q: p.get('q') ?? '', c: p.get('c') ?? '', s: p.get('s') ?? '', k: p.get('k') ?? '', max: +p.get('eb') || +p.get('max') || 0, exact: !!+p.get('eb'), src: p.get('src') ?? '', sort: p.get('sort') ?? '', ok: p.get('ok') === '1' };
};
const listUrl = (s = state) => {
  const p = new URLSearchParams();
  for (const k of ['q', 'c', 's', 'k', 'src', 'sort']) if (s[k]) p.set(k, s[k]);
  if (s.max) p.set(s.exact ? 'eb' : 'max', s.max); if (s.ok) p.set('ok', '1');
  const t = p.toString(); return base + (t ? `?${t}` : '');
};

const path = (s) => (s.c ? (s.s ? `${s.c}/${s.s}` : s.c) : '');
const inCat = (i, p) => !p || i.in.some((x) => x === p || x.startsWith(`${p}/`));
const inBook = (i, b) => !b || (b === 'hb' ? i.src.some((s) => isHomebrew(s.c)) : b === 'off' ? i.src.some((s) => !isHomebrew(s.c)) : i.src.some((s) => s.c === b));

function compute(s) {
  const found = search(s.q), scoped = found.items.filter((i) => inCat(i, path(s)) && (!s.k || i.k?.[path(s)] === s.k));
  const pre = scoped.filter((i) => inBook(i, s.src) && !(s.ok && i.st === 'banned'));
  const items = pre.filter((i) => inPrice(i, s.max, s.exact));
  const by = { low: (a, b) => (a.eb ?? Infinity) - (b.eb ?? Infinity), high: (a, b) => (b.eb ?? -1) - (a.eb ?? -1), az: (a, b) => a.n.localeCompare(b.n) }[s.sort];
  if (by) items.sort(by);
  return { items, fuzzy: found.fuzzy, scoped: scoped.length, everywhere: found.items.length, unpriced: s.max ? pre.filter((i) => i.eb === null).length : 0 };
}

const kindLinks = (s, all) => [...(all ? [{ id: '', label: 'All' }] : []), ...s.kinds].map((k) => { const to = `${state.c}/${s.id}${k.id ? `/${k.id}` : ''}`; return `<a href="${v.catUrl(to)}" data-cat="${to}"${k.id === state.k ? ' aria-current="page"' : ''}>${esc(k.label)}</a>`; }).join('');

// Below the wide layout there is no side menu, so the categories next to this one sit in swipeable rows.
function renderChips(g, sub) {
  const chip = (to, label, on) => `<a href="${v.catUrl(to)}" data-cat="${to}"${on ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  el.chips.innerHTML = !g || state.q || g.subs.length < 2 ? '' : `<nav class="kinds" aria-label="${esc(g.label)}">${chip(g.id, 'All', !sub)}${g.subs.filter((s) => !state.ok || v.countIn(`${g.id}/${s.id}`, true)).map((s) => chip(`${g.id}/${s.id}`, s.label, s === sub)).join('')}</nav>${sub?.kinds ? `<nav class="kinds small" aria-label="${esc(sub.label)}">${kindLinks(sub, true)}</nav>` : ''}`;
  for (const n of el.chips.children) { const on = n.querySelector('[aria-current]'); if (on) n.scrollLeft = on.offsetLeft - (n.clientWidth - on.offsetWidth) / 2; }
}

function renderList(r) {
  const p = path(state), grouped = state.c && !state.q && !state.sort;
  let html = '', left = limit;
  if (grouped) {
    const g = d.groups.find((x) => x.id === state.c);
    shown = [];
    for (const s of g?.subs ?? []) {
      const id = `${g.id}/${s.id}`; if (p !== g.id && p !== id) continue;
      const only = p === id && s.kinds?.find((k) => k.id === state.k), its = only ? v.inKind(r.items, id, only) : r.items.filter((i) => i.in.includes(id)); if (!its.length || left <= 0) continue;
      const big = p === id, kinds = s.kinds && !(big && state.k) ? s.kinds.map((k) => [k, v.inKind(its, id, k)]).filter(([, l]) => l.length) : null;
      if (kinds) {
        if (!big) html += `<h2 class="group"><span>${esc(s.label)}</span><span class="num">${its.length}</span></h2>`;
        for (const [k, l] of kinds) {
          if (left <= 0) break;
          html += `<${big ? 'h2 class="group"' : 'h3 class="group kind"'}><span>${esc(k.label)}</span><span class="num">${l.length}</span></${big ? 'h2' : 'h3'}><ul class="rows">${l.slice(0, left).map((i) => v.row(i, false, i.id === open)).join('')}</ul>`;
          left -= l.length; shown.push(...l);
        }
        continue;
      }
      html += `${p === id ? '' : `<h2 class="group"><span>${esc(s.label)}</span><span class="num">${its.length}</span></h2>`}<ul class="rows">${its.slice(0, left).map((i) => v.row(i, false, i.id === open)).join('')}</ul>`;
      left -= its.length; shown.push(...its);
    }
  } else { shown = r.items; html = `<ul class="rows">${r.items.slice(0, limit).map((i) => v.row(i, true, i.id === open)).join('')}</ul>`; }
  if (shown.length > limit || (grouped && r.items.length > limit)) html += '<div id="more"></div>';
  if (r.unpriced && r.items.length) html += `<p class="aside">${many(r.unpriced)} without a fixed price ${r.unpriced === 1 ? "isn't" : "aren't"} shown.</p>`;
  el.results.innerHTML = html;
  const more = $('more');
  if (more) new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); limit += 300; renderList(r); } }, { rootMargin: '800px' }).observe(more);
}

function empty(r) {
  const word = state.q ? ` for “${esc(state.q)}”` : '';
  let html = `<div class="empty"><h2>Nothing${word}${state.c ? ' in this category' : ''}</h2>`;
  if (r.scoped) html += `<p>Your filters are hiding ${many(r.scoped, 'match').replace('matchs', 'matches')}.</p><button type="button" data-act="filters">Clear filters</button>`;
  else if (r.everywhere && state.c) html += `<p>There ${r.everywhere === 1 ? 'is 1 match' : `are ${nf(r.everywhere)} matches`} in other categories.</p><button type="button" data-act="cat">Search all categories</button>`;
  else html += '<p>Try fewer words, or part of the name.</p><button type="button" data-act="all">Browse categories</button>';
  el.results.innerHTML = html + '</div>'; shown = [];
}

function renderRail() {
  for (const a of el.rail.querySelectorAll('ul > li > a')) if (!a.dataset.cat.includes('/')) {
    const on = a.dataset.cat === state.c, li = a.parentElement;
    on && !state.s ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    li.querySelector('ul')?.remove(); li.classList.toggle('open', on);
    if (on) li.insertAdjacentHTML('beforeend', `<ul>${d.groups.find((g) => g.id === state.c).subs.map((s) => `<li><a href="${v.catUrl(`${state.c}/${s.id}`)}" data-cat="${state.c}/${s.id}"${s.id === state.s && !state.k ? ' aria-current="page"' : ''}>${esc(s.label)}</a>${s.id === state.s && s.kinds ? `<div class="sub">${kindLinks(s)}</div>` : ''}</li>`).join('')}</ul>`);
  }
}

function render() {
  const g = d.groups.find((x) => x.id === state.c); if (!g) state.c = state.s = '';
  if (g && !g.subs.some((s) => s.id === state.s)) state.s = '';
  const sub = g?.subs.find((s) => s.id === state.s), kind = sub?.kinds?.find((k) => k.id === state.k); if (!kind) state.k = '';
  if (document.activeElement !== el.q) el.q.value = state.q;
  el.max.value = state.max ? nf(state.max) : ''; el.exact.value = state.exact ? '1' : ''; el.src.value = state.src; el.sort.value = state.sort; el.ok.checked = state.ok;
  el.cat.innerHTML = '<option value="">All categories</option>' + d.groups.map((x) => (x.id === state.c
    ? `<optgroup label="${esc(x.label)}"><option value="${x.id}">All ${esc(x.label.charAt(0).toLowerCase() + x.label.slice(1))}</option>${x.subs.map((s) => `<option value="${x.id}/${s.id}">${esc(s.label)}</option>`).join('')}</optgroup>`
    : `<option value="${x.id}">${esc(x.label)}</option>`)).join('');
  el.cat.value = path(state);
  el.clear.hidden = !(state.max || state.src || state.ok || state.sort);
  const set = [state.max, state.src, state.ok, state.sort].filter(Boolean).length;
  el.more.innerHTML = `Filters${set ? ` <b>${set}</b>` : ''}`;
  renderRail(); renderChips(g, sub); limit = PAGE;
  document.title = listTitle = `${state.q || ((kind ?? sub ?? g)?.label ?? '')}${state.q || g ? ' · ' : ''}RUSH Index`;

  if (!state.q && !state.c && !state.max && !state.src && !state.sort) {
    el.status.textContent = state.ok ? `${nf(d.items.filter((i) => i.st !== 'banned').length)} items, with banned ones hidden` : `${nf(d.items.length)} items`;
    el.shell.classList.add('at-home'); el.results.innerHTML = v.home(state.ok); shown = []; return;
  }
  el.shell.classList.remove('at-home');
  const r = compute(state);
  const place = g ? ` in ${(kind ?? sub ?? g).label}` : '';
  el.status.textContent = r.fuzzy && r.items.length ? `No exact match for “${state.q}”. Closest names:` : `${many(r.items.length)}${place}${state.max ? (state.exact ? ` at exactly ${nf(state.max)}eb` : ` for ${nf(state.max)}eb or less`) : ''}`;
  r.items.length ? renderList(r) : empty(r);
}

const wide = matchMedia('(min-width: 1100px)');
const phone = matchMedia('(max-width: 760px)'); // the search box sticks 54px down the page, so typing doesn't move it
function mark() { for (const a of el.results.querySelectorAll('a.main')) a.dataset.item === open ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); }
function showItem(id) {
  const i = v.byId.get(id); if (!i) return;
  open = id; el.body.innerHTML = v.detail(i, info?.[id], tags); syncSaved();
  if ((i.t || i.g) && !info) loadInfo().then(() => {
    if (open !== id) return;
    if (!info) { if (i.t) el.body.querySelector('.aside').innerHTML = `The rules didn't load. <a href="${v.sourceUrl(i.src.find((s) => isHomebrew(s.c)))}" target="_blank" rel="noopener">Read them in the Google Doc</a>.`; return; }
    el.body.innerHTML = v.detail(i, info[id], tags); syncSaved(); el.body.querySelector('h1').focus({ preventScroll: true });
  }); el.detail.hidden = false; el.detail.scrollTop = 0; el.shell.classList.add('has-detail');
  document.title = `${i.n} · RUSH Index`; modal(); mark();
  el.body.querySelector('h1').focus({ preventScroll: true });
}
function hideItem() {
  if (!open) return;
  const was = open; open = null; el.detail.hidden = true; el.shell.classList.remove('has-detail'); modal(); mark();
  (el.results.querySelector(`[data-item="${CSS.escape(was)}"]`) ?? lastFocus)?.focus?.({ preventScroll: true });
}
// On small screens the item covers the list, so keep focus and scrolling inside it.
function modal() {
  const cover = !!open && !wide.matches;
  document.documentElement.classList.toggle('covered', cover);
  for (const n of [document.querySelector('.top'), $('filters'), el.rail, $('main'), document.querySelector('footer')]) n.inert = cover;
}
wide.addEventListener('change', modal);

function go(patch, push = true) {
  const next = { ...state, ...patch };
  const url = listUrl(next);
  if (open) { open = null; pushed = false; el.detail.hidden = true; el.shell.classList.remove('has-detail'); modal(); }
  state = next;
  if (url !== location.pathname + location.search) history[push ? 'pushState' : 'replaceState']({}, '', url);
  render();
}
function openItem(id) {
  if (!open) lastFocus = document.activeElement;
  history[open ? 'replaceState' : 'pushState']({ item: id }, '', v.itemUrl(id)); pushed = true; showItem(id);
}
function closeItem() { if (pushed) history.back(); else { history.replaceState({}, '', listUrl()); hideItem(); } }

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const item = e.target.closest('[data-item]'), cat = e.target.closest('[data-cat]'), act = e.target.closest('[data-act]')?.dataset.act;
  if (item) { e.preventDefault(); openItem(item.dataset.item); }
  else if (cat) { e.preventDefault(); const [c, s = '', k = ''] = cat.dataset.cat.split('/'); el.q.value = ''; go({ c, s, k, q: '' }); scrollTo(0, 0); }
  else if (act === 'filters') go({ max: 0, exact: false, src: '', ok: false, sort: '' });
  else if (act === 'cat') go({ c: '', s: '', k: '' });
  else if (act === 'all') { el.q.value = ''; go({ q: '', c: '', s: '', k: '', max: 0, exact: false, src: '', ok: false, sort: '' }); }
  else if (e.target.closest('.logo')) { e.preventDefault(); el.q.value = ''; go({ q: '', c: '', s: '', k: '', max: 0, exact: false, src: '', ok: false, sort: '' }); scrollTo(0, 0); }
});
$('close').addEventListener('click', closeItem);
el.more.addEventListener('click', () => el.more.setAttribute('aria-expanded', el.form.classList.toggle('open')));
el.clear.addEventListener('click', () => go({ max: 0, exact: false, src: '', ok: false, sort: '' }));

let t;
el.q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { go({ q: el.q.value.trim() }, !state.q && !!el.q.value.trim()); const top = phone.matches ? 54 : 0; if (scrollY > top) scrollTo(0, top); }, 60); });
el.q.form.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(t); go({ q: el.q.value.trim() }, false); if (!wide.matches) el.q.blur(); });
el.max.addEventListener('input', () => {
  const n = +el.max.value.replace(/\D/g, ''); clearTimeout(t);
  t = setTimeout(() => go({ max: n }, false), 250);
});
el.exact.addEventListener('change', () => { clearTimeout(t); go({ exact: !!el.exact.value, max: +el.max.value.replace(/\D/g, '') }); if (!state.max) el.max.focus(); });
el.src.addEventListener('change', () => go({ src: el.src.value }));
el.sort.addEventListener('change', () => go({ sort: el.sort.value }));
el.ok.addEventListener('change', () => go({ ok: el.ok.checked }));
el.cat.addEventListener('change', () => { const [c, s = ''] = el.cat.value.split('/'); go({ c, s, k: '' }); });
$('filters').addEventListener('submit', (e) => e.preventDefault());

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && open) { e.preventDefault(); closeItem(); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const rows = [...el.results.querySelectorAll('a.main')], at = rows.indexOf(document.activeElement);
  if (at < 0 && !(document.activeElement === el.q && e.key === 'ArrowDown')) return;
  e.preventDefault();
  if (at === 0 && e.key === 'ArrowUp') { el.q.focus(); return; }
  rows[at + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
});
addEventListener('popstate', () => {
  const m = location.pathname.match(/\/item\/([^/]+)\/$/);
  if (m) { pushed = true; showItem(m[1]); return; }
  const next = read(), same = listUrl(next) === listUrl();
  pushed = false; hideItem(); state = next;
  if (!same) { el.q.value = state.q; render(); } else document.title = listTitle;
});

state = read(); if (typedEarly && !state.q) state.q = typedEarly.trim();
if (document.activeElement !== el.q || !el.q.value) el.q.value = state.q;
render();
(window.requestIdleCallback ?? setTimeout)(loadInfo);
