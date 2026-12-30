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
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dia = r => { if (!r) return ''; const [a, m, d] = r.split('-'); return d ? `${d}/${m}/${a}` : `${MESES[m - 1]} de ${a}`; };
const curto = r => { if (!r) return ''; const [a, m, d] = r.split('-'); return d ? `${d}/${m}` : `${MES[m - 1]}/${a.slice(2)}`; };
const velho = r => (Date.now() - new Date(r.length === 7 ? r + '-28' : r)) / 864e5 > 45;
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const SUL = new Set(['Piracanjuba', 'Morrinhos', 'Cromínia', 'Goiatuba', 'Caldas Novas', 'Itumbiara', 'Pontalina', 'Bela Vista de Goiás', 'Indiara', 'Jandaia']);
const guarda = { le: k => { try { return localStorage.getItem(k); } catch { return null; } }, poe: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { } } };
let D, MAN = { itens: {} }, SERIE = [], reg = guarda.le('regiao') || 'go', sexo = 'macho', aba = 'boi';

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
  telas(); if ($('#porta').dataset.ok !== '1') { $('#porta').dataset.ok = '1'; vai(location.hash.slice(1)); }
}

/* ---------- leitura dos valores ---------- */
const praca = (k, x = D) => { const p = x.pracas?.[k]; if (!p) return null; const sul = reg === 'sul' && p.sul != null; return { v: sul ? p.sul : p.media, n: sul ? p.n_sul : p.n, sul, ref: p.ref, min: p.min, max: p.max }; };
const meu = k => { try { return JSON.parse(guarda.le('meu-' + k)); } catch { return null; } };
const anterior = f => { const a = f(D); for (let i = SERIE.length - 2; i >= 0; i--) { const j = junta(SERIE.slice(0, i + 1)); const b = f(j); if (b && a && b.ref < a.ref) return b; } return null; };

