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
// média entre fontes: cada fonte pesa igual e só entra se for de até 16 dias antes da mais nova
function media(k, x = D) {
  const junta1 = sul => {
    const l = [], poe = (nome, v, ref, n, link) => { if (v != null && ref) l.push({ nome, v, ref, n, link }); }, p = x.pracas?.[k], c = x.conab_semana?.[k];
    if (p) poe('Cotação do Dia', sul ? p.sul : p.media, p.ref, sul ? p.n_sul : p.n);
    if (c) poe('Conab', sul ? c.sul : c.media, sul ? c.ref_sul || c.ref : c.ref, sul ? c.n_sul : c.n);
    if (k === 'boi') { if (x.scot_boi) poe('Scot', x.scot_boi.vista[sul ? 'sul' : 'go'], x.scot_boi.ref, 1); if (!sul && x.pecuaria) poe('Pecuária.com.br', x.pecuaria.valor, x.pecuaria.ref, 1); if (!sul && x.agrobrazil?.preco) poe('Agrobrazil', x.agrobrazil.preco, x.agrobrazil.ref, 1); }
    if (k === 'milho' && !sul && x.milho_scot) poe('Scot, Rio Verde', x.milho_scot.rio_verde, x.milho_scot.ref, 1);
    return l;
  };
  let sul = reg === 'sul', l = junta1(sul); if (sul && !l.length) { sul = false; l = junta1(false); } if (!l.length) return null;
  const ref = l.map(f => f.ref).sort().at(-1); l = l.filter(f => (new Date(ref) - new Date(f.ref)) / 864e5 <= 16);
  return { v: Math.round(l.reduce((s, f) => s + f.v, 0) / l.length * 100) / 100, ref, sul, fontes: l };
}
// na comparação entre dias só valem dias com as mesmas fontes, para a troca de fonte não parecer alta ou queda
const mesmas = k => { const h = media(k)?.fontes.map(f => f.nome).join(); return x => { const m = media(k, x); return m && m.fontes.map(f => f.nome).join() === h ? m : null; }; };
const rotulo = m => m.fontes.length > 1 ? `Média de ${m.fontes.length} fontes` : null;
const deFontes = m => m.fontes.map(f => [`${f.nome}${f.n > 1 ? `, ${f.n} praças` : ''}, ${curto(f.ref)}`, `R$\u00a0${n2(f.v)}`]);
const meu = k => { try { return JSON.parse(guarda.le('meu-' + k)); } catch { return null; } };
const anterior = f => { const a = f(D); for (let i = SERIE.length - 2; i >= 0; i--) { const j = junta(SERIE.slice(0, i + 1)); const b = f(j); if (b && a && b.ref < a.ref) return b; } return null; };

/* ---------- desenhos ---------- */
const boi = `<path fill="currentColor" d="M50 27.6C54.5 25.2 60 24.6 65.5 26.6C80 27.6 91 18.5 92.6 2.5C101 20 93.5 38.6 71.5 40C77 40.6 84.5 42.4 90 47.2C85 52.6 75 53.4 67.2 49.4C67 57.5 63.6 64.5 61.8 71.5C65.4 74.4 65 80.4 60.4 82.2C58 86.4 54 87.4 50 87.4C46 87.4 42 86.4 39.6 82.2C35 80.4 34.6 74.4 38.2 71.5C36.4 64.5 33 57.5 32.8 49.4C25 53.4 15 52.6 10 47.2C15.5 42.4 23 40.6 28.5 40C6.5 38.6 -1 20 7.4 2.5C9 18.5 20 27.6 34.5 26.6C40 24.6 45.5 25.2 50 27.6Z"/>`;
const desenho = (html, vb = '0 0 48 48') => { const s = sv('svg', { viewBox: vb, 'aria-hidden': 'true' }); s.innerHTML = html; return s; };
const BOI = '3 0 94 90';

