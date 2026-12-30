'use strict';
const $ = (s, p = document) => p.querySelector(s);
const el = (t, a = {}, ...f) => { const e = document.createElement(t); for (const [k, v] of Object.entries(a)) k === 'class' ? e.className = v : e.setAttribute(k, v); e.append(...f.filter(x => x != null)); return e; };
const NS = 'http://www.w3.org/2000/svg';
const sv = (t, a = {}, txt) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (txt != null) e.textContent = txt; return e; };
const F = d => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const f2 = F(2), f0 = F(0), f1 = F(1);
const n2 = x => x == null ? 'sem dado' : f2.format(x).replace('-', '−');
const sinal = x => (x > 0 ? '+' : '') + n2(x);
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const dia = r => { if (!r) return ''; const [a, m, d] = r.split('-'); return d ? `${d}/${m}/${a}` : `${MES[m - 1]}/${a}`; };
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const SUL = new Set(['Piracanjuba', 'Morrinhos', 'Cromínia', 'Goiatuba', 'Caldas Novas', 'Itumbiara', 'Pontalina', 'Bela Vista de Goiás', 'Indiara', 'Jandaia']);
const guarda = { le: k => { try { return localStorage.getItem(k); } catch { return null; } }, poe: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { } } };
let D, MAN = { itens: {} }, SERIE = [], reg = guarda.le('regiao') || 'go', prod = 'boi';

/* ---------- cofre ---------- */
const busca = async u => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error('rede'); return r.json(); };
const banco = () => new Promise((ok, no) => { const r = indexedDB.open('indicadormetran', 1); r.onupgradeneeded = () => r.result.createObjectStore('c'); r.onsuccess = () => ok(r.result); r.onerror = no; });
async function cofre(op, v) { try { const db = await banco(); return await new Promise((ok, no) => { const s = db.transaction('c', op === 'le' ? 'readonly' : 'readwrite').objectStore('c'); const r = op === 'le' ? s.get('chave') : op === 'poe' ? s.put(v, 'chave') : s.delete('chave'); r.onsuccess = () => ok(r.result); r.onerror = no; }); } catch { return null; } }
async function destranca(pin) {
  const c = await busca('chave.json');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(c.s), iterations: c.it }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let der; try { der = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(c.iv) }, k, b64(c.c)); } catch { throw new Error('pin'); }
  return crypto.subtle.importKey('pkcs8', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
}
async function abre(priv, u) {
  const e = await busca(u);
  const k = await crypto.subtle.importKey('raw', await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, priv, b64(e.k)), 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(e.iv) }, k, b64(e.d))));
}

/* junta as leituras: cada fonte usa a última que deu certo */
function junta(lst) {
  const o = {};
  for (const x of lst) for (const [k, v] of Object.entries(x)) {
    if (k === 'pracas' || k === 'ifag' || k === 'conab') o[k] = { ...o[k], ...v }; else o[k] = v;
  }
  return o;
}
async function carrega(priv) {
  const idx = await busca('dados/indice.json');
  const dias = idx.dias.slice(-240);
  const lidos = (await Promise.all(dias.map(d => abre(priv, `dados/${d}.json`).catch(() => null)))).filter(Boolean);
  if (!lidos.length) throw new Error('rede');
  SERIE = lidos; D = junta(lidos);
  MAN = await abre(priv, 'manual.json').catch(() => MAN);
  $('#porta').hidden = true; $('#painel').hidden = false;
  desenha();
}

/* ---------- leitura dos valores ---------- */
const praca = (k, x = D) => { const p = x.pracas?.[k]; if (!p) return null; const sul = reg === 'sul' && p.sul != null; return { v: sul ? p.sul : p.media, n: sul ? p.n_sul : p.n, sul, ref: p.ref, min: p.min, max: p.max }; };
const meu = k => { try { return JSON.parse(guarda.le('meu-' + k)); } catch { return null; } };
const anterior = f => { const a = f(D); for (let i = SERIE.length - 2; i >= 0; i--) { const j = junta(SERIE.slice(0, i + 1)); const b = f(j); if (b && a && b.ref < a.ref) return b; } return null; };
const L = (href, t) => el('a', { href, target: '_blank', rel: 'noopener' }, t);