/* ---------- desenhos ---------- */
const boi = (cor = '#fff', som = '#d9e0da') => `<path fill="${cor}" d="M14 34c1-7 5-11 13-11l22-1c4-6 9-9 14-7 3 1 4 4 7 6l9 3c5 2 8 5 11 8l5 4c2 2 1 5-2 5l-8 0c-3 0-5-1-7-2-1 5-4 9-8 11l-2 5 0 15h-6l-1-13-3-3-20 0-4 4-1 12h-6l0-13c-3-3-6-7-7-12-1 6-1 11-3 16-1 2-3 2-3 0 2-9 0-19 0-27z"/><path fill="${som}" d="M74 24c-1 4-4 6-9 6 2-4 5-6 9-6zM63 46c4 1 8-1 10-5-1 6-4 9-9 10zM24 57h5l0 13h-5zM66 56h5l0 14h-5z"/><circle cx="83" cy="31" r="1.5" fill="#22372b"/><path d="M75 22c0-4 1-6 3-8" stroke="#8b8f86" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
const saco = (t, c) => `<path fill="${c}" d="M13 13c6 3 16 3 22 0l3 5c3 7 3 17 0 23-8 3-20 3-28 0-3-6-3-16 0-23z"/><path fill="#fff" opacity=".35" d="M13 13c6 3 16 3 22 0l2 3c-7 3-19 3-26 0z"/><path d="M15 12l-2-5 5 2 6-3 6 3 5-2-2 5" fill="${c}"/><rect x="11" y="21" width="26" height="13" rx="3" fill="#fff"/><text x="24" y="31" text-anchor="middle" font-size="${t.length > 2 ? 9.5 : 11}" font-weight="800" fill="${c}">${t}</text>`;
const graos = (pts, c, r) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('');
const IC = {
  milho: `<path fill="#f7b916" d="M24 4c7 4 9 14 8 26l-8 8-8-8C15 18 17 8 24 4z"/><g stroke="#d99a06" stroke-width="1.5"><path d="M17 14h14M16 20h16M16 26h16M21 7v28M27 7v28"/></g><path fill="#3f9b4c" d="M24 45C13 43 9 33 11 19c6 5 11 13 13 26z"/><path fill="#2c7f3b" d="M24 45c11-2 15-12 13-26-6 5-11 13-13 26z"/>`,
  sorgo: `<path d="M24 46V22M24 38c-6-1-10-5-11-10M24 41c6-1 10-5 11-10" stroke="#3f9b4c" stroke-width="3" fill="none" stroke-linecap="round"/>${graos([[24, 5], [20, 9], [28, 9], [24, 11], [17, 14], [31, 14], [21, 15], [27, 15], [24, 18], [17, 20], [31, 20], [21, 22], [27, 22], [24, 25]], '#b5472a', 3.4)}`,
  milheto: `<path d="M24 46V28M24 40c-5 0-9-4-10-8M24 43c5 0 9-4 10-8" stroke="#3f9b4c" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="18.5" y="3" width="11" height="27" rx="5.5" fill="#a98b52"/>${graos([[22, 8], [26, 8], [22, 13], [26, 13], [22, 18], [26, 18], [22, 23], [26, 23]], '#d8c08a', 1.7)}`,
  farelo: `<path fill="#e3c27a" d="M4 38c4-13 12-20 20-20s16 7 20 20c-10 4-30 4-40 0z"/>${graos([[17, 28], [24, 24], [31, 29], [21, 34], [29, 35], [12, 35], [36, 35]], '#c39b47', 1.8)}<path fill="#58a74c" d="M15 12c5-6 14-6 19-1-5 6-14 6-19 1z"/>${graos([[20, 11.5], [25, 11], [30, 11]], '#e9e3a0', 2)}`,
  casca: `<path fill="#d9b368" d="M7 30C9 16 21 7 40 9 39 25 27 36 12 36z"/><path fill="#b98d3f" d="M7 30c11-1 24-8 33-21C39 25 27 36 12 36z"/>${graos([[17, 26], [24, 21], [31, 15]], '#f3dfae', 3.2)}`,
  caroco: `<path d="M24 45V32" stroke="#7a5a34" stroke-width="3.5" stroke-linecap="round"/><path fill="#7a5a34" d="M10 28c5 9 23 9 28 0l-6 10H16z"/><g fill="#fff" stroke="#c9d3cc" stroke-width="1.5"><circle cx="16" cy="21" r="8.5"/><circle cx="32" cy="21" r="8.5"/><circle cx="24" cy="13" r="8.5"/><circle cx="24" cy="25" r="8"/></g>`,
  torta: `<g fill="#a7793f"><rect x="5" y="27" width="18" height="12" rx="3"/><rect x="25" y="27" width="18" height="12" rx="3"/></g><rect x="15" y="14" width="18" height="12" rx="3" fill="#bf9152"/>${graos([[10, 32], [17, 34], [31, 33], [38, 31], [21, 19], [28, 21]], '#ead1a2', 1.6)}`,
  bagaco: `<g stroke-linecap="round" stroke-width="6" fill="none"><path d="M13 43L19 9" stroke="#8fae3c"/><path d="M24 44V8" stroke="#a7c14e"/><path d="M35 43L29 9" stroke="#8fae3c"/></g><g stroke="#5f7d22" stroke-width="1.8"><path d="M13 33l6 1M15 22l6 1M21 34h6M21 24h6M21 15h6M29 34l6-1M27 22l6-1"/></g><path d="M19 9c-3-5-8-6-12-5M29 9c3-5 8-6 12-5" stroke="#3f9b4c" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  upec: saco('Ureia', '#2f7fb8').replace('9.5', '8.5'), ureia: saco('N', '#2f7fb8'), map: saco('MAP', '#c4562c'), ssp: saco('P', '#7a5aa6'),
};
const desenho = (html, vb = '0 0 48 48') => { const s = sv('svg', { viewBox: vb, 'aria-hidden': 'true' }); s.innerHTML = html; return s; };
const BOI = '4 8 98 66';

/* ---------- telas ---------- */
const cartao = o => {
  const b = el('button', { type: 'button', class: 'cartao' + (o.classe ? ' ' + o.classe : '') });
  if (o.ico) b.append(el('span', { class: 'ico' }, desenho(o.ico, o.vb)));
  b.append(el('span', { class: 'nome' }, o.nome), el('span', { class: 'valor' }, o.texto || n2(o.v)), el('span', { class: 'un' }, o.un || ''));
  const s = seta(o.dif); if (s) b.append(s);
  if (o.fora) b.append(el('span', { class: 'selo' }, o.fora)); else if (o.ref && velho(o.ref)) b.append(el('span', { class: 'selo' }, 'De ' + curto(o.ref)));
  b.onclick = () => folha(o); return b;
};
const seta = d => d == null || Math.abs(d) < .005 ? null : el('span', { class: 'mud ' + (d > 0 ? 'sobe' : 'desce') }, `${d > 0 ? '▲' : '▼'} ${n2(Math.abs(d))}`);
const dif = f => { const a = f(D), b = anterior(f); return a && b ? Math.round((a.v - b.v) * 100) / 100 : null; };
const CD = 'https://cotacaododia.com/', SC = 'https://www.scotconsultoria.com.br/cotacoes/', CB = 'https://portaldeinformacoes.conab.gov.br/';
const deCid = p => [p.n > 1 ? ['Média de', `${p.n} cidades`] : null, p.n > 1 && !p.sul ? ['Menor e maior', `${n2(p.min)} e ${n2(p.max)}`] : null];
const onde = p => p.sul ? 'Sul de Goiás' : 'Goiás';