/* ---------- telas ---------- */
// todo preço sai com R$ e unidade
const rs = v => `${v < 0 ? '\u2212' : ''}R$\u00a0${n2(Math.abs(v))}`;
const UNI = { saca: '/saca', tonelada: '/ton', 'R$/@': '/@', cabeca: '/cab.' };
const grana = (v, un) => [el('small', {}, 'R$\u00a0'), n2(v), el('small', {}, UNI[un] || '')];
const cartao = o => {
  const b = el('button', { type: 'button', class: 'linha' }), t = el('span', { class: 'txt' }, el('span', { class: 'nome' }, o.nome)), v = el('span', { class: 'num' }, el('span', { class: 'valor' }, ...(o.texto ? [o.texto] : grana(o.v, o.un))));
  const selo = o.fora || (o.ref && velho(o.ref) ? 'De ' + curto(o.ref) : null);
  if (o.sub) t.append(el('span', { class: 'un' }, o.sub));
  if (selo) t.append(el('span', { class: 'selo' }, selo));
  const s = seta(o.dif, o.texto); if (s) v.append(s);
  b.append(t, v, desenho('<path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 24 24'));
  b.onclick = () => folha(o); return b;
};
const seta = (d, pct) => d == null || Math.abs(d) < .005 ? null : el('span', { class: 'mud ' + (d > 0 ? 'sobe' : 'desce') }, `${d > 0 ? '▲' : '▼'} ${pct ? n2(Math.abs(d)) + ' ponto' : rs(Math.abs(d))}`);
const dif = f => { const a = f(D), b = anterior(f); return a && b ? Math.round((a.v - b.v) * 100) / 100 : null; };
const CD = 'https://cotacaododia.com/', SC = 'https://www.scotconsultoria.com.br/cotacoes/', CB = 'https://portaldeinformacoes.conab.gov.br/';
const deCid = p => [p.n > 1 ? ['Média de', `${p.n} cidades`] : null, p.n > 1 && !p.sul ? ['Menor e maior', `${rs(p.min)} e ${rs(p.max)}`] : null];
const onde = p => p.sul ? 'Sul de Goiás' : 'Goiás';