/* ---------- desenho ---------- */
function desenha() {
  document.querySelectorAll('[data-reg]').forEach(b => b.setAttribute('aria-pressed', b.dataset.reg === reg));
  topo(); regua(); futuro(); reposicao(); racao(); adubo(); cidades(); opcoes(); historico(); fontes();
}
function topo() {
  const b = praca('boi'), a = anterior(x => praca('boi', x)), s = D.scot_boi, g = D.agrobrazil, c = D.boi_china;
  $('#boi-valor').textContent = b ? n2(b.v) : 'sem dado';
  $('#boi-nota').textContent = b ? `Média de ${b.n} cidades ${b.sul ? 'do sul goiano' : 'de Goiás'} em ${dia(b.ref)}.` + (a ? ` Variação de ${sinal(b.v - a.v)} desde ${dia(a.ref)}.` : '') : '';
  const r = reg === 'sul' ? 'sul' : 'go', nome = reg === 'sul' ? 'sul de Goiás' : 'Goiânia';
  const l = [];
  if (s) l.push([`À vista, ${nome}`, n2(s.vista[r]), `Scot, ${dia(s.ref)}`], ['A prazo, 30 dias', n2(s.prazo[r]), null]);
  if (c) l.push(['Boi China, a prazo', n2(c.valor), 'Goiás, preço bruto, Scot']);
  if (g?.preco) l.push(['Média dos negócios', n2(g.preco), `Goiás, Agrobrazil, ${dia(g.ref)}`]);
  if (s) l.push(['Diferencial de base', `${n2(s.base_rs)}`, `R$/@ contra São Paulo, à vista.` + (s.base_pct != null ? ` Base publicada pela Scot: ${n2(s.base_pct)}%.` : '')]);
  if (g) l.push(['Escala de abate', `${f1.format(g.escala)} dias`, `Goiás, ${g.semanal ? 'média da semana, ' : ''}Agrobrazil, ${dia(g.ref)}`]);
  $('#lista-boi').replaceChildren(...l.map(([t, v, o]) => el('div', {}, el('dt', {}, t), el('dd', {}, v), o ? el('small', {}, o) : null)));
}
function regua() {
  const fig = $('#regua'), p = D.pracas?.boi; fig.replaceChildren(); if (!p) return;
  const W = fig.clientWidth, H = 128, m = 14, by = H - 34, lo = Math.floor((p.min - 2) / 5) * 5, hi = Math.ceil((p.max + 2) / 5) * 5, x = v => m + (v - lo) / (hi - lo) * (W - 2 * m);
  const s = sv('svg', { height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Boi gordo em ${p.n} cidades de Goiás, de ${n2(p.min)} a ${n2(p.max)} reais por arroba` });
  s.append(sv('line', { x1: m, x2: W - m, y1: by, y2: by, stroke: '#ffffff80', 'stroke-width': 1.5 }));
  for (let v = lo; v <= hi; v += W < 600 ? 10 : 5) s.append(sv('line', { x1: x(v), x2: x(v), y1: by, y2: by + 6, stroke: '#ffffff80' }), sv('text', { x: x(v), y: by + 22, 'text-anchor': 'middle' }, f0.format(v)));
  const cont = {}, raio = W < 600 ? 4 : 5;
  [...p.cidades].sort((a, b) => SUL.has(b[0]) - SUL.has(a[0])).forEach(([c, v]) => { const k = Math.round(x(v) / (raio * 2)); const i = cont[k] = (cont[k] || 0) + 1; const col = Math.floor((i - 1) / 6), lin = (i - 1) % 6; const o = sv('circle', { cx: x(v) + col * (raio * 2 + 1), cy: by - 3 - raio - lin * (raio * 2 + 1.5), r: raio, fill: SUL.has(c) ? '#f6c21c' : '#e9d3cc' }); o.append(sv('title', {}, `${c}: ${n2(v)}`)); s.append(o); });
  s.append(sv('text', { x: m, y: 14 }, W < 600 ? 'Cada ponto é uma cidade; em amarelo, o sul goiano' : 'Cada ponto é uma cidade de Goiás, em R$ por arroba. Em amarelo, o sul goiano.'));
  fig.append(s);
}
function linhas(cx, pts, { rot, val, dica, alt = 260, extra }) {
  cx.replaceChildren(); const W = cx.clientWidth, H = alt, l = 34, r = 34, t = 34, b = 32; if (!W) return;
  const vs = pts.flatMap(p => [p.v, extra ? p.e : p.v]).filter(v => v != null), mn = Math.min(...vs), mx = Math.max(...vs), fg = (mx - mn || Math.abs(mx) * .02 || 1) * .14;
  const x = i => pts.length === 1 ? W / 2 : l + i * (W - l - r) / (pts.length - 1), y = v => H - b - (v - mn + fg) / (mx - mn + 2 * fg) * (H - t - b);
  const s = sv('svg', { height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${rot}: de ${n2(pts[0].v)} em ${pts[0].x} a ${n2(pts.at(-1).v)} em ${pts.at(-1).x}` });
  const cam = k => 'M' + pts.map((p, i) => `${x(i)},${y(p[k])}`).join('L');
  s.append(sv('line', { x1: l - 14, x2: W - r + 14, y1: H - b + 4, y2: H - b + 4, stroke: '#d5d9d7' }));
  if (extra) s.append(sv('path', { d: cam('e'), fill: 'none', stroke: '#9aa19e', 'stroke-width': 2, 'stroke-dasharray': '5 5' }));
  s.append(sv('path', { d: cam('v'), fill: 'none', stroke: '#7c2d1c', 'stroke-width': 3.5, 'stroke-linejoin': 'round' }));
  const pula = Math.ceil(pts.length / Math.max(2, Math.floor(W / 74)));
  pts.forEach((p, i) => { const ult = i === pts.length - 1, m = ult || (i % pula === 0 && pts.length - 1 - i >= pula * .7); if (pts.length < 40 || ult) s.append(sv('circle', { cx: x(i), cy: y(p.v), r: 5, fill: '#7c2d1c' })); if (m) s.append(sv('text', { x: x(i), y: y(p.v) - 13, 'text-anchor': 'middle', class: 'forte' }, val(p.v)), sv('text', { x: x(i), y: H - 9, 'text-anchor': 'middle' }, p.x)); });
  const d = el('div', { class: 'dica', hidden: '' }), pas = pts.length > 1 ? x(1) - x(0) : W;
  pts.forEach((p, i) => { const q = sv('rect', { x: x(i) - pas / 2, y: 0, width: pas, height: H, fill: 'transparent' }); const on = () => { d.hidden = false; d.textContent = dica(p); d.style.left = Math.max(0, Math.min(W - d.offsetWidth, x(i) - d.offsetWidth / 2)) + 'px'; d.style.top = Math.min(H - d.offsetHeight, y(p.v) + 16) + 'px'; }; q.addEventListener('pointerenter', on); q.addEventListener('pointerdown', on); s.append(q); });
  s.addEventListener('pointerleave', () => d.hidden = true); cx.append(s, d);
}
function futuro() {
  const f = D.futuro; if (!f) { $('#futuro-sub').textContent = 'Ainda sem leitura do mercado futuro.'; return; }
  const b = D.scot_boi?.base_rs ?? 0;
  $('#futuro-sub').textContent = `Ajuste de ${f.dia || dia(f.ref)}, em R$ por arroba, publicado pela Scot. A linha tracejada estima Goiás com o diferencial de hoje (${n2(b)}).`;
  linhas($('#curva'), f.contratos.map(c => ({ x: c.venc, v: c.ajuste, e: c.ajuste + b, c })), { rot: 'Boi futuro', val: v => f0.format(v), extra: true, dica: p => `${p.x}\nAjuste ${n2(p.v)}\nEm Goiás, cerca de ${n2(p.e)}\n${f0.format(p.c.abertos)} contratos` });
  $('#t-futuro').replaceChildren(el('thead', {}, el('tr', {}, ...['Vencimento', 'Ajuste', 'Variação', 'Em Goiás'].map(x => el('th', {}, x)))), el('tbody', {}, ...f.contratos.map(c => { const v = c.ajuste - c.ant; return el('tr', {}, el('td', {}, c.venc), el('td', { class: 'f' }, n2(c.ajuste)), el('td', { class: v > 0 ? 'sobe' : v < 0 ? 'cai' : '' }, sinal(v)), el('td', { class: 'f' }, n2(c.ajuste + b))); })));
}
function reposicao() {
  const r = D.reposicao, I = D.ifag || {}; $('#repo-sub').textContent = r ? `Scot, ${dia(r.ref)}, em R$ por cabeça. A troca é quantas arrobas de boi gordo pagam o animal.` : 'Ainda sem leitura da reposição.'; if (!r) return;
  const bloco = (tit, k, cls) => { const ms = [['0 a 12 meses', '0_12'], ['13 a 24 meses', '13_24'], ['25 a 36 meses', '25_36']].map(([n, c]) => [n, I[`nelore_${k}_${c}`]]).filter(x => x[1]);
    return el('div', {}, el('h3', {}, tit), ...r[k].map(c => el('div', { class: 'cat' }, el('div', { class: 'topo' }, el('b', {}, c.nome), el('span', { class: 'preco' }, n2(c.cab))), el('p', {}, `${c.peso} kg, R$ ${n2(c.kg)} por kg, troca de ${n2(c.troca)} arrobas`))),
      ms.length ? el('div', { class: 'media-ifag' }, el('b', {}, 'Média das praças do IFAG'), el('table', {}, el('thead', {}, el('tr', {}, ...['Idade', 'Média', 'Menor e maior', 'Praças'].map(x => el('th', {}, x)))), el('tbody', {}, ...ms.map(([n, m]) => el('tr', {}, el('td', {}, n), el('td', { class: 'f' }, f0.format(m.media)), el('td', {}, `${f0.format(m.min)} a ${f0.format(m.max)}`), el('td', {}, m.n))))), el('p', {}, `Última coleta em ${dia(ms.map(m => m[1].ref).sort().at(-1))}. Nenhuma praça do sul goiano nesta lista.`)) : null); };
  $('#repo').replaceChildren(bloco('Machos', 'macho'), bloco('Fêmeas', 'femea'));
}
const saca = v => v / 60 * 1000;
function pinta(alvo, its) {
  const mx = Math.max(...its.map(i => i.t));
  $(alvo).replaceChildren(...its.map(i => { const de = el('div', { class: 'de' }, i.fora ? el('span', { class: 'fora' }, i.fora + '. ') : null, i.de + ' ', i.link ? L(i.link, i.fonte) : i.fonte, i.ref ? `, ${dia(i.ref)}.` : '.');
    if (i.edita) { const b = el('button', { type: 'button' }, 'Pôr meu preço'); b.onclick = () => caixa(i); de.append(el('br'), b); }
    const w = el('i'); w.style.width = i.t / mx * 100 + '%';
    return el('div', { class: 'ins' }, el('b', {}, i.nome), el('div', { class: 'preco' }, n2(i.v), el('small', {}, i.un)), el('div', { class: 'bar' }, el('div', { class: 'trilho' }, w), i.un === 'por tonelada' ? null : el('div', { class: 'ton' }, `R$ ${f0.format(i.t)} por tonelada`)), de); }));
}
const CD = 'https://cotacaododia.com/', SC = 'https://www.scotconsultoria.com.br/cotacoes/', CB = 'https://portaldeinformacoes.conab.gov.br/';
function racao() {
  const o = [], q = (nome, k, un, sl) => { const p = praca(k); if (!p) return; const s = un.startsWith('por saca'); o.push({ nome, v: p.v, t: s ? saca(p.v) : p.v, un, de: `Média de ${p.n} ${p.n > 1 ? 'cidades' : 'cidade'} ${p.sul ? 'do sul goiano' : 'de Goiás'}` + (p.sul ? '.' : `, de ${n2(p.min)} a ${n2(p.max)}.`), fonte: 'Cotação do Dia', link: `${CD}${sl}/goias/`, ref: p.ref }); };
  q('Milho, Goiás', 'milho', 'por saca de 60 kg', 'milho');
  const m = D.milho_scot; if (m) for (const [n, k] of [['Milho, Rio Verde', 'rio_verde'], ['Milho, Lucas do Rio Verde', 'lucas']]) o.push({ nome: n, v: m[k], t: saca(m[k]), un: 'por saca de 60 kg', de: '', fonte: 'Scot, dados da AgRural', link: SC + 'graos/', ref: m.ref });
  q('Sorgo, Goiás', 'sorgo', 'por saca de 60 kg', 'sorgo');
  const h = D.milheto; if (h) o.push({ nome: 'Milheto, Goiás', v: h.valor, t: saca(h.valor), un: 'por saca de 60 kg', de: 'Preço de referência do site.', fonte: 'MilhoSoja', link: 'https://www.milhosoja.com.br/goias/preco-do-milheto-goias-go-cotacao-do-dia/', ref: h.ref });
  q('Farelo de soja, Goiás', 'farelo', 'por tonelada', 'farelo-de-soja');
  const c = D.caroco; if (c) o.push({ nome: 'Caroço de algodão, Goiás', v: c.valor, t: c.valor, un: 'por tonelada', de: `Média de ${c.n} regiões: ${c.locais.join(' e ')}.`, fonte: 'Conab', link: CB, ref: c.ref });
  for (const [k, i] of Object.entries(MAN.itens)) { const u = meu(k); o.push(u ? { chave: k, nome: i.nome, v: u.v, t: u.v, un: 'por tonelada', de: 'Preço que você digitou.', fonte: 'Seu fornecedor', ref: u.ref, edita: 1 } : { chave: k, nome: i.nome, v: i.valor, t: i.valor, un: 'por tonelada', fora: `Referência de fora: ${i.local}`, de: '', fonte: i.fonte, link: i.link, ref: i.ref, edita: 1 }); }
  const p = D.conab?.ureia_pecuaria; if (p) o.push(ins('Ureia pecuária, Goiás', p));
  if (o.length) pinta('#t-racao', o);
}
const ins = (nome, p) => ({ nome, v: p.valor, t: p.valor, un: 'por tonelada', fora: p.goias ? null : 'Sem preço recente em Goiás', de: (p.goias ? '' : 'Média dos vizinhos. ') + `${p.locais.join(', ')}.`, fonte: 'Conab', link: CB, ref: p.ref });
function adubo() {
  const c = D.conab || {}, o = [['Ureia agrícola', c.ureia], ['MAP 11-52-00', c.map], ['Superfosfato simples', c.ssp]].filter(x => x[1]).map(x => ins(...x));
  if (o.length) pinta('#t-adubo', o); else $('#t-adubo').textContent = 'Ainda sem leitura da Conab.';
}
function cidades() {
  document.querySelectorAll('[data-prod]').forEach(b => b.setAttribute('aria-pressed', b.dataset.prod === prod));
  const p = D.pracas?.[prod]; if (!p) { $('#cid-sub').textContent = 'Ainda sem leitura.'; $('#l-cidades').replaceChildren(); return; }
  $('#cid-sub').textContent = `${p.n} cidades em ${dia(p.ref)}, em R$ por ${prod === 'boi' ? 'arroba' : 'saca'}. O ponto amarelo marca o sul goiano` + (p.sul != null ? `, com média de ${n2(p.sul)} em ${p.n_sul} cidades` : '') + '. Cromínia não tem cotação própria nas fontes lidas; use a média das vizinhas.';
  $('#l-cidades').replaceChildren(...[...p.cidades].sort((a, b) => SUL.has(b[0]) - SUL.has(a[0]) || b[1] - a[1] || a[0].localeCompare(b[0], 'pt')).map(([c, v]) => el('li', SUL.has(c) ? { class: 's' } : {}, el('span', {}, c), el('span', {}, n2(v)))));
}
const pr = k => x => x.pracas?.[k] && praca(k, x);
const rp = (s, i) => x => x.reposicao && { v: x.reposicao[s][i].cab, ref: x.reposicao.ref };
const SER = { 'Boi gordo, média': pr('boi'), 'Diferencial de base, R$/@': x => x.scot_boi && { v: x.scot_boi.base_rs, ref: x.scot_boi.ref }, 'Escala de abate, dias': x => x.agrobrazil && { v: x.agrobrazil.escala, ref: x.agrobrazil.ref }, 'Boi magro': rp('macho', 0), 'Garrote': rp('macho', 1), 'Bezerro de ano': rp('macho', 2), 'Desmama macho': rp('macho', 3), 'Novilha': rp('femea', 1), 'Bezerra de ano': rp('femea', 2), 'Desmama fêmea': rp('femea', 3), 'Milho, média': pr('milho'), 'Sorgo, média': pr('sorgo'), 'Farelo de soja, média': pr('farelo') };
function opcoes() { const s = $('#serie'); if (!s.options.length) { s.append(...Object.keys(SER).map(k => new Option(k))); s.onchange = historico; } }
function historico() {
  const k = $('#serie').value, m = new Map(); for (const x of SERIE) { const p = SER[k](x); if (p?.ref && p.v != null) m.set(p.ref, p.v); }
  const pts = [...m].sort().map(([r, v]) => ({ x: r.slice(8) + '/' + r.slice(5, 7), v, r })), c = $('#g-hist');
  if (pts.length < 2) { c.replaceChildren(el('p', { class: 'sub' }, pts.length ? `Primeira cotação guardada: ${n2(pts[0].v)}, em ${dia(pts[0].r)}. A linha aparece quando houver uma segunda data.` : 'Ainda sem leitura.')); return; }
  linhas(c, pts, { rot: k, val: v => Math.abs(v) >= 1000 ? f0.format(v) : n2(v), dica: p => `${dia(p.r)}\n${n2(p.v)}` });
}
function fontes() {
  const h = new Date(D.gerado), fl = D.falhas || [];
  $('#fontes-sub').textContent = `Última leitura em ${h.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })}. O site lê as fontes três vezes por dia, de segunda a sexta. A Agrobrazil e o IFAG não aceitam leitura automática: neles vale a data que aparece ao lado do preço.` + (fl.length ? ` Sem resposta nesta leitura: ${fl.join('; ')}. Nesses casos vale o último preço lido, com a data dele.` : '');
  const l = [['Scot Consultoria', SC + 'boi-gordo/', 'Boi, boi China, base, futuro, reposição e milho'], ['Cotação do Dia', CD + 'boi-gordo/goias/', 'Boi, milho, sorgo e farelo por cidade de Goiás'], ['Agrobrazil, no Notícias Agrícolas', D.agrobrazil?.link || 'https://www.noticiasagricolas.com.br/analises/boi-agrobrazil/', 'Escala de abate e média dos negócios'], ['IFAG, no DadoAgro', 'https://dadoagro.com.br/cotacoes/nelore_macho_13_24/go', 'Nelore por idade, praça a praça'], ['Conab', CB, 'Ureia, MAP, superfosfato, ureia pecuária e caroço'], ['MilhoSoja', 'https://www.milhosoja.com.br/', 'Milheto']];
  $('#l-fontes').replaceChildren(...l.map(([n, u, q]) => el('li', {}, L(u, n), el('span', {}, q))));
}
function caixa(i) {
  const d = $('#caixa'), v = $('#cx-valor'); $('#cx-titulo').textContent = i.nome; v.value = meu(i.chave)?.v?.toString().replace('.', ',') || ''; $('#cx-tira').hidden = !meu(i.chave);
  d.onclose = () => { if (d.returnValue === 'salva') { const x = parseFloat(v.value.replace(/\./g, '').replace(',', '.')); if (x > 0) guarda.poe('meu-' + i.chave, JSON.stringify({ v: x, ref: new Date().toLocaleDateString('sv') })); } if (d.returnValue === 'tira') guarda.poe('meu-' + i.chave, null); racao(); };
  d.returnValue = ''; d.showModal();
}