function telas() {
  document.querySelectorAll('[data-reg]').forEach(b => b.setAttribute('aria-pressed', b.dataset.reg === reg));
  document.querySelectorAll('[data-sexo]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sexo === sexo));
  telaBoi(); telaRepo(); telaRacao(); telaAdubo();
  const h = new Date(D.gerado); $('#hora').textContent = 'Atualizado ' + h.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
}
function telaBoi() {
  const f = x => praca('boi', x), b = praca('boi'), s = D.scot_boi, c = D.boi_china, g = D.agrobrazil, r = reg === 'sul' ? 'sul' : 'go';
  $('#preco-boi').textContent = b ? n2(b.v) : 'sem dado';
  $('#mud-boi').replaceChildren(...[seta(dif(f))].filter(Boolean));
  $('#cidades').hidden = !b;
  const l = [];
  if (s) l.push({ nome: 'À vista', v: s.vista[r], un: 'R$/@', ref: s.ref, fonte: 'Scot Consultoria', link: SC + 'boi-gordo/', serie: x => x.scot_boi && { v: x.scot_boi.vista[r], ref: x.scot_boi.ref } }, { nome: 'Em 30 dias', v: s.prazo[r], un: 'R$/@', ref: s.ref, fonte: 'Scot Consultoria', link: SC + 'boi-gordo/', serie: x => x.scot_boi && { v: x.scot_boi.prazo[r], ref: x.scot_boi.ref } });
  if (c) l.push({ nome: 'Boi China', v: c.valor, un: 'R$/@, em 30 dias', ref: c.ref, fonte: 'Scot Consultoria', link: SC + 'boi-gordo/', serie: x => x.boi_china && { v: x.boi_china.valor, ref: x.boi_china.ref } });
  if (s) l.push({ nome: 'Diferença para São Paulo', v: s.base_rs, un: 'R$/@', ref: s.ref, fonte: 'Scot Consultoria', link: SC + 'boi-gordo/', linhas: [['Em porcentagem', s.base_pct != null ? n2(s.base_pct) + '%' : null]], serie: x => x.scot_boi && { v: x.scot_boi.base_rs, ref: x.scot_boi.ref } });
  if (g) l.push({ nome: 'Escala de abate', v: g.escala, texto: f1.format(g.escala), un: 'dias', ref: g.ref, fora: 'De ' + curto(g.ref), fonte: 'Agrobrazil', link: g.link, linhas: [['Média dos negócios', g.preco ? `R$ ${n2(g.preco)}/@` : null]] });
  l.forEach(o => { if (o.serie) o.dif = dif(o.serie); });
  $('#mais-boi').replaceChildren(...l.map(cartao));
  const u = D.futuro; $('#futuro').hidden = !u; if (!u) return;
  $('#meses').replaceChildren(...u.contratos.map(c => { const [m, a] = c.venc.split('/'), k = MES.indexOf(m.toLowerCase());
    return el('li', {}, el('span', { class: 'mes' }, (MESES[k] || m) + (k === 0 ? ' 20' + a : '')), el('b', {}, n2(c.ajuste)), seta(Math.round((c.ajuste - c.ant) * 100) / 100) || el('span')); }));
}
function telaRepo() {
  const r = D.reposicao, alvo = $('#lista-repo'); if (!r) return alvo.replaceChildren(el('p', { class: 'vazio' }, 'Sem preço no momento.'));
  const tam = [1, .88, .74, .62], fx = [['25_36'], ['13_24'], ['0_12'], ['0_12']];
  alvo.replaceChildren(...r[sexo].map((c, i) => { const m = D.ifag?.[`nelore_${sexo}_${fx[i][0]}`], id = ['25 a 36 meses', '13 a 24 meses', '0 a 12 meses', '0 a 12 meses'][i];
    const ser = x => x.reposicao && { v: x.reposicao[sexo][i].cab, ref: x.reposicao.ref };
    const b = cartao({ nome: c.nome, v: c.cab, un: `${c.peso} kg`, ico: boi('#fff', '#d3ddd5'), vb: BOI, ref: r.ref, fonte: 'Scot Consultoria', link: SC + 'reposicao/', classe: 'largo', dif: dif(ser), serie: ser, unidade: 'R$ por cabeça', linhas: [['Peso', `${c.peso} kg`], ['Preço por kg', `R$ ${n2(c.kg)}`], ['Paga com', `${f1.format(c.troca)} arrobas de boi`], m ? [`IFAG, ${id}`, `R$ ${f0.format(m.media)} (${m.n} praças, ${curto(m.ref)})`] : null] });
    b.querySelector('.ico svg').style.width = tam[i] * 100 + '%'; b.querySelector('.un').textContent = `${c.peso} kg, R$ ${n2(c.kg)} o kg`; return b; }));
}
function telaRacao() {
  const o = [], cid = (k, nome, un, ico, sl) => { const p = praca(k); if (!p) return; const f = x => praca(k, x); o.push({ nome, fora: reg === 'sul' && !p.sul ? 'Média de Goiás' : null, v: p.v, un, ico, ref: p.ref, linhas: [['Onde', onde(p)], ...deCid(p), un === 'saca' ? ['Por tonelada', `R$ ${f0.format(p.v / .06)}`] : null], fonte: 'Cotação do Dia', link: `${CD}${sl}/goias/`, dif: dif(f), serie: f }); };
  cid('milho', 'Milho', 'saca', IC.milho, 'milho');
  const m = D.milho_scot; if (m) for (const [n, k] of [['Milho Rio Verde', 'rio_verde'], ['Milho Lucas do Rio Verde', 'lucas']]) { const f = x => x.milho_scot && { v: x.milho_scot[k], ref: x.milho_scot.ref }; o.push({ nome: n, v: m[k], un: 'saca', ico: IC.milho, ref: m.ref, linhas: [['Por tonelada', `R$ ${f0.format(m[k] / .06)}`]], fonte: 'Scot Consultoria', link: SC + 'graos/', dif: dif(f), serie: f }); }
  cid('sorgo', 'Sorgo', 'saca', IC.sorgo, 'sorgo');
  const h = D.milheto; if (h) { const f = x => x.milheto && { v: x.milheto.valor, ref: x.milheto.ref }; o.push({ nome: 'Milheto', fora: reg === 'sul' ? 'Média de Goiás' : null, v: h.valor, un: 'saca', ico: IC.milheto, ref: h.ref, linhas: [['Onde', 'Goiás'], ['Por tonelada', `R$ ${f0.format(h.valor / .06)}`]], fonte: 'MilhoSoja', link: 'https://www.milhosoja.com.br/goias/preco-do-milheto-goias-go-cotacao-do-dia/', dif: dif(f), serie: f }); }
  cid('farelo', 'Farelo de soja', 'tonelada', IC.farelo, 'farelo-de-soja');
  const c = D.caroco; if (c) o.push({ nome: 'Caroço de algodão', v: c.valor, un: 'tonelada', ico: IC.caroco, ref: c.ref, linhas: [['Onde', c.locais.join(' e ')], ['Menor e maior', `${n2(c.min)} e ${n2(c.max)}`]], fonte: 'Conab', link: CB });
  const p = D.conab?.ureia_pecuaria; if (p) o.push({ nome: 'Ureia pecuária', v: p.valor, un: 'tonelada', ico: IC.upec, ref: p.ref, linhas: [['Onde', p.locais.join(', ')]], fonte: 'Conab', link: CB });
  for (const [k, i] of Object.entries(MAN.itens)) { const u = meu(k); o.push({ chave: k, nome: i.nome, v: u ? u.v : i.valor, un: 'tonelada', ico: IC[k], ref: u ? u.ref : i.ref, fora: u ? 'Meu preço' : i.local.replace('média nacional', 'Média do Brasil'), linhas: [['Onde', u ? 'Seu fornecedor' : i.local]], fonte: u ? 'Você' : i.fonte, link: u ? null : i.link, edita: 1 }); }
  $('#lista-racao').replaceChildren(...o.map(cartao));
}
function telaAdubo() {
  const c = D.conab || {}, o = [['Ureia', c.ureia, IC.ureia], ['MAP', c.map, IC.map], ['Super simples', c.ssp, IC.ssp]].filter(x => x[1]).map(([nome, p, ico]) => ({ nome, v: p.valor, un: 'tonelada', ico, ref: p.ref, fora: p.goias ? null : 'Vizinhos de Goiás', linhas: [['Onde', p.locais.join(', ')], p.n_regiao > 1 && p.goias ? ['Média com vizinhos', `R$ ${n2(p.regiao)}`] : null], fonte: 'Conab', link: CB }));
  $('#lista-adubo').replaceChildren(...(o.length ? o.map(cartao) : [el('p', { class: 'vazio' }, 'Sem preço no momento.')])); $('#mes-adubo').textContent = o.length ? 'Preços de ' + dia(o.map(x => x.ref).sort().at(-1)) : '';
}

/* ---------- detalhe ---------- */
const F_ = $('#folha');
function folha(o) {
  const c = $('#dentro'), ls = [...(o.linhas || []), ['Data', dia(o.ref)]].filter(x => x && x[1]);
  const fonte = el('div', {}, el('dt', {}, 'Fonte'), el('dd', {}, o.link ? el('a', { href: o.link, target: '_blank', rel: 'noopener' }, o.fonte) : o.fonte));
  c.replaceChildren(el('h2', {}, o.nome), el('p', { class: 'grande' }, o.texto || n2(o.v)), el('p', { class: 'un' }, o.unidade || (o.un === 'saca' ? 'R$ por saca de 60 kg' : o.un === 'tonelada' ? 'R$ por tonelada' : o.un)), el('dl', {}, ...ls.map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, b))), fonte));
  if (o.serie) { const g = grafico(o.serie); if (g) c.append(g); }
  if (o.edita) {
    const i = el('input', { id: 'novo', inputmode: 'decimal', placeholder: 'Ex.: 1.200' }), s = el('button', { type: 'submit', class: 'cheio' }, 'Salvar meu preço'), f = el('form', {}, el('label', { for: 'novo' }, 'Quanto você paga por tonelada?'), i, s);
    f.onsubmit = e => { e.preventDefault(); const x = parseFloat(i.value.replace(/\./g, '').replace(',', '.')); if (!(x > 0)) return i.focus(); guarda.poe('meu-' + o.chave, JSON.stringify({ v: x, ref: new Date().toLocaleDateString('sv') })); F_.close(); telaRacao(); };
    c.append(f); if (meu(o.chave)) { const t = el('button', { type: 'button', class: 'claro' }, 'Apagar meu preço'); t.onclick = () => { guarda.poe('meu-' + o.chave, null); F_.close(); telaRacao(); }; c.append(t); }
  }
  F_.showModal(); F_.scrollTop = 0;
}
function grafico(f) {
  const m = new Map(); for (const x of SERIE) { const p = f(x); if (p?.ref && p.v != null) m.set(p.ref, p.v); }
  const p = [...m].sort().slice(-30); if (p.length < 3) return null;
  const W = 320, H = 110, v = p.map(x => x[1]), a = Math.min(...v), b = Math.max(...v), y = z => 86 - (z - a) / (b - a || 1) * 62, x = i => 10 + i * 300 / (p.length - 1);
  const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'traco', role: 'img', 'aria-label': `De ${n2(v[0])} em ${dia(p[0][0])} a ${n2(v.at(-1))} em ${dia(p.at(-1)[0])}` });
  s.append(sv('path', { d: 'M' + v.map((z, i) => `${x(i)},${y(z)}`).join('L'), fill: 'none', stroke: '#11793f', 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }), sv('circle', { cx: x(p.length - 1), cy: y(v.at(-1)), r: 5, fill: '#11793f' }), sv('text', { x: 10, y: 106 }, curto(p[0][0])), sv('text', { x: 310, y: 106, 'text-anchor': 'end' }, curto(p.at(-1)[0])));
  return s;
}
function folhaCidades() {
  const p = D.pracas.boi, c = $('#dentro'), b = el('input', { type: 'search', placeholder: 'Buscar cidade', 'aria-label': 'Buscar cidade' }), l = el('ol', { class: 'cid' });
  const sem = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const pinta = () => { const q = sem(b.value), r = [...p.cidades].filter(([n]) => sem(n).includes(q)).sort((a, z) => SUL.has(z[0]) - SUL.has(a[0]) || a[0].localeCompare(z[0], 'pt')); l.replaceChildren(...(r.length ? r.map(([n, v]) => el('li', SUL.has(n) ? { class: 's' } : {}, el('span', {}, n), el('b', {}, n2(v)))) : [el('li', {}, 'Cidade sem preço. Veja a vizinha mais perto.')])); };
  b.oninput = pinta; pinta(); c.replaceChildren(el('h2', {}, 'Boi por cidade'), b, l, el('p', { class: 'un' }, `R$ por arroba, ${dia(p.ref)}`)); F_.showModal(); F_.scrollTop = 0;
}
function folhaFontes() {
  const l = [['Scot Consultoria', SC + 'boi-gordo/', 'Boi, reposição, meses à frente e milho'], ['Cotação do Dia', CD + 'boi-gordo/goias/', 'Preços por cidade'], ['Agrobrazil', D.agrobrazil?.link || 'https://www.noticiasagricolas.com.br/analises/boi-agrobrazil/', 'Escala de abate, atualizada à mão'], ['IFAG', 'https://dadoagro.com.br/cotacoes/nelore_macho_13_24/go', 'Nelore por idade, atualizado à mão'], ['Conab', CB, 'Adubo, ureia pecuária e caroço'], ['MilhoSoja', 'https://www.milhosoja.com.br/', 'Milheto']];
  const fl = D.falhas || [];
  $('#dentro').replaceChildren(el('h2', {}, 'De onde vêm os preços'), el('ul', { class: 'fon' }, ...l.map(([n, u, q]) => el('li', {}, el('a', { href: u, target: '_blank', rel: 'noopener' }, n), el('span', {}, q)))), ...(fl.length ? [el('p', { class: 'un' }, `Não responderam agora: ${fl.join('; ')}. Vale o último preço lido.`)] : [])); F_.showModal(); F_.scrollTop = 0;
}

