import { build, teamSpan, hits, floor80, valueOf, leaders, playerForm, line, total, TEAMS } from './stats.js';

const main = document.getElementById('main'), tip = document.getElementById('tip');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const f1 = x => (x == null ? '–' : x.toFixed(1).replace('.', ',').replace('-', '−'));
const sg = x => (x == null ? '–' : (x > 0 ? '+' : '') + f1(x));
const int = x => (x > 0 ? '+' : '') + String(x).replace('-', '−');
const pct = x => (x == null ? '–' : f1(x) + ' %');
const day = (d, o = { day: 'numeric', month: 'short' }) => new Date(d).toLocaleDateString('fr-FR', o);
const hour = d => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const key = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const streak = n => (n ? `${Math.abs(n)} ${n > 0 ? 'V' : 'D'}` : '–');
const plural = (n, s) => `${n} ${s}${n > 1 ? 's' : ''}`;
const tname = id => `${TEAMS[id].city} ${TEAMS[id].name}`;

const logo = (id, big = '') => `<span class="logo ${big}" style="--c:${TEAMS[id].color}" aria-hidden="true">${id}<img src="https://a.espncdn.com/i/teamlogos/nba/500/${id.toLowerCase()}.png" alt="" loading="lazy"></span>`;
const face = (p, big = '') => `<span class="face ${big}" style="--c:${TEAMS[p.team].color}" aria-hidden="true">${esc(p.name.split(' ').map(w => w[0]).slice(0, 2).join(''))}<img src="https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${encodeURIComponent(p.id)}.png&w=200&h=146" alt="" loading="lazy"></span>`;
const teamLink = (id, sub = '') => `<a class="who" href="#equipe-${id}">${logo(id)}<span><b>${tname(id)}</b>${sub && `<small>${sub}</small>`}</span></a>`;
const playerLink = (p, sub = `${p.team} · ${esc(p.pos)}`) => `<a class="who" href="#joueur-${esc(p.id)}">${face(p)}<span><b>${esc(p.name)}</b><small>${sub}</small></span></a>`;
const formTag = p => { const s = playerForm(p); return `<span class="tag ${p.form >= 1.5 ? 'up' : p.form <= -1.5 ? 'down' : ''}">${s}</span>`; };
const wl = games => `<span class="wl" role="img" aria-label="${games.map(x => (x.win ? 'V' : 'D')).join(' ')}">${games.map(x => `<i class="${x.win ? '' : 'l'}"></i>`).join('')}</span>`;
const kpis = rows => `<dl class="kpis">${rows.map(([k, v, s]) => `<div><dt>${k}</dt><dd>${v}</dd>${s ? `<small>${s}</small>` : ''}</div>`).join('')}</dl>`;
// Une image absente laisse voir le sigle placé dessous.
main.addEventListener('load', e => e.target.tagName === 'IMG' && e.target.classList.add('ok'), true);
main.addEventListener('error', e => e.target.tagName === 'IMG' && e.target.remove(), true);

let db, L;
const ui = { teamSort: ['form', -1], playerSort: ['pts', -1], q: '', team: '', pos: '', span: 'avg', min: 'regular', shown: 50, day: null, gspan: 'l5', rstat: 'pts', rmin: 20, rspan: 10, rteam: '', rday: '', rsort: ['rate', -1], pid: '', pstat: 'pts', pmin: 0 };

/* ---------- Composants ---------- */
const court = `<svg class="court" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect class="key" x="-3" y="190" width="330" height="220"/><circle cx="327" cy="300" r="86"/><path d="M-3 60H160A270 270 0 0 1 160 540H-3M80 262V338M600 0V600"/><circle cx="104" cy="300" r="17"/><circle class="key" cx="600" cy="300" r="105"/><rect class="key" x="873" y="190" width="330" height="220"/><circle cx="873" cy="300" r="86"/><path d="M1203 60H1040A270 270 0 0 0 1040 540H1203M1120 262V338"/><circle cx="1096" cy="300" r="17"/></svg>`;