/* ---------- eventos ---------- */
document.addEventListener('click', e => { const r = e.target.closest('[data-reg]'), p = e.target.closest('[data-prod]'); if (r) { reg = r.dataset.reg; guarda.poe('regiao', reg); desenha(); } if (p) { prod = p.dataset.prod; cidades(); } });
$('#sair').onclick = async () => { await cofre('tira'); location.reload(); };
$('#entrada').onsubmit = async e => {
  e.preventDefault(); const b = $('#entrada button'), a = $('#aviso'); b.disabled = true; a.textContent = 'Abrindo…';
  try { const k = await destranca($('#pin').value.trim().toLowerCase()); if ($('#lembra').checked) await cofre('poe', k); await carrega(k); a.textContent = ''; }
  catch (x) { a.textContent = x.message === 'pin' ? 'PIN incorreto. Confira e tente de novo.' : 'Não consegui ler os dados. Confira a internet e tente de novo.'; }
  b.disabled = false;
};
let larg = innerWidth; addEventListener('resize', () => { if (D && innerWidth !== larg) { larg = innerWidth; regua(); futuro(); historico(); } });
(async () => { const k = await cofre('le'); if (k) { $('#aviso').textContent = 'Abrindo…'; try { await carrega(k); } catch { $('#aviso').textContent = 'Digite o PIN para abrir.'; } } else $('#pin').focus(); })();
document.addEventListener('visibilitychange', async () => { if (!document.hidden && D && Date.now() - new Date(D.gerado) > 36e5) { const k = await cofre('le'); if (k) carrega(k).catch(() => { }); } });