/* ---------- comandos ---------- */
function vai(a) { aba = ['boi', 'reposicao', 'racao', 'adubo'].includes(a) ? a : 'boi'; document.querySelectorAll('.tela').forEach(t => t.hidden = t.id !== 'tela-' + aba); document.querySelectorAll('[data-aba]').forEach(b => b.dataset.aba === aba ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); scrollTo(0, 0); }
addEventListener('hashchange', () => vai(location.hash.slice(1)));
document.addEventListener('click', e => { const r = e.target.closest('[data-reg]'), s = e.target.closest('[data-sexo]'); if (r) { reg = r.dataset.reg; guarda.poe('regiao', reg); telas(); } if (s) { sexo = s.dataset.sexo; telas(); } if (e.target === F_ || e.target.closest('#fecha')) F_.close(); });
$('#cidades').onclick = folhaCidades; $('#ver-fontes').onclick = folhaFontes;
document.querySelectorAll('[data-ico]').forEach(x => x.append(x.dataset.ico === 'boi' ? desenho(boi('currentColor', 'transparent').replace('#22372b', 'transparent').replace('#8b8f86', 'currentColor'), BOI) : desenho({ racao: `<path fill="currentColor" d="M24 3c7 4 9 14 8 25l-8 9-8-9C15 17 17 7 24 3zM9 19c7 5 12 13 13 26C11 43 7 33 9 19zM39 19c-7 5-12 13-13 26 11-2 15-12 13-26z"/>`, adubo: `<path fill="currentColor" d="M22 45V27C11 28 5 21 5 9c12 0 18 5 19 14C25 13 31 7 43 7c0 13-6 20-17 20v18z"/>`, repo: `<path fill="currentColor" d="M31 5l12 10-12 10v-6H8v-8h23zM17 23v6h23v8H17v6L5 33z"/>` }[x.dataset.ico])));
document.querySelectorAll('.gado').forEach((s, i) => { s.innerHTML = boi('#fff', '#d6dfd8'); });
$('#sair').onclick = async () => { await cofre('tira'); location.reload(); };
$('#entrada').onsubmit = async e => {
  e.preventDefault(); const b = $('#entrada button'), a = $('#aviso'); b.disabled = true; a.textContent = 'Abrindo…';
  try { const k = await destranca($('#pin').value.trim().toLowerCase()); await cofre('poe', k); await carrega(k); a.textContent = ''; }
  catch (x) { a.textContent = x.message === 'pin' ? 'PIN errado. Tente de novo.' : 'Sem internet. Tente de novo.'; }
  b.disabled = false;
};
(async () => { const k = await cofre('le'); if (k) { $('#aviso').textContent = 'Abrindo…'; try { await carrega(k); } catch { $('#aviso').textContent = 'Digite o PIN.'; } } })();
document.addEventListener('visibilitychange', async () => { if (!document.hidden && D && Date.now() - new Date(D.gerado) > 36e5) { const k = await cofre('le'); if (k) carrega(k).catch(() => { }); } });
