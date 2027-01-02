import { build, average, teamSpan, hits, floor80, valueOf, leaders, playerForm, line, total, TEAMS } from './stats.js';
import { refresh, get, parseEvent, parseMatch } from './live.js';
import { trained, project, atLeast, defFactor, doubts, predictGame, marketHome, winner, teamTicket, ticketCheck, TICKET_MIN, bargains, evening, settle, settleTicket, need, blend, implied, verdict } from './model.js';

const VERSION = new URL(import.meta.url).searchParams.get('v');
const main = document.getElementById('main'), tip = document.getElementById('tip');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const f1 = x => (x == null ? '–' : x.toFixed(1).replace('.', ',').replace('-', '−'));
const sg = x => (x == null ? '–' : (x > 0 ? '+' : '') + f1(x));
const int = x => (x > 0 ? '+' : '') + String(x).replace('-', '−');
const pct = x => (x == null ? '–' : f1(x) + ' %');
const pc = x => (x == null ? '–' : Math.round(100 * x) + ' %');
const f2 = x => (x == null ? '–' : x.toFixed(2).replace('.', ','));
const rate = ([w, n]) => (n ? `${w}/${n}` : '–');
const day = (d, o = { day: 'numeric', month: 'short' }) => new Date(d).toLocaleDateString('fr-FR', o);
const hour = d => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const key = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const streak = n => (n ? `${Math.abs(n)} ${n > 0 ? 'V' : 'D'}` : '–');
const plural = (n, s) => `${n} ${s}${n > 1 ? 's' : ''}`;
const tname = id => `${TEAMS[id].city} ${TEAMS[id].name}`;
const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const phone = () => matchMedia('(max-width:860px)').matches;
const long = d => day(d.length === 10 ? d + 'T12:00' : d, { weekday: 'long', day: 'numeric', month: 'long' });
// Noms raccourcis par la feuille de style dans les tableaux étroits : « Spurs », « V. Wembanyama ».
const teamName = id => `<span class="full">${TEAMS[id].city} </span>${TEAMS[id].name}`;
const playerName = n => { const i = n.indexOf(' '); return i < 1 ? esc(n) : `<span class="full">${esc(n.slice(0, i))} </span><span class="ini">${esc(n[0])}. </span>${esc(n.slice(i + 1))}`; };
// Pages sœurs, raccourcis dans une longue page, filtres secondaires repliés sur téléphone.
const tabs = (list, cur, cls = '') => `<div class="seg tabs ${cls}">${list.map(([h, l]) => `<a href="#${h}"${h === cur ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</div>`;
const TEAM_TABS = [['equipes', 'Statistiques'], ['classement', 'Classement']], PLAYER_TABS = [['joueurs', 'Statistiques'], ['regularite', 'Régularité']], BET_TABS = [['paris', 'Prédictions'], ['historique', 'Historique']];
const jump = list => `<div class="jump" role="group" aria-label="Aller à">${list.map(([id, l]) => `<button type="button" data-jump="${id}">${l}</button>`).join('')}</div>`;
const more = html => (phone() ? `<details class="more"${ui.more ? ' open' : ''}><summary><b>Filtres</b> <span></span></summary><div class="filters">${html}</div></details>` : html);

const logo = (id, big = '') => `<span class="logo ${big}" style="--c:${TEAMS[id].color}" aria-hidden="true">${id}<img src="https://a.espncdn.com/i/teamlogos/nba/500/${id.toLowerCase()}.png" alt="" loading="lazy"></span>`;
const face = (p, big = '') => `<span class="face ${big}" style="--c:${TEAMS[p.team].color}" aria-hidden="true">${esc(p.name.split(' ').map(w => w[0]).slice(0, 2).join(''))}<img src="https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${encodeURIComponent(p.id)}.png&w=200&h=146" alt="" loading="lazy"></span>`;
const teamLink = (id, sub = '') => `<a class="who" href="#equipe-${id}">${logo(id)}<span><b>${teamName(id)}</b>${sub && `<small>${sub}</small>`}</span></a>`;
const playerLink = (p, sub = `${p.team} · ${esc(p.pos)}`) => `<a class="who" href="#joueur-${esc(p.id)}">${face(p)}<span><b>${playerName(p.name)}</b><small>${sub}</small></span></a>`;
const formTag = p => { const s = playerForm(p); return `<span class="tag ${p.form >= 1.5 ? 'up' : p.form <= -1.5 ? 'down' : ''}">${s}</span>`; };
const wl = games => `<span class="wl" role="img" aria-label="${games.map(x => (x.win ? 'V' : 'D')).join(' ')}">${games.map(x => `<i class="${x.win ? '' : 'l'}"></i>`).join('')}</span>`;
const kpis = rows => `<dl class="kpis">${rows.map(([k, v, s]) => `<div><dt>${k}</dt><dd>${v}</dd>${s ? `<small>${s}</small>` : ''}</div>`).join('')}</dl>`;
// Une image absente laisse voir le sigle placé dessous.
main.addEventListener('load', e => e.target.tagName === 'IMG' && e.target.classList.add('ok'), true);
main.addEventListener('error', e => e.target.tagName === 'IMG' && e.target.remove(), true);

let db, L, M, H = [], G;
const ui = { teamSort: ['form', -1], playerSort: ['pts', -1], q: '', team: '', pos: '', span: 'avg', min: 'regular', shown: 50, day: null, gspan: 'l5', rstat: 'pts', rmin: 20, rspan: 10, rteam: '', rday: '', rsort: ['rate', -1], fstat: 'pts', fgame: '', fmore: false, pid: '', pstat: 'pts', pmin: 0 };

/* ---------- Composants ---------- */
const court = `<svg class="court" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect class="key" x="-3" y="190" width="330" height="220"/><circle cx="327" cy="300" r="86"/><path d="M-3 60H160A270 270 0 0 1 160 540H-3M80 262V338M600 0V600"/><circle cx="104" cy="300" r="17"/><circle class="key" cx="600" cy="300" r="105"/><rect class="key" x="873" y="190" width="330" height="220"/><circle cx="873" cy="300" r="86"/><path d="M1203 60H1040A270 270 0 0 0 1040 540H1203M1120 262V338"/><circle cx="1096" cy="300" r="17"/></svg>`;

// « 4:32 - 2nd » chez ESPN devient « 2e quart-temps, 4:32 ».
const quarter = q => (q > 5 ? `${q - 4}e prolongation` : q === 5 ? 'Prolongation' : q === 1 ? '1er quart-temps' : `${q}e quart-temps`);
function clock(detail, short) {
  if (/half/i.test(detail)) return 'Mi-temps';
  const m = detail.match(/^(?:End of |([\d:.]+) - )(\d)?(OT)?/i);
  if (!m || !(m[2] || m[3])) return detail;
  const q = m[3] ? 4 + Number(m[2] ?? 1) : Number(m[2]);
  if (short) return `${m[1] ? '' : 'Fin '}${q > 4 ? 'P' + (q - 4) : 'Q' + q}${m[1] ? ' ' + m[1] : ''}`;
  return m[1] ? `${quarter(q)}, ${m[1]}` : `Fin : ${quarter(q)}`;
}
// Affiche d'un match, suivie de son heure ou de son score en direct.
const liveText = g => `${g.as}-${g.hs}, ${clock(g.detail)}`;
const where = g => `${g.a} à ${g.h}${g.state === 'pre' ? `, ${hour(g.date)}` : g.state === 'in' ? ` · <b class="live" data-live="${esc(g.id)}">${esc(liveText(g))}</b>` : ''}`;
// Texte complet, et sa version courte pour les petites cartes de l'accueil sur téléphone.
const both = (a, b) => `<span class="lg">${a}</span><span class="sm">${b}</span>`;
function gameCard(g) {
  const row = (t, s, o) => `<div class="${g.done && s < o ? 'lose' : ''}">${logo(t)}<span>${both(TEAMS[t].name, t)}</span>${g.state === 'pre' ? `<small class="rec">${L.teams[t].w}-${L.teams[t].l}</small>` : `<b>${s}</b>`}</div>`;
  const mk = marketHome(g.odds);
  const st = g.state === 'pre' ? hour(g.date) + (mk == null ? '' : ` · ${(t => both(`${TEAMS[t].name} favoris à`, t))(mk >= .5 ? g.h : g.a)} ${pc(Math.max(mk, 1 - mk))}`) : g.state === 'in' ? `<span class="live">${both(`En direct · ${esc(clock(g.detail))}`, esc(clock(g.detail, true)))}</span>` : g.detail.includes('OT') ? both('Terminé après prolongation', 'Après prol.') : 'Terminé';
  const body = `${row(g.a, g.as, g.hs)}${row(g.h, g.hs, g.as)}<span class="st">${st}${g.note ? ' · ' + esc(g.note) : ''}</span>`;
  return `<a class="game" href="#match-${esc(g.id)}">${body}</a>`;
}
const topList = (title, k, fmt, unit) => `<section><h3>${title}</h3><ol class="rank" style="margin-top:10px">${leaders(L.pl, k).map((p, i) => `<li><span class="n">${i + 1}</span>${playerLink(p)}<span class="v">${fmt(p.avg[k])}${unit ? `<small>${unit(p)}</small>` : ''}</span></li>`).join('')}</ol></section>`;

function table(id, cols, rows, sort, cls = () => '') {
  return `<div class="scroll"><table id="${id}"><thead><tr>${cols.map(c => {
    const on = sort && sort[0] === c.k;
    return `<th scope="col" class="${c.name ? 'name' : ''}"${on ? ` aria-sort="${sort[1] < 0 ? 'descending' : 'ascending'}"` : ''}${c.t ? ` title="${c.t}"` : ''}>${sort && c.k ? `<button type="button" data-sort="${c.k}">${c.h}</button>` : c.h}</th>`;
  }).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr class="${cls(r, i)}">${cols.map(c => `<td class="${c.name ? 'name' : ''} ${sort && sort[0] === c.k ? 'on' : ''}">${c.v(r, i)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const sorted = (rows, cols, [k, dir]) => {
  const get = cols.find(c => c.k === k).get;
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    if (x == null || y == null) return (x == null) - (y == null);
    return dir * (typeof x === 'string' ? x.localeCompare(y, 'fr') : x - y);
  });
};
function onSort(id, state, cols, redraw) {
  document.getElementById(id).addEventListener('click', e => {
    const k = e.target.closest('[data-sort]')?.dataset.sort;
    if (!k) return;
    ui[state] = ui[state][0] === k ? [k, -ui[state][1]] : [k, cols.find(c => c.k === k).name ? 1 : -1];
    redraw();
    document.querySelector(`#${id} [data-sort="${k}"]`)?.focus({ preventScroll: true });
  });
}

// Barres par match : bleu si `win` (victoire ou seuil atteint), orange sinon ; un trait marque `avg`.
function chart(svg, items, avg, name) {
  const draw = () => {
    const w = svg.clientWidth, h = svg.clientHeight, L0 = 38, B = 22, T = 12;
    if (!w || !items.length) return;
    const raw = [Math.min(0, ...items.map(i => i.v)), Math.max(1, ...items.map(i => i.v))];
    const step = [1, 2, 5, 10, 20, 50].find(s => (raw[1] - raw[0]) / s <= 5) ?? 100;
    const lo = Math.floor(raw[0] / step) * step, hi = Math.ceil(raw[1] / step) * step;
    const y = v => T + (hi - v) / (hi - lo) * (h - T - B), bw = (w - L0) / items.length, th = Math.min(24, Math.max(1.5, bw - 2));
    let s = '';
    for (let v = lo; v <= hi; v += step) s += `<line x1="${L0}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L0 - 7}" y="${y(v) + 4}" text-anchor="end">${lo < 0 ? int(v) : v}</text>`;
    let month = '', lastX = -99;
    items.forEach((it, i) => {
      const x = L0 + i * bw + (bw - th) / 2, up = it.v >= 0, len = Math.abs(y(it.v) - y(0)), r = Math.min(4, th / 2, len), yy = y(it.v), d = up ? r : -r;
      if (len) s += `<path fill="var(--${it.win ? 'win' : 'loss'})" d="M${x} ${y(0)}V${yy + d}Q${x} ${yy} ${x + r} ${yy}H${x + th - r}Q${x + th} ${yy} ${x + th} ${yy + d}V${y(0)}Z"/>`;
      const m = day(it.date, { month: 'short' });
      if (m !== month && x - lastX > 44 && x < w - 30) { s += `<text x="${x}" y="${h - 4}">${m}</text>`; lastX = x; }
      month = m;
    });
    s += `<line x1="${L0}" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="var(--mute)"/>`;
    if (avg != null) s += `<line x1="${L0}" x2="${w}" y1="${y(avg)}" y2="${y(avg)}" stroke="var(--ink)" stroke-width="2" stroke-dasharray="6 4"/>`;
    s += items.map((it, i) => `<rect class="hit" data-i="${i}" x="${L0 + i * bw}" y="${T}" width="${bw}" height="${h - T - B}"/>`).join('');
    svg.innerHTML = s;
  };
  svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', name);
  const move = e => {
    const it = items[e.target.dataset?.i];
    tip.hidden = !it;
    if (!it) return;
    tip.textContent = it.tip;
    const b = tip.getBoundingClientRect();
    tip.style.transform = `translate(${Math.max(8, Math.min(e.clientX + 12, innerWidth - b.width - 8))}px,${Math.max(8, e.clientY - b.height - 12)}px)`;
  };
  svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', () => { tip.hidden = true; });
  svg.addEventListener('click', e => { const it = items[e.target.dataset?.i]; if (it && matchMedia('(hover:hover)').matches) location.hash = 'match-' + it.id; });
  const ro = new ResizeObserver(draw); ro.observe(svg);
}
const legend = () => `<div class="key2"><span><i style="background:var(--win)"></i>Victoire</span><span><i style="background:var(--loss)"></i>Défaite</span></div>`;

/* ---------- Pages ---------- */
const played = () => L.list.some(t => t.games.length);

function home() {
  if (!played()) return `<div class="hero band">${court}<h1>La saison n’a pas encore commencé</h1><p class="sub">Les statistiques apparaîtront après les premiers matchs.</p></div>`;
  const hot = [...L.list].sort((a, b) => b.form - a.form), b = hot[0], max = Math.max(1, b.form);
  const reg = L.pl.filter(p => p.regular && p.missed < 5).sort((x, y) => y.form - x.form);
  const flist = ps => `<ol class="rank" style="margin-top:10px">${ps.map(p => `<li>${playerLink(p, `${p.team} · ${f1(p.l5.pts)} pts sur 5 matchs (saison : ${f1(p.avg.pts)})`)}<span class="v">${sg(p.form)}</span></li>`).join('')}</ol>`;
  const next = nextGame(), cur = next && evening(next.date), tonight = db.games.filter(g => evening(g.date) === cur);
  const count = s => tonight.filter(g => g.state === s).length, [now, pre, post] = ['in', 'pre', 'post'].map(count);
  const last = db.games.findLast(g => g.state === 'post' && evening(g.date) !== cur), recent = last ? db.games.filter(g => evening(g.date) === evening(last.date) && g.state === 'post') : [];
  const bet = tonight.filter(g => g.counts), tk = cur && ticketOf(cur, bet), when = cur === evening(new Date().toISOString());
  return `${cur ? `<div class="hero band">${court}<h1>${when ? `Ce soir, ${plural(tonight.length, 'match')}` : `Soirée du ${long(cur)}`}</h1>
    <p class="sub">${when ? long(cur).replace(/^./, c => c.toUpperCase()) : plural(tonight.length, 'match')}. ${now || post ? [now && `${now} en direct`, pre && `${pre} à venir`, post && plural(post, 'terminé')].filter(Boolean).join(', ') : `Premier coup d’envoi à ${hour(tonight[0].date)}`}.</p></div>
  <section class="band"><div class="games mini">${tonight.map(gameCard).join('')}</div></section>
  ${tk.ticket.length > 1 ? `<section class="band soft"><div class="head"><h2>Ticket équipes</h2><a class="link" href="#paris">Toutes les prédictions</a></div><div class="cols2">${ticketCard(tk)}</div></section>` : ''}
  ${bet.some(g => g.state === 'pre') ? `<section class="band"><div class="head"><h2>Joueurs en grande forme</h2><a class="link" href="#paris">Tous les joueurs en forme</a></div>${formCards(bet.filter(g => g.state === 'pre'))}<p class="note" style="margin-top:14px">${FORM_NOTE}</p></section>` : ''}` : ''}
  <div class="hero band">${court}<div class="split"><div><h2>${tname(b.id)}, équipe la plus en forme</h2>
    <p class="sub">${b.l10.replace('-', ' victoires et ')} défaite${b.last.length - b.l10w > 1 ? 's' : ''} sur ses ${b.last.length} derniers matchs, avec un écart moyen de ${sg(b.l10diff)} points.</p></div>
    <div><div class="heat">${hot.slice(0, 8).map(t => `<a href="#equipe-${t.id}">${logo(t.id)}<b>${TEAMS[t.id].name} · ${t.l10}</b><i style="width:${Math.max(0, 100 * t.form / max)}%"></i><span class="val">${sg(t.form)}</span></a>`).join('')}</div></div></div></div>
  ${recent.length ? `<section class="band"><div class="head"><h2>Résultats du ${long(evening(last.date))}</h2><a class="link" href="#matchs">Tous les matchs</a></div><div class="games mini">${recent.map(gameCard).join('')}</div></section>` : ''}
  <section class="band soft"><div class="head"><h2>Les meilleurs de la saison</h2><a class="link" href="#joueurs">Tous les joueurs</a></div><div class="cols3 swipe">
    ${topList('Points', 'pts', f1)}${topList('Rebonds', 'reb', f1)}${topList('Passes décisives', 'ast', f1)}${topList('Interceptions', 'stl', f1)}${topList('Contres', 'blk', f1)}${topList('Adresse à trois points', 'tpp', pct)}</div></section>
  <section class="band"><div class="cols2"><div><h2>Joueurs en feu</h2>${flist(reg.slice(0, 6))}</div><div><h2>Joueurs en difficulté</h2>${flist(reg.slice(-6).reverse())}</div></div></section>
  <section class="band soft"><div class="cols2"><div><h2>Équipes en difficulté</h2><ol class="rank" style="margin-top:10px">${hot.slice(-5).reverse().map(t => `<li>${teamLink(t.id, `${t.l10} sur 10 matchs`)}<span class="v">${sg(t.form)}</span></li>`).join('')}</ol></div>
    <div><h2>Comment la forme est calculée</h2><p style="margin-top:12px"><b>Équipe</b> : écart de points moyen sur les 10 derniers matchs, corrigé du niveau des adversaires. Zéro correspond à une équipe moyenne.</p><p style="margin-top:12px"><b>Joueur</b> : évaluation des 5 derniers matchs (Game Score de John Hollinger) moins sa moyenne de la saison. Seuls comptent les joueurs réguliers, à au moins 20 minutes par match.</p></div></div></section>`;
}

// Prochain match, ou match en cours : il désigne la soirée à montrer.
const nextGame = () => db.games.find(g => g.state !== 'post' && new Date(g.date) > Date.now() - 6 * 36e5);
// Un match de 1 h du matin appartient à la soirée de la veille, comme sur la page Paris.
function games() {
  const days = [...new Set(db.games.map(g => evening(g.date)))];
  if (!days.length) return '<p class="wait">Aucun match au calendrier.</p>';
  const tonight = evening(new Date().toISOString()), next = nextGame();
  const cur = days.includes(ui.day) ? ui.day : next ? evening(next.date) : days.at(-1), i = days.indexOf(cur), from = Math.max(0, i - 10);
  return [`<section class="band"><div class="head"><h1>Soirée du ${long(cur)}</h1><label class="pick">Autre date<input type="date" id="date" value="${cur}" min="${days[0]}" max="${days.at(-1)}"></label></div>
    <div class="days" role="group" aria-label="Choisir une soirée">${days.slice(from, i + 11).map(d => { const [w, n, m] = [{ weekday: 'short' }, { day: 'numeric' }, { month: 'short' }].map(o => day(d + 'T12:00', o)); return `<button type="button" data-day="${d}" aria-pressed="${d === cur}"><small>${d === tonight ? 'Ce soir' : w}</small><b>${n}</b><small>${m}</small></button>`; }).join('')}</div>
    <div class="games">${db.games.filter(g => evening(g.date) === cur).map(gameCard).join('')}</div><p class="note" style="margin-top:18px">Heures dans votre fuseau horaire. Les matchs joués après minuit comptent dans la soirée de la veille.</p></section>`, () => {
    const box = main.querySelector('.days'), on = box.querySelector('[aria-pressed=true]');
    box.scrollLeft = on.offsetLeft - box.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
    const go = d => { ui.day = d; render(); };
    box.onclick = e => { const d = e.target.closest('[data-day]')?.dataset.day; if (d) { go(d); main.querySelector('.days [aria-pressed=true]').focus({ preventScroll: true }); } };
    document.getElementById('date').onchange = e => e.target.value && go(days.find(d => d >= e.target.value) ?? days.at(-1));
  }];
}

function standings() {
  const cols = [{ h: 'Équipe', name: 1, v: t => `<span style="display:flex;align-items:center;gap:10px"><span style="width:18px;color:var(--mute)">${t.rank}</span>${teamLink(t.id)}</span>` },
    { h: 'V', v: t => t.w }, { h: 'D', v: t => t.l }, { h: '% V', v: t => f1(100 * t.pct) }, { h: 'Retard', t: 'Matchs de retard sur le premier', v: t => (t.gb ? f1(t.gb) : '–') },
    { h: 'Dom.', v: t => t.home }, { h: 'Ext.', v: t => t.away }, { h: 'Écart', t: 'Écart de points moyen', v: t => sg(t.diff) }, { h: 'Série', v: t => streak(t.streak) }, { h: '10 derniers', v: t => `${t.l10} ${wl(t.last)}` }];
  return `<section class="band">${tabs(TEAM_TABS, 'classement', 'slim')}<h1>Classement</h1><p class="note" style="margin-top:10px">Les 6 premiers vont en playoffs, les équipes classées de 7 à 10 passent par les barrages. À égalité de bilan, l’écart de points départage ici les équipes ; la NBA regarde d’abord les confrontations directes.</p></section>
  ${['Est', 'Ouest'].map(c => `<section class="band" style="padding-top:0"><h2 style="margin-bottom:8px">Conférence ${c}</h2>${table('c' + c, cols, L.list.filter(t => t.conf === c).sort((a, b) => a.rank - b.rank), null, t => (t.rank === 6 || t.rank === 10 ? 'cut' : ''))}</section>`).join('')}`;
}

function teams() {
  const n = (k, h, get, fmt = f1, t = '') => ({ k, h, t, get, v: x => fmt(get(x)) });
  const cols = [{ k: 'name', h: 'Équipe', name: 1, get: t => tname(t.id), v: t => teamLink(t.id) },
    n('form', 'Forme', t => t.form, sg, 'Écart sur 10 matchs corrigé du niveau des adversaires'), { ...n('l10', '10 derniers', t => t.l10w), v: t => t.l10 }, { ...n('pct', 'Bilan', t => t.pct), v: t => `${t.w}-${t.l}` },
    n('streak', 'Série', t => t.streak, streak), n('pf', 'Pts', t => t.pf, f1, 'Points marqués par match'), n('pa', 'Pts enc.', t => t.pa, f1, 'Points encaissés par match'), n('ortg', 'Attaque', t => t.ortg, f1, 'Points marqués pour 100 possessions'), n('drtg', 'Défense', t => t.drtg, f1, 'Points encaissés pour 100 possessions'), n('net', 'Net', t => t.net, sg, 'Attaque moins défense'), n('pace', 'Rythme', t => t.pace, f1, 'Possessions par match'),
    n('sum', 'Total', t => t.sum, f1, 'Points des deux équipes par match'), { ...n('ats', 'Handicap', t => (t.ats[1] ? t.ats[0] / t.ats[1] : null), f1, 'Handicap du bookmaker couvert'), v: t => rate(t.ats) }, { ...n('over', 'Plus de', t => (t.over[1] ? t.over[0] / t.over[1] : null), f1, 'Total de points au-dessus de la ligne du bookmaker'), v: t => rate(t.over) },
    ...[['reb', 'Reb'], ['ast', 'Pas'], ['to', 'BP', 'Ballons perdus'], ['stl', 'Int'], ['blk', 'Ctr'], ['fgp', 'Tirs %'], ['tpp', '3 pts %'], ['ftp', 'LF %'], ['efg', 'eFG %', 'Adresse pondérée : un tir à trois points vaut 1,5 tir']].map(([k, h, t]) => n(k, h, x => x.avg[k], f1, t)),
    ...[['reb', 'Reb enc.', 'Rebonds concédés'], ['ast', 'Pas enc.', 'Passes décisives concédées'], ['tpm', '3 pts enc.', 'Tirs à trois points concédés']].map(([k, h, t]) => n('o' + k, h, x => x.opp[k], f1, t))];
  return [`<section class="band">${tabs(TEAM_TABS, 'equipes', 'slim')}<div class="head"><h1>Équipes</h1><p class="note">Touchez une colonne pour trier. Attaque, défense et rythme sont estimés à partir des feuilles de match.</p></div>${table('tt', cols, sorted(L.list, cols, ui.teamSort), ui.teamSort)}</section>`, () => onSort('tt', 'teamSort', cols, render)];
}

const PCOLS = (span = ui.span) => {
  const n = (k, h, t = '', fmt = f1) => ({ k, h, t, get: p => p[span][k], v: p => fmt(p[span][k]) });
  return [{ k: 'name', h: 'Joueur', name: 1, get: p => p.name, v: p => playerLink(p) }, span === 'l1'
    ? { k: 'gp', h: 'Match', t: 'Dernier match joué', get: p => Date.parse(p.log.at(-1).g.date), v: p => { const x = p.log.at(-1); return `<a class="link" href="#match-${esc(x.g.id)}">${day(x.g.date)}, ${x.opp}</a>`; } }
    : n('gp', 'MJ', 'Matchs joués', x => x), n('min', 'Min'), n('pts', 'Pts'), n('reb', 'Reb'), n('ast', 'Pas'), n('pra', 'P+R+P', 'Points + rebonds + passes'), n('stl', 'Int'), n('blk', 'Ctr'), n('to', 'BP', 'Ballons perdus'), n('tpm', '3 pts', 'Tirs à trois points réussis'),
    n('fga', 'Tirs', 'Tirs tentés'), n('tpa', '3 pts tent.', 'Tirs à trois points tentés'), n('fta', 'LF', 'Lancers francs tentés'), n('dd', 'Dbl-dbl', 'Part des matchs avec un double-double', x => pc(x)),
    n('fgp', 'Tirs %'), n('tpp', '3 pts %'), n('ftp', 'LF %'), n('ts', 'TS %', 'Adresse globale, lancers francs compris'), n('pm', '+/−', 'Écart de points quand le joueur est sur le terrain', sg), n('gs', 'Éval.', 'Game Score de John Hollinger'), { k: 'form', h: 'Forme', t: 'Évaluation sur 5 matchs moins moyenne de la saison', get: p => p.form, v: p => (p.regular ? `${sg(p.form)} ${formTag(p)}` : sg(p.form)) }];
};
function playerRows() {
  const cols = PCOLS();
  const rows = sorted(L.pl.filter(p => (!ui.q || norm(p.name).includes(norm(ui.q))) && (!ui.team || p.team === ui.team) && (!ui.pos || p.pos.includes(ui.pos)) && (ui.min === 'all' || ui.q || p.regular)), cols, ui.playerSort);
  const box = document.getElementById('prows');
  const x = box.querySelector('.scroll')?.scrollLeft ?? 0;
  box.innerHTML = rows.length ? table('tp', cols, rows.slice(0, ui.shown), ui.playerSort) + `<div class="head" style="margin-top:16px"><span class="note">${Math.min(ui.shown, rows.length)} sur ${plural(rows.length, 'joueur')}</span>${rows.length > ui.shown ? '<button class="btn" id="more">Afficher la suite</button>' : ''}</div>` : '<p class="wait">Aucun joueur ne correspond à ces filtres.</p>';
  if (!rows.length) return;
  box.querySelector('.scroll').scrollLeft = x;
  onSort('tp', 'playerSort', cols, playerRows);
  document.getElementById('more')?.addEventListener('click', () => { ui.shown += 100; playerRows(); });
}
function players() {
  const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`;
  return [`<section class="band">${tabs(PLAYER_TABS, 'joueurs', 'slim')}<h1 style="margin-bottom:20px">Joueurs</h1><div class="filters">
    <label>Rechercher<input type="search" id="q" value="${esc(ui.q)}" placeholder="Nom du joueur" autocomplete="off"></label>
    ${more(`<label>Période<select id="span">${opt('avg', 'Saison', ui.span)}${opt('l10', '10 derniers matchs', ui.span)}${opt('l5', '5 derniers matchs', ui.span)}${opt('l1', 'Dernier match', ui.span)}</select></label>
    <label>Équipe<select id="team">${opt('', 'Toutes', ui.team)}${Object.keys(TEAMS).sort((a, b) => tname(a).localeCompare(tname(b), 'fr')).map(t => opt(t, tname(t), ui.team)).join('')}</select></label>
    <label>Poste<select id="pos">${opt('', 'Tous', ui.pos)}${opt('G', 'Arrières', ui.pos)}${opt('F', 'Ailiers', ui.pos)}${opt('C', 'Pivots', ui.pos)}</select></label>
    <label>Temps de jeu<select id="min">${opt('regular', '20 min et plus', ui.min)}${opt('all', 'Tous les joueurs', ui.min)}</select></label>`)}</div><div id="prows"></div></section>`, () => {
    for (const id of ['q', 'span', 'team', 'pos', 'min']) document.getElementById(id).addEventListener('input', e => { ui[id] = e.target.value; ui.shown = 50; playerRows(); });
    playerRows();
  }];
}

function team(id) {
  const t = L.teams[id];
  if (!t) return missing();
  if (!t.games.length) return `<div class="hero band">${court}<div class="id">${logo(id, 'big')}<h1>${tname(id)}</h1></div></div><p class="wait">Aucun match joué cette saison.</p>`;
  const rk = (f, dir = -1) => { const r = 1 + L.list.filter(o => dir * (f(o) - f(t)) < 0).length; return `${r}${r === 1 ? 're' : 'e'} de la ligue`; };
  const rr = (f, dir) => rk(f, dir);
  const roster = L.pl.filter(p => p.team === id).sort((a, b) => b.avg.min - a.avg.min);
  const next = db.games.filter(g => g.state === 'pre' && (g.h === id || g.a === id) && new Date(g.date) > Date.now() - 6 * 36e5).slice(0, 4);
  const n = (k, h, fmt = f1) => ({ h, v: p => fmt(p.avg[k]) });
  const items = t.games.map(x => ({ v: x.diff, win: x.win, date: x.g.date, id: x.g.id, tip: `${day(x.g.date)} · ${x.home ? 'contre les' : 'chez les'} ${TEAMS[x.opp].name} : ${x.win ? 'victoire' : 'défaite'} ${x.f}-${x.c}` }));
  return [`<div class="hero band">${court}<div class="id">${logo(id, 'big')}<div><h1>${tname(id)}</h1><p class="sub">${t.w} victoires, ${t.l} défaites. ${t.rank}${t.rank === 1 ? 're' : 'e'} à l’${t.conf}, ${t.l10} sur les 10 derniers matchs.</p></div></div></div>
    <section class="band">${kpis([['Forme', sg(t.form), rr(x => x.form)], ['Série', streak(t.streak)], ['Points marqués', f1(t.pf), rr(x => x.pf)], ['Points encaissés', f1(t.pa), rr(x => x.pa, 1)], ['Attaque, pour 100 poss.', f1(t.ortg), rr(x => x.ortg)], ['Défense, pour 100 poss.', f1(t.drtg), rr(x => x.drtg, 1)], ['Rythme', f1(t.pace), rr(x => x.pace)]])}</section>
    <section class="band soft"><div class="head"><h2>Écart de points, match par match</h2>${legend()}</div><svg class="chart" id="ch"></svg><p class="note" style="margin-top:12px">${Math.abs(t.trend) < 2 ? 'L’équipe joue à son niveau habituel' : t.trend > 0 ? 'L’équipe est au-dessus de son niveau habituel' : 'L’équipe est en dessous de son niveau habituel'} : ${sg(t.l10diff)} sur 10 matchs, ${sg(t.diff)} sur la saison.</p></section>
    <section class="band"><h2 style="margin-bottom:8px">Effectif</h2>${table('ro', [{ h: 'Joueur', name: 1, v: p => playerLink(p, `${esc(p.pos)}${p.missed ? ` · absent depuis ${plural(p.missed, 'match')}` : ''}`) }, { h: 'MJ', v: p => p.avg.gp }, n('min', 'Min'), n('pts', 'Pts'), n('reb', 'Reb'), n('ast', 'Pas'), n('fgp', 'Tirs %'), n('tpp', '3 pts %'), { h: 'Forme', v: p => (p.regular ? formTag(p) : '–') }], roster)}</section>
    <section class="band soft"><div class="cols2"><div><h2 style="margin-bottom:14px">Derniers matchs</h2><div class="games">${t.games.slice(-4).reverse().map(x => dated(x.g)).join('')}</div></div><div><h2 style="margin-bottom:14px">Prochains matchs</h2>${next.length ? `<div class="games">${next.map(dated).join('')}</div>` : '<p class="note">Aucun match programmé.</p>'}</div></div></section>`,
  () => chart(document.getElementById('ch'), items, null, 'Écart de points de chaque match de la saison')];
}
const dated = g => `<div><p class="note" style="margin-bottom:4px">${day(g.date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>${gameCard(g)}</div>`;

function player(id) {
  const p = Object.hasOwn(L.players, id) ? L.players[id] : null;
  if (!p) return missing();
  const sub = k => `${f1(p.l5[k])} sur 5 matchs`;
  const s = (k, a) => ({ h: k, v: a });
  const cols = [{ h: 'Match', name: 1, v: x => `<a class="who" href="#match-${esc(x.g.id)}">${logo(x.opp)}<span><b>${x.home ? 'contre les' : 'chez les'} ${TEAMS[x.opp].name}</b><small>${day(x.g.date)} · ${x.win ? 'victoire' : 'défaite'}</small></span></a>` }, s('Min', x => x.min), s('Pts', x => x.pts), s('Reb', x => x.reb), s('Pas', x => x.ast), s('Int', x => x.stl), s('Ctr', x => x.blk), s('BP', x => x.to), s('Tirs', x => `${x.fgm}/${x.fga}`), s('3 pts', x => `${x.tpm}/${x.tpa}`), s('LF', x => `${x.ftm}/${x.fta}`), s('+/−', x => int(x.pm)), s('Éval.', x => f1(x.gs))];
  return [`<div class="hero band">${court}<div class="id">${face(p, 'big')}<div><h1>${esc(p.name)}</h1><p class="sub"><a href="#equipe-${p.team}" style="text-decoration:underline">${tname(p.team)}</a> · ${{ G: 'Arrière', PG: 'Meneur', SG: 'Arrière', F: 'Ailier', SF: 'Ailier', PF: 'Ailier fort', C: 'Pivot' }[p.pos] ?? esc(p.pos)}${p.missed ? ` · absent depuis ${plural(p.missed, 'match')}` : ''}</p></div></div></div>
    <section class="band">${kpis([['Forme', p.regular ? playerForm(p) : 'n. c.', p.regular ? `${sg(p.form)} d’évaluation` : 'Temps de jeu insuffisant'], ['Points', f1(p.avg.pts), sub('pts')], ['Rebonds', f1(p.avg.reb), sub('reb')], ['Passes', f1(p.avg.ast), sub('ast')], ['Tirs', pct(p.avg.fgp), pct(p.l5.fgp) + ' sur 5 matchs'], ['À trois points', pct(p.avg.tpp), pct(p.l5.tpp) + ' sur 5 matchs'], ['Lancers francs', pct(p.avg.ftp), `${p.avg.tot.ftm}/${p.avg.tot.fta}`], ['Minutes', f1(p.avg.min), plural(p.avg.gp, 'match')]])}</section>
    <section class="band soft"><h2 style="margin-bottom:16px">Régularité</h2><div class="filters"><label>Statistique<select id="pstat">${statOptions('pts')}</select></label><label>Seuil, au moins<input type="number" id="pmin" inputmode="numeric" min="1" max="150"></label></div><div id="pk"></div><div id="pc" style="margin-top:24px;min-height:240px"></div><div class="key2" style="margin-top:10px"><span><i style="background:var(--win)"></i>Seuil atteint</span><span><i style="background:var(--loss)"></i>Seuil manqué</span><span>– – Seuil</span></div></section>
    ${splits(p)}
    <section class="band"><h2 style="margin-bottom:8px">Tous ses matchs</h2>${table('lg', cols, [...p.log].reverse())}</section>`,
  () => playerReg(p)];
}

// Les 5 matchs de l'équipe avant celui affiché ; chacun ouvre sa feuille de match.
function previous(id, g) {
  const past = L.teams[id].games.filter(x => x.g.date < g.date).slice(-5).reverse();
  return past.length ? `<h3 class="prevh">Matchs précédents</h3><div class="prev">${past.map(x => `<a href="#match-${esc(x.g.id)}"><b><span class="${x.win ? 'v' : 'd'}">${x.win ? 'V' : 'D'}</span> ${x.f}-${x.c}</b>${x.home ? 'contre les' : 'chez les'} ${TEAMS[x.opp].name}<small>${day(x.g.date)}</small></a>`).join('')}</div>` : '';
}
/* ---------- Paris et projections ---------- */
const UNIT = { pts: 'points', reb: 'rebonds', ast: 'passes', tpm: 'à 3 pts', pra: 'pts+reb+pas' };
const minOdds = p => (p > 0 ? Math.ceil(100 / p) / 100 : null);
const upcoming = () => db.games.filter(g => g.state === 'pre' && g.counts && new Date(g.date) > Date.now() - 36e5);
const nextOf = id => { const g = db.games.find(x => x.state === 'pre' && (x.h === id || x.a === id) && new Date(x.date) > Date.now() - 36e5); return g && { g, opp: g.h === id ? g.a : g.h }; };
// Disponible : aucune blessure signalée et pas absent sans explication.
const free = (p, max = 3) => !db.injuries?.[p.id] && p.missed < max;
const chance = (id, opp, k, t) => { const q = project(M, id, opp, k); return q && atLeast(q, t); };

const facing = f => (f > 1.04 ? '<span class="tag up">Favorable</span>' : f < .96 ? '<span class="tag down">Difficile</span>' : '<span class="tag">Neutre</span>');
const half = t => `${t - 1},5`;
const betName = x => (x.k === 'win' ? '<b class="bet">Victoire</b>' : `<b class="bet">+ de ${half(x.t)} ${UNIT[x.k]}</b>`);
const betWho = (x, sub) => (x.k === 'win' ? teamLink(x.team, sub) : L.players[x.id] ? playerLink(L.players[x.id], sub) : '?');
const doubtText = id => { const d = doubts(db, L, id), n = o => d.filter(x => x.out === o).map(x => esc(x.p.name)).join(', '); return [n(true) && `sans ${n(true)}`, n(false) && `incertain : ${n(false)}`].filter(Boolean).join(', '); };
const warnOf = x => (x.k === 'win' ? doubtText(x.team) : status(x.id, x.team));

/* Joueurs en forme : ce qu'ils font sur 5 matchs, comparé à leur saison. */
const defOf = (p, opp, k) => defFactor(M, opp, p.pos, k);
const meanOf = (log, k) => log.reduce((a, l) => a + valueOf(l, k), 0) / log.length;
// Réguliers, présents récemment et non forfaits, dont l'équipe joue un de ces matchs.
const playing = gs => { const by = new Map(gs.flatMap(g => [[g.h, g], [g.a, g]])); return L.pl.filter(p => p.regular && p.missed < 3 && by.has(p.team) && !db.injuries?.[p.id]?.out).map(p => { const g = by.get(p.team); return { p, g, opp: g.h === p.team ? g.a : g.h }; }); };
const inForm = gs => playing(gs).filter(x => x.p.form >= 4).sort((a, b) => b.p.form - a.p.form);
function formCard({ p, g, opp }) {
  const top = Math.max(1, ...p.log.slice(-10).map(l => l.pts)), warn = status(p.id, p.team);
  const row = (k, n) => { const d = p.l5[k] - p.avg[k]; return `<div><dt>${n}</dt><dd>${f1(p.l5[k])}</dd><small class="${d >= .05 ? 'plus' : ''}">${Math.abs(d) < .05 ? '=' : sg(d)}</small></div>`; };
  return `<article class="form"><div class="head">${playerLink(p, `${g.a} à ${g.h}, ${hour(g.date)}`)}${formTag(p)}</div>${warn ? `<p class="warn">${warn}</p>` : ''}
    <dl>${row('pts', 'Points')}${row('reb', 'Rebonds')}${row('ast', 'Passes')}${row('tpm', '3 pts')}</dl>
    <div class="spark" role="img" aria-label="Points sur les 10 derniers matchs : ${p.log.slice(-10).map(l => l.pts).join(', ')}">${p.log.slice(-10).map((l, i, x) => `<i class="${i >= x.length - 5 ? 'on' : ''}" style="height:${Math.max(4, 100 * l.pts / top)}%"><b>${l.pts}</b></i>`).join('')}</div></article>`;
}
const formCards = (gs, n = 6) => { const x = inForm(gs); return x.length ? `<div class="forms swipe">${x.slice(0, n).map(formCard).join('')}</div>` : '<p class="note">Aucun joueur en grande forme pour ces matchs.</p>'; };
const FORM_NOTE = 'Moyennes sur 5 matchs, avec l’écart par rapport à la saison. Barres : points des 10 derniers matchs, les 5 plus récents en couleur.';
const onAdd = () => main.querySelectorAll('[data-add]').forEach(b => { b.onclick = () => { const [who, k, t] = b.dataset.add.split('|'); addLeg(who, k, t - .5, null); if (location.hash === '#paris') render(); else location.hash = 'paris'; requestAnimationFrame(() => { document.getElementById('mon-ticket')?.scrollIntoView(); document.getElementById(`odd-${mine.legs.length - 1}`)?.focus({ preventScroll: true }); }); }; });
const alerts = (g, q) => [[g.a, q.ba], [g.h, q.bh]].map(([id, tired]) => [tired && 'joue deux soirs de suite', doubtText(id)].filter(Boolean).map((x, i) => (i ? x : `${TEAMS[id].name} : ${x}`)).join(', ')).filter(Boolean).join('<br>');

const ST = { ok: ['up', 'Passé'], ko: ['down', 'Raté'], wait: ['', 'En attente'], void: ['', 'Annulé'] };
const stTag = st => `<span class="tag ${ST[st][0]}">${ST[st][1]}</span>`;
const legsOf = (e, legs) => legs.map(l => ({ ...l, ...settle(l, G, Date.now(), e.night) }));
const oddsOf = legs => (legs.every(l => l.o) ? legs.reduce((a, l) => a * l.o, 1) : null);
// Cote Betclic actuelle d'une victoire, tant que le match n'a pas commencé.
const betclicOf = l => { const g = G.get(l.g); return l.k === 'win' && g?.state === 'pre' && g.betclic ? (g.h === l.team ? g.betclic.h : g.betclic.a) : null; };
const ticketOf = (night, gs) => { const pub = H.findLast(e => e.night === night && e.wins); return { night, pub, skip: pub?.skip, ticket: teamTicket(pub?.wins ?? gs.map(winner).filter(Boolean)) }; };
// Pourquoi le site ne propose rien : l'avis du moment, ou celui figé avant la soirée.
const SKIP = { chances: p => `Les deux équipes les plus probables n’ont que ${pc(p)} de chances de gagner toutes les deux. Le site en demande au moins ${pc(TICKET_MIN)}.`, cote: (p, o) => `Betclic paie trop peu pour le risque : 10 € misés en rendent ${f2(10 * p * o)} € en moyenne.` };
function ticketCard(e) {
  const base = legsOf(e, e.ticket), open = base.every(l => l.k === 'win' && G.get(l.g)?.state === 'pre'), c = open ? ticketCheck(base, G) : { legs: base, p: base.reduce((a, l) => a * l.p, 1) };
  const { legs, p, odds: bc, skip } = c, st = settleTicket(legs), o = oddsOf(legs), off = skip || e.skip;
  return `<article class="ticket${off ? ' off' : ''}"><div class="head"><h3>${off ? `Pas de ticket pour le ${long(e.night)}` : `Soirée du ${long(e.night)}`}</h3>${off ? '' : stTag(st)}</div>${off ? `<p>${skip ? SKIP[skip](p, bc) : 'Avant la soirée, les chances ou la cote étaient trop basses. Cet avis est figé.'}</p><p class="note" style="margin-top:12px">Les deux victoires les plus probables, pour information :</p>` : ''}${legs.map(l => {
    const g = G.get(l.g), warn = l.st === 'wait' && warnOf(l);
    return `<div class="leg"><span>${betWho(l, g ? where(g) : 'Match déplacé')}${warn ? `<small class="warn">${warn}</small>` : ''}</span><span>${betName(l)}<small>${l.st === 'void' ? 'N’a pas joué' : l.value != null ? `<a class="link" href="#match-${esc(l.g)}">Réalisé : ${l.value}</a>` : `${pc(l.p)}${betclicOf(l) ? `, Betclic ${f2(betclicOf(l))}` : l.o ? `, cote ${f2(l.o)}` : ''}`}</small></span>${l.st === 'wait' ? '' : `<i class="dot ${l.st}" role="img" aria-label="${ST[l.st][1]}">${{ ok: '✓', ko: '✗', void: '–' }[l.st]}</i>`}</div>`;
  }).join('')}<p class="tot">Ensemble : <b>${pc(p)}</b> de chances${bc ? `, Betclic <b>${f2(bc)}</b>` : o ? `, cote du marché <b>${f2(o)}</b>` : ''}, cote minimale <b>${f2(minOdds(p))}</b></p>${bc && !off ? `<p>${vTag(verdict(p * bc))} Betclic paie assez pour ce risque.</p>` : ''}</article>`;
}
// Une soirée de vainqueurs : pas un combiné, chaque match compte seul.
function nightCard(e) {
  const legs = legsOf(e, e.wins), [w, n] = tally(legs.map(l => l.st));
  return `<article class="ticket"><div class="head"><h3>Soirée du ${day(e.night + 'T12:00', { weekday: 'long', day: 'numeric', month: 'long' })}</h3><span class="tag">${n ? `${w} sur ${n}` : 'En attente'}</span></div><p class="note">${e.skip ? 'Pas de ticket proposé. Pour information, ' : 'Ticket : '}${teamTicket(e.wins).map(l => TEAMS[l.team].name).join(' + ')} ${stTag(settleTicket(legsOf(e, teamTicket(e.wins))))}</p>${legs.map(l => {
    const g = G.get(l.g);
    return `<div class="leg"><span>${teamLink(l.team, g ? where(g) : 'Match déplacé')}</span><span><b class="bet">${pc(l.p)}</b><small>${l.value ? `<a class="link" href="#match-${esc(l.g)}">${l.value}</a>` : `cote ${f2(l.o)}${l.by === 'Betclic' ? ' Betclic' : ''}`}</small></span>${l.st === 'wait' ? '' : `<i class="dot ${l.st}" role="img" aria-label="${ST[l.st][1]}">${{ ok: '✓', ko: '✗', void: '–' }[l.st]}</i>`}</div>`;
  }).join('')}</article>`;
}
// Retour moyen pour 1 misé sur chaque pari réglé.
const money = legs => { const d = legs.filter(l => l.o && ['ok', 'ko'].includes(l.st)); return d.length ? d.reduce((a, l) => a + (l.st === 'ok' ? l.o : 0), 0) / d.length : null; };
// Bilan [passés, joués], sans les paris en attente ni annulés.
const tally = sts => [sts.filter(s => s === 'ok').length, sts.filter(s => s === 'ok' || s === 'ko').length];
function historyPage() {
  const all = [...H].reverse(), done = all.filter(e => e.wins), old = all.filter(e => e.ticket?.length > 1);
  const k = (h, legs) => { const [w, n] = tally(legs.map(l => l.st)), m = money(legs); return [h, n ? pc(w / n) : '–', n ? `${w} sur ${n}${m == null ? '' : `, 10 € misés en rendent ${f2(10 * m)}`}` : 'Premiers résultats à venir']; };
  const tk = tally(old.map(e => settleTicket(legsOf(e, e.ticket))));
  return `<div class="hero band">${court}<h1>Historique</h1><p class="sub">Les vainqueurs probables sont enregistrés avant les matchs, puis plus modifiés. Les erreurs restent affichées.</p></div>
    <section class="band"><div style="margin-bottom:24px">${tabs(BET_TABS, 'historique')}</div>${kpis([k('Vainqueurs probables', done.flatMap(e => legsOf(e, e.wins))), (() => { const s = tally(done.filter(e => !e.skip).map(e => settleTicket(legsOf(e, teamTicket(e.wins))))), no = done.filter(e => e.skip).length; return ['Tickets équipes', s[1] ? pc(s[0] / s[1]) : '–', (s[1] ? `${s[0]} sur ${s[1]} passés` : 'Premiers résultats à venir') + (no ? `, ${plural(no, 'soir')} sans ticket` : '')]; })(), k('Cotes Betclic généreuses', done.flatMap(e => legsOf(e, e.good))), ...(old.length ? [['Anciens tickets joueurs', tk[1] ? pc(tk[0] / tk[1]) : '–', tk[1] ? `${tk[0]} sur ${tk[1]} passés` : 'En attente']] : [])])}
      <p class="note" style="margin-top:14px">Attendez au moins une centaine de matchs avant de juger.</p>
      <h2 style="margin:36px 0 14px">Soirée par soirée</h2>${done.length ? `<div class="tickets">${done.map(nightCard).join('')}</div>` : '<p class="note">La première soirée sera enregistrée dans les 12 heures avant ses matchs.</p>'}</section>
    ${old.length ? `<section class="band soft"><h2>Anciens tickets joueurs</h2><p class="note" style="margin:8px 0 14px">Proposés le 29 décembre 2026, avant que le site ne laisse chacun composer ses paris sur les joueurs.</p><div class="tickets">${old.map(ticketCard).join('')}</div></section>` : ''}`;
}

/* Mon ticket : l'utilisateur recopie les lignes et cotes de son bookmaker. */
const VERDICT = { good: ['up', 'Intéressant'], edge: ['', 'Limite'], bad: ['down', 'À éviter'] };
const vTag = v => `<span class="tag ${VERDICT[v][0]}">${VERDICT[v][1]}</span>`;
let mine = { legs: [], total: null };
try { const m = JSON.parse(localStorage.getItem('ticket')); if (Array.isArray(m?.legs)) mine = m; } catch { /* stockage indisponible : le ticket vit le temps de la visite */ }
const keep = () => { try { localStorage.setItem('ticket', JSON.stringify(mine)); } catch { /* idem */ } };
const num = v => { const n = Number(String(v).trim().replace(',', '.')); return String(v).trim() !== '' && Number.isFinite(n) ? n : null; };
function addLeg(who, k, lineValue, odds) {
  const win = k === 'win', nx = win ? TEAMS[who] && nextOf(who) : L.players[who] && nextOf(L.players[who].team);
  if (!nx) return;
  mine.legs = [...mine.legs.filter(l => !((l.id ?? l.team) === who && l.k === k)), { ...(win ? { team: who } : { id: who }), k, line: lineValue, odds, g: nx.g.id }];
  mine.total = null; keep();
}
function myLegs() {
  mine.legs = mine.legs.filter(l => (l.k === 'win' ? TEAMS[l.team] : L.players[l.id] && RSTATS[l.k]) && G.get(l.g)?.state === 'pre');
  return mine.legs.map(l => {
    const g = G.get(l.g), team = l.team ?? L.players[l.id].team, home = g.h === team;
    if (l.k === 'win') {
      const m = marketHome(g.odds), q = predictGame(M, g).pHome;
      return { ...l, team, game: g, ref: home ? g.betclic?.h ?? g.odds?.h : g.betclic?.a ?? g.odds?.a, est: m == null ? blend(home ? q : 1 - q, implied(l.odds)) : home ? m : 1 - m };
    }
    const raw = chance(l.id, home ? g.a : g.h, l.k, need(l.line)), ref = g.props?.find(([id, k, t]) => id === l.id && k === l.k && t === need(l.line))?.[3];
    return { ...l, team, game: g, ref, est: raw == null ? null : blend(raw, implied(ref ?? l.odds)) };
  });
}
function calculator() {
  const legs = myLegs(), known = legs.filter(l => l.est != null), all = known.reduce((a, l) => a * l.est, 1);
  const product = legs.length && legs.every(l => l.odds) ? legs.reduce((a, l) => a * l.odds, 1) : null, total = mine.total ?? product;
  const same = new Set(legs.map(l => l.g)).size < legs.length;
  const ps = L.pl.filter(p => p.log.length >= 5 && nextOf(p.team)).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const rows = legs.map((l, i) => `<div class="leg"><span>${betWho(l, `${l.game.a} à ${l.game.h}, ${hour(l.game.date)}`)}${warnOf(l) ? `<small class="warn">${warnOf(l)}</small>` : ''}</span>
    <span>${l.k === 'win' ? betName(l) : `<b class="bet">+ de ${String(l.line).replace('.', ',')} ${UNIT[l.k]}</b>`}<small>${l.est == null ? 'Pas assez de matchs' : `${pc(l.est)}, minimum ${f2(minOdds(l.est))}`}</small></span><button type="button" class="btn x" data-del="${i}" aria-label="Retirer ce pari">×</button>
    <div class="legodd"><label for="odd-${i}">Ma cote</label><input id="odd-${i}" data-odd="${i}" inputmode="decimal" value="${l.odds ? f2(l.odds) : ''}" placeholder="${l.ref ? f2(l.ref) : '1,40'}">${l.odds && l.est != null ? vTag(verdict(l.est * l.odds)) : ''}</div></div>`).join('');
  return `<section class="band soft" id="mon-ticket"><h2>Vérifier mon ticket</h2><p class="note" style="margin:8px 0 18px">Entrez les cotes de votre bookmaker, Betclic ou autre : le site vous dit si elles valent le coup.</p>
    <div class="cols2"><form id="legform" class="legform"><label>Joueur ou équipe<input id="lp" list="lplist" autocomplete="off" placeholder="Bane, Spurs…" required><datalist id="lplist">${ps.map(p => `<option value="${esc(p.name)}">${p.team}</option>`).join('')}${Object.keys(TEAMS).filter(id => nextOf(id)).map(id => `<option value="${TEAMS[id].name}">équipe</option>`).join('')}</datalist></label><label>Pari<select id="lk">${options([...Object.entries(RSTATS).map(([k, [l]]) => [k, l]), ['win', 'Victoire de l’équipe']], 'pts')}</select></label>
      <label>Plus de<input id="ll" inputmode="decimal" placeholder="4,5"></label><label>Ma cote<input id="lo" inputmode="decimal" placeholder="1,40"></label><button class="btn main">Ajouter au ticket</button><p class="note" id="lerr" role="alert"></p></form>
    <article class="ticket"><div class="head"><h3>Mon ticket</h3>${known.length && total ? vTag(verdict(all * total)) : ''}</div>${rows || '<p class="note" style="padding:12px 0">Aucun pari pour l’instant.</p>'}
      ${legs.length ? `<div class="legsum"><label>Cote totale<input id="lt" inputmode="decimal" value="${total ? f2(total) : ''}" placeholder="2,10"></label><p>Chances : <b>${pc(all)}</b><br>Cote minimale : <b>${f2(minOdds(all))}</b></p></div>
      <p class="note">${!total ? 'Entrez les cotes pour obtenir un avis.' : `Pour 10 € misés, vous récupérez en moyenne ${f2(10 * all * total)} € sur la durée.`}${same ? ' Attention : des paris du même match sont liés, l’estimation est moins fiable.' : ''}${known.length < legs.length ? ' Un joueur a trop peu joué pour être estimé.' : ''}</p>` : ''}</article></div></section>`;
}
function bindCalculator(redraw) {
  const $ = id => document.getElementById(id);
  const fresh = id => { redraw(); $(id)?.focus({ preventScroll: true }); };
  $('legform').onsubmit = e => {
    e.preventDefault();
    const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
    const win = $('lk').value === 'win', q = norm($('lp').value), all = win ? Object.keys(TEAMS).filter(id => nextOf(id)).map(id => ({ id, name: TEAMS[id].name })) : L.pl.filter(p => nextOf(p.team) && p.log.length >= 5), hit = all.filter(p => norm(p.name) === q), near = hit.length ? hit : all.filter(p => norm(p.name).includes(q));
    const l = win ? .5 : num($('ll').value), o = $('lo').value.trim() ? num($('lo').value) : null;
    $('lerr').textContent = near.length !== 1 ? (near.length ? 'Plusieurs noms correspondent : choisissez dans la liste.' : win ? 'Équipe introuvable, ou sans match à venir.' : 'Joueur introuvable, ou sans match à venir. Pour une équipe, choisissez « Victoire de l’équipe ».') : l == null || l < 0 || l > 150 ? 'La ligne doit être un nombre, par exemple 4,5.' : $('lo').value.trim() && !(o > 1 && o <= 1000) ? 'La cote doit être supérieure à 1, par exemple 1,40.' : '';
    if ($('lerr').textContent) return;
    addLeg(near[0].id, $('lk').value, l, o); fresh('lp');
  };
  main.querySelectorAll('[data-del]').forEach(b => { b.onclick = () => { mine.legs.splice(Number(b.dataset.del), 1); mine.total = null; keep(); fresh('lp'); }; });
  $('lk').onchange = () => { $('ll').disabled = $('lk').value === 'win'; };
  main.querySelectorAll('[data-odd]').forEach(b => { b.onchange = () => { const v = num(b.value); mine.legs[b.dataset.odd].odds = v > 1 && v <= 1000 ? v : null; mine.total = null; keep(); fresh(b.id); }; });
  if ($('lt')) $('lt').onchange = e => { const v = num(e.target.value); mine.total = v > 1 ? v : null; keep(); fresh('lt'); };
}

// Forme, saison et régularité de tous les joueurs de la soirée, pour une statistique.
function formTable(gs) {
  const k = ui.fstat, rows = playing(gs.filter(g => !ui.fgame || g.id === ui.fgame)).map(x => ({ ...x, l5: meanOf(x.p.log.slice(-5), k), avg: meanOf(x.p.log, k), floor: floor80(x.p.log.slice(-10), k), f: defOf(x.p, x.opp, k) })).filter(x => x.l5 > x.avg).sort((a, b) => (b.l5 - b.avg) - (a.l5 - a.avg));
  return [rows.length, table('ft', [{ h: 'Joueur', name: 1, v: x => playerLink(x.p, status(x.p.id, x.p.team) || undefined) }, { h: '5 derniers', v: x => `<b class="rate">${f1(x.l5)}</b>` }, { h: 'Saison', v: x => f1(x.avg) }, { h: 'Écart', v: x => sg(x.l5 - x.avg) },
    { h: 'Dernier match', v: x => valueOf(x.p.log.at(-1), k) }, { h: '8 fois sur 10', t: 'Total atteint ou dépassé dans au moins 8 de ses 10 derniers matchs', v: x => (x.floor == null ? '–' : `${x.floor}+`) }, { h: 'Minutes', t: 'Moyenne sur 5 matchs', v: x => f1(x.p.l5.min) }, { h: 'Défense adverse', t: 'Ce que l’adversaire concède à son poste', v: x => facing(x.f) },
    { h: 'Match', v: x => `<a class="link" href="#match-${esc(x.g.id)}">${x.g.a} à ${x.g.h}, ${hour(x.g.date)}</a>` }], rows.slice(0, ui.fmore ? 60 : 12))];
}
function winTable(gs) {
  const w = new Map(gs.map(g => [g.id, winner(g)])), on = f => g => (w.get(g.id) ? f(w.get(g.id), g) : '–'), has = gs.some(g => g.betclic);
  return table('pk2', [{ h: 'Match', name: 1, v: g => `<a class="who" href="#match-${esc(g.id)}"><span><b>${TEAMS[g.a].name} à ${TEAMS[g.h].name}</b><small>${hour(g.date)}</small></span></a>` },
    { h: 'Vainqueur probable', v: on(x => `<b>${TEAMS[x.team].name}</b>`) }, { h: 'Chances', v: on(x => `<b class="rate">${pc(x.p)}</b>`) }, { h: 'Cote minimale', t: 'En dessous, le pari est perdant en moyenne', v: on(x => f2(minOdds(x.p))) },
    ...(has ? [{ h: 'Betclic ext. / dom.', v: g => (g.betclic ? `${f2(g.betclic.a)} / ${f2(g.betclic.h)}` : '–') }, { h: 'Bonne cote', t: 'Betclic paie plus que ce que vaut l’équipe selon le marché', v: g => bargains(g).map(x => `<span class="tag up">${TEAMS[x.team].name} à ${f2(x.o)}</span>`).join('') || 'Aucune' }] : [{ h: 'Marché ext. / dom.', t: 'Cotes DraftKings', v: g => `${f2(g.odds?.a)} / ${f2(g.odds?.h)}` }]),
    { h: 'Ma cote', v: on(x => `<button type="button" class="btn add" data-add="${x.team}|win|1" aria-label="Vérifier la victoire des ${TEAMS[x.team].name} avec ma cote">Vérifier</button>`) },
    { h: 'Forme ext. / dom.', t: 'Bilan sur les 10 derniers matchs', v: g => `${L.teams[g.a].l10} / ${L.teams[g.h].l10}` }, { h: 'Handicap dom.', v: g => (g.odds?.spread == null ? '–' : sg(g.odds.spread)) }, { h: 'Ligne de points', v: g => f1(g.odds?.total) },
    { h: 'À surveiller', v: g => alerts(g, predictGame(M, g)) || '–' }], gs);
}
function bets() {
  const up = upcoming(), gs = up.filter(g => evening(g.date) === evening(up[0].date)), tr = db.track;
  if (!gs.length) return '<p class="wait">Aucun match de saison régulière à venir pour le moment.</p>';
  if (!gs.some(g => g.id === ui.fgame)) ui.fgame = '';
  const night = evening(gs[0].date), tk = ticketOf(night, gs), pub = tk.pub, bt = tr?.ticket, ev = tr?.every;
  const [n, ft] = formTable(gs), has = gs.some(g => g.betclic);
  return [`<div class="hero band">${court}<h1>Prédictions, soirée du ${long(night)}</h1><p class="sub">Un ticket d’équipes et les joueurs en grande forme, sur ${plural(gs.length, 'match')}.</p></div>
    ${jump([['s-ticket', 'Ticket'], ['s-forme', 'Joueurs en forme'], ['s-stat', 'Par statistique'], ['s-win', 'Victoires'], ['mon-ticket', 'Vérifier mon ticket']])}
    <section class="band soft" id="s-ticket"><div class="head"><h2>Ticket équipes</h2>${tabs(BET_TABS, 'paris')}</div><div class="cols2">${tk.ticket.length > 1 ? ticketCard(tk) : '<p class="note">Les cotes de la soirée ne sont pas encore publiées.</p>'}<div><p>Les deux victoires les plus probables de la soirée, seulement si elles ont ensemble au moins ${pc(TICKET_MIN)} de chances et si Betclic paie assez. ${pub ? `Enregistré le ${day(pub.at, { day: 'numeric', month: 'long' })} à ${hour(pub.at)} et figé depuis.` : 'Version provisoire, figée dans les 12 heures avant le premier match.'}</p>${ev?.n && bt.n ? `<p style="margin-top:12px">Rejoué depuis le début de la saison avec la règle des ${pc(TICKET_MIN)} : ${plural(bt.n, 'soir')} joués, ${pc(bt.hit / bt.n)} de tickets passés, ${f2(10 * bt.back / bt.n)} € rendus pour 10 € misés, aux cotes du marché. En jouant les ${ev.n} soirs : ${pc(ev.hit / ev.n)} et ${f2(10 * ev.back / ev.n)} €. C’est trop peu de soirs pour promettre un gain.</p>` : ''}<p style="margin-top:12px">Ne le jouez que si la cote totale de votre bookmaker atteint la cote minimale.${db.betclicAt ? ` Cotes Betclic relevées à ${hour(db.betclicAt)}.` : ''}</p></div></div></section>
    <section class="band" id="s-forme"><div class="head"><h2>Joueurs en grande forme</h2><span class="note">${plural(inForm(gs).length, 'joueur')}</span></div>${formCards(gs, 30)}<p class="note" style="margin-top:14px">${FORM_NOTE}</p></section>
    <section class="band soft" id="s-stat"><h2>Par statistique</h2><div class="filters" style="margin-top:14px"><label>Statistique<select id="fstat">${statOptions(ui.fstat)}</select></label><label>Match<select id="fgame">${options([['', 'Toute la soirée'], ...gs.map(g => [g.id, `${TEAMS[g.a].name} à ${TEAMS[g.h].name}`])], ui.fgame)}</select></label></div>
      ${n ? ft : '<p class="wait">Aucun joueur au-dessus de sa moyenne avec ces filtres.</p>'}
      <div class="head" style="margin-top:16px"><p class="note">Joueurs à 20 minutes ou plus, au-dessus de leur moyenne sur 5 matchs. Une bonne série retombe souvent : comparez toujours avec la saison et avec la colonne « 8 fois sur 10 ».</p>${n > 12 && !ui.fmore ? '<button class="btn" id="fmore">Afficher plus de joueurs</button>' : ''}</div></section>
    <section class="band" id="s-win"><h2 style="margin-bottom:14px">Victoires</h2>${winTable(gs)}
      <p class="note" style="margin-top:14px">${has ? `Cotes Betclic relues ${db.betclicAt ? `à ${hour(db.betclicAt)}` : 'récemment'} : vérifiez-les avant de jouer. ` : ''}Les chances viennent du marché, marge retirée${tr?.games ? ` : cette saison, son favori a gagné ${pc(tr.market / tr.games)} du temps` : ''}. Une équipe en forme n’est pas forcément un bon pari : sa cote baisse aussi.</p></section>
    ${calculator()}
    <section class="band"><div class="cols2"><div><h2>Avant de miser</h2><p style="margin-top:12px">Un pari probable n’est pas un pari rentable. Rejoués avec de vraies cotes, 22 490 paris sur les joueurs, d’octobre au 28 décembre 2026, auraient rendu en moyenne 92 € pour 100 € misés.</p><p style="margin-top:12px">Combiner fait vite chuter les chances : trois choix à 70 % ne passent ensemble que 34 % du temps. Et la marge du bookmaker s’applique à chaque pari ajouté.</p></div>
      <div><h2>Limites</h2><p style="margin-top:12px">Le site ne connaît ni les rotations annoncées à la dernière minute, ni les consignes du coach, ni l’effet du forfait d’un coéquipier. Vérifiez les compositions juste avant le match.</p><p style="margin-top:12px">Les jeux d’argent sont interdits aux moins de 18 ans et peuvent rendre dépendant. Aide gratuite et anonyme : Joueurs Info Service, 09 74 75 13 13.</p></div></div></section>`, () => {
    bindCalculator(() => { const y = scrollY; render(); scrollTo(0, y); });
    onAdd();
    for (const id of ['fstat', 'fgame']) document.getElementById(id).onchange = e => { ui[id] = e.target.value; ui.fmore = false; const y = scrollY; render(); scrollTo(0, y); document.getElementById(id).focus({ preventScroll: true }); };
    document.getElementById('fmore')?.addEventListener('click', () => { ui.fmore = true; const y = scrollY; render(); scrollTo(0, y); });
  }];
}

/* Compléments de l'avant-match */
function context(g) {
  const q = predictGame(M, g), m = marketHome(g.odds), o = g.odds;
  const rest = id => { const l = L.teams[id].games.at(-1); if (!l) return '–'; const d = Math.round((Date.parse(evening(g.date)) - Date.parse(evening(l.g.date))) / 864e5) - 1; return d <= 0 ? 'Aucun' : plural(d, 'jour'); };
  return `<section class="band">${kpis([
    ...(m == null ? [] : [['Favori du marché', pc(Math.max(m, 1 - m)), `${TEAMS[m >= .5 ? g.h : g.a].name}, cote ${f2(m >= .5 ? o.h : o.a)}`]]),
    ...(o?.total ? [['Ligne de points', f1(o.total), `handicap ${TEAMS[g.h].name} ${o.spread == null ? '–' : sg(o.spread)}`]] : []),
    ['Notre projection', `${Math.round(q.away)}-${Math.round(q.home)}`, `total ${Math.round(q.total)}, sans compter les blessures`],
    [`${TEAMS[g.a].name} à l’extérieur`, L.teams[g.a].away, `repos : ${rest(g.a).toLowerCase()}`], [`${TEAMS[g.h].name} à domicile`, L.teams[g.h].home, `repos : ${rest(g.h).toLowerCase()}`]])}</section>`;
}
function gameForm(g) {
  return `<section class="band" id="m-forme" style="padding-top:0"><h2 style="margin-bottom:14px">Joueurs en grande forme</h2>${formCards([g])}<p class="note" style="margin-top:12px">${FORM_NOTE}</p></section>`;
}
function projections(g) {
  const side = (id, opp) => {
    const ps = L.pl.filter(p => p.team === id && !db.injuries?.[p.id]?.out && p.missed < 10).map(p => ({ p, q: Object.fromEntries(['pts', 'reb', 'ast', 'tpm', 'pra'].map(k => [k, project(M, p.id, opp, k)])), vs: average(p.log.filter(l => l.opp === opp)) })).filter(x => x.q.pts).sort((a, b) => b.q.pts.min - a.q.pts.min).slice(0, 9);
    const c = (k, h) => ({ h, v: x => f1(x.q[k].mean) });
    return `<div>${table('j' + id, [{ h: TEAMS[id].name, name: 1, v: x => playerLink(x.p, status(x.p.id, id) || esc(x.p.pos)) }, { h: 'Min', v: x => f1(x.q.pts.min) }, c('pts', 'Pts'), c('reb', 'Reb'), c('ast', 'Pas'), c('tpm', '3 pts'), c('pra', 'P+R+P'), { h: `Pts vs ${opp}`, t: 'Points par match contre cette équipe cette saison', v: x => (x.vs.gp ? `${f1(x.vs.pts)} (${x.vs.gp})` : '–') }], ps)}</div>`;
  };
  return `<section class="band soft" id="m-proj"><h2>Projection des joueurs</h2><p class="note" style="margin:8px 0 14px">Ce que le modèle attend de chacun pour ce match. La dernière colonne donne ses points contre cet adversaire, avec le nombre de matchs.</p><div class="cols2 tight">${side(g.a, g.h)}${side(g.h, g.a)}</div></section>`;
}
function defence(g) {
  const POS = { G: 'Arrières', F: 'Ailiers', C: 'Pivots' };
  const val = (id, p, k) => { const a = M.teams[id].allow[p]; return a ? a[k] / a.n : null; };
  const side = id => `<div>${table('d' + id, [{ h: `Les ${TEAMS[id].name} concèdent aux`, name: 1, v: p => `<b>${POS[p]}</b>` }, ...[['pts', 'Pts'], ['reb', 'Reb'], ['ast', 'Pas'], ['tpm', '3 pts']].map(([k, h]) => ({ h, v: p => {
    const v = val(id, p, k), r = 1 + L.list.filter(t => val(t.id, p, k) < v).length;
    return v == null ? '–' : `${f1(v)} <span class="rk ${r >= 21 ? 'soft-d' : r <= 10 ? 'hard-d' : ''}">${r}${r === 1 ? 're' : 'e'}</span>`;
  } }))], ['G', 'F', 'C'])}</div>`;
  return `<section class="band" id="m-def" style="padding-bottom:0"><h2>Défense selon le poste adverse</h2><p class="note" style="margin:8px 0 14px">Total concédé par match à tous les joueurs du poste, et rang dans la ligue. La 1re défense concède le moins, la 30e le plus. En bleu, les 10 plus perméables ; en orange, les 10 plus solides.</p><div class="cols2">${side(g.a)}${side(g.h)}</div></section>`;
}
// Fiche joueur : moyennes selon les circonstances.
function splits(p) {
  const prev = new Map(L.teams[p.team].games.map((x, i, a) => [x.g.id, i && Date.parse(x.g.date) - Date.parse(a[i - 1].g.date) < 1.4 * 864e5]));
  const nx = nextOf(p.team);
  const rows = [['Saison', p.log], ['À domicile', p.log.filter(l => l.home)], ['À l’extérieur', p.log.filter(l => !l.home)], ['En victoire', p.log.filter(l => l.win)], ['En défaite', p.log.filter(l => !l.win)], ['Deuxième match en deux soirs', p.log.filter(l => prev.get(l.g.id))], ...(nx ? [[`Contre les ${TEAMS[nx.opp].name}, prochain adversaire`, p.log.filter(l => l.opp === nx.opp)]] : [])].map(([h, l]) => ({ h, s: average(l) }));
  const c = (k, h) => ({ h, v: r => f1(r.s[k]) });
  return `<section class="band" style="padding-bottom:0"><h2 style="margin-bottom:8px">Selon les circonstances</h2>${table('sp', [{ h: 'Situation', name: 1, v: r => `<b>${r.h}</b>` }, { h: 'MJ', v: r => r.s.gp }, c('min', 'Min'), c('pts', 'Pts'), c('reb', 'Reb'), c('ast', 'Pas'), c('pra', 'P+R+P'), c('tpm', '3 pts'), c('fgp', 'Tirs %')], rows)}</section>`;
}

/* ---------- Régularité ---------- */
const RSTATS = { pts: ['Points', 20], reb: ['Rebonds', 8], ast: ['Passes décisives', 6], tpm: ['Tirs à trois points réussis', 3], pra: ['Points + rebonds + passes', 30] };
const options = (list, cur) => list.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('');
const statOptions = cur => options(Object.entries(RSTATS).map(([k, [l]]) => [k, l]), cur);
const readMin = (v, old) => { const n = Math.round(Number(v)); return v !== '' && n >= 1 && n <= 150 ? n : old; };
const strip = (log, k, min) => `<span class="marks">${log.map(l => { const v = valueOf(l, k); return `<a class="${v >= min ? 'ok' : ''}" href="#match-${esc(l.g.id)}" title="${day(l.g.date)}, ${TEAMS[l.opp].name}">${v}</a>`; }).join('')}</span>`;

function regRows() {
  const next = {};
  for (const g of db.games) if (g.state !== 'post' && new Date(g.date) > Date.now() - 4 * 36e5) { next[g.h] ??= { g, opp: g.a, home: true }; next[g.a] ??= { g, opp: g.h, home: false }; }
  const first = Object.values(next).map(x => x.g.date).sort()[0];
  const rows = L.pl.filter(p => p.regular && p.log.length >= 5 && (!ui.rteam || p.team === ui.rteam) && (!ui.rday || (next[p.team] && evening(next[p.team].g.date) === evening(first)))).map(p => {
    const log = p.log.slice(-ui.rspan), vals = log.map(l => valueOf(l, ui.rstat));
    return { p, log, ...hits(log, ui.rstat, ui.rmin), avg: vals.reduce((a, b) => a + b, 0) / vals.length, lo: Math.min(...vals), hi: Math.max(...vals), next: next[p.team], est: next[p.team] && free(p, 99) ? chance(p.id, next[p.team].opp, ui.rstat, ui.rmin) : null };
  }).filter(r => r.hit);
  const cols = [{ k: 'name', h: 'Joueur', name: 1, get: r => r.p.name, v: r => playerLink(r.p, `${r.p.team} · ${status(r.p.id, r.p.team) || esc(r.p.pos)}`) },
    { k: 'rate', h: 'Réussite', get: r => r.rate + r.avg / 1e4, v: r => `<b class="rate">${r.hit}/${r.n}</b> <span class="pc">${Math.round(100 * r.rate)} %</span>` },
    { k: 'avg', h: 'Moyenne', get: r => r.avg, v: r => f1(r.avg) }, { k: 'lo', h: 'Min.', t: 'Plus petit total sur la période', get: r => r.lo, v: r => r.lo }, { k: 'hi', h: 'Max.', t: 'Plus grand total sur la période', get: r => r.hi, v: r => r.hi },
    { k: 'est', h: 'Estimation', t: 'Probabilité estimée d’atteindre le seuil au prochain match', get: r => r.est, v: r => pc(r.est) },
    { h: '10 derniers, du plus ancien au plus récent', v: r => strip(r.log.slice(-10), ui.rstat, ui.rmin) },
    { h: 'Prochain match', v: r => (r.next ? `<a class="link" href="#match-${esc(r.next.g.id)}">${day(r.next.g.date)}, ${r.next.home ? 'contre' : 'à'} ${r.next.opp}</a>` : '–') }];
  const all = sorted(rows, cols, ui.rsort), box = document.getElementById('rrows');
  box.innerHTML = all.length ? table('rt', cols, all.slice(0, 60), ui.rsort, r => (db.injuries?.[r.p.id]?.out ? 'off' : '')) + (all.length > 60 ? `<p class="note" style="margin-top:14px">60 premiers sur ${all.length} joueurs. Montez le seuil ou choisissez une équipe pour affiner.</p>` : '') : '<p class="wait">Aucun joueur régulier n’atteint ce seuil. Essayez un seuil plus bas.</p>';
  if (all.length) onSort('rt', 'rsort', cols, regRows);
}
function regularity() {
  return [`<section class="band">${tabs(PLAYER_TABS, 'regularite', 'slim')}<h1>Régularité</h1><p class="note" style="margin:10px 0 20px">Combien de fois chaque joueur atteint le seuil choisi. Une ligne de pari à 19,5 correspond au seuil 20. Joueurs à au moins 20 minutes par match.</p><div class="filters">
    <label>Statistique<select id="rstat">${statOptions(ui.rstat)}</select></label>
    <label>Seuil, au moins<input type="number" id="rmin" inputmode="numeric" min="1" max="150" value="${ui.rmin}"></label>
    ${more(`<label>Période<select id="rspan">${options([[5, '5 derniers matchs'], [10, '10 derniers matchs'], [20, '20 derniers matchs'], [100, 'Saison']], ui.rspan)}</select></label>
    <label>Équipe<select id="rteam">${options([['', 'Toutes'], ...Object.keys(TEAMS).map(t => [t, tname(t)]).sort((a, b) => a[1].localeCompare(b[1], 'fr'))], ui.rteam)}</select></label>
    <label>Calendrier<select id="rday">${options([['', 'Tous les joueurs'], ['1', 'Prochaine soirée']], ui.rday)}</select></label>`)}</div><div id="rrows"></div></section>`, () => {
    const $ = id => document.getElementById(id);
    $('rstat').onchange = e => { ui.rstat = e.target.value; ui.rmin = $('rmin').value = RSTATS[ui.rstat][1]; regRows(); };
    $('rmin').oninput = e => { ui.rmin = readMin(e.target.value, ui.rmin); regRows(); };
    $('rspan').onchange = e => { ui.rspan = Number(e.target.value); regRows(); };
    for (const id of ['rteam', 'rday']) $(id).onchange = e => { ui[id] = e.target.value; regRows(); };
    regRows();
  }];
}
// Section d'une fiche joueur : seuil réglable, taux par période et graphique.
function playerReg(p) {
  const start = k => Math.max(1, Math.floor(p.log.reduce((s, l) => s + valueOf(l, k), 0) / p.log.length));
  if (ui.pid !== p.id) Object.assign(ui, { pid: p.id, pstat: 'pts', pmin: start('pts') });
  const $ = id => document.getElementById(id);
  const draw = () => {
    const k = ui.pstat, m = ui.pmin, nx = nextOf(p.team), est = nx && !db.injuries?.[p.id]?.out ? chance(p.id, nx.opp, k, m) : null, r = (l, log) => { const h = hits(log, k, m); return [l, h.n ? `${h.hit}/${h.n}` : '–', h.n ? `${Math.round(100 * h.rate)} % des matchs` : 'Aucun match']; };
    $('pk').innerHTML = kpis([r('5 derniers', p.log.slice(-5)), r('10 derniers', p.log.slice(-10)), r('Saison', p.log), r('À domicile', p.log.filter(l => l.home)), r('À l’extérieur', p.log.filter(l => !l.home)), ...(nx && est != null ? [['Prochain match', pc(est), `estimés ${nx.g.h === p.team ? 'contre les' : 'chez les'} ${TEAMS[nx.opp].name}, cote minimale ${f2(minOdds(est))}${status(p.id, p.team) ? '. Joueur incertain' : ''}`]] : [])]);
    $('pc').innerHTML = '<svg class="chart"></svg>';
    chart($('pc').firstChild, p.log.map(x => ({ v: valueOf(x, k), win: valueOf(x, k) >= m, date: x.g.date, id: x.g.id, tip: `${day(x.g.date)} · ${x.home ? 'contre les' : 'chez les'} ${TEAMS[x.opp].name} : ${x.pts} pts, ${x.reb} reb, ${x.ast} pas, ${x.tpm} à trois points` })), m, `${RSTATS[k][0]} à chaque match`);
  };
  $('pstat').onchange = e => { ui.pstat = e.target.value; ui.pmin = $('pmin').value = start(ui.pstat); draw(); };
  $('pmin').oninput = e => { ui.pmin = readMin(e.target.value, ui.pmin); draw(); };
  $('pmin').value = ui.pmin; $('pstat').value = ui.pstat;
  draw();
}
// Avant-match : ce que chaque joueur disponible atteint au moins 8 fois sur 10.
function safe(id) {
  const ps = L.pl.filter(p => p.team === id && p.log.length >= 5 && !db.injuries?.[p.id]?.out && p.missed < 10).sort((a, b) => b.l10.min - a.l10.min).slice(0, 8);
  const c = (k, h) => ({ h, v: p => floor80(p.log.slice(-10), k) });
  return `<div>${table('s' + id, [{ h: TEAMS[id].name, name: 1, v: p => playerLink(p, status(p.id, id) || esc(p.pos)) }, c('pts', 'Pts'), c('reb', 'Reb'), c('ast', 'Pas'), c('tpm', '3 pts')], ps)}</div>`;
}

const PARTS = { Ankle: 'cheville', Knee: 'genou', Foot: 'pied', Toe: 'orteil', Hamstring: 'ischio-jambiers', Calf: 'mollet', Achilles: 'tendon d’Achille', Back: 'dos', Shoulder: 'épaule', Hand: 'main', Finger: 'doigt', Thumb: 'pouce', Wrist: 'poignet', Elbow: 'coude', Hip: 'hanche', Groin: 'aine', Quadriceps: 'quadriceps', Thigh: 'cuisse', Leg: 'jambe', Illness: 'malade', Concussion: 'commotion', Head: 'tête', Neck: 'cou', Ribs: 'côtes', Rib: 'côte', Rest: 'repos', Personal: 'raison personnelle', Abdomen: 'abdomen', Eye: 'œil', Nose: 'nez', Arm: 'bras', 'Lower Leg': 'jambe', Pectoral: 'pectoral', Forearm: 'avant-bras' };
// Blessure connue du joueur, en clair ; vide s'il est disponible.
function status(id, team) {
  const i = db.injuries?.[id];
  if (!i || i.team !== team) return '';
  const part = PARTS[i.part] ? ` (${PARTS[i.part]})` : '';
  const back = i.out && i.back > key(Date.now()) ? `, retour estimé le ${day(i.back + 'T12:00')}` : '';
  return (i.out ? 'Forfait' : 'Incertain') + part + back;
}
// Avant-match : les deux équipes puis leurs joueurs, sur la même période au choix.
function preview(g, bare = false) {
  const N = { l1: 1, l5: 5, l10: 10, avg: Infinity }[ui.gspan];
  const sides = [g.a, g.h].map(id => ({ t: L.teams[id], s: teamSpan(L.teams[id].games.slice(-N)) })), [A, H] = sides;
  // [libellé, valeur, format, +1 si plus haut est mieux, -1 si plus bas, 0 si neutre]
  const rows = [['Bilan', s => s.pct, s => `${s.w}-${s.l}`, 1], ['Points marqués', s => s.pf, f1, 1], ['Points encaissés', s => s.pa, f1, -1], ['Écart moyen', s => s.diff, sg, 1], ['Attaque pour 100 possessions', s => s.ortg, f1, 1], ['Défense pour 100 possessions', s => s.drtg, f1, -1], ['Rythme', s => s.pace, f1, 0], ['Total de points par match', s => s.pf + s.pa, f1, 0], ['Handicap couvert', s => (s.ats[1] ? s.ats[0] / s.ats[1] : null), s => rate(s.ats), 1], ['Total au-dessus de la ligne', s => (s.over[1] ? s.over[0] / s.over[1] : null), s => rate(s.over), 0],
    ['Rebonds', s => s.reb, f1, 1], ['Passes décisives', s => s.ast, f1, 1], ['Ballons perdus', s => s.to, f1, -1], ['Adresse aux tirs', s => s.fgp, pct, 1], ['Adresse à trois points', s => s.tpp, pct, 1]];
  const duel = rows.map(([h, get, fmt, dir]) => {
    const a = get(A.s), b = get(H.s), txt = (s, v) => (fmt === f1 || fmt === sg || fmt === pct ? fmt(v) : fmt(s));
    const win = a == null || b == null ? 0 : Math.sign(a - b) * dir;
    return `<tr><td class="${win > 0 ? 'best' : ''}">${txt(A.s, a)}</td><th scope="row">${h}</th><td class="${win < 0 ? 'best' : ''}">${txt(H.s, b)}</td></tr>`;
  }).join('');
  const h2h = A.t.games.filter(x => x.opp === g.h);
  const cols = PCOLS(ui.gspan).filter(c => !['ts', 'gs', 'fga', 'tpa', 'fta', 'dd', 'pra'].includes(c.k));
  cols[0].v = p => playerLink(p, status(p.id, p.team) || (p.missed ? `${esc(p.pos)} · absent depuis ${plural(p.missed, 'match')}` : esc(p.pos)));
  const block = ({ t }) => {
    const ps = L.pl.filter(p => p.team === t.id && !(db.injuries?.[p.id] && db.injuries[p.id].team !== t.id)).sort((a, b) => b[ui.gspan].min - a[ui.gspan].min);
    const unseen = Object.entries(db.injuries ?? {}).filter(([id, i]) => i.team === t.id && L.players[id]?.team !== t.id);
    return `<section class="band" id="${bare ? 'p' : 'm'}-${t.id}" style="padding-bottom:0"><div class="head">${teamLink(t.id, `${t.w}-${t.l}, ${t.rank}${t.rank === 1 ? 're' : 'e'} à l’${t.conf}`)}<span>${t.l10} sur 10 matchs ${wl(t.last)}</span></div>${previous(t.id, g)}${table('p' + t.id, cols, ps, null, p => (db.injuries?.[p.id]?.out ? 'off' : ''))}${unseen.length ? `<p class="note" style="margin-top:12px">Pas encore vus avec l’équipe cette saison : ${unseen.map(([id, i]) => `${esc(i.name)} (${status(id, t.id).toLowerCase()})`).join(' ; ')}.</p>` : ''}</section>`;
  };
  const label = { l1: 'Dernier match', l5: '5 derniers matchs', l10: '10 derniers matchs', avg: 'Saison' };
  return [`${bare ? '' : `<div class="hero band">${court}<h1>${TEAMS[g.a].name} chez les ${TEAMS[g.h].name}</h1><p class="sub">${long(g.date)} à ${hour(g.date)}, heure locale.${g.note ? ' ' + esc(g.note) + '.' : ''}</p></div>
    ${jump([['m-forme', 'En forme'], ['m-duel', 'Face à face'], ['m-reg', 'Régularité'], ['m-proj', 'Projections'], ['m-def', 'Défense'], ['m-' + g.a, TEAMS[g.a].name], ['m-' + g.h, TEAMS[g.h].name]])}`}
    ${context(g)}${gameForm(g)}
    <section class="band soft" id="m-duel"><div class="head"><h2>Face à face</h2><div class="seg" role="group" aria-label="Période">${Object.entries(label).map(([k, l]) => `<button type="button" id="sp-${k}" data-span="${k}" aria-pressed="${ui.gspan === k}">${l}</button>`).join('')}</div></div>
      <table class="duel"><thead><tr><td>${logo(g.a)} ${TEAMS[g.a].name}</td><th></th><td>${logo(g.h)} ${TEAMS[g.h].name}</td></tr></thead><tbody>${duel}</tbody></table>
      <p class="note" style="margin-top:14px">Le meilleur chiffre est encadré. ${h2h.length ? `Déjà joué cette saison : ${h2h.map(x => `<a class="link" href="#match-${esc(x.g.id)}">${TEAMS[x.win ? g.a : g.h].name} ${Math.max(x.f, x.c)}-${Math.min(x.f, x.c)}, le ${day(x.g.date)}</a>`).join(' ; ')}` : 'Première rencontre de la saison entre ces deux équipes.'}</p></section>
    <section class="band" id="m-reg" style="padding-bottom:0"><h2>Valeurs régulières</h2><p class="note" style="margin:8px 0 14px">Total atteint ou dépassé dans au moins 80 % des 10 derniers matchs du joueur. Joueurs les plus utilisés, forfaits exclus.</p><div class="cols2">${safe(g.a)}${safe(g.h)}</div></section>
    ${projections(g)}${defence(g)}
    ${block(A)}${block(H)}<div class="band"><p class="note">Moyennes par match sur la période choisie, calculées sur les matchs réellement joués par chaque joueur. Les joueurs forfaits sont grisés. Int : interceptions. Ctr : contres. BP : ballons perdus. LF : lancers francs. Les blessures viennent d’ESPN et peuvent changer jusqu’au coup d’envoi.</p></div>`, () => {
    main.querySelectorAll('[data-span]').forEach(b => { b.onclick = () => { ui.gspan = b.dataset.span; render(); document.getElementById(b.id).focus({ preventScroll: true }); }; });
  }];
}

/* ---------- Match en direct ou terminé ---------- */
const LV = new Map(); // dernière lecture de chaque match : paniers, quarts-temps, feuille
const KIND = { ft: 'lancer franc', two: 'tir à deux points', three: 'tir à trois points', dunk: 'dunk', layup: 'double-pas' };
const nameOf = (id, lv) => L.players[id]?.name ?? lv?.players[id]?.name ?? db.players[id]?.name;
// Un joueur vu seulement hors saison régulière n'a pas de fiche : son nom reste sans lien.
const nameLink = (id, lv) => { const n = nameOf(id, lv); return !n ? '' : L.players[id] ? `<a href="#joueur-${esc(id)}">${esc(n)}</a>` : esc(n); };
function scoreboard(g, lv) {
  const n = Math.max(4, lv?.qh.length ?? 0), row = (t, q) => `<tr><th scope="row">${TEAMS[t].name}</th>${Array.from({ length: n }, (_, i) => `<td>${q[i] ?? '–'}</td>`).join('')}</tr>`;
  const side = (t, s, o, k) => `<a href="#equipe-${t}" class="${g.done && s < o ? 'lose' : ''}">${logo(t)}<span>${TEAMS[t].name}</span><b data-k="${k}">${s}</b></a>`;
  let run = 0, last = lv?.plays.at(-1)?.team;
  for (let i = (lv?.plays.length ?? 0) - 1; i >= 0 && lv.plays[i].team === last; i--) run += lv.plays[i].pts;
  return `<h1 class="sr">${TEAMS[g.a].name} ${g.as}, ${TEAMS[g.h].name} ${g.hs}</h1><div class="board">${side(g.a, g.as, g.hs, 'as')}${side(g.h, g.hs, g.as, 'hs')}</div>
    <p class="sub">${g.state === 'in' ? `<b class="onair">En direct</b> ${esc(clock(g.detail))}${run >= 6 ? `. Les ${TEAMS[last].name} viennent de marquer ${run} points de suite` : ''}` : `${g.detail.includes('OT') ? 'Terminé après prolongation' : 'Terminé'}, ${long(g.date)}`}${g.note ? '. ' + esc(g.note) : ''}</p>
    ${lv?.qh.length ? `<table class="quarters"><thead><tr><th></th>${Array.from({ length: n }, (_, i) => `<th scope="col">${i < 4 ? 'Q' + (i + 1) : 'P' + (i - 3)}</th>`).join('')}</tr></thead><tbody>${row(g.a, lv.qa)}${row(g.h, lv.qh)}</tbody></table>` : ''}`;
}
function feed(g, lv, seen) {
  if (!lv?.plays) return `<p class="note">${lv?.err ? 'Le détail des paniers n’est pas disponible pour le moment.' : 'Chargement des paniers…'}</p>`;
  if (!lv.plays.length) return '<p class="note">Aucun panier pour l’instant.</p>';
  const all = [...lv.plays].reverse(), list = ui.feed === g.id ? all : all.slice(0, 10);
  let q = 0;
  return `<ol class="feed">${list.map(p => `${p.q !== q ? `<li class="q">${quarter(q = p.q)}</li>` : ''}<li${seen && !seen.has(p.id) ? ' class="new"' : ''}><time>${esc(p.clock)}</time>${logo(p.team)}<span><b>${nameLink(p.who, lv) || TEAMS[p.team].name}</b><small>${KIND[p.kind]}${p.by && nameOf(p.by, lv) ? `, passe de ${esc(nameOf(p.by, lv))}` : ''}</small></span><b class="plus">+${p.pts}</b><span class="sc">${p.as}-${p.hs}</span></li>`).join('')}</ol>${all.length > list.length ? `<button type="button" class="btn" id="allfeed">Voir les ${all.length} paniers</button>` : ''}`;
}
function sheets(g, lv) {
  const box = lv?.box?.length ? lv.box : g.box;
  if (!box) return ['', ''];
  const lines = box.map(line), s = (h, v) => ({ h, v });
  const best = t => `<section><h3>${TEAMS[t].name}</h3><ol class="rank" style="margin-top:6px">${lines.filter(l => l.team === t).sort((a, b) => b.pts - a.pts || b.gs - a.gs).slice(0, 3).map(l => `<li><span class="who"><span><b>${nameLink(l.id, lv)}</b><small>${l.reb} reb, ${l.ast} pas, ${l.fgm}/${l.fga} aux tirs, ${l.min} min</small></span></span><span class="v">${l.pts}</span></li>`).join('')}</ol></section>`;
  const block = t => {
    const ls = lines.filter(l => l.team === t).sort((a, b) => b.start - a.start || b.min - a.min), sum = total(ls);
    const nm = l => { const n = playerName(nameOf(l.id, lv) ?? '?'); return L.players[l.id] ? `<a class="who" href="#joueur-${esc(l.id)}"><span><b>${n}</b></span></a>` : `<span class="who"><b>${n}</b></span>`; };
    const cols = [{ h: 'Joueur', name: 1, v: l => (l.id ? nm(l) : '<b>Total</b>') }, s('Min', l => (l.id ? l.min : '')), s('Pts', l => `<b>${l.pts}</b>`), s('Reb', l => l.reb), s('Pas', l => l.ast), s('Int', l => l.stl), s('Ctr', l => l.blk), s('BP', l => l.to), s('Tirs', l => `${l.fgm}/${l.fga}`), s('3 pts', l => `${l.tpm}/${l.tpa}`), s('LF', l => `${l.ftm}/${l.fta}`), s('Ftes', l => l.pf), s('+/−', l => (l.id ? int(l.pm) : ''))];
    return `<section class="band" id="m-${t}" style="padding-bottom:0"><div style="margin-bottom:8px">${teamLink(t)}</div>${table('b' + t, cols, [...ls, sum], null, (l, i) => (i === 4 ? 'cut' : ''))}</section>`;
  };
  return [best(g.a) + best(g.h), block(g.a) + block(g.h)];
}
function game(id) {
  const g = G.get(id);
  if (!g) return missing();
  if (g.state === 'pre') return preview(g);
  const lv = LV.get(id), [top, boxes] = sheets(g, lv), before = g.state === 'in' && ui.before === id ? preview(g, true) : null;
  return [`<div class="hero band" id="v-score">${court}<div id="v-board">${scoreboard(g, lv)}</div></div>
    ${jump([['v-fil', 'Qui marque'], ['v-best', 'Meilleurs marqueurs'], ['m-' + g.a, TEAMS[g.a].name], ['m-' + g.h, TEAMS[g.h].name]])}
    <div class="band cols2"><section id="v-fil"><h2 style="margin-bottom:12px">Qui marque</h2><div id="v-feed">${feed(g, lv)}</div></section><section id="v-best"><h2 style="margin-bottom:12px">Meilleurs marqueurs</h2><div id="v-top">${top}</div></section></div>
    <div id="v-box">${boxes}</div>
    <div class="band"><p class="note" id="v-note">${g.state === 'in' ? 'Score et paniers relus toutes les 10 secondes ; ESPN peut avoir un léger retard sur le match. ' : ''}Les cinq titulaires sont au-dessus du trait. Int : interceptions. Ctr : contres. BP : ballons perdus. LF : lancers francs. Ftes : fautes.</p>${g.state === 'in' && !before ? '<button type="button" class="btn" id="before" style="margin-top:16px">Voir l’avant-match</button>' : ''}</div>
    ${g.done ? `<section class="band soft">${previous(g.a, g).replace('Matchs précédents', `${TEAMS[g.a].name}, matchs précédents`)}${previous(g.h, g).replace('Matchs précédents', `${TEAMS[g.h].name}, matchs précédents`)}</section>` : ''}${before ? before[0] : ''}`, () => {
    before?.[1]?.();
    document.getElementById('before')?.addEventListener('click', () => { ui.before = id; const y = scrollY; render(); scrollTo(0, y); document.getElementById('m-duel')?.scrollIntoView({ behavior: calm() }); });
    if (g.state === 'in' || !lv) pulse();
  }];
}
main.addEventListener('click', e => { if (e.target.id === 'allfeed') { const g = G.get(location.hash.slice(7)); ui.feed = g.id; document.getElementById('v-feed').innerHTML = feed(g, LV.get(g.id)); } });
// Remplace seulement ce qui a changé : ni saut de page, ni tableau ramené au début.
function drawLive(g, was, seen) {
  const lv = LV.get(g.id), put = (id, html) => {
    const e = document.getElementById(id);
    if (!e || e.last === html) return;
    const x = [...e.querySelectorAll('.scroll')].map(b => b.scrollLeft);
    e.innerHTML = html; e.last = html;
    e.querySelectorAll('.scroll').forEach((b, i) => { b.scrollLeft = x[i] ?? 0; });
  };
  const [top, boxes] = sheets(g, lv);
  put('v-board', scoreboard(g, lv)); put('v-feed', feed(g, lv, seen)); put('v-top', top); put('v-box', boxes);
  for (const k of ['as', 'hs']) if (was[k] !== g[k]) document.querySelector(`#v-board [data-k=${k}]`)?.classList.add('pop');
}
async function follow(g) {
  const was = { as: g.as, hs: g.hs }, old = LV.get(g.id);
  try {
    const { state, done, detail, hs, as, ...lv } = parseMatch(await get(`/summary?event=${g.id}`));
    LV.set(g.id, lv);
    if (state !== 'pre' && !g.done) Object.assign(g, { state, done, detail, hs, as });
  } catch (e) { console.warn('Direct interrompu :', e.message); if (!old) LV.set(g.id, { err: true, plays: null, qh: [], qa: [], players: {} }); return drawLive(g, was); }
  if (location.hash === '#match-' + g.id) drawLive(g, was, old?.plays && new Set(old.plays.map(p => p.id)));
}
// Matchs en cours, ou dont l'heure est passée : le tableau des scores suffit pour toutes les cartes.
async function scores(hot) {
  let moved = false;
  const boards = await Promise.all([...new Set(hot.map(g => evening(g.date).replaceAll('-', '')))].map(d => get(`/scoreboard?limit=500&dates=${d}`)));
  for (const e of boards.flatMap(b => b.events ?? [])) {
    const n = parseEvent(e), g = n && G.get(n.id);
    if (!g || g.done || (g.state === 'in' && n.state === 'pre') || ['state', 'hs', 'as', 'detail'].every(k => g[k] === n[k])) continue;
    if (g.state !== n.state) moved = true;
    const was = { as: g.as, hs: g.hs };
    Object.assign(g, { state: n.state, done: n.done, detail: n.detail, hs: n.hs, as: n.as });
    main.querySelectorAll(`[data-live="${CSS.escape(g.id)}"]`).forEach(e => { e.textContent = liveText(g); });
    main.querySelectorAll(`a.game[href="#match-${CSS.escape(g.id)}"]`).forEach(c => {
      c.insertAdjacentHTML('afterend', gameCard(g));
      const b = c.nextElementSibling.querySelectorAll('div>b');
      if (was.as !== g.as) b[0]?.classList.add('pop'); if (was.hs !== g.hs) b[1]?.classList.add('pop');
      c.remove();
    });
  }
  // Un match commence ou se termine : la page change de forme, et la feuille définitive est à lire.
  if (moved) { liveAt = 0; if (!main.contains(document.activeElement)) redraw(); tick(); }
}
// Une lecture coupée pendant la veille du téléphone peut ne jamais se terminer : passé ce délai, on n'attend plus sa fin.
const STUCK = 25e3, stale = since => Date.now() - since > STUCK;
let beating = 0, again = false, beat, scoresAt = 0;
async function pulse() {
  if (beating && !stale(beating)) { again = true; return; }
  const mine = beating = Date.now(); again = false;
  try {
    const now = Date.now();
    if (db && !document.hidden) {
      const hot = db.games.filter(g => g.state === 'in' || (g.state === 'pre' && Date.parse(g.date) < now && Date.parse(g.date) > now - 4 * 36e5));
      const g = location.hash.startsWith('#match-') && G.get(location.hash.slice(7));
      await Promise.all([g && g.state !== 'pre' && (g.state === 'in' || !LV.has(g.id)) && follow(g), hot.length && now - scoresAt > 18e3 && (scoresAt = now, scores(hot))]);
    }
  } catch (e) { console.warn('Scores non relus :', e.message); }
  if (beating !== mine) return;
  beating = 0;
  clearTimeout(beat); beat = setTimeout(pulse, again ? 200 : 1e4);
}
const missing = () => '<p class="wait">Cette page n’existe pas ou plus. <a class="link" href="#accueil">Retour à l’accueil</a></p>';

/* ---------- Navigation et données ---------- */
const PAGES = { accueil: [home], matchs: [games], classement: [standings], equipes: [teams], joueurs: [players], regularite: [regularity], paris: [bets], historique: [historyPage, 'paris'], equipe: [team, 'equipes'], joueur: [player, 'joueurs'], match: [game, 'matchs'] };
function render() {
  const h = location.hash.slice(1) || 'accueil', cut = h.indexOf('-');
  const name = cut < 0 ? h : h.slice(0, cut), arg = cut < 0 ? '' : h.slice(cut + 1);
  const [page, tab = name] = Object.hasOwn(PAGES, name) ? PAGES[name] : [missing];
  tip.hidden = true;
  const out = page(arg), [html, after] = Array.isArray(out) ? out : [out];
  main.innerHTML = html;
  after?.();
  // Sur téléphone, la barre du bas n'a que cinq onglets : Classement vit sous Équipes, Régularité sous Joueurs.
  const parent = { classement: 'equipes', regularite: 'joueurs' }[tab];
  document.querySelectorAll('nav a').forEach(a => { a.classList.toggle('in', a.hash === '#' + parent); if (a.hash === '#' + tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  sumUp();
}
let base, liveAt = 0;
function use(next) {
  const same = db && JSON.stringify([db.injuries, db.betclicAt, db.games]) === JSON.stringify([next.injuries, next.betclicAt, next.games]);
  G = new Map(next.games.map(g => [g.id, g])); db = next;
  if (!same) { L = build(db); M = trained(db); }
  document.getElementById('foot').textContent = `Saison ${db.season - 1}-${db.season}, saison régulière. Données ESPN mises à jour le ${day(db.updated, { day: 'numeric', month: 'long' })} à ${hour(db.updated)}. Site indépendant, sans lien avec la NBA.${VERSION ? ` Version ${VERSION}.` : ''}`;
  return !same;
}
// Données enregistrées par la mise à jour programmée.
async function load() {
  const r = await fetch('data/season.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  const next = await r.json();
  if (next.updated === base) return false;
  H = await fetch('history.json', { cache: 'no-cache' }).then(x => (x.ok ? x.json() : [])).catch(() => []);
  base = next.updated; liveAt = 0;
  // Une version enregistrée avant notre dernière lecture directe attend d'être complétée par la suivante.
  return db && next.updated < db.updated ? (saved = next, true) : use(next);
}
// Puis le navigateur relit lui-même ESPN : le site reste à jour même si la mise à jour programmée tarde.
let saved = null;
async function live() {
  if (Date.now() - liveAt < 12e4) return false;
  liveAt = Date.now();
  try { const next = await refresh(saved ?? db); saved = null; return use(next); } catch (e) { console.warn('Lecture directe impossible :', e.message); return false; }
}
// Redessine sans perdre le défilement horizontal des tableaux.
function redraw() {
  const boxes = () => [...main.querySelectorAll('.scroll,.swipe,.days')], at = boxes().map(e => e.scrollLeft);
  render();
  // Au premier affichage il n'y a rien à retrouver : la page garde la place qu'elle a choisie.
  boxes().forEach((e, i) => { if (at[i] != null) e.scrollLeft = at[i]; });
}
// Retour arrière : on retrouve la page là où on l'avait laissée. Toute nouvelle page s'ouvre en haut.
history.scrollRestoration = 'manual';
let at = history.state?.n ?? 0;
const marks = [];
history.replaceState({ n: at }, '');
addEventListener('scroll', () => { marks[at] = scrollY; }, { passive: true });
// Une appli gardée ouverte ne se recharge jamais seule : on compare sa version à celle en ligne (« ?v= » posé au déploiement).
let checked = 0, newer = '';
async function checkVersion() {
  if (!VERSION || Date.now() - checked < 6e4) return;
  checked = Date.now();
  try {
    const v = (await (await fetch('index.html', { cache: 'no-store' })).text()).match(/app\.js\?v=(\w+)/)?.[1];
    // Une seule tentative par version : jamais de rechargement en boucle.
    if (v && v !== VERSION && sessionStorage.getItem('v') !== v) newer = v;
  } catch { /* hors ligne : au prochain passage */ }
}
const reload = () => { sessionStorage.setItem('v', newer); location.reload(); };
checkVersion().then(() => newer && reload());
setInterval(checkVersion, 3e5);
addEventListener('hashchange', () => {
  if (newer) return reload();
  const n = history.state?.n;
  if (n == null) { marks.length = ++at; history.replaceState({ n: at }, ''); } else at = n;
  const y = marks[at] ?? 0;
  closeFind();
  if (db) { render(); scrollTo(0, y); }
});
const calm = () => (matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth');
main.addEventListener('click', e => {
  const b = e.target.closest('[data-jump]');
  if (b) { document.getElementById(b.dataset.jump)?.scrollIntoView({ behavior: calm() }); b.blur(); }
});
// Toucher l'onglet déjà ouvert remonte en haut.
document.querySelector('nav').addEventListener('click', e => { if (e.target.closest('a')?.hash === (location.hash || '#accueil')) scrollTo({ top: 0, behavior: calm() }); });
// Filtres repliés : le résumé dit ce qui est choisi.
function sumUp() {
  const d = main.querySelector('.more');
  if (d) d.querySelector('summary span').textContent = [...d.querySelectorAll('select')].map(x => x.selectedOptions[0].text).join(', ');
}
main.addEventListener('change', sumUp);
main.addEventListener('toggle', e => { if (e.target.matches('.more')) ui.more = e.target.open; }, true);

/* ---------- Recherche ---------- */
const find = document.getElementById('find'), found = document.getElementById('found');
function closeFind() { find.value = ''; found.hidden = true; }
find.addEventListener('input', () => {
  const q = norm(find.value.trim());
  found.hidden = !q || !db;
  if (found.hidden) return;
  const score = n => { const x = norm(n); return x.startsWith(q) ? 0 : x.includes(' ' + q) ? 1 : x.includes(q) ? 2 : 3; };
  const hit = [...L.list.map(t => [score(tname(t.id)) - .5, 0, teamLink(t.id, 'Équipe')]), ...L.pl.map(p => [score(p.name), -p.avg.min, playerLink(p)])].filter(x => x[0] < 2.5).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 8);
  found.innerHTML = hit.map(x => x[2]).join('') || '<p class="note">Aucun joueur ni équipe à ce nom.</p>';
});
find.parentElement.addEventListener('keydown', e => {
  const links = [...found.querySelectorAll('a')], i = links.indexOf(document.activeElement);
  if (e.key === 'Escape') { closeFind(); find.focus(); }
  else if (found.hidden) return;
  else if (e.key === 'Enter' && i < 0) links[0]?.click();
  else if (e.key === 'Enter') return;
  else if (e.key === 'ArrowDown') links[Math.min(i + 1, links.length - 1)]?.focus();
  else if (e.key === 'ArrowUp') (links[i - 1] ?? find).focus();
  else return;
  e.preventDefault();
});
found.addEventListener('click', e => { if (e.target.closest('a')) { find.blur(); closeFind(); } });
document.addEventListener('pointerdown', e => { if (!find.parentElement.contains(e.target)) found.hidden = true; });
find.addEventListener('focus', () => { if (find.value) find.dispatchEvent(new Event('input')); });

let timer, running = 0;
async function tick() {
  if (running && !stale(running)) return;
  const mine = running = Date.now();
  try {
    // Ne pas redessiner pendant une saisie ou un tri au clavier.
    const busy = main.contains(document.activeElement);
    if (!(db && (busy || document.hidden))) {
      if (await load()) redraw();
      if (await live()) redraw();
    }
  } catch (e) {
    console.error(e);
    if (!db) main.innerHTML = '<p class="wait">Les données ne sont pas encore prêtes. Le premier chargement prend quelques minutes ; la page s’actualisera toute seule.</p>';
  }
  if (running !== mine) return;
  running = 0;
  clearTimeout(timer); timer = setTimeout(tick, db ? 60e3 : 5e3);
}
// Au retour sur l'onglet, on relit tout de suite.
const wake = () => { if (document.hidden) return; checkVersion().then(() => newer && reload()); if (db) { tick(); pulse(); } };
document.addEventListener('visibilitychange', wake);
for (const e of ['pageshow', 'focus', 'online']) addEventListener(e, wake);
setInterval(() => { if (running && stale(running)) tick(); if (beating && stale(beating)) pulse(); }, 5e3);
tick();
pulse();