function gameCard(g) {
  const row = (t, s, o) => `<div class="${g.done && s < o ? 'lose' : ''}">${logo(t)}<span>${TEAMS[t].name}</span>${g.state === 'pre' ? `<small class="rec">${L.teams[t].w}-${L.teams[t].l}</small>` : `<b>${s}</b>`}</div>`;
  const st = g.state === 'pre' ? hour(g.date) : g.state === 'in' ? `<span class="live">En direct · ${esc(g.detail)}</span>` : g.detail.includes('OT') ? 'Terminé après prolongation' : 'Terminé';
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
  const today = key(Date.now()), days = [...new Set(db.games.map(g => key(g.date)))];
  const live = db.games.filter(g => g.state === 'in');
  const last = days.filter(d => d <= today && db.games.some(g => key(g.date) === d && g.state !== 'pre')).at(-1);
  const up = db.games.filter(g => g.state === 'pre' && new Date(g.date) > Date.now() - 36e5);
  const coming = up.filter(g => key(g.date) === key(up[0].date));
  const recent = live.length ? live : db.games.filter(g => key(g.date) === last && g.state !== 'pre');
  return `<div class="hero band">${court}<div class="split"><div><h1>${tname(b.id)}, équipe la plus en forme</h1>
    <p class="sub">${b.l10.replace('-', ' victoires et ')} défaite${b.last.length - b.l10w > 1 ? 's' : ''} sur ses ${b.last.length} derniers matchs, avec un écart moyen de ${sg(b.l10diff)} points.</p></div>
    <div><div class="heat">${hot.slice(0, 8).map(t => `<a href="#equipe-${t.id}">${logo(t.id)}<b>${TEAMS[t.id].name} · ${t.l10}</b><i style="width:${Math.max(0, 100 * t.form / max)}%"></i><span class="val">${sg(t.form)}</span></a>`).join('')}</div></div></div></div>
  ${coming.length ? `<section class="band"><div class="head"><h2>Prochains matchs, ${day(coming[0].date, { weekday: 'long', day: 'numeric', month: 'long' })}</h2><a class="link" href="#matchs">Calendrier</a></div><div class="games">${coming.map(gameCard).join('')}</div><p class="note" style="margin-top:14px">Ouvrez un match pour comparer les équipes et la forme de leurs joueurs.</p></section>` : ''}
  <section class="band soft"><div class="head"><h2>${live.length ? 'En direct' : 'Derniers matchs, ' + day(recent[0]?.date ?? Date.now(), { weekday: 'long', day: 'numeric', month: 'long' })}</h2><a class="link" href="#matchs">Tous les matchs</a></div><div class="games">${recent.map(gameCard).join('')}</div></section>
  <section class="band"><div class="head"><h2>Les meilleurs de la saison</h2><a class="link" href="#joueurs">Tous les joueurs</a></div><div class="cols3">
    ${topList('Points', 'pts', f1)}${topList('Rebonds', 'reb', f1)}${topList('Passes décisives', 'ast', f1)}${topList('Interceptions', 'stl', f1)}${topList('Contres', 'blk', f1)}${topList('Adresse à trois points', 'tpp', pct)}</div></section>
  <section class="band soft"><div class="cols2"><div><h2>Joueurs en feu</h2>${flist(reg.slice(0, 6))}</div><div><h2>Joueurs en difficulté</h2>${flist(reg.slice(-6).reverse())}</div></div></section>
  <section class="band"><div class="cols2"><div><h2>Équipes en difficulté</h2><ol class="rank" style="margin-top:10px">${hot.slice(-5).reverse().map(t => `<li>${teamLink(t.id, `${t.l10} sur 10 matchs`)}<span class="v">${sg(t.form)}</span></li>`).join('')}</ol></div>
    <div><h2>Comment la forme est calculée</h2><p style="margin-top:12px"><b>Équipe</b> : écart de points moyen sur les 10 derniers matchs, corrigé du niveau des adversaires. Zéro correspond à une équipe moyenne.</p><p style="margin-top:12px"><b>Joueur</b> : évaluation des 5 derniers matchs (Game Score de John Hollinger) moins sa moyenne de la saison. Seuls comptent les joueurs réguliers, à au moins 20 minutes par match.</p></div></div></section>`;
}