function telas() {
  document.querySelectorAll('[data-reg]').forEach(b => b.setAttribute('aria-pressed', b.dataset.reg === reg));
  document.querySelectorAll('[data-sexo]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sexo === sexo));
  telaBoi(); telaRepo(); telaRacao(); telaAdubo();
  const h = new Date(D.gerado); $('#hora').textContent = 'Atualizado\n' + h.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
}
// alta ou queda do futuro em reais e em porcentagem
const variou = c => { const s = seta(Math.round((c.ajuste - c.ant) * 100) / 100); if (s) s.append(` (${n2(Math.abs(c.ajuste / c.ant - 1) * 100)}%)`); return s; };
const diaB3 = t => { const [d, m] = (t || '').split('/'), k = MES.indexOf((m || '').toLowerCase()); return k < 0 ? '' : `${d.padStart(2, '0')}/${String(k + 1).padStart(2, '0')}`; };
function telaBoi() {
  const f = mesmas('boi'), b = media('boi'), s = D.scot_boi, g = D.agrobrazil, r = reg === 'sul' ? 'sul' : 'go';
  $('#preco-boi').textContent = b ? n2(b.v) : 'sem dado';
  $('#mud-boi').replaceChildren(...[seta(dif(f))].filter(Boolean));
  $('#cidades').hidden = !D.pracas?.boi;
  const vf = $('#fontes-boi'); vf.hidden = !b; if (b) { vf.textContent = rotulo(b) || b.fontes[0].nome; vf.onclick = () => folha({ nome: 'Boi gordo', v: b.v, un: 'R$/@', ref: b.ref, linhas: [['Onde', onde(b)], ...deFontes(b)], serie: f }); }
  const l = [];
  if (s) l.push({ nome: 'Pago à vista', v: s.vista[r], un: 'R$/@', ref: s.ref, fonte: 'Scot Consultoria', link: SC + 'boi-gordo/', serie: x => x.scot_boi && { v: x.scot_boi.vista[r], ref: x.scot_boi.ref } }, { nome: 'Pago em 30 dias', v: s.prazo[r], un: 'R$/@', ref: s.ref, fonte: 'Scot Consultoria', link: SC + 'boi-gordo/', serie: x => x.scot_boi && { v: x.scot_boi.prazo[r], ref: x.scot_boi.ref } });
  if (s?.base_pct != null) l.push({ nome: 'Diferencial de base', v: s.base_pct, texto: n2(s.base_pct) + '%', un: '', sub: `${rs(s.base_rs)} por arroba`, unidade: 'Goiás em relação a São Paulo', ref: s.ref, fonte: 'Scot Consultoria', link: SC + 'boi-gordo/', linhas: [['Goiás, à vista', `R$\u00a0${n2(s.vista.go)}`], ['São Paulo, à vista', `R$\u00a0${n2(s.vista.sp)}`], ['Diferença', `${rs(s.base_rs)}/@`]], serie: x => x.scot_boi?.base_pct != null ? { v: x.scot_boi.base_pct, ref: x.scot_boi.ref } : null });
  if (g) l.push({ nome: 'Escala de abate', v: g.escala, texto: f1.format(g.escala) + ' dias', un: '', ref: g.ref, fora: 'De ' + curto(g.ref), fonte: 'Agrobrazil', link: g.link, linhas: [['Média dos negócios', g.preco ? `R$\u00a0${n2(g.preco)}/@` : null]] });
  l.forEach(o => { if (o.serie) o.dif = dif(o.serie); });
  $('#mais-boi').replaceChildren(...l.map(cartao));
  const u = D.futuro; $('#futuro').hidden = !u; if (!u) return;
  $('#nota-futuro').textContent = 'Bolsa, preço de São Paulo' + (u.dia ? `, fechamento de ${diaB3(u.dia)}. Alta ou queda desde ${u.de ? diaB3(u.de) : 'o fechamento anterior'}` : '') + '.';
  $('#meses').replaceChildren(...u.contratos.map(c => { const [m, a] = c.venc.split('/'), k = MES.indexOf(m.toLowerCase());
    return el('li', {}, el('span', { class: 'mes' }, (MESES[k] || m) + (k === 0 ? ' 20' + a : '')), el('span', { class: 'num' }, el('span', { class: 'valor' }, ...grana(c.ajuste, 'R$/@')), variou(c) || '')); }));
}
function telaRepo() {
  const r = D.reposicao, alvo = $('#lista-repo'); if (!r) return alvo.replaceChildren(el('p', { class: 'vazio' }, 'Sem preço no momento.'));
  const fx = [['25_36'], ['13_24'], ['0_12'], ['0_12']];
  alvo.replaceChildren(...r[sexo].map((c, i) => { const m = D.ifag?.[`nelore_${sexo}_${fx[i][0]}`], id = ['25 a 36 meses', '13 a 24 meses', '0 a 12 meses', '0 a 12 meses'][i];
    const ser = x => x.reposicao && { v: x.reposicao[sexo][i].cab, ref: x.reposicao.ref };
    const arr = c.peso / 30, ida = ['', 'até 18 meses', 'até 12 meses', 'até 8 meses'][i], nome = c.nome.replace(' de ano', ''), pa = f1.format(arr).replace(',0', '');
    const b = cartao({ nome, v: c.cab, un: 'cabeca', sub: ida ? `${ida}\n${pa}@ (${c.peso} kg)` : `${pa}@ (${c.peso} kg)`, ref: r.ref, fonte: 'Scot Consultoria', link: SC + 'reposicao/', dif: dif(ser), serie: ser, unidade: 'por cabeça', linhas: [['Idade', ida], ['Peso', `${pa}@ (${c.peso} kg)`], ['Preço por arroba', `R$\u00a0${n2(c.cab / arr)}`], ['Preço por kg', `R$\u00a0${n2(c.kg)}`], ['Troca', `${n2(c.troca)} arrobas de boi gordo`], m ? [`IFAG, ${id}`, `R$ ${f0.format(m.media)} (${m.n} praças, ${curto(m.ref)})`] : null] });
    b.querySelector('.valor').after(el('span', { class: 'arr' }, `${rs(c.cab / arr)}/@`)); return b; }));
}
function telaRacao() {
  const o = [], cid = (k, nome, un, sl) => { const p = media(k); if (!p) return; const f = mesmas(k), c = praca(k); o.push({ nome, fora: reg === 'sul' && !p.sul ? 'Média de Goiás' : null, v: p.v, un, sub: rotulo(p), ref: p.ref, linhas: [['Onde', onde(p)], ...(p.fontes.length > 1 ? deFontes(p) : c ? deCid(c) : []), un === 'saca' ? ['Por tonelada', `R$ ${f0.format(p.v / .06)}`] : null], fonte: p.fontes.length > 1 ? null : p.fontes[0].nome, link: p.fontes.length > 1 ? null : `${CD}${sl}/goias/`, dif: dif(f), serie: f }); };
  cid('milho', 'Milho', 'saca', 'milho');
  const m = D.milho_scot; if (m) for (const [n, k] of [['Milho Rio Verde', 'rio_verde'], ['Milho Lucas do Rio Verde', 'lucas']]) { const f = x => x.milho_scot && { v: x.milho_scot[k], ref: x.milho_scot.ref }; o.push({ nome: n, v: m[k], un: 'saca', ref: m.ref, linhas: [['Por tonelada', `R$ ${f0.format(m[k] / .06)}`]], fonte: 'Scot Consultoria', link: SC + 'graos/', dif: dif(f), serie: f }); }
  cid('sorgo', 'Sorgo', 'saca', 'sorgo');
  const h = D.milheto; if (h) { const f = x => x.milheto && { v: x.milheto.valor, ref: x.milheto.ref }; o.push({ nome: 'Milheto', fora: reg === 'sul' ? 'Média de Goiás' : null, v: h.valor, un: 'saca', ref: h.ref, linhas: [['Onde', 'Goiás'], ['Por tonelada', `R$ ${f0.format(h.valor / .06)}`]], fonte: 'MilhoSoja', link: 'https://www.milhosoja.com.br/goias/preco-do-milheto-goias-go-cotacao-do-dia/', dif: dif(f), serie: f }); }
  cid('farelo', 'Farelo de soja', 'tonelada', 'farelo-de-soja');
  const c = D.caroco; if (c) o.push({ nome: 'Caroço de algodão', v: c.valor, un: 'tonelada', ref: c.ref, linhas: [['Onde', c.locais.join(' e ')], ['Menor e maior', `${rs(c.min)} e ${rs(c.max)}`]], fonte: 'Conab', link: CB });
  const p = D.conab?.ureia_pecuaria, w = meu('upec'); if (p || w) o.push({ chave: 'upec', nome: 'Ureia pecuária', v: w ? w.v : p.valor, un: 'tonelada', ref: w ? w.ref : p.ref, fora: w ? 'Meu preço' : velho(p.ref) ? 'Antigo, ' + curto(p.ref) : null, linhas: [['Onde', w ? 'Seu fornecedor' : p.locais.join(', ')]], fonte: w ? 'Você' : 'Conab', link: w ? null : CB, edita: 1 });
  for (const [k, i] of Object.entries(MAN.itens)) { const u = meu(k); o.push({ chave: k, nome: i.nome, v: u ? u.v : i.valor, un: 'tonelada', ref: u ? u.ref : i.ref, fora: u ? 'Meu preço' : i.local.replace('média nacional', 'Média do Brasil'), linhas: [['Onde', u ? 'Seu fornecedor' : i.local]], fonte: u ? 'Você' : i.fonte, link: u ? null : i.link, edita: 1 }); }
  const g = o.filter(x => x.un === 'saca'), t = o.filter(x => x.un !== 'saca');
  $('#lista-graos').replaceChildren(...g.map(cartao)); $('#lista-racao').replaceChildren(...t.map(cartao));
}
function telaAdubo() {
  const c = D.conab || {}, m = MAN.adubo, o = [];
  for (const [k, nome] of [['ureia', 'Ureia'], ['map', 'MAP'], ['ssp', 'Super simples']]) {
    const p = c[k], u = meu(k), con = p ? [`Conab, ${p.locais.length > 1 ? p.locais.length + ' cidades' : p.locais[0]}, ${curto(p.ref)}`, `R$\u00a0${n2(p.valor)}`] : null;
    // vale a amostra grande de notas fiscais; a Conab só assume se for mais nova e tiver 3 cidades ou mais
    const usaConab = p && (!m?.[k] || (p.ref > m.ref && p.n >= 3)), aeg = m?.[k] ? [`Brasil, ${curto(m.ref)}`, `R$\u00a0${n2(m[k])}`] : null;
    if (u) o.push({ chave: k, nome, v: u.v, un: 'tonelada', ref: u.ref, fora: 'Meu preço', linhas: [['Onde', 'Seu fornecedor'], aeg, con], fonte: 'Você', edita: 1 });
    else if (usaConab) o.push({ chave: k, nome, v: p.valor, un: 'tonelada', ref: p.ref, fora: (p.goias ? 'Goiás, ' : 'Vizinhos de Goiás, ') + curto(p.ref), linhas: [['Onde', p.locais.join(', ')]], fonte: 'Conab', link: CB, edita: 1 });
    else if (m?.[k]) o.push({ chave: k, nome, v: m[k], un: 'tonelada', ref: m.ref, fora: 'Brasil, ' + curto(m.ref), linhas: [['Onde', 'Brasil'], ['Amostra', `Notas fiscais de ${f0.format(m.n)} fazendas`], con], fonte: m.fonte, link: m.link, edita: 1 });
  }
  $('#lista-adubo').replaceChildren(...(o.length ? o.map(cartao) : [el('p', { class: 'vazio' }, 'Sem preço no momento.')]));
}

/* ---------- detalhe ---------- */
const F_ = $('#folha');
function folha(o) {
  const c = $('#dentro'), ls = [...(o.linhas || []), ['Data', dia(o.ref)]].filter(x => x && x[1]);
  const fonte = el('div', {}, el('dt', {}, 'Fonte'), el('dd', {}, o.link ? el('a', { href: o.link, target: '_blank', rel: 'noopener' }, o.fonte) : o.fonte));
  c.replaceChildren(el('h2', {}, o.nome), el('p', { class: 'grande' }, o.texto || rs(o.v)), el('p', { class: 'un' }, o.unidade || ({ saca: 'por saca de 60 kg', tonelada: 'por tonelada', 'R$/@': 'por arroba' }[o.un] ?? o.un)), el('dl', {}, ...ls.map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, b))), o.fonte ? fonte : ''));
  if (o.serie) { const g = grafico(o.serie); if (g) c.append(g); }
  if (o.edita) {
    const i = el('input', { id: 'novo', inputmode: 'decimal', placeholder: 'Ex.: 1.200' }), s = el('button', { type: 'submit', class: 'cheio' }, 'Salvar meu preço'), f = el('form', {}, el('label', { for: 'novo' }, 'Quanto você paga por tonelada?'), i, s);
    f.onsubmit = e => { e.preventDefault(); const x = parseFloat(i.value.replace(/\./g, '').replace(',', '.')); if (!(x > 0)) return i.focus(); guarda.poe('meu-' + o.chave, JSON.stringify({ v: x, ref: new Date().toLocaleDateString('sv') })); F_.close(); telas(); };
    c.append(f); if (meu(o.chave)) { const t = el('button', { type: 'button', class: 'claro' }, 'Apagar meu preço'); t.onclick = () => { guarda.poe('meu-' + o.chave, null); F_.close(); telas(); }; c.append(t); }
  }
  F_.showModal(); F_.scrollTop = 0;
}
function grafico(f) {
  const m = new Map(); for (const x of SERIE) { const p = f(x); if (p?.ref && p.v != null) m.set(p.ref, p.v); }
  const p = [...m].sort().slice(-30); if (p.length < 3) return null;
  const W = 320, H = 110, v = p.map(x => x[1]), a = Math.min(...v), b = Math.max(...v), y = z => 86 - (z - a) / (b - a || 1) * 62, x = i => 10 + i * 300 / (p.length - 1);
  const s = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'traco', role: 'img', 'aria-label': `De ${n2(v[0])} em ${dia(p[0][0])} a ${n2(v.at(-1))} em ${dia(p.at(-1)[0])}` });
  s.append(sv('path', { d: 'M' + v.map((z, i) => `${x(i)},${y(z)}`).join('L'), fill: 'none', stroke: '#7a4522', 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }), sv('circle', { cx: x(p.length - 1), cy: y(v.at(-1)), r: 5, fill: '#7a4522' }), sv('text', { x: 10, y: 106 }, curto(p[0][0])), sv('text', { x: 310, y: 106, 'text-anchor': 'end' }, curto(p.at(-1)[0])));
  return s;
}
function folhaCidades() {
  const p = D.pracas.boi, c = $('#dentro'), b = el('input', { type: 'search', placeholder: 'Buscar cidade', 'aria-label': 'Buscar cidade' }), l = el('ol', { class: 'cid' });
  const sem = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const pinta = () => { const q = sem(b.value), r = [...p.cidades].filter(([n]) => sem(n).includes(q)).sort((a, z) => SUL.has(z[0]) - SUL.has(a[0]) || a[0].localeCompare(z[0], 'pt')); l.replaceChildren(...(r.length ? r.map(([n, v]) => el('li', SUL.has(n) ? { class: 's' } : {}, el('span', {}, n), el('b', {}, `${rs(v)}/@`))) : [el('li', {}, 'Cidade sem preço. Veja a vizinha mais perto.')])); };
  b.oninput = pinta; pinta(); c.replaceChildren(el('h2', {}, 'Boi por cidade'), b, l, el('p', { class: 'un' }, dia(p.ref))); F_.showModal(); F_.scrollTop = 0;
}
function folhaFontes() {
  const l = [['Scot Consultoria', SC + 'boi-gordo/', 'Boi, reposição, meses à frente e milho'], ['Cotação do Dia', CD + 'boi-gordo/goias/', 'Preços por cidade'], ['Agrobrazil', D.agrobrazil?.link || 'https://www.noticiasagricolas.com.br/analises/boi-agrobrazil/', 'Escala de abate, atualizada à mão'], ['IFAG', 'https://dadoagro.com.br/cotacoes/nelore_macho_13_24/go', 'Nelore por idade, atualizado à mão'], ['Conab', CB, 'Boi, milho, sorgo, caroço e ureia pecuária'], ['Pecuária.com.br', 'https://www.pecuaria.com.br/cotacoes.php', 'Boi'], ['MilhoSoja', 'https://www.milhosoja.com.br/', 'Milheto'], ...(MAN.adubo ? [[MAN.adubo.fonte, MAN.adubo.link, 'Adubo, atualizado à mão']] : [])];
  const fl = D.falhas || [];
  $('#dentro').replaceChildren(el('h2', {}, 'De onde vêm os preços'), el('ul', { class: 'fon' }, ...l.map(([n, u, q]) => el('li', {}, el('a', { href: u, target: '_blank', rel: 'noopener' }, n), el('span', {}, q)))), ...(fl.length ? [el('p', { class: 'un' }, `Não responderam agora: ${fl.join('; ')}. Vale o último preço lido.`)] : [])); F_.showModal(); F_.scrollTop = 0;
}

