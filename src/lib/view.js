// HTML shared by the live app and the static item pages, so both always show the same thing.
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const status = (i) => (i.players ? ['Banned for players', 'Banned for players'] : STATUS[i.st]);
const STATUS = {
  ok: ['', ''], // Allowed is assumed, so only the exceptions say anything.
  banned: ['Banned on RUSH', 'Banned'], unlisted: ['Ask staff first', 'Ask staff'],
};
export const isHomebrew = (c) => c.startsWith('RUSH:');

export function helpers(d, base) {
  const byId = new Map(d.items.map((i) => [i.id, i]));
  const place = new Map(d.groups.flatMap((g) => g.subs.map((s) => [`${g.id}/${s.id}`, { g, s }])));
  const itemUrl = (id) => `${base}item/${id}/`;
  const catUrl = (path) => { const [c, s, k] = path.split('/'); return `${base}?c=${c}${s ? `&s=${s}` : ''}${k ? `&k=${k}` : ''}`; };
  // The smaller group an item belongs to inside a long category, such as light armorjack or helicopters.
  const kind = (i, p) => { const id = i.k?.[p]; return id ? place.get(p).s.kinds.find((k) => k.id === id) : null; };
  const inKind = (items, p, k) => { const its = items.filter((i) => i.k?.[p] === k.id), at = its.findIndex((i) => i.id === k.first); return at > 0 ? [its[at], ...its.slice(0, at), ...its.slice(at + 1)] : its; };
  const pages = (p) => (p?.length ? `p. ${p.join(', ')}` : '');
  const sourceUrl = (s, page = s.p?.[0]) => {
    const u = d.books[s.c].u; if (!u) return null;
    return isHomebrew(s.c) ? (s.a ? `${u}#heading=${s.a}` : u) : page ? `${u}#page=${page}` : u;
  };
  const sourceHint = (s) => {
    if (isHomebrew(s.c)) return s.sec ? `RUSH homebrew. Opens at “${esc(s.sec)}”.` : s.a ? 'RUSH homebrew. Opens at this item.' : 'RUSH homebrew. Opens at the top, so search the doc for the name.';
    if (d.books[s.c].u) return s.p ? `Free DLC. Opens at page ${s.p[0]}.` : 'Free DLC.';
    return s.p ? `Look on ${s.p.length > 1 ? 'pages' : 'page'} ${s.p.join(' and ')} of the book.` : 'Look in the book.';
  };
  const price = (i) => (i.cost ? `${esc(i.cost)}${i.per ? ` <small>${esc(i.per)}</small>` : ''}` : '<small>No price listed</small>');
  const links = (ids) => `<ul class="links">${ids.map((id) => { const x = byId.get(id); return `<li><a href="${itemUrl(id)}" data-item="${id}"><span>${esc(x.n)}</span><span class="num">${esc(x.cost ?? '')}</span></a></li>`; }).join('')}</ul>`;

  const plain = (h) => h.replace(/<[^>]+>/g, '');
  const facts = (f) => (f?.length ? `<dl class="facts">${f.map(([k, val]) => `<div${plain(val).length > 26 ? ' class="long"' : plain(val).length > 15 ? ' class="mid"' : ''}><dt>${esc(k)}</dt><dd>${val}</dd></div>`).join('')}</dl>` : '');
  // info is the item's own homebrew text. Undefined means it's still loading.
  // Each tag opens its rule text in place. Server rules come first.
  const tagList = (i, tags) => {
    const own = (i.g ?? []).map((id) => tags?.[id]).filter(Boolean).sort((a, b) => (b.k ?? 0) - (a.k ?? 0));
    return own.length ? `<div class="tags">${own.map((t) => `<details class="tag${t.k ? ' server' : ''}"><summary>${t.k ? '<span>Server rules:</span> ' : ''}${esc(t.l)}</summary><div class="text">${t.h}<p class="from">From <a href="${esc(t.u)}" target="_blank" rel="noopener">${esc(t.s)}</a></p></div></details>`).join('')}</div>` : '';
  };
  function detail(i, info, tags) {
    const upgrade = i.in[0].startsWith('upgrades/');
    const where = i.in.map((p) => { const { g, s } = place.get(p); return `<a href="${catUrl(p)}" data-cat="${p}">${esc(g.label)}: ${esc(s.label)}</a>${kind(i, p) ? ` / <a href="${catUrl(`${p}/${kind(i, p).id}`)}" data-cat="${p}/${kind(i, p).id}">${esc(kind(i, p).label)}</a>` : ''}`; }).join('<br>');
    const hb = i.t && (i.src.find((s) => s.c === info?.c) ?? i.src.find((s) => isHomebrew(s.c)));
    const own = i.t ? (info ? `<div class="text">${facts(info.f)}${info.h}</div><p class="from">From ${hb.sec ? `“${esc(hb.sec)}” in ` : ''}<a href="${esc(sourceUrl(hb))}" target="_blank" rel="noopener">${esc(d.books[info.c].t)}</a>${d.books[info.c].by ? `, by ${esc(d.books[info.c].by)}` : ''}.</p>` : '<p class="aside">Loading the rules…</p>') : '';
    const elsewhere = i.t ? i.src.filter((s) => (info ? s.c !== info.c : !isHomebrew(s.c))) : i.src;
    const src = elsewhere.map((s) => {
      const u = sourceUrl(s), body = `<strong>${esc(d.books[s.c].t)}</strong><span>${sourceHint(s)}</span>`;
      return `<li class="${isHomebrew(s.c) ? 'hb' : ''}">${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${body}<i aria-hidden="true">↗</i></a>` : `<div>${body}</div>`}</li>`;
    }).join('');
    return `<p class="where">${where}</p>
<h1 tabindex="-1">${esc(i.n)}</h1>
<p class="price"><b>${price(i)}</b>${i.tier ? `<span>${esc(i.tier)}</span>` : ''}${upgrade ? '<span>in materials</span>' : ''}</p>
${i.st === 'ok' ? '' : `<div class="ruling ${i.st}"><strong>${status(i)[0]}</strong>${i.note ? `<p>${esc(i.note)}</p>` : ''}${(i.st === 'banned' && !i.players) || i.st === 'unlisted' ? `<p><a href="${esc(d.approved)}" target="_blank" rel="noopener">See the server rules</a></p>` : ''}</div>`}
${tagList(i, tags)}
<div class="actions"><button type="button" data-save="list" data-id="${i.id}" aria-pressed="false">Add to list</button><button type="button" data-save="compare" data-id="${i.id}" aria-pressed="false">Compare</button><button type="button" data-copy="${itemUrl(i.id)}">Copy link</button>${hb ? `<a href="${esc(sourceUrl(hb))}" target="_blank" rel="noopener">Open in ${esc(d.books[hb.c].t)} <i aria-hidden="true">↗</i></a>` : ''}</div>
${own}
${src ? `<h2>${own ? 'Also in' : 'Read the rules'}</h2><ul class="sources">${src}</ul>` : ''}
${i.fits && !(!i.on && info?.f?.some(([k]) => /^eligib/i.test(k))) ? `<h2>Fits</h2>${i.on ? `${links(i.on)}` : ''}${(i.on && i.on.length >= i.fits.split(',').length) || (info?.f?.some(([k]) => /^eligib/i.test(k)) && i.on) ? '' : `<p>${esc(i.fits)}</p>`}` : ''}
${i.mods ? `<h2>Tech upgrades for this</h2>${links(i.mods)}` : ''}
${i.base ? '<p class="aside">Foundational cyberware. Options are installed into it.</p>' : ''}
`;
  }

  function row(i, showPlace, current) {
    const s = i.src[0], u = sourceUrl(s), more = i.src.length > 1 ? ` <small>+${i.src.length - 1}</small>` : '';
    const label = `<span class="bk">${esc(d.books[s.c].t)}</span>${s.p ? ` <span class="num">p. ${s.p[0]}</span>` : ''}${more}`;
    const flag = status(i)[1], own = kind(i, i.in[0]), cat = showPlace ? (own && !own.other ? own : place.get(i.in[0]).s).label : i.in[0].startsWith('upgrades/') || i.fits ? i.fits ?? '' : '';
    const where = cat ? `<span class="in">${esc(cat)}</span>` : ''; // On phones the category shares the source's line.
    return `<li class="${i.st}"><a class="main" href="${itemUrl(i.id)}" data-item="${i.id}"${current ? ' aria-current="true"' : ''}><span class="name">${esc(i.n)}${flag ? ` <em>${flag}</em>` : ''}</span><span class="cat">${esc(cat)}</span><span class="cost num">${i.cost ? price(i) : '<small>No price</small>'}</span></a>${i.t && isHomebrew(s.c)
      ? `<a class="src hb" href="${itemUrl(i.id)}" data-item="${i.id}" tabindex="-1">${where}${label}</a>`
      : u ? `<a class="src${isHomebrew(s.c) ? ' hb' : ''}" href="${esc(u)}" target="_blank" rel="noopener" title="Open the rules in ${esc(d.books[s.c].t)}">${where}${label}<i aria-hidden="true">↗</i></a>`
      : `<span class="src">${where}${label}</span>`}</li>`;
  }

  const countIn = (path, hide) => d.items.filter((i) => !(hide && i.st === 'banned') && i.in.some((p) => p === path || p.startsWith(`${path}/`))).length;
  // With banned items hidden, categories stay and only the fully banned ones drop out.
  const home = (hide) => `<div class="home">${d.groups.map((g) => `<section><h2><a href="${catUrl(g.id)}" data-cat="${g.id}"><span>${esc(g.label)}</span><span class="num">${countIn(g.id, hide)}</span></a></h2><p>${g.subs.filter((s) => !hide || countIn(`${g.id}/${s.id}`, true)).map((s) => `<a href="${catUrl(`${g.id}/${s.id}`)}" data-cat="${g.id}/${s.id}">${esc(s.label)}</a>`).join(' ')}</p></section>`).join('')}</div>`;

  const summary = (i) => {
    const { s } = place.get(i.in[0]);
    return [i.cost ? `${i.cost}${i.per ? ` ${i.per}` : ''}${i.tier ? ` (${i.tier})` : ''}` : null, s.label, status(i)[0], `Rules: ${i.src.map((x) => `${d.books[x.c].t} ${pages(x.p)}`.trim()).join(', ')}`].filter(Boolean).join(' · ');
  };
  return { byId, place, inKind, sourceUrl, itemUrl, catUrl, detail, row, home, countIn, summary };
}