function games() {
  const days = [...new Set(db.games.map(g => key(g.date)))];
  if (!days.length) return '<p class="wait">Aucun match au calendrier.</p>';
  const today = key(Date.now());
  if (!days.includes(ui.day)) ui.day = days.find(d => d >= today) ?? days.at(-1);
  const i = days.indexOf(ui.day), list = db.games.filter(g => key(g.date) === ui.day);
  return [`<section class="band"><div class="head"><h1>${day(list[0].date, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase())}</h1></div>
    <div class="filters"><button class="btn" id="prev" ${i ? '' : 'disabled'}>Jour précédent</button><button class="btn" id="next" ${days[i + 1] ? '' : 'disabled'}>Jour suivant</button><label>Choisir une date<input type="date" id="date" value="${ui.day}" min="${days[0]}" max="${days.at(-1)}"></label></div>
    <div class="games">${list.map(gameCard).join('')}</div><p class="note" style="margin-top:18px">Dates et heures dans votre fuseau horaire.</p></section>`, () => {
    const go = d => { if (d) { ui.day = d; render(); } };
    document.getElementById('prev').onclick = () => go(days[i - 1]);
    document.getElementById('next').onclick = () => go(days[i + 1]);
    document.getElementById('date').onchange = e => e.target.value && go(days.find(d => d >= e.target.value) ?? days.at(-1));
  }];
}

function standings() {
  const cols = [{ h: 'Équipe', name: 1, v: t => `<span style="display:flex;align-items:center;gap:10px"><span style="width:18px;color:var(--mute)">${t.rank}</span>${teamLink(t.id)}</span>` },
    { h: 'V', v: t => t.w }, { h: 'D', v: t => t.l }, { h: '% V', v: t => f1(100 * t.pct) }, { h: 'Retard', t: 'Matchs de retard sur le premier', v: t => (t.gb ? f1(t.gb) : '–') },
    { h: 'Dom.', v: t => t.home }, { h: 'Ext.', v: t => t.away }, { h: 'Écart', t: 'Écart de points moyen', v: t => sg(t.diff) }, { h: 'Série', v: t => streak(t.streak) }, { h: '10 derniers', v: t => `${t.l10} ${wl(t.last)}` }];
  return `<section class="band"><h1>Classement</h1><p class="note" style="margin-top:10px">Les 6 premiers vont en playoffs, les équipes classées de 7 à 10 passent par les barrages. À égalité de bilan, l’écart de points départage ici les équipes ; la NBA regarde d’abord les confrontations directes.</p></section>
  ${['Est', 'Ouest'].map(c => `<section class="band" style="padding-top:0"><h2 style="margin-bottom:8px">Conférence ${c}</h2>${table('c' + c, cols, L.list.filter(t => t.conf === c).sort((a, b) => a.rank - b.rank), null, t => (t.rank === 6 || t.rank === 10 ? 'cut' : ''))}</section>`).join('')}`;
}