/* ---------- comandos ---------- */
function vai(a) { aba = ['boi', 'reposicao', 'racao', 'adubo'].includes(a) ? a : 'boi'; document.querySelectorAll('.tela').forEach(t => t.hidden = t.id !== 'tela-' + aba); document.querySelectorAll('[data-aba]').forEach(b => b.dataset.aba === aba ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); scrollTo(0, 0); }
addEventListener('hashchange', () => vai(location.hash.slice(1)));
document.addEventListener('click', e => { const r = e.target.closest('[data-reg]'), s = e.target.closest('[data-sexo]'); if (r) { reg = r.dataset.reg; guarda.poe('regiao', reg); telas(); } if (s) { sexo = s.dataset.sexo; telas(); } if (e.target === F_ || e.target.closest('#fecha')) F_.close(); });
$('#cidades').onclick = folhaCidades; $('#ver-fontes').onclick = folhaFontes;
document.querySelectorAll('[data-ico]').forEach(x => x.append(x.dataset.ico === 'boi' ? desenho(boi, BOI) : desenho({ racao: `<path fill="currentColor" d="M24 3c7 4 9 14 8 25l-8 9-8-9C15 17 17 7 24 3zM9 19c7 5 12 13 13 26C11 43 7 33 9 19zM39 19c-7 5-12 13-13 26 11-2 15-12 13-26z"/>`, adubo: `<path fill="currentColor" d="M22 45V27C11 28 5 21 5 9c12 0 18 5 19 14C25 13 31 7 43 7c0 13-6 20-17 20v18z"/>`, repo: `<path fill="currentColor" d="M31 5l12 10-12 10v-6H8v-8h23zM17 23v6h23v8H17v6L5 33z"/>` }[x.dataset.ico])));
document.querySelectorAll('.gado').forEach((s, i) => { s.innerHTML = boi; });
$('#sair').onclick = async () => { await cofre('tira'); location.reload(); };
$('#entrada').onsubmit = async e => {
  e.preventDefault(); const b = $('#entrada button'), a = $('#aviso'); b.disabled = true; a.textContent = 'Abrindo…';
  try { const k = await destranca($('#pin').value.trim().toLowerCase()); await cofre('poe', k); await carrega(k); a.textContent = ''; }
  catch (x) { a.textContent = x.message === 'pin' ? 'PIN errado. Tente de novo.' : 'Sem internet. Tente de novo.'; }
  b.disabled = false;
};
(async () => { const k = await cofre('le'); if (k) { $('#aviso').textContent = 'Abrindo…'; try { await carrega(k); } catch { $('#aviso').textContent = 'Digite o PIN.'; } } })();
document.addEventListener('visibilitychange', async () => { if (!document.hidden && D && Date.now() - new Date(D.gerado) > 36e5) { const k = await cofre('le'); if (k) carrega(k).catch(() => { }); } });
