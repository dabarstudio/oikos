// Denário — "Casa": tela inicial simples (princípio ELI5). Mostra o mês atual: quanto ainda dá para gastar e os envelopes.
(function () {
  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  // envelopes do dia a dia: [rótulo, emoji, nível, chave na planilha]
  const ENV = [
    ['Mercado', '🛒', 'conta', 'MERCADO'],
    ['Açougue', '🥩', 'conta', 'AÇOUGUE'],
    ['Comer fora', '🍔', 'conta', 'ALIMENTAÇÃO FORA'],
    ['Carro', '🚗', 'mae', 'VEÍCULO E TRANSPORTE'],
    ['Saúde', '💊', 'mae', 'SAÚDE E BEM-ESTAR'],
    ['Abner', '👶', 'mae', 'ABNER'],
    ['Casa', '🏠', 'mae', 'CASA'],
    ['Lazer e presentes', '🎁', 'mae', 'LAZER, PRESENTES E ASSINATURAS'],
  ];
  let root;

  function estado(gasto, teto, ritmo) {
    if (!teto) return 'ok';
    const p = gasto / teto;
    if (p >= 1) return 'bad';
    if (p > ritmo + 0.12) return 'warn';
    return 'ok';
  }

  function render() {
    if (!root || !window.dash) return;
    const me = dash.data('mensal'), co = dash.data('contas'), mt = dash.data('metas'), la = dash.data('lancamentos');
    if ([me, co, mt, la].some((d) => d.status !== 'ok')) { root.innerHTML = '<div class="cs-card"><p class="cs-sub">Carregando…</p></div>'; return; }
    const meses = me.data.filter((r) => r.mes !== 'total').map((r) => r.mes).sort();
    const mes = meses[meses.length - 1];
    const [ano, mm] = mes.split('-').map(Number);
    const diasMes = new Date(ano, mm, 0).getDate();
    const ult = la.data.filter((r) => r.mes === mes).map((r) => r.data).sort().pop();
    const agora = new Date(); const mesHoje = agora.getFullYear() + '-' + String(agora.getMonth() + 1).padStart(2, '0');
    const dia = mesHoje === mes ? agora.getDate() : (ult ? +ult.slice(8, 10) : 1);
    const ritmo = dia / diasMes;
    const faltamDias = diasMes - dia;

    const meta = (nivel, chave) => (mt.data.find((m) => m.nivel === nivel && m.chave === chave) || {}).valor_meta || 0;
    const G = (window.OIKOS_GASTOS ? window.OIKOS_GASTOS.lista() : []).filter((g) => !g.reembolsar && g.envelope !== 'revenda' && String(g.data).slice(0, 7) === mes);
    const MP = window.OIKOS_GASTOS ? window.OIKOS_GASTOS.mapa : {};
    const appDe = (nivel, chave) => G.filter((g) => { const m = MP[g.envelope]; if (!m) return false; if (nivel === 'conta') return m[0] === 'conta' && m[1] === chave; if (m[0] === 'mae') return m[1] === chave; const cc = co.data.find((x) => x.conta === m[1]); return cc && cc.mae === chave; }).reduce((s, g) => s + (+g.valor), 0);
    const gastoDe = (nivel, chave) => co.data.filter((c) => c.tipo === 'Saída' && c.mes === mes && (nivel === 'conta' ? c.conta === chave : c.mae === chave)).reduce((s, c) => s + c.valor, 0) + appDe(nivel, chave);

    const teto = meta('total', 'SAÍDAS');
    const linha = me.data.find((r) => r.mes === mes) || {};
    const saiu = (linha.saidas || 0) + G.reduce((s, g) => s + (+g.valor), 0);
    const resta = teto - saiu;
    const st = estado(saiu, teto, ritmo);
    const frase = st === 'bad' ? 'O dinheiro do mês para gastos acabou. Só o essencial até o fim do mês.'
      : st === 'warn' ? 'Cuidado: o mês está gastando mais rápido do que os dias estão passando.'
      : 'Tudo certo! Vocês estão gastando no ritmo do mês.';
    const usado = teto ? Math.min(100, saiu / teto * 100) : 0;

    const envs = ENV.map(([rot0, em, nivel, chave]) => {
      const rot = chave === 'ABNER' ? (window.OIKOS_FILHOS || 'Filhos') : rot0;
      const t = meta(nivel, chave), g = gastoDe(nivel, chave), e = estado(g, t, ritmo), f = t - g;
      const txt = !t ? BRL.format(g) + ' gastos' : f >= 0 ? 'Faltam <b>' + BRL.format(f) + '</b>' : 'Passou <b>' + BRL.format(-f) + '</b>';
      return `<button type="button" class="cs-env ${e}" data-nivel="${nivel}" data-chave="${encodeURIComponent(chave)}">
        <span class="cs-em" aria-hidden="true">${em}</span>
        <span class="cs-et">${rot}</span>
        <span class="cs-ef">${txt}</span>
        <span class="cs-bar"><i style="width:${t ? Math.min(100, Math.max(3, g / t * 100)) : 0}%"></i><u style="left:${ritmo * 100}%"></u></span>
        <span class="cs-de">Gastou <b>${BRL.format(g)}</b> ${t ? 'de ' + BRL.format(t) : '(sem limite)'}</span>
      </button>`;
    }).join('');

    const hero = !teto ? `<div class="cs-card cs-hero ok cs-novo">
        <span class="cs-lbl">Primeiro passo</span>
        <span class="cs-big" style="font-size:24px">Quanto a família pode gastar por mês?</span>
        <span class="cs-sub">${saiu ? 'Já anotou ' + BRL.format(saiu) + ' este mês. ' : ''}Com esse número o Denário avisa quando o mês estiver apertando.</span>
        <button type="button" class="cs-defin" data-lim>💰 Definir o limite do mês</button>
      </div>` : null;
    root.innerHTML = `
      <p class="cs-hello">Olá! Hoje é dia ${dia} de ${MESES[mm - 1]}.</p>
      ${hero || `<div class="cs-card cs-hero ${st}">
        <span class="cs-lbl">${resta >= 0 ? 'Ainda dá para gastar este mês' : 'Passou do limite do mês'}</span>
        <span class="cs-big">${BRL.format(Math.abs(resta))}</span>
        <span class="cs-bar big"><i style="width:${Math.max(3, usado)}%"></i><u style="left:${ritmo * 100}%"></u></span>
        <span class="cs-sub">Gastou ${BRL.format(saiu)} de ${BRL.format(teto)} · faltam ${faltamDias} dias</span>
        <p class="cs-msg"><span aria-hidden="true">${st === 'ok' ? '😊' : st === 'warn' ? '⚠️' : '🛑'}</span> ${frase}</p>
      </div>`}
      ${window.OIKOS_ENTRADAS ? window.OIKOS_ENTRADAS.card(mes, saiu, linha.entradas || 0) : ''}
${window.OIKOS_SAB ? window.OIKOS_SAB.card(hero ? 'planejamento' : st === 'bad' ? 'contentamento' : st === 'warn' ? 'planejamento' : null, { titulo: hero ? 'Sabedoria para começar' : st === 'bad' ? 'Sabedoria para este momento' : 'Sabedoria para hoje' }) : ''}
<div class="cs-anot">
      <button type="button" class="cs-cta2" data-anotar><span aria-hidden="true">✍️</span><span><b>Anotar gasto</b><small>Gastou em dinheiro, PIX ou cartão? Anote aqui</small></span></button>
      <button type="button" class="cs-voz" data-falar aria-label="Anotar gasto falando"><span aria-hidden="true">🎤</span><small>Falar</small></button></div>
      <button type="button" class="cs-ext" data-extrato>📥 Importar extrato do banco <small>OFX, CSV ou PDF</small></button>
      <h2 class="cs-h">Envelopes do mês</h2>
      <p class="cs-hint">Toque num envelope para ver o que foi gasto.</p>
      <div class="cs-grid">${envs}</div>
      <button type="button" class="cs-lim" data-lim>✏️ Mudar os limites dos envelopes</button>
      <div class="cs-legend"><span><i class="ok"></i>Tranquilo</span><span><i class="warn"></i>Cuidado</span><span><i class="bad"></i>Acabou</span><span><u></u>Hoje</span></div>
    `;
  }

  // ---------- ajustar limites (bem simples: − valor +) ----------
  let lsheet;
  function abrirLimites() {
    const mt = dash.data('metas'); if (mt.status !== 'ok') return;
    const v = (nivel, chave) => (mt.data.find((m) => m.nivel === nivel && m.chave === chave) || {}).valor_meta || 0;
    const itens = [['Total do mês', '🧾', 'total', 'SAÍDAS'], ...ENV.map((e) => (e[3] === 'ABNER' ? [window.OIKOS_FILHOS || 'Filhos', ...e.slice(1)] : e))];
    lsheet.querySelector('.cs-lbody').innerHTML = '<p class="cs-lq">Quanto pode gastar por mês?</p><p class="cs-lsub">Use − e + (de R$ 50 em R$ 50) ou toque no valor para digitar.</p>'
      + itens.map(([rot, em, nivel, chave]) => `<div class="cs-lrow${nivel === 'total' ? ' tot' : ''}" data-nivel="${nivel}" data-chave="${encodeURIComponent(chave)}">
          <span class="cs-lem">${em}</span><span class="cs-lnm">${rot}</span>
          <button type="button" data-d="-50" aria-label="Diminuir">−</button>
          <input inputmode="numeric" value="${Math.round(v(nivel, chave))}" aria-label="Limite de ${rot}">
          <button type="button" data-d="50" aria-label="Aumentar">+</button></div>`).join('')
      + '<button type="button" class="cs-lsave">Salvar limites</button><button type="button" class="cs-lcancel">Cancelar</button>';
    document.body.classList.add('cs-lopen');
  }
  function montarLimites() {
    lsheet = document.createElement('div'); lsheet.className = 'cs-lsheet'; lsheet.setAttribute('role', 'dialog');
    lsheet.innerHTML = '<div class="cs-lscrim"></div><div class="cs-lpanel"><div class="ob-grab"></div><div class="cs-lbody"></div></div>';
    document.body.append(lsheet);
    const fechar = () => document.body.classList.remove('cs-lopen');
    lsheet.addEventListener('click', async (e) => {
      if (e.target.classList.contains('cs-lscrim') || e.target.closest('.cs-lcancel')) return fechar();
      const d = e.target.closest('[data-d]');
      if (d) { const i = d.parentElement.querySelector('input'); i.value = Math.max(0, (parseInt(i.value.replace(/\D/g, ''), 10) || 0) + +d.dataset.d); return; }
      const sv = e.target.closest('.cs-lsave'); if (!sv) return;
      const lista = [...lsheet.querySelectorAll('.cs-lrow')].map((r) => ({ nivel: r.dataset.nivel, chave: decodeURIComponent(r.dataset.chave), valor_meta: parseInt(r.querySelector('input').value.replace(/\D/g, ''), 10) || 0 }));
      sv.disabled = true; sv.textContent = 'Salvando…';
      try { await window.APP.salvarLimites(lista); fechar(); } catch (err) { console.error(err); sv.disabled = false; sv.textContent = 'Não salvou. Tentar de novo'; }
    });
  }

  function abrirEnvelope(nivel, chave) {
    const meses = (dash.data('mensal').data || []).filter((r) => r.mes !== 'total').map((r) => r.mes).sort();
    dash.setParams({ mes: meses[meses.length - 1] });
    window.FV.filtroLanc = nivel === 'conta' ? { conta: chave } : { mae: chave };
    document.body.classList.remove('cs-on');
    document.getElementById('tab-lanc').click();
    scrollTo(0, 0);
  }

  function montar() {
    const dr = document.getElementById('dash-root'); if (!dr || !window.dash) return;
    root = document.createElement('section'); root.className = 'cs'; root.id = 'casa'; root.setAttribute('aria-label', 'Início');
    dr.prepend(root);
    montarLimites();
    root.addEventListener('click', (e) => { if (e.target.closest('[data-anotar]')) return window.OIKOS_ANOTAR && window.OIKOS_ANOTAR(); if (e.target.closest('[data-falar]')) return window.OIKOS_VOZ && window.OIKOS_VOZ.abrir(); if (e.target.closest('[data-lim]')) return abrirLimites(); const b = e.target.closest('.cs-env'); if (b) abrirEnvelope(b.dataset.nivel, decodeURIComponent(b.dataset.chave)); });
    dash.onData(render);
    document.addEventListener('oikos:gastos', render);
    window.OIKOS_CASA = { show: () => { document.body.classList.remove('og-on', 'ng-on'); document.body.classList.add('cs-on'); render(); scrollTo(0, 0); document.dispatchEvent(new Event('oikos:tab')); }, hide: () => { document.body.classList.remove('cs-on'); document.dispatchEvent(new Event('oikos:tab')); } };
    if (matchMedia('(max-width: 760px)').matches && !location.hash) window.OIKOS_CASA.show();
  }
  document.addEventListener('DOMContentLoaded', () => setTimeout(montar, 0));
})();