function teams() {
  const n = (k, h, get, fmt = f1, t = '') => ({ k, h, t, get, v: x => fmt(get(x)) });
  const cols = [{ k: 'name', h: 'Équipe', name: 1, get: t => tname(t.id), v: t => teamLink(t.id) },
    n('form', 'Forme', t => t.form, sg, 'Écart sur 10 matchs corrigé du niveau des adversaires'), { ...n('l10', '10 derniers', t => t.l10w), v: t => t.l10 }, { ...n('pct', 'Bilan', t => t.pct), v: t => `${t.w}-${t.l}` },
    n('streak', 'Série', t => t.streak, streak), n('pf', 'Pts', t => t.pf, f1, 'Points marqués par match'), n('pa', 'Pts enc.', t => t.pa, f1, 'Points encaissés par match'), n('ortg', 'Attaque', t => t.ortg, f1, 'Points marqués pour 100 possessions'), n('drtg', 'Défense', t => t.drtg, f1, 'Points encaissés pour 100 possessions'), n('net', 'Net', t => t.net, sg, 'Attaque moins défense'), n('pace', 'Rythme', t => t.pace, f1, 'Possessions par match'),
    ...[['reb', 'Reb'], ['ast', 'Pas'], ['to', 'BP', 'Ballons perdus'], ['stl', 'Int'], ['blk', 'Ctr'], ['fgp', 'Tirs %'], ['tpp', '3 pts %'], ['ftp', 'LF %'], ['efg', 'eFG %', 'Adresse pondérée : un tir à trois points vaut 1,5 tir']].map(([k, h, t]) => n(k, h, x => x.avg[k], f1, t))];
  return [`<section class="band"><div class="head"><h1>Équipes</h1><p class="note">Touchez une colonne pour trier. Attaque, défense et rythme sont estimés à partir des feuilles de match.</p></div>${table('tt', cols, sorted(L.list, cols, ui.teamSort), ui.teamSort)}</section>`, () => onSort('tt', 'teamSort', cols, render)];
}

