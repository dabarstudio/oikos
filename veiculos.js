// Denário — "Carros": abastecimentos (km/L), serviços com lembrete, despesas e lista de compras de cada veículo.
// Cada gasto pode entrar na hora no orçamento (envelope Carro), sem digitar duas vezes.
(function () {
  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const nf = (v, d) => (v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const brl = (v) => (v == null || !isFinite(v) ? '—' : BRL.format(v));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (v) => { if (v == null || String(v).trim() === '') return null; let s = String(v).replace(/[^\d.,-]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); const n = parseFloat(s); return isFinite(n) ? n : null; };
  const kmv = (v) => { const s = String(v == null ? '' : v).replace(/\D/g, ''); return s ? parseInt(s, 10) : null; };
  const hoje = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const br = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
  const dias = (iso) => Math.round((new Date(iso + 'T12:00:00') - new Date(hoje() + 'T12:00:00')) / 864e5);
  const opts = (arr, sel) => arr.map((o) => `<option${o === sel ? ' selected' : ''}>${esc(o)}</option>`).join('');

  const COMB = ['Gasolina comum', 'Gasolina aditivada', 'Gasolina premium', 'Etanol', 'Diesel S10', 'Diesel S500', 'GNV'];
  const SERV = ['Troca de óleo', 'Filtro de óleo', 'Filtro de ar', 'Filtro de combustível', 'Filtro de cabine', 'Velas e cabos', 'Correia dentada', 'Correia do alternador', 'Pastilhas de freio', 'Discos de freio', 'Fluido de freio', 'Sistema de arrefecimento', 'Bateria', 'Pneus', 'Alinhamento e balanceamento', 'Calibragem', 'Suspensão', 'Embreagem', 'Elétrica', 'Ar-condicionado', 'Revisão geral', 'Funilaria e pintura', 'Lavagem', 'Outro'];
  const DESP = ['IPVA', 'Licenciamento', 'Seguro', 'Multa', 'Financiamento', 'Estacionamento', 'Pedágio', 'Lavagem', 'Acessórios', 'Documentação', 'Outro'];
  const FORMAS = [['pix', '⚡', 'PIX'], ['credito', '💳', 'Crédito'], ['debito', '🏦', 'Débito'], ['dinheiro', '💵', 'Dinheiro']];
  const EMOJIS = ['🚗', '🚙', '🛻', '🏍️', '🚐', '🚚', '🚜'];
  const TIPO = { abast: ['⛽', 'Abastecimento'], servico: ['🔧', 'Serviço'], despesa: ['🧾', 'Despesa'] };

  let root, sh, carros = [], regs = [], atual = null, aba = 'hist', filtro = 'tudo', f = null, carregando = false;
  const carro = () => carros.find((c) => c.id === atual) || carros[0];
  const D = (r) => r.dados || {};

  // ---------- cálculos ----------
  function odometro() { const ks = regs.filter((r) => r.km != null && r.tipo !== 'compra').map((r) => r.km); return ks.length ? { max: Math.max(...ks), min: Math.min(...ks) } : null; }
  function consumo() {
    // método do tanque cheio: km entre dois tanques cheios ÷ litros colocados depois do primeiro
    const a = regs.filter((r) => r.tipo === 'abast' && r.km != null).sort((x, y) => x.km - y.km || String(x.data).localeCompare(y.data));
    const res = {}; let prev = null, lit = 0;
    for (const r of a) {
      const d = D(r); if (d.esqueci) { prev = null; lit = 0; }
      lit += Number(d.litros) || 0;
      if (d.cheio !== false) { if (prev != null && lit > 0 && r.km > prev) res[r.id] = { kml: (r.km - prev) / lit, km: r.km - prev, lit }; prev = r.km; lit = 0; }
    }
    return res;
  }
  function lembretes() {
    const od = odometro(), km = od ? od.max : null, por = {};
    regs.filter((r) => r.tipo === 'servico' && (D(r).proxKm != null || D(r).proxData)).forEach((r) => { const k = D(r).servico === 'Outro' ? r.id : D(r).servico; if (!por[k] || r.data > por[k].data) por[k] = r; });
    const out = Object.values(por).map((r) => {
      const d = D(r); let st = 'ok'; const tx = [];
      if (d.proxKm != null) { if (km != null) { const fa = d.proxKm - km; tx.push(fa >= 0 ? 'faltam ' + nf(fa, 0) + ' km' : 'passou ' + nf(-fa, 0) + ' km'); if (fa < 0) st = 'venc'; else if (fa <= 1000) st = 'breve'; } else tx.push('aos ' + nf(d.proxKm, 0) + ' km'); }
      if (d.proxData) { const dd = dias(d.proxData); tx.push(dd >= 0 ? (dd === 0 ? 'vence hoje' : 'em ' + dd + ' dia' + (dd > 1 ? 's' : '')) + ' (' + br(d.proxData).slice(0, 5) + ')' : 'venceu em ' + br(d.proxData)); if (dd < 0) st = 'venc'; else if (dd <= 30 && st !== 'venc') st = 'breve'; }
      return { r, st, tx: tx.join(' · ') };
    });
    const o = { venc: 0, breve: 1, ok: 2 }; return out.sort((a, b) => o[a.st] - o[b.st]);
  }
  function resumo() {
    const c = consumo(), ks = Object.values(c), od = odometro();
    const kmT = ks.reduce((s, x) => s + x.km, 0), ltT = ks.reduce((s, x) => s + x.lit, 0);
    const ab = regs.filter((r) => r.tipo === 'abast').sort((a, b) => (b.km || 0) - (a.km || 0) || String(b.data).localeCompare(a.data));
    const ultKml = ab.find((r) => c[r.id]);
    const soma = (t) => regs.filter((r) => r.tipo === t).reduce((s, r) => s + (Number(r.valor) || 0), 0);
    const g = { abast: soma('abast'), servico: soma('servico'), despesa: soma('despesa') }; g.tot = g.abast + g.servico + g.despesa;
    return { c, od, media: ltT ? kmT / ltT : null, ult: ultKml ? c[ultKml.id].kml : null, ultPreco: ab[0] && D(ab[0]).preco, g, rodado: od ? od.max - od.min : 0 };
  }

  // ---------- tela ----------
  function render() {
    if (!root) return;
    if (carregando && !carros.length) { root.innerHTML = '<h1 class="vh-h">Carros</h1><div class="vh-card"><p class="vh-muted">Carregando…</p></div>'; return; }
    if (!carros.length) {
      root.innerHTML = `<h1 class="vh-h">Carros</h1><p class="vh-sub">Combustível, manutenção e despesas de cada veículo, num lugar só.</p>
        <div class="vh-card vh-vazio"><div class="vh-big">🚗</div><p>Cadastre o primeiro carro para começar.</p><button type="button" class="vh-btn" data-vnovo>＋ Cadastrar veículo</button></div>`;
      return;
    }
    const v = carro(), R = resumo(), L = lembretes();
    const sub = [v.modelo, v.ano, v.placa].filter(Boolean).join(' · ');
    let h = `<h1 class="vh-h">Carros</h1>
      <div class="vh-chips">${carros.map((c) => `<button type="button" class="vh-chip${c.id === v.id ? ' on' : ''}" data-vsel="${c.id}">${c.emoji || '🚗'} ${esc(c.nome)}</button>`).join('')}<button type="button" class="vh-chip vh-plus" data-vnovo aria-label="Adicionar veículo">＋</button></div>
      <div class="vh-carro"><span class="vh-em">${v.emoji || '🚗'}</span><span class="vh-cn"><b>${esc(v.nome)}</b><small>${esc(sub) || 'Toque em ✏️ para completar os dados'}</small></span><button type="button" class="vh-ed" data-vrel aria-label="Relatório do veículo">📄</button><button type="button" class="vh-ed" data-vedit aria-label="Editar veículo">✏️</button></div>
      <div class="vh-acts"><button type="button" data-vform="abast"><span>⛽</span>Abastecer</button><button type="button" data-vform="servico"><span>🔧</span>Serviço</button><button type="button" data-vform="despesa"><span>🧾</span>Despesa</button></div>
      <div class="vh-stats">
        <div><b>${R.od ? nf(R.od.max, 0) : '—'}</b><span>km no painel</span></div>
        <div><b>${nf(R.media, 1)}</b><span>km/L médio</span></div>
        <div><b>${R.rodado > 0 && R.g.tot ? brl(R.g.tot / R.rodado) : '—'}</b><span>custo por km</span></div>
      </div>`;
    if (R.ult != null) h += `<p class="vh-ultimo">Último tanque: <b>${nf(R.ult, 1)} km/L</b>${R.ultPreco ? ' · último preço <b>' + brl(R.ultPreco) + '/L</b>' : ''}</p>`;
    h += `<div class="vh-card"><div class="vh-ct"><h3>🔔 Próximas manutenções</h3></div>${L.length ? L.map((l) => `<div class="vh-lem vh-${l.st}"><span class="vh-dot"></span><span class="vh-lt"><b>${esc(D(l.r).servico === 'Outro' ? D(l.r).desc : D(l.r).servico)}</b><small>${l.tx}</small></span><em>${l.st === 'venc' ? 'Vencido' : l.st === 'breve' ? 'Em breve' : 'Ok'}</em></div>`).join('') : '<p class="vh-muted">Ao anotar um serviço, diga quando é a próxima (em km ou data) e o aviso aparece aqui.</p>'}</div>`;
    if (R.g.tot > 0) {
      const p = (x) => (x / R.g.tot * 100).toFixed(1) + '%';
      h += `<div class="vh-card"><div class="vh-ct"><h3>💰 Quanto o ${esc(v.nome)} já custou</h3><span>${brl(R.g.tot)}</span></div>
        <div class="vh-bar"><i style="width:${p(R.g.abast)};background:#1b7a4e"></i><i style="width:${p(R.g.servico)};background:#3d6fa8"></i><i style="width:${p(R.g.despesa)};background:#c2702f"></i></div>
        ${[['⛽ Combustível', R.g.abast, '#1b7a4e'], ['🔧 Serviços', R.g.servico, '#3d6fa8'], ['🧾 Despesas', R.g.despesa, '#c2702f']].map(([n, x, c]) => `<div class="vh-leg"><span><i style="background:${c}"></i>${n}</span><b>${brl(x)}</b></div>`).join('')}</div>`;
    }
    const nCompra = regs.filter((r) => r.tipo === 'compra' && !D(r).ok).length;
    h += `<div class="vh-tabs"><button type="button" data-vaba="hist" class="${aba === 'hist' ? 'on' : ''}">Histórico</button><button type="button" data-vaba="compras" class="${aba === 'compras' ? 'on' : ''}">Compras${nCompra ? ' <small>' + nCompra + '</small>' : ''}</button></div>`;
    h += aba === 'compras' ? telaCompras() : telaHist(R.c);
    root.innerHTML = h;
  }

  function telaHist(c) {
    const FL = [['tudo', 'Tudo'], ['abast', '⛽'], ['servico', '🔧'], ['despesa', '🧾']];
    const l = regs.filter((r) => r.tipo !== 'compra' && (filtro === 'tudo' || r.tipo === filtro)).sort((a, b) => String(b.data).localeCompare(a.data) || (b.km || 0) - (a.km || 0));
    let h = `<div class="vh-fl">${FL.map(([k, n]) => `<button type="button" data-vfil="${k}" class="${filtro === k ? 'on' : ''}">${n}</button>`).join('')}</div><div class="vh-card vh-list">`;
    if (!l.length) h += '<p class="vh-muted">Nada anotado ainda. Use os botões ⛽ 🔧 🧾 lá em cima.</p>';
    let mes = '';
    for (const r of l.slice(0, 300)) {
      const d = D(r), m = String(r.data).slice(0, 7);
      if (m !== mes) { mes = m; const [a, mm] = m.split('-'); h += `<p class="vh-mes">${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+mm - 1]} ${a}</p>`; }
      let t = '', s = '';
      if (r.tipo === 'abast') { t = nf(d.litros, 2) + ' L · ' + esc(d.comb || ''); s = (d.preco ? brl(d.preco) + '/L' : '') + (c[r.id] ? ' · <b>' + nf(c[r.id].kml, 1) + ' km/L</b>' : d.cheio === false ? ' · tanque parcial' : ''); }
      else if (r.tipo === 'servico') { t = esc(d.servico === 'Outro' ? (d.desc || 'Serviço') : d.servico); s = esc(d.servico !== 'Outro' && d.desc ? d.desc : '') ; }
      else { t = esc(d.despesa); s = esc(d.obs || ''); }
      const info = [br(r.data).slice(0, 5), r.km != null ? nf(r.km, 0) + ' km' : '', d.posto || d.local || ''].filter(Boolean).map(esc).join(' · ');
      h += `<button type="button" class="vh-row" data-vreg="${r.id}"><span class="vh-ri">${TIPO[r.tipo][0]}</span><span class="vh-rt"><b>${t}</b><small>${info}${s ? ' · ' + s : ''}</small></span><span class="vh-rv">${r.valor != null ? brl(+r.valor) : ''}</span></button>`;
    }
    return h + '</div>';
  }

  function telaCompras() {
    const cs = regs.filter((r) => r.tipo === 'compra');
    let h = '';
    for (const [k, n] of [['comprar', '🛒 Comprar'], ['orcar', '💬 Orçar']]) {
      const l = cs.filter((r) => (D(r).lista || 'comprar') === k).sort((a, b) => (!!D(a).ok - !!D(b).ok) || ((D(b).prio === 'alta') - (D(a).prio === 'alta')));
      const tot = l.filter((r) => !D(r).ok).reduce((s, r) => s + (Number(r.valor) || 0), 0);
      h += `<div class="vh-card vh-list"><div class="vh-ct"><h3>${n}</h3>${tot ? '<span>' + brl(tot) + '</span>' : ''}</div>`;
      if (!l.length) h += '<p class="vh-muted">Nada aqui.</p>';
      for (const r of l) { const d = D(r); h += `<div class="vh-cp${d.ok ? ' ok' : ''}"><button type="button" class="vh-ck" data-vck="${r.id}" aria-label="Marcar">${d.ok ? '✓' : ''}</button><span class="vh-rt"><b>${d.prio === 'alta' ? '<i class="vh-pri">Prioridade</i>' : ''}${esc(d.nome)}</b>${d.nota ? '<small>' + esc(d.nota) + '</small>' : ''}</span><button type="button" class="vh-pr${r.valor == null ? ' vz' : ''}" data-vpreco="${r.id}">${r.valor == null ? '+ preço' : brl(+r.valor)}</button><button type="button" class="vh-x" data-vdelc="${r.id}" aria-label="Apagar">×</button></div>`; }
      h += '</div>';
    }
    h += `<form class="vh-card vh-addc" id="vh-addc"><input name="nome" placeholder="Peça ou acessório (ex.: palheta)" autocomplete="off" required><div class="vh-r2"><select name="lista"><option value="comprar">Comprar</option><option value="orcar">Orçar</option></select><input name="preco" inputmode="decimal" placeholder="R$ (se souber)"></div><button class="vh-btn">＋ Pôr na lista</button></form>`;
    return h;
  }

  // ---------- folha (formulários) ----------
  const abrir = (html) => { sh.querySelector('.vh-body').innerHTML = html; document.body.classList.add('vh-open'); };
  const fechar = () => document.body.classList.remove('vh-open');
  const formas = (sel) => `<p class="vh-l">Como pagou?</p><div class="vh-pick">${FORMAS.map(([k, e, n]) => `<button type="button" data-vforma="${k}" class="${sel === k ? 'on' : ''}">${e} ${n}</button>`).join('')}</div>`;
  const lancar = (on) => `<label class="vh-chk"><input type="checkbox" id="vh-lanc"${on ? ' checked' : ''}> Lançar também no orçamento <small>(envelope Carro)</small></label>`;

  function formReg(tipo, r) {
    const v = carro(), d = r ? D(r) : {}, ed = !!r, od = odometro();
    f = { tipo, id: r ? r.id : null, forma: 'pix' };
    const ultComb = (regs.filter((x) => x.tipo === 'abast').sort((a, b) => String(b.data).localeCompare(a.data))[0] || {}).dados;
    const comb = d.comb || (ultComb && ultComb.comb) || (/diesel/i.test(v.combustivel) ? 'Diesel S10' : v.combustivel === 'Etanol' ? 'Etanol' : 'Gasolina comum');
    const kmIn = `<label class="vh-f"><span>Km no painel</span><input id="vh-km" inputmode="numeric" placeholder="${od ? nf(od.max, 0) : 'ex.: 318.976'}" value="${r && r.km != null ? r.km : ''}"></label>`;
    const dataIn = `<label class="vh-f"><span>Data</span><input id="vh-data" type="date" value="${r ? r.data : hoje()}"></label>`;
    let h = `<div class="vh-grab"></div><p class="vh-q">${TIPO[tipo][0]} ${ed ? 'Editar ' + TIPO[tipo][1].toLowerCase() : tipo === 'abast' ? 'Abastecimento' : tipo === 'servico' ? 'Serviço ou manutenção' : 'Despesa'}<small>${esc(v.nome)}</small></p>`;
    if (tipo === 'abast') {
      h += `<div class="vh-r2">${dataIn}${kmIn}</div>
        <label class="vh-f"><span>Combustível</span><select id="vh-comb">${opts(COMB, comb)}</select></label>
        <div class="vh-r3"><label class="vh-f"><span>Preço/L</span><input id="vh-preco" inputmode="decimal" placeholder="6,29" value="${d.preco ? nf(d.preco, 3) : ''}"></label><label class="vh-f"><span>Litros</span><input id="vh-lit" inputmode="decimal" placeholder="15,90" value="${d.litros ? nf(d.litros, 2) : ''}"></label><label class="vh-f"><span>Total R$</span><input id="vh-tot" inputmode="decimal" placeholder="100,00" value="${r && r.valor != null ? nf(+r.valor, 2) : ''}"></label></div>
        <p class="vh-hint">Preencha 2 dos 3. O outro a gente calcula.</p>
        <label class="vh-f"><span>Posto <small>(opcional)</small></span><input id="vh-posto" value="${esc(d.posto || '')}" maxlength="40"></label>
        <label class="vh-chk"><input type="checkbox" id="vh-cheio"${d.cheio === false ? '' : ' checked'}> Enchi o tanque</label>
        <label class="vh-chk"><input type="checkbox" id="vh-esq"${d.esqueci ? ' checked' : ''}> Esqueci de anotar o abastecimento anterior</label>`;
    } else if (tipo === 'servico') {
      h += `<label class="vh-f"><span>O que foi feito?</span><select id="vh-serv">${opts(SERV, d.servico || 'Troca de óleo')}</select></label>
        <label class="vh-f"><span>Detalhes <small>(opcional)</small></span><input id="vh-desc" value="${esc(d.desc || '')}" placeholder="ex.: óleo 15W40, 3,5 L" maxlength="120"></label>
        <div class="vh-r2">${dataIn}${kmIn}</div>
        <div class="vh-r2"><label class="vh-f"><span>Custo R$</span><input id="vh-val" inputmode="decimal" value="${r && r.valor != null ? nf(+r.valor, 2) : ''}"></label><label class="vh-f"><span>Oficina</span><input id="vh-local" value="${esc(d.local || '')}" maxlength="40"></label></div>
        <p class="vh-l">🔔 Quando é a próxima?</p>
        <div class="vh-r2"><label class="vh-f"><span>Daqui a quantos km</span><input id="vh-pkm" inputmode="numeric" placeholder="ex.: 5.000" value="${d.proxKm != null && r && r.km != null ? d.proxKm - r.km : ''}"></label><label class="vh-f"><span>ou na data</span><input id="vh-pdata" type="date" value="${d.proxData || ''}"></label></div>`;
    } else {
      h += `<div class="vh-r2"><label class="vh-f"><span>O que é?</span><select id="vh-desp">${opts(DESP, d.despesa || 'IPVA')}</select></label><label class="vh-f"><span>Valor R$</span><input id="vh-val" inputmode="decimal" value="${r && r.valor != null ? nf(+r.valor, 2) : ''}"></label></div>
        <div class="vh-r2">${dataIn}${kmIn}</div>
        <label class="vh-f"><span>Observação <small>(opcional)</small></span><input id="vh-obs" value="${esc(d.obs || '')}" maxlength="120"></label>`;
    }
    if (!ed) h += formas(f.forma) + lancar(true);
    h += `<p class="vh-erro" id="vh-erro"></p><button type="button" class="vh-btn" data-vsalvar>${ed ? 'Salvar' : 'Anotar'}</button><button type="button" class="vh-btn sec" data-vfechar>Cancelar</button>`;
    abrir(h);
    if (tipo === 'abast') calc();
  }
  // preço × litros = total: calcula o campo que falta
  function calc() {
    const F = { preco: document.getElementById('vh-preco'), lit: document.getElementById('vh-lit'), tot: document.getElementById('vh-tot') }; let ord = [];
    for (const k of Object.keys(F)) F[k].addEventListener('input', () => {
      F[k].classList.remove('vh-auto'); ord = ord.filter((x) => x !== k); if (F[k].value.trim()) ord.push(k);
      if (ord.length < 2) return;
      const alvo = ['preco', 'lit', 'tot'].find((x) => x !== ord[ord.length - 1] && x !== ord[ord.length - 2]);
      const p = num(F.preco.value), l = num(F.lit.value), t = num(F.tot.value); let r = null;
      if (alvo === 'tot' && p && l) r = nf(p * l, 2); if (alvo === 'lit' && p && t) r = nf(t / p, 2); if (alvo === 'preco' && l && t) r = nf(t / l, 3);
      if (r) { F[alvo].value = r.replace(/\./g, ''); F[alvo].classList.add('vh-auto'); }
    });
  }
  async function salvarReg(b) {
    const g = (id) => document.getElementById(id), er = g('vh-erro'), v = carro();
    const r = { id: f.id, veiculo_id: v.id, tipo: f.tipo, data: g('vh-data').value || hoje(), km: kmv(g('vh-km').value), valor: null, dados: {} };
    let desc = '';
    if (f.tipo === 'abast') {
      let p = num(g('vh-preco').value), l = num(g('vh-lit').value), t = num(g('vh-tot').value);
      if (p && l && !t) t = p * l; if (p && t && !l) l = t / p; if (l && t && !p) p = t / l;
      if (r.km == null) { er.textContent = 'Escreva os km que estão no painel.'; return; }
      if (!l || !t) { er.textContent = 'Preencha 2 destes: preço por litro, litros ou total.'; return; }
      r.valor = Math.round(t * 100) / 100;
      r.dados = { comb: g('vh-comb').value, preco: Math.round(p * 1000) / 1000, litros: Math.round(l * 100) / 100, cheio: g('vh-cheio').checked, esqueci: g('vh-esq').checked, posto: g('vh-posto').value.trim() || null };
      desc = '⛽ ' + v.nome + ': ' + nf(l, 2) + ' L ' + r.dados.comb.toLowerCase();
    } else if (f.tipo === 'servico') {
      const pk = kmv(g('vh-pkm').value);
      if (pk != null && r.km == null) { er.textContent = 'Para avisar por km, escreva os km do painel.'; return; }
      r.valor = num(g('vh-val').value);
      r.dados = { servico: g('vh-serv').value, desc: g('vh-desc').value.trim() || null, local: g('vh-local').value.trim() || null, proxKm: pk != null ? r.km + pk : null, proxData: g('vh-pdata').value || null };
      desc = '🔧 ' + v.nome + ': ' + (r.dados.servico === 'Outro' ? r.dados.desc || 'serviço' : r.dados.servico);
    } else {
      r.valor = num(g('vh-val').value);
      if (r.valor == null) { er.textContent = 'Escreva o valor.'; return; }
      r.dados = { despesa: g('vh-desp').value, obs: g('vh-obs').value.trim() || null };
      desc = '🧾 ' + v.nome + ': ' + r.dados.despesa;
    }
    const lanc = g('vh-lanc') && g('vh-lanc').checked && r.valor;
    b.disabled = true; b.textContent = 'Anotando…';
    try {
      await window.APP.veiculos.salvarReg(r, lanc ? { envelope: f.tipo === 'abast' ? 'combustivel' : 'veiculo', descricao: desc, forma: f.forma } : null);
      await recarregarRegs();
      if (f.id) return fechar();
      const R = resumo(), k = R.c[(regs.find((x) => x.tipo === 'abast' && x.km === r.km && x.data === r.data) || {}).id];
      abrir(`<div class="vh-big">${f.tipo === 'abast' ? '⛽' : '👍'}</div><p class="vh-q vh-c">Anotado!</p><p class="vh-s">${k ? 'Esse tanque fez <b>' + nf(k.kml, 1) + ' km/L</b>.' : f.tipo === 'abast' && r.dados.cheio ? 'O consumo aparece a partir do próximo tanque cheio.' : ''}${lanc ? ' Também entrou no orçamento.' : ''}</p><button type="button" class="vh-btn" data-vfechar>Pronto</button>`);
    } catch (e) { console.error(e); b.disabled = false; b.textContent = 'Não salvou. Tentar de novo'; er.textContent = window.OIKOS_MOTIVO ? window.OIKOS_MOTIVO(e) : ''; }
  }
  function detalhe(r) {
    const d = D(r), c = consumo()[r.id];
    const L = [];
    if (r.tipo === 'abast') L.push(['Combustível', esc(d.comb)], ['Litros', nf(d.litros, 2) + ' L'], ['Preço/L', brl(d.preco)], ['Tanque', d.cheio === false ? 'parcial' : 'cheio'], ...(c ? [['Consumo', nf(c.kml, 1) + ' km/L em ' + nf(c.km, 0) + ' km']] : []), ...(d.posto ? [['Posto', esc(d.posto)]] : []));
    if (r.tipo === 'servico') L.push(['Serviço', esc(d.servico)], ...(d.desc ? [['Detalhes', esc(d.desc)]] : []), ...(d.local ? [['Oficina', esc(d.local)]] : []), ...(d.proxKm != null ? [['Próxima', nf(d.proxKm, 0) + ' km']] : []), ...(d.proxData ? [['Próxima', br(d.proxData)]] : []));
    if (r.tipo === 'despesa') L.push(['Tipo', esc(d.despesa)], ...(d.obs ? [['Obs.', esc(d.obs)]] : []));
    L.unshift(['Data', br(r.data)], ['Km', r.km != null ? nf(r.km, 0) : '—'], ['Valor', r.valor != null ? brl(+r.valor) : '—']);
    f = { det: r };
    abrir(`<div class="vh-grab"></div><p class="vh-q">${TIPO[r.tipo][0]} ${TIPO[r.tipo][1]}</p><div class="vh-det">${L.map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('')}</div>${r.gasto_id ? '<p class="vh-hint">Este gasto também está no orçamento. Apagar aqui tira de lá também.</p>' : ''}
      <button type="button" class="vh-btn" data-veditr>✏️ Editar</button><button type="button" class="vh-btn sec vh-danger" data-vapagar>Apagar</button><button type="button" class="vh-btn sec" data-vfechar>Fechar</button>`);
  }
  function formCarro(c) {
    f = { carro: c || null, emoji: (c && c.emoji) || '🚗' };
    abrir(`<div class="vh-grab"></div><p class="vh-q">${c ? 'Editar veículo' : 'Novo veículo'}</p>
      <div class="vh-pick vh-emo">${EMOJIS.map((e) => `<button type="button" data-vemo="${e}" class="${f.emoji === e ? 'on' : ''}">${e}</button>`).join('')}</div>
      <label class="vh-f"><span>Apelido</span><input id="vh-nome" value="${esc(c ? c.nome : '')}" placeholder="ex.: Uno, Hilux da fazenda" maxlength="30"></label>
      <label class="vh-f"><span>Marca e modelo</span><input id="vh-mod" value="${esc(c ? c.modelo || '' : '')}" maxlength="50"></label>
      <div class="vh-r2"><label class="vh-f"><span>Ano</span><input id="vh-ano" inputmode="numeric" value="${esc(c ? c.ano || '' : '')}" maxlength="9"></label><label class="vh-f"><span>Placa</span><input id="vh-placa" value="${esc(c ? c.placa || '' : '')}" maxlength="8" style="text-transform:uppercase"></label></div>
      <label class="vh-f"><span>Combustível</span><select id="vh-vcomb">${opts(['Flex', 'Gasolina', 'Etanol', 'Diesel', 'GNV', 'Elétrico', 'Híbrido'], c ? c.combustivel : 'Flex')}</select></label>
      <p class="vh-erro" id="vh-erro"></p><button type="button" class="vh-btn" data-vsalvarc>Salvar</button>
      ${c ? '<button type="button" class="vh-btn sec vh-danger" data-vapagarc>Apagar veículo e todo o histórico</button>' : ''}<button type="button" class="vh-btn sec" data-vfechar>Cancelar</button>`);
  }

  // ---------- ações ----------

  // ---------- relatório do veículo (PDF e planilha) ----------
  let relPer = '12m';
  const PER = [['30d', 'Últimos 30 dias'], ['12m', 'Últimos 12 meses'], ['ano', 'Este ano'], ['tudo', 'Todo o histórico']];
  function periodo(k) {
    const d = new Date(hoje() + 'T12:00:00'); let ini = null;
    if (k === '30d') { d.setDate(d.getDate() - 30); ini = d.toISOString().slice(0, 10); }
    else if (k === '12m') { d.setFullYear(d.getFullYear() - 1); ini = d.toISOString().slice(0, 10); }
    else if (k === 'ano') ini = hoje().slice(0, 4) + '-01-01';
    return { ini, fim: hoje(), nome: (PER.find((p) => p[0] === k) || PER[1])[1] };
  }
  function telaRel() {
    abrir(`<div class="vh-grab"></div><p class="vh-q">📄 Relatório do ${esc(carro().nome)}</p>
      <p class="vh-l">Período</p><div class="vh-pick vh-per">${PER.map(([k, n]) => `<button type="button" data-vrelp="${k}" class="${relPer === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <p class="vh-s">O PDF traz resumo, gráficos de gastos e consumo, lembretes e todos os registros. A planilha abre no Excel ou no Google Planilhas.</p>
      <p class="vh-erro" id="vh-erro"></p>
      <button type="button" class="vh-btn" data-vrelpdf>📄 Gerar PDF</button>
      <button type="button" class="vh-btn sec" data-vrelcsv>📊 Baixar planilha (CSV)</button>
      <button type="button" class="vh-btn sec" data-vfechar>Cancelar</button>`);
  }
  function dadosRel() {
    const v = carro(), P = periodo(relPer), dentro = (r) => (!P.ini || r.data >= P.ini) && r.data <= P.fim;
    const c = consumo(), L = regs.filter((r) => r.tipo !== 'compra' && dentro(r)).sort((a, b) => String(a.data).localeCompare(b.data) || (a.km || 0) - (b.km || 0));
    const ab = L.filter((r) => r.tipo === 'abast'), sv = L.filter((r) => r.tipo === 'servico'), dp = L.filter((r) => r.tipo === 'despesa');
    const soma = (l) => l.reduce((s, r) => s + (Number(r.valor) || 0), 0);
    const tanques = ab.filter((r) => c[r.id]).map((r) => ({ r, ...c[r.id] }));
    const kmT = tanques.reduce((s, x) => s + x.km, 0), ltT = tanques.reduce((s, x) => s + x.lit, 0);
    const ks = L.filter((r) => r.km != null).map((r) => r.km), rod = ks.length > 1 ? Math.max(...ks) - Math.min(...ks) : 0;
    const litros = ab.reduce((s, r) => s + (Number(D(r).litros) || 0), 0);
    const g = { abast: soma(ab), servico: soma(sv), despesa: soma(dp) }; g.tot = g.abast + g.servico + g.despesa;
    const meses = {}; L.forEach((r) => { const m = String(r.data).slice(0, 7); (meses[m] = meses[m] || { abast: 0, servico: 0, despesa: 0 })[r.tipo] += Number(r.valor) || 0; });
    return { v, P, L, ab, sv, dp, g, tanques, media: ltT ? kmT / ltT : null, rod, litros, precoMed: litros ? g.abast / litros : null, meses, lem: lembretes(), od: odometro() };
  }
  const MESN = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function svgMeses(M) {
    const ks = Object.keys(M).sort().slice(-12); if (!ks.length) return '';
    const W = 680, H = 210, b = 170, top = 20, max = Math.max(...ks.map((k) => M[k].abast + M[k].servico + M[k].despesa)) || 1;
    const bw = Math.min(42, (W - 40) / ks.length - 10), gap = ks.length > 1 ? (W - 40 - ks.length * bw) / (ks.length - 1) : 0;
    let o = `<line x1="10" x2="${W - 10}" y1="${b}" y2="${b}" stroke="#d5dce2"/>`;
    ks.forEach((k, i) => { const x = 20 + i * (bw + gap); let y = b; const t = M[k].abast + M[k].servico + M[k].despesa;
      [['abast', '#1b7a4e'], ['servico', '#3d6fa8'], ['despesa', '#c2702f']].forEach(([t2, cor]) => { const h = M[k][t2] / max * (b - top); if (h > 0) { y -= h; o += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="${cor}"/>`; } });
      o += `<text x="${x + bw / 2}" y="${y - 5}" text-anchor="middle" font-size="10" font-weight="700" fill="#1d2a22">${t >= 1000 ? (t / 1000).toFixed(1).replace('.', ',') + 'k' : Math.round(t)}</text><text x="${x + bw / 2}" y="${b + 15}" text-anchor="middle" font-size="10" fill="#5b6874">${MESN[+k.slice(5) - 1]}/${k.slice(2, 4)}</text>`; });
    return `<svg viewBox="0 0 ${W} ${H}" width="100%">${o}</svg>`;
  }
  function svgKml(T) {
    if (T.length < 2) return '';
    const W = 680, H = 190, l = 40, r = 20, top = 20, b = 160, v = T.map((t) => t.kml), mn = Math.floor(Math.min(...v) - 1), mx = Math.ceil(Math.max(...v) + 1);
    const x = (i) => l + i * (W - l - r) / (T.length - 1), y = (k) => b - (k - mn) / (mx - mn) * (b - top);
    let o = ''; for (let k = mn; k <= mx; k += Math.max(1, Math.round((mx - mn) / 4))) o += `<line x1="${l}" x2="${W - r}" y1="${y(k)}" y2="${y(k)}" stroke="#eef1f3"/><text x="${l - 6}" y="${y(k) + 3}" text-anchor="end" font-size="10" fill="#5b6874">${k}</text>`;
    o += `<polyline fill="none" stroke="#1b7a4e" stroke-width="2.5" points="${T.map((t, i) => x(i) + ',' + y(t.kml)).join(' ')}"/>`;
    T.forEach((t, i) => { o += `<circle cx="${x(i)}" cy="${y(t.kml)}" r="4" fill="#1b7a4e"/>`; if (T.length <= 14 || i % 2 === 0) o += `<text x="${x(i)}" y="${b + 15}" text-anchor="middle" font-size="9.5" fill="#5b6874">${br(t.r.data).slice(0, 5)}</text>`; });
    o += `<text x="${x(T.length - 1)}" y="${y(T[T.length - 1].kml) - 9}" text-anchor="middle" font-size="11" font-weight="700" fill="#1d2a22">${nf(T[T.length - 1].kml, 1)}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" width="100%">${o}</svg>`;
  }
  function htmlRel(R) {
    const v = R.v, sub = [v.modelo, v.ano, v.placa, v.combustivel].filter(Boolean).join(' · ');
    const kpi = (n, l) => `<div class="rk"><b>${n}</b><span>${l}</span></div>`;
    const tab = (cab, linhas) => linhas.length ? `<table class="rt"><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.join('')}</tbody></table>` : '<p class="rm">Nenhum registro no período.</p>';
    const c = consumo();
    const linA = R.ab.slice().reverse().map((r) => { const d = D(r); return `<tr><td>${br(r.data)}</td><td class="n">${r.km != null ? nf(r.km, 0) : '—'}</td><td>${esc(d.comb || '')}${d.cheio === false ? ' <i>(parcial)</i>' : ''}</td><td class="n">${nf(d.litros, 2)}</td><td class="n">${d.preco ? brl(d.preco) : '—'}</td><td class="n">${brl(r.valor)}</td><td class="n">${c[r.id] ? nf(c[r.id].kml, 1) : '—'}</td></tr>`; });
    const linS = R.sv.slice().reverse().map((r) => { const d = D(r); return `<tr><td>${br(r.data)}</td><td class="n">${r.km != null ? nf(r.km, 0) : '—'}</td><td>${esc(d.servico === 'Outro' ? d.desc : d.servico)}${d.desc && d.servico !== 'Outro' ? '<small>' + esc(d.desc) + '</small>' : ''}</td><td>${esc(d.local || '')}</td><td class="n">${brl(r.valor)}</td></tr>`; });
    const linD = R.dp.slice().reverse().map((r) => { const d = D(r); return `<tr><td>${br(r.data)}</td><td>${esc(d.despesa || '')}</td><td>${esc(d.obs || '')}</td><td class="n">${brl(r.valor)}</td></tr>`; });
    const p = (x) => (R.g.tot ? (x / R.g.tot * 100).toFixed(1) : 0) + '%';
    return `<div id="rel" class="rel">
      <section class="rh"><div class="rem">${v.emoji || '🚗'}</div><div><small>Relatório do veículo · ${esc(R.P.nome)}${R.P.ini ? ' (' + br(R.P.ini) + ' a ' + br(R.P.fim) + ')' : ''}</small><h1>${esc(v.nome)}</h1><p>${esc(sub)}</p></div><div class="rlogo">Denário<small>gerado em ${br(hoje())}</small></div></section>
      <section class="rks">${kpi(R.od ? nf(R.od.max, 0) : '—', 'km no painel')}${kpi(R.rod ? nf(R.rod, 0) : '—', 'km rodados no período')}${kpi(nf(R.media, 1), 'km/L médio')}${kpi(brl(R.g.tot), 'gasto total')}${kpi(R.rod && R.g.tot ? brl(R.g.tot / R.rod) : '—', 'custo por km')}${kpi(R.precoMed ? brl(R.precoMed) : '—', 'preço médio/L')}</section>
      <section class="rc"><h2>💰 Para onde foi o dinheiro</h2>
        <div class="rbar"><i style="width:${p(R.g.abast)};background:#1b7a4e"></i><i style="width:${p(R.g.servico)};background:#3d6fa8"></i><i style="width:${p(R.g.despesa)};background:#c2702f"></i></div>
        <div class="rleg"><span><i style="background:#1b7a4e"></i>Combustível <b>${brl(R.g.abast)}</b></span><span><i style="background:#3d6fa8"></i>Serviços <b>${brl(R.g.servico)}</b></span><span><i style="background:#c2702f"></i>Despesas <b>${brl(R.g.despesa)}</b></span></div>
        ${Object.keys(R.meses).length ? '<h3>Gasto por mês (R$)</h3>' + svgMeses(R.meses) : ''}</section>
      ${R.tanques.length >= 2 ? `<section class="rc"><h2>⛽ Consumo por tanque (km/L)</h2>${svgKml(R.tanques)}<p class="rm">Calculado entre tanques cheios: ${nf(R.litros, 1)} L abastecidos no período.</p></section>` : ''}
      <section class="rc"><h2>🔔 Manutenções programadas</h2>${R.lem.length ? R.lem.map((l) => `<div class="rl ${l.st}"><b>${esc(D(l.r).servico === 'Outro' ? D(l.r).desc : D(l.r).servico)}</b><span>${l.tx}</span><em>${l.st === 'venc' ? 'Vencido' : l.st === 'breve' ? 'Em breve' : 'Ok'}</em></div>`).join('') : '<p class="rm">Nenhuma manutenção com data ou km programado.</p>'}</section>
      <section class="rc"><h2>⛽ Abastecimentos (${R.ab.length})</h2>${tab(['Data', 'km', 'Combustível', 'Litros', 'R$/L', 'Total', 'km/L'], linA)}</section>
      <section class="rc"><h2>🔧 Serviços (${R.sv.length})</h2>${tab(['Data', 'km', 'Serviço', 'Onde', 'Valor'], linS)}</section>
      <section class="rc"><h2>🧾 Despesas (${R.dp.length})</h2>${tab(['Data', 'Tipo', 'Observação', 'Valor'], linD)}</section>
      <p class="rfoot">Denário · finanças à luz da Bíblia</p></div>`;
  }
  const REL_CSS = `.rel{width:740px;background:#fff;color:#1d2a22;font-family:Nunito,system-ui,sans-serif;padding:0 4px}.rel section{margin:0 0 14px}
  .rh{display:grid;grid-template-columns:64px 1fr auto;gap:14px;align-items:center;background:#0e4d33;color:#fff;border-radius:16px;padding:18px 20px}.rem{font-size:44px;text-align:center}.rh small{opacity:.8;font-size:12px}.rh h1{font-family:Fredoka,Nunito,sans-serif;font-size:30px;margin:2px 0}.rh p{margin:0;opacity:.85;font-size:13px}.rlogo{font-family:Fredoka,sans-serif;font-weight:700;color:#f2b83a;font-size:18px;text-align:right}.rlogo small{display:block;color:#fff;opacity:.7;font:400 11px Nunito,sans-serif}
  .rks{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.rk{background:#f3f7f4;border-radius:12px;padding:12px 14px}.rk b{display:block;font-size:20px;font-family:Fredoka,Nunito,sans-serif}.rk span{font-size:11.5px;color:#5b6874}
  .rc{border:1px solid #e3e9e5;border-radius:14px;padding:14px 16px}.rc h2{font-family:Fredoka,Nunito,sans-serif;font-size:17px;margin:0 0 10px;color:#0e4d33}.rc h3{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#5b6874;margin:14px 0 4px}
  .rbar{display:flex;height:14px;border-radius:9px;overflow:hidden;background:#eef1f3}.rleg{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:8px;font-size:12.5px}.rleg i,.rleg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px}
  .rt{width:100%;border-collapse:collapse;font-size:11.5px}.rt th{text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:#5b6874;border-bottom:1.5px solid #d5dce2;padding:5px 4px}.rt td{border-bottom:1px solid #eef1f3;padding:5px 4px;vertical-align:top}.rt td.n{text-align:right;white-space:nowrap}.rt small{display:block;color:#5b6874}.rt i{color:#a66300;font-style:normal}
  .rm{font-size:12px;color:#5b6874;margin:6px 0 0}.rl{display:grid;grid-template-columns:1fr auto auto;gap:10px;padding:7px 10px;border-radius:9px;margin-bottom:5px;font-size:12.5px;background:#f3f7f4}.rl span{color:#5b6874}.rl em{font-style:normal;font-weight:800}.rl.venc{background:#fde5e2}.rl.venc em{color:#b42318}.rl.breve{background:#fff1d6}.rl.breve em{color:#a66300}.rl.ok em{color:#1d7a45}.rfoot{text-align:center;font-size:11px;color:#8a96a1}`;
  function carregaScript(src) { return new Promise((ok, err) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = err; document.head.appendChild(s); }); }
  async function gerarPDF(b) {
    const er = document.getElementById('vh-erro'); b.disabled = true; const tx = b.textContent; b.textContent = 'Gerando…'; let box = null;
    try {
      if (!window.html2canvas) await carregaScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
      if (!(window.jspdf && window.jspdf.jsPDF)) await carregaScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
      const R = dadosRel();
      box = document.createElement('div'); box.style.cssText = 'position:absolute;left:0;top:0;z-index:-1;background:#fff';
      box.innerHTML = `<style>${REL_CSS}</style>` + htmlRel(R); document.body.appendChild(box);
      if (document.fonts) await document.fonts.ready;
      const el = box.querySelector('#rel'), blocos = [];
      [...el.children].forEach((s) => { if (s.classList.contains('rc') && s.querySelector('table') && s.offsetHeight > 700) { const t = s.querySelector('table'); blocos.push({ el: s, parcial: true }); } else blocos.push({ el: s }); });
      const { jsPDF } = window.jspdf, pdf = new jsPDF({ unit: 'mm', format: 'a4' }), M = 12, PW = 186, PH = 297 - 24 - 6; let y = M, pg = 1;
      const rod = () => { pdf.setFontSize(7.5); pdf.setTextColor(130); pdf.text(R.v.nome + ' · relatório do veículo · página ' + pg, 105, 291, { align: 'center' }); };
      for (const bl of blocos) {
        const cv = await window.html2canvas(bl.el, { scale: 2, backgroundColor: '#ffffff', logging: false, scrollY: -window.scrollY });
        const h = cv.height * PW / cv.width;
        if (h <= PH) { if (y > M && y + h > M + PH) { rod(); pdf.addPage(); pg++; y = M; } pdf.addImage(cv.toDataURL('image/jpeg', 0.9), 'JPEG', M, y, PW, h); y += h + 3; continue; }
        const pxmm = cv.width / PW; let feito = 0;
        while (feito < cv.height) { if (M + PH - y < 30) { rod(); pdf.addPage(); pg++; y = M; } const sl = Math.min(cv.height - feito, Math.floor((M + PH - y) * pxmm)); const c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = sl; c2.getContext('2d').drawImage(cv, 0, feito, cv.width, sl, 0, 0, cv.width, sl); pdf.addImage(c2.toDataURL('image/jpeg', 0.9), 'JPEG', M, y, PW, sl / pxmm); feito += sl; y += sl / pxmm + 3; }
      }
      rod();
      const nome = 'Relatorio_' + (R.v.placa || R.v.nome).replace(/[^\w-]+/g, '_') + '_' + hoje() + '.pdf';
      entregar(new Blob([pdf.output('arraybuffer')], { type: 'application/pdf' }), nome, 'Relatório do ' + R.v.nome);
    } catch (e) { console.error(e); if (er) er.textContent = 'Não consegui gerar o PDF. Verifique a internet e tente de novo.'; }
    finally { if (box) box.remove(); b.disabled = false; b.textContent = tx; }
  }
  async function entregar(blob, nome, titulo) {
    const file = new File([blob], nome, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: titulo }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
  function gerarCSV() {
    const R = dadosRel(), c = consumo(), q = (x) => { const s = x == null ? '' : String(x); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const n2 = (x) => (x == null || x === '' || !isFinite(x) ? '' : String(Math.round(Number(x) * 100) / 100).replace('.', ','));
    const lin = [['Data', 'Tipo', 'Km', 'Item', 'Combustível', 'Litros', 'Preço/L', 'Valor', 'km/L', 'Tanque cheio', 'Local/Posto', 'Observação'].join(';')];
    R.L.forEach((r) => { const d = D(r); lin.push([br(r.data), TIPO[r.tipo][1], r.km ?? '', r.tipo === 'servico' ? (d.servico === 'Outro' ? d.desc : d.servico) : r.tipo === 'despesa' ? d.despesa : 'Abastecimento', d.comb || '', n2(d.litros), n2(d.preco), n2(r.valor), c[r.id] ? n2(c[r.id].kml) : '', r.tipo === 'abast' ? (d.cheio === false ? 'não' : 'sim') : '', d.local || d.posto || '', d.obs || (r.tipo === 'servico' && d.servico !== 'Outro' ? d.desc : '') || ''].map(q).join(';')); });
    entregar(new Blob(['﻿' + lin.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'Registros_' + (R.v.placa || R.v.nome).replace(/[^\w-]+/g, '_') + '_' + hoje() + '.csv', 'Registros do ' + R.v.nome);
  }

  async function onClick(e) {
    if (e.target.classList.contains('vh-scrim')) return fechar();
    const b = e.target.closest('button'); if (!b) return;
    const ds = b.dataset;
    if (ds.vsel) { atual = ds.vsel; aba = 'hist'; return recarregarRegs(); }
    if ('vnovo' in ds) return formCarro(null);
    if ('vedit' in ds) return formCarro(carro());
    if ('vrel' in ds) return telaRel();
    if (ds.vrelp) { relPer = ds.vrelp; return telaRel(); }
    if ('vrelpdf' in ds) return gerarPDF(b);
    if ('vrelcsv' in ds) return gerarCSV();
    if (ds.vform) return formReg(ds.vform, null);
    if (ds.vaba) { aba = ds.vaba; return render(); }
    if (ds.vfil) { filtro = ds.vfil; return render(); }
    if (ds.vreg) { const r = regs.find((x) => String(x.id) === ds.vreg); if (r) detalhe(r); return; }
    if (ds.vck) { const r = regs.find((x) => String(x.id) === ds.vck); if (!r) return; r.dados = { ...D(r), ok: !D(r).ok }; render(); try { await window.APP.veiculos.salvarReg(r); } catch (err) { console.error(err); } return; }
    if (ds.vpreco) { const r = regs.find((x) => String(x.id) === ds.vpreco); if (!r) return; f = { preco: r }; return abrir(`<div class="vh-grab"></div><p class="vh-q">Preço<small>${esc(D(r).nome)}</small></p><label class="vh-f"><span>R$ <small>(vazio para limpar)</small></span><input id="vh-pv" inputmode="decimal" value="${r.valor != null ? nf(+r.valor, 2) : ''}"></label><button type="button" class="vh-btn" data-vsalvarp>Salvar</button><button type="button" class="vh-btn sec" data-vfechar>Cancelar</button>`); }
    if (ds.vdelc) { if (!b.dataset.ok) { b.dataset.ok = '1'; b.textContent = 'apagar?'; b.classList.add('arm'); return; } const r = regs.find((x) => String(x.id) === ds.vdelc); if (r) { try { await window.APP.veiculos.apagarReg(r); } catch (err) { console.error(err); } recarregarRegs(); } return; }
    if (!sh.contains(b)) return;
    if ('vfechar' in ds) return fechar();
    if (ds.vforma) { f.forma = ds.vforma; b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); return; }
    if (ds.vemo) { f.emoji = ds.vemo; b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); return; }
    if ('vsalvar' in ds) return salvarReg(b);
    if ('veditr' in ds) return formReg(f.det.tipo, f.det);
    if ('vapagar' in ds) { if (!b.dataset.ok) { b.dataset.ok = '1'; b.textContent = 'Toque de novo para apagar'; return; } try { await window.APP.veiculos.apagarReg(f.det); } catch (err) { console.error(err); } fechar(); return recarregarRegs(); }
    if ('vsalvarp' in ds) { const r = f.preco; r.valor = num(document.getElementById('vh-pv').value); fechar(); render(); try { await window.APP.veiculos.salvarReg(r); } catch (err) { console.error(err); } return; }
    if ('vsalvarc' in ds) {
      const g = (id) => document.getElementById(id).value.trim(); const nome = g('vh-nome');
      if (!nome) { document.getElementById('vh-erro').textContent = 'Dê um apelido para o veículo.'; return; }
      b.disabled = true;
      try { const c = await window.APP.veiculos.salvarVeiculo({ id: f.carro && f.carro.id, nome, modelo: g('vh-mod'), ano: g('vh-ano'), placa: g('vh-placa').toUpperCase(), combustivel: document.getElementById('vh-vcomb').value, emoji: f.emoji }); atual = c.id; fechar(); await recarregar(); }
      catch (err) { console.error(err); b.disabled = false; b.textContent = 'Não salvou. Tentar de novo'; const ev = document.getElementById('vh-erro'); if (ev) ev.textContent = window.OIKOS_MOTIVO ? window.OIKOS_MOTIVO(err) : ''; }
      return;
    }
    if ('vapagarc' in ds) { if (!b.dataset.ok) { b.dataset.ok = '1'; b.textContent = 'Tem certeza? Toque de novo'; return; } try { await window.APP.veiculos.apagarVeiculo(f.carro.id); } catch (err) { console.error(err); } atual = null; fechar(); return recarregar(); }
  }
  async function onSubmit(e) {
    if (e.target.id !== 'vh-addc') return; e.preventDefault();
    const fm = e.target, nome = fm.nome.value.trim(); if (!nome) return;
    try { await window.APP.veiculos.salvarReg({ veiculo_id: carro().id, tipo: 'compra', data: hoje(), valor: num(fm.preco.value), dados: { nome, lista: fm.lista.value, ok: false } }); } catch (err) { console.error(err); }
    await recarregarRegs();
    const i = root.querySelector('#vh-addc input[name=nome]'); if (i) i.focus();
  }

  // ---------- dados ----------
  async function recarregarRegs() {
    const v = carro(); if (!v) { regs = []; render(); cartaoCasa(); return; }
    try { regs = await window.APP.veiculos.registros(v.id); } catch (e) { console.error(e); regs = []; }
    render(); cartaoCasa();
  }
  async function recarregar() {
    carregando = true; render();
    try { carros = await window.APP.veiculos.listar(); } catch (e) { console.error(e); carros = []; }
    carregando = false;
    if (!carros.find((c) => c.id === atual)) atual = carros[0] ? carros[0].id : null;
    await recarregarRegs();
  }

  // cartãozinho no Início: só aparece se houver carro cadastrado
  function cartaoCasa() {
    const casa = document.getElementById('casa'); if (!casa) return;
    let w = casa.querySelector('.vh-home');
    const v = carro();
    if (!v) { if (w) w.remove(); return; }
    const ancora = casa.querySelector('.vc-wrap') || casa.querySelector('.nt-wrap') || casa.querySelector('.cs-hero');
    if (!ancora) return;
    if (!w) { w = document.createElement('button'); w.type = 'button'; w.className = 'vh-home'; w.addEventListener('click', () => (window.OIKOS_IR ? window.OIKOS_IR('veiculos') : show())); }
    if (w.previousElementSibling !== ancora) ancora.after(w);
    const R = resumo(), L = lembretes()[0];
    const aviso = L && L.st !== 'ok' ? `<small class="vh-${L.st}">${L.st === 'venc' ? '⚠️' : '🔔'} ${esc(D(L.r).servico === 'Outro' ? D(L.r).desc : D(L.r).servico)}: ${L.tx}</small>` : `<small>${R.media != null ? nf(R.media, 1) + ' km/L de média' : 'Toque para anotar abastecimentos e manutenções'}</small>`;
    w.innerHTML = `<span class="vh-em">${v.emoji || '🚗'}</span><span class="vh-cn"><b>${esc(v.nome)}${carros.length > 1 ? ' <i>+' + (carros.length - 1) + '</i>' : ''}</b>${aviso}</span><span class="vh-go">›</span>`;
  }

  // ---------- navegação ----------
  const sync = () => document.dispatchEvent(new Event('oikos:tab'));
  function show() {
    document.body.classList.remove('cs-on', 'og-on', 'ng-on'); document.body.classList.add('vh-on');
    const t = document.getElementById('tab-veiculos'); document.querySelectorAll('.fv-tab').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
    if (!carros.length && !carregando) recarregar(); else render();
    scrollTo(0, 0); sync();
  }
  function hide() { if (document.body.classList.contains('vh-on')) { document.body.classList.remove('vh-on'); sync(); } }

  function montar() {
    const dr = document.getElementById('dash-root'); if (!dr || !window.APP || !window.APP.veiculos) return;
    root = document.createElement('section'); root.className = 'vh'; root.id = 'veiculos-pg'; root.setAttribute('aria-label', 'Carros'); dr.prepend(root);
    sh = document.createElement('div'); sh.className = 'vh-sheet'; sh.setAttribute('role', 'dialog'); sh.innerHTML = '<div class="vh-scrim"></div><div class="vh-panel"><div class="vh-body"></div></div>'; document.body.append(sh);
    root.addEventListener('click', onClick); sh.addEventListener('click', onClick); root.addEventListener('submit', onSubmit);
    // outra tela foi aberta: sai dos Carros
    new MutationObserver(() => { const c = document.body.classList; if (c.contains('vh-on') && (c.contains('cs-on') || c.contains('og-on') || c.contains('ng-on'))) { c.remove('vh-on'); sync(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const tabs = document.querySelector('.fv-tabs');
    if (tabs && !document.getElementById('tab-veiculos')) {
      const t = document.createElement('button'); t.className = 'fv-tab'; t.type = 'button'; t.id = 'tab-veiculos'; t.textContent = '🚗 Carros'; t.addEventListener('click', show); tabs.appendChild(t);
      document.querySelectorAll('.fv-tab[data-tab]').forEach((x) => x.addEventListener('click', hide));
    }
    new MutationObserver(() => { const c = document.getElementById('casa'); if (c && carros.length && !c.querySelector('.vh-home')) cartaoCasa(); }).observe(dr, { childList: true, subtree: true });
    window.OIKOS_VEI = { show, hide };
    if (window.dash) { let ok = false; dash.onData(() => { if (!ok && ['ok', 'error'].includes(dash.data('mensal').status)) { ok = true; recarregar(); } }); } else recarregar();
  }
  document.addEventListener('DOMContentLoaded', () => setTimeout(montar, 95));
})();