const PCOLS = (span = ui.span) => {
  const n = (k, h, t = '', fmt = f1) => ({ k, h, t, get: p => p[span][k], v: p => fmt(p[span][k]) });
  return [{ k: 'name', h: 'Joueur', name: 1, get: p => p.name, v: p => playerLink(p) }, span === 'l1'
    ? { k: 'gp', h: 'Match', t: 'Dernier match joué', get: p => Date.parse(p.log.at(-1).g.date), v: p => { const x = p.log.at(-1); return `<a class="link" href="#match-${esc(x.g.id)}">${day(x.g.date)}, ${x.opp}</a>`; } }
    : n('gp', 'MJ', 'Matchs joués', x => x), n('min', 'Min'), n('pts', 'Pts'), n('reb', 'Reb'), n('ast', 'Pas'), n('stl', 'Int'), n('blk', 'Ctr'), n('to', 'BP', 'Ballons perdus'), n('tpm', '3 pts', 'Tirs à trois points réussis'),
    n('fgp', 'Tirs %'), n('tpp', '3 pts %'), n('ftp', 'LF %'), n('ts', 'TS %', 'Adresse globale, lancers francs compris'), n('pm', '+/−', 'Écart de points quand le joueur est sur le terrain', sg), n('gs', 'Éval.', 'Game Score de John Hollinger'), { k: 'form', h: 'Forme', t: 'Évaluation sur 5 matchs moins moyenne de la saison', get: p => p.form, v: p => (p.regular ? `${sg(p.form)} ${formTag(p)}` : sg(p.form)) }];
};
function playerRows() {
  const cols = PCOLS(), norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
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
  return [`<section class="band"><h1 style="margin-bottom:20px">Joueurs</h1><div class="filters">
    <label>Rechercher<input type="search" id="q" value="${esc(ui.q)}" placeholder="Nom du joueur" autocomplete="off"></label>
    <label>Période<select id="span">${opt('avg', 'Saison', ui.span)}${opt('l10', '10 derniers matchs', ui.span)}${opt('l5', '5 derniers matchs', ui.span)}${opt('l1', 'Dernier match', ui.span)}</select></label>
    <label>Équipe<select id="team">${opt('', 'Toutes', ui.team)}${Object.keys(TEAMS).sort((a, b) => tname(a).localeCompare(tname(b), 'fr')).map(t => opt(t, tname(t), ui.team)).join('')}</select></label>
    <label>Poste<select id="pos">${opt('', 'Tous', ui.pos)}${opt('G', 'Arrières', ui.pos)}${opt('F', 'Ailiers', ui.pos)}${opt('C', 'Pivots', ui.pos)}</select></label>
    <label>Temps de jeu<select id="min">${opt('regular', '20 min et plus', ui.min)}${opt('all', 'Tous les joueurs', ui.min)}</select></label></div><div id="prows"></div></section>`, () => {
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
    <section class="band"><h2 style="margin-bottom:8px">Tous ses matchs</h2>${table('lg', cols, [...p.log].reverse())}</section>`,
  () => playerReg(p)];
}

// Les 5 matchs de l'équipe avant celui affiché ; chacun ouvre sa feuille de match.
function previous(id, g) {
  const past = L.teams[id].games.filter(x => x.g.date < g.date).slice(-5).reverse();
  return past.length ? `<h3 class="prevh">Matchs précédents</h3><div class="prev">${past.map(x => `<a href="#match-${esc(x.g.id)}"><b><span class="${x.win ? 'v' : 'd'}">${x.win ? 'V' : 'D'}</span> ${x.f}-${x.c}</b>${x.home ? 'contre les' : 'chez les'} ${TEAMS[x.opp].name}<small>${day(x.g.date)}</small></a>`).join('')}</div>` : '';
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
  const rows = L.pl.filter(p => p.regular && p.log.length >= 5 && (!ui.rteam || p.team === ui.rteam) && (!ui.rday || (next[p.team] && key(next[p.team].g.date) === key(first)))).map(p => {
    const log = p.log.slice(-ui.rspan), vals = log.map(l => valueOf(l, ui.rstat));
    return { p, log, ...hits(log, ui.rstat, ui.rmin), avg: vals.reduce((a, b) => a + b, 0) / vals.length, lo: Math.min(...vals), hi: Math.max(...vals), next: next[p.team] };
  }).filter(r => r.hit);
  const cols = [{ k: 'name', h: 'Joueur', name: 1, get: r => r.p.name, v: r => playerLink(r.p, `${r.p.team} · ${status(r.p.id, r.p.team) || esc(r.p.pos)}`) },
    { k: 'rate', h: 'Réussite', get: r => r.rate + r.avg / 1e4, v: r => `<b class="rate">${r.hit}/${r.n}</b> <span class="pc">${Math.round(100 * r.rate)} %</span>` },
    { k: 'avg', h: 'Moyenne', get: r => r.avg, v: r => f1(r.avg) }, { k: 'lo', h: 'Min.', t: 'Plus petit total sur la période', get: r => r.lo, v: r => r.lo }, { k: 'hi', h: 'Max.', t: 'Plus grand total sur la période', get: r => r.hi, v: r => r.hi },
    { h: '10 derniers, du plus ancien au plus récent', v: r => strip(r.log.slice(-10), ui.rstat, ui.rmin) },
    { h: 'Prochain match', v: r => (r.next ? `<a class="link" href="#match-${esc(r.next.g.id)}">${day(r.next.g.date)}, ${r.next.home ? 'contre' : 'à'} ${r.next.opp}</a>` : '–') }];
  const all = sorted(rows, cols, ui.rsort), box = document.getElementById('rrows');
  box.innerHTML = all.length ? table('rt', cols, all.slice(0, 60), ui.rsort, r => (db.injuries?.[r.p.id]?.out ? 'off' : '')) + (all.length > 60 ? `<p class="note" style="margin-top:14px">60 premiers sur ${all.length} joueurs. Montez le seuil ou choisissez une équipe pour affiner.</p>` : '') : '<p class="wait">Aucun joueur régulier n’atteint ce seuil. Essayez un seuil plus bas.</p>';
  if (all.length) onSort('rt', 'rsort', cols, regRows);
}
function regularity() {
  return [`<section class="band"><h1>Régularité</h1><p class="note" style="margin:10px 0 20px">Combien de fois chaque joueur atteint le seuil choisi. Une ligne de pari à 19,5 correspond au seuil 20. Joueurs à au moins 20 minutes par match.</p><div class="filters">
    <label>Statistique<select id="rstat">${statOptions(ui.rstat)}</select></label>
    <label>Seuil, au moins<input type="number" id="rmin" inputmode="numeric" min="1" max="150" value="${ui.rmin}"></label>
    <label>Période<select id="rspan">${options([[5, '5 derniers matchs'], [10, '10 derniers matchs'], [20, '20 derniers matchs'], [100, 'Saison']], ui.rspan)}</select></label>
    <label>Équipe<select id="rteam">${options([['', 'Toutes'], ...Object.keys(TEAMS).map(t => [t, tname(t)]).sort((a, b) => a[1].localeCompare(b[1], 'fr'))], ui.rteam)}</select></label>
    <label>Calendrier<select id="rday">${options([['', 'Tous les joueurs'], ['1', 'Prochaine soirée']], ui.rday)}</select></label></div><div id="rrows"></div></section>`, () => {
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
    const k = ui.pstat, m = ui.pmin, r = (l, log) => { const h = hits(log, k, m); return [l, h.n ? `${h.hit}/${h.n}` : '–', h.n ? `${Math.round(100 * h.rate)} % des matchs` : 'Aucun match']; };
    $('pk').innerHTML = kpis([r('5 derniers', p.log.slice(-5)), r('10 derniers', p.log.slice(-10)), r('Saison', p.log), r('À domicile', p.log.filter(l => l.home)), r('À l’extérieur', p.log.filter(l => !l.home))]);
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
function preview(g) {
  const N = { l1: 1, l5: 5, l10: 10, avg: Infinity }[ui.gspan];
  const sides = [g.a, g.h].map(id => ({ t: L.teams[id], s: teamSpan(L.teams[id].games.slice(-N)) })), [A, H] = sides;
  // [libellé, valeur, format, +1 si plus haut est mieux, -1 si plus bas, 0 si neutre]
  const rows = [['Bilan', s => s.pct, s => `${s.w}-${s.l}`, 1], ['Points marqués', s => s.pf, f1, 1], ['Points encaissés', s => s.pa, f1, -1], ['Écart moyen', s => s.diff, sg, 1], ['Attaque pour 100 possessions', s => s.ortg, f1, 1], ['Défense pour 100 possessions', s => s.drtg, f1, -1], ['Rythme', s => s.pace, f1, 0],
    ['Rebonds', s => s.reb, f1, 1], ['Passes décisives', s => s.ast, f1, 1], ['Ballons perdus', s => s.to, f1, -1], ['Adresse aux tirs', s => s.fgp, pct, 1], ['Adresse à trois points', s => s.tpp, pct, 1]];
  const duel = rows.map(([h, get, fmt, dir]) => {
    const a = get(A.s), b = get(H.s), txt = (s, v) => (fmt === f1 || fmt === sg || fmt === pct ? fmt(v) : fmt(s));
    const win = a == null || b == null ? 0 : Math.sign(a - b) * dir;
    return `<tr><td class="${win > 0 ? 'best' : ''}">${txt(A.s, a)}</td><th scope="row">${h}</th><td class="${win < 0 ? 'best' : ''}">${txt(H.s, b)}</td></tr>`;
  }).join('');
  const h2h = A.t.games.filter(x => x.opp === g.h);
  const cols = PCOLS(ui.gspan).filter(c => c.k !== 'ts' && c.k !== 'gs');
  cols[0].v = p => playerLink(p, status(p.id, p.team) || (p.missed ? `${esc(p.pos)} · absent depuis ${plural(p.missed, 'match')}` : esc(p.pos)));
  const block = ({ t }) => {
    const ps = L.pl.filter(p => p.team === t.id && !(db.injuries?.[p.id] && db.injuries[p.id].team !== t.id)).sort((a, b) => b[ui.gspan].min - a[ui.gspan].min);
    const unseen = Object.entries(db.injuries ?? {}).filter(([id, i]) => i.team === t.id && L.players[id]?.team !== t.id);
    return `<section class="band" style="padding-bottom:0"><div class="head">${teamLink(t.id, `${t.w}-${t.l}, ${t.rank}${t.rank === 1 ? 're' : 'e'} à l’${t.conf}`)}<span>${t.l10} sur 10 matchs ${wl(t.last)}</span></div>${previous(t.id, g)}${table('p' + t.id, cols, ps, null, p => (db.injuries?.[p.id]?.out ? 'off' : ''))}${unseen.length ? `<p class="note" style="margin-top:12px">Pas encore vus avec l’équipe cette saison : ${unseen.map(([id, i]) => `${esc(i.name)} (${status(id, t.id).toLowerCase()})`).join(' ; ')}.</p>` : ''}</section>`;
  };
  const label = { l1: 'Dernier match', l5: '5 derniers matchs', l10: '10 derniers matchs', avg: 'Saison' };
  return [`<div class="hero band">${court}<h1>${TEAMS[g.a].name} chez les ${TEAMS[g.h].name}</h1><p class="sub">${g.state === 'in' ? `En direct, ${g.as}-${g.hs} · ${esc(g.detail)}` : g.done ? `Terminé, ${g.as}-${g.hs}. La feuille de match arrive.` : `${day(g.date, { weekday: 'long', day: 'numeric', month: 'long' })} à ${hour(g.date)}, heure locale.`}${g.note ? ' ' + esc(g.note) + '.' : ''}</p></div>
    <section class="band soft"><div class="head"><h2>Face à face</h2><div class="seg" role="group" aria-label="Période">${Object.entries(label).map(([k, l]) => `<button type="button" id="sp-${k}" data-span="${k}" aria-pressed="${ui.gspan === k}">${l}</button>`).join('')}</div></div>
      <table class="duel"><thead><tr><td>${logo(g.a)} ${TEAMS[g.a].name}</td><th></th><td>${logo(g.h)} ${TEAMS[g.h].name}</td></tr></thead><tbody>${duel}</tbody></table>
      <p class="note" style="margin-top:14px">Le meilleur chiffre est encadré. ${h2h.length ? `Déjà joué cette saison : ${h2h.map(x => `<a class="link" href="#match-${esc(x.g.id)}">${TEAMS[x.win ? g.a : g.h].name} ${Math.max(x.f, x.c)}-${Math.min(x.f, x.c)}, le ${day(x.g.date)}</a>`).join(' ; ')}` : 'Première rencontre de la saison entre ces deux équipes.'}</p></section>
    <section class="band" style="padding-bottom:0"><h2>Valeurs régulières</h2><p class="note" style="margin:8px 0 14px">Total atteint ou dépassé dans au moins 80 % des 10 derniers matchs du joueur. Joueurs les plus utilisés, forfaits exclus.</p><div class="cols2">${safe(g.a)}${safe(g.h)}</div></section>
    ${block(A)}${block(H)}<div class="band"><p class="note">Moyennes par match sur la période choisie, calculées sur les matchs réellement joués par chaque joueur. Les joueurs forfaits sont grisés. Int : interceptions. Ctr : contres. BP : ballons perdus. LF : lancers francs. Les blessures viennent d’ESPN et peuvent changer jusqu’au coup d’envoi.</p></div>`, () => {
    main.querySelectorAll('[data-span]').forEach(b => { b.onclick = () => { ui.gspan = b.dataset.span; render(); document.getElementById(b.id).focus({ preventScroll: true }); }; });
  }];
}

function game(id) {
  const g = db.games.find(x => x.id === id);
  if (!g) return missing();
  if (!g.box) return preview(g);
  const lines = g.box.map(line), s = (h, v) => ({ h, v });
  const block = t => {
    const ls = lines.filter(l => l.team === t).sort((a, b) => b.start - a.start || b.min - a.min), sum = total(ls);
    // Un joueur vu seulement hors saison régulière n'a pas de fiche : son nom reste sans lien.
    const nm = l => (L.players[l.id] ? `<a class="who" href="#joueur-${esc(l.id)}"><span><b>${esc(L.players[l.id].name)}</b></span></a>` : `<span class="who"><b>${esc(db.players[l.id]?.name ?? '?')}</b></span>`);
    const cols = [{ h: 'Joueur', name: 1, v: l => (l.id ? nm(l) : '<b>Total</b>') }, s('Min', l => (l.id ? l.min : '')), s('Pts', l => l.pts), s('Reb', l => l.reb), s('Pas', l => l.ast), s('Int', l => l.stl), s('Ctr', l => l.blk), s('BP', l => l.to), s('Tirs', l => `${l.fgm}/${l.fga}`), s('3 pts', l => `${l.tpm}/${l.tpa}`), s('LF', l => `${l.ftm}/${l.fta}`), s('+/−', l => (l.id ? int(l.pm) : ''))];
    return `<section class="band" style="padding-bottom:0"><div style="margin-bottom:8px">${teamLink(t)}</div>${table('b' + t, cols, [...ls, sum], null, (l, i) => (i === 4 ? 'cut' : ''))}${previous(t, g)}</section>`;
  };
  return `<div class="hero band">${court}<h1>${TEAMS[g.a].name} ${g.as}<br>${TEAMS[g.h].name} ${g.hs}</h1><p class="sub">${day(g.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, chez les ${TEAMS[g.h].name}.${g.note ? ' ' + esc(g.note) + '.' : ''}</p></div>${block(g.a)}${block(g.h)}<div class="band"><p class="note">Les cinq titulaires sont au-dessus du trait. Int : interceptions. Ctr : contres. BP : ballons perdus. LF : lancers francs.</p></div>`;
}
const missing = () => '<p class="wait">Cette page n’existe pas ou plus. <a class="link" href="#accueil">Retour à l’accueil</a></p>';

/* ---------- Navigation et données ---------- */
const PAGES = { accueil: [home], matchs: [games], classement: [standings], equipes: [teams], joueurs: [players], regularite: [regularity], equipe: [team, 'equipes'], joueur: [player, 'joueurs'], match: [game, 'matchs'] };
function render() {
  const h = location.hash.slice(1) || 'accueil', cut = h.indexOf('-');
  const name = cut < 0 ? h : h.slice(0, cut), arg = cut < 0 ? '' : h.slice(cut + 1);
  const [page, tab = name] = Object.hasOwn(PAGES, name) ? PAGES[name] : [missing];
  tip.hidden = true;
  const out = page(arg), [html, after] = Array.isArray(out) ? out : [out];
  main.innerHTML = html;
  after?.();
  document.querySelectorAll('nav a').forEach(a => (a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
}
async function load() {
  const r = await fetch('data/season.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  const next = await r.json();
  if (next.updated === db?.updated) return false;
  db = next; L = build(db);
  document.getElementById('foot').textContent = `Saison ${db.season - 1}-${db.season}, saison régulière. Données ESPN mises à jour le ${day(db.updated, { day: 'numeric', month: 'long' })} à ${hour(db.updated)}. Site indépendant, sans lien avec la NBA.`;
  return true;
}
addEventListener('hashchange', () => { if (db) { render(); scrollTo(0, 0); } });
async function tick() {
  try {
    // Ne pas redessiner pendant une saisie ou un tri au clavier.
    const busy = main.contains(document.activeElement);
    if (!(db && (busy || document.hidden)) && await load()) render();
  } catch (e) {
    console.error(e);
    if (!db) main.innerHTML = '<p class="wait">Les données ne sont pas encore prêtes. Le premier chargement prend quelques minutes ; la page s’actualisera toute seule.</p>';
  }
  setTimeout(tick, db ? 60e3 : 5e3);
}
tick();
