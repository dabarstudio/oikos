// Denário — "Anotar entrada": o que entrou (salário, serviço prestado, ganho extra…) e o que ainda vai entrar (a receber).
// Usa a mesma tabela dos gastos anotados (gastos_app), com envelope "entrada_*"; nunca entra nos envelopes de gasto.
(function () {
  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const BRL0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const CATS = [
    ['entrada_salario', '💼', 'Salário / pró-labore'], ['entrada_servico', '🧾', 'Serviço prestado'],
    ['entrada_extra', '✨', 'Ganho extra'], ['entrada_venda', '🛍️', 'Venda'],
    ['entrada_reembolso', '↩️', 'Reembolso'], ['entrada_outros', '💰', 'Outras entradas'],
  ];
  const cat = (k) => CATS.find((c) => c[0] === k) || CATS[CATS.length - 1];
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (v) => { const n = parseFloat(String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
  const iso = (d) => { d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const hoje = () => iso(new Date());
  const ontem = () => iso(new Date(Date.now() - 864e5));
  const dm = (d) => String(d).split('-').reverse().slice(0, 2).join('/');
  const lista = () => (window.OIKOS_GASTOS && window.OIKOS_GASTOS.entradas ? window.OIKOS_GASTOS.entradas() : []);
  let sh, f;

  function abrir(opts) {
    f = { passo: 1, valor: '', envelope: null, recebido: true, forma: 'pix', conta: null, data: hoje(), descricao: '', editId: null };
    if (opts && opts.prefill) Object.assign(f, opts.prefill);
    if (opts && opts.editId) { f.editId = opts.editId; f.passo = 3; }
    passo(); document.body.classList.add('en-open');
    setTimeout(() => { const i = document.getElementById('en-val'); if (i) i.focus(); }, 280);
  }
  const fechar = () => document.body.classList.remove('en-open');

  function passo() {
    const b = sh.querySelector('.en-body');
    if (f.passo === 1) {
      b.innerHTML = `<p class="ag-q">Quanto entrou? <small>(ou quanto vai entrar)</small></p>
        <div class="ag-money en-money"><span>R$</span><input id="en-val" inputmode="decimal" placeholder="0,00" value="${f.valor}" autocomplete="off"></div>
        <button type="button" class="ag-next en-next" data-next1>Continuar</button>`;
    } else if (f.passo === 2) {
      b.innerHTML = `<button type="button" class="ag-back" data-back>‹ ${BRL.format(f.valor)}</button><p class="ag-q">De onde veio?</p>
        <div class="ag-grid">${CATS.map(([k, e, n]) => `<button type="button" data-env="${k}"><span>${e}</span>${n}</button>`).join('')}</div>`;
    } else {
      const c = cat(f.envelope);
      b.innerHTML = `<button type="button" class="ag-back" data-back>‹ Voltar</button>
        <p class="ag-q">${c[1]} ${BRL.format(f.valor)} <small>${c[2]}</small></p>
        <p class="ag-l">Já recebeu?</p>
        <div class="ag-ops"><button type="button" data-rec="1" class="${f.recebido ? 'on' : ''}">✅ Sim, já caiu</button><button type="button" data-rec="0" class="${!f.recebido ? 'on' : ''}">⏳ Ainda vai receber</button></div>
        ${f.recebido ? `<p class="ag-l">Onde caiu?</p><div class="ag-ops"><button type="button" data-forma="pix" class="${f.forma === 'pix' ? 'on' : ''}">🏦 Na conta (PIX / transferência)</button><button type="button" data-forma="dinheiro" class="${f.forma === 'dinheiro' ? 'on' : ''}">💵 Em dinheiro</button></div>
          ${f.forma !== 'dinheiro' ? '<p class="ag-l">Em qual conta? <small>(opcional)</small></p><div id="en-bk"></div>' : ''}
          <p class="ag-l">Quando?</p><div class="ag-ops"><button type="button" data-dia="${hoje()}" class="${f.data === hoje() ? 'on' : ''}">Hoje</button><button type="button" data-dia="${ontem()}" class="${f.data === ontem() ? 'on' : ''}">Ontem</button><input type="date" id="en-data" class="sv-in en-date" value="${f.data}" aria-label="Outra data"></div>`
        : `<label class="ag-l">Quando deve cair?<input type="date" id="en-data" class="sv-in en-date" value="${f.data}"></label>`}
        <label class="ag-l">De quem / o que foi? <small>(opcional)</small><input id="en-desc" class="sv-in" value="${esc(f.descricao)}" placeholder="Ex.: fatura do cliente João, salário de dezembro" maxlength="80"></label>
        <button type="button" class="ag-next en-next" data-salvar>${f.editId ? 'Salvar alteração' : f.recebido ? 'Anotar entrada' : 'Anotar a receber'}</button>`;
      const bk = document.getElementById('en-bk');
      if (bk && window.OIKOS_BANCOS) window.OIKOS_BANCOS.montar(bk, f.conta, (v) => { f.conta = v; });
    }
  }
  function lerCampos() {
    const d = document.getElementById('en-desc'); if (d) f.descricao = d.value;
    const dt = document.getElementById('en-data'); if (dt && dt.value) f.data = dt.value;
  }
  async function onClick(e) {
    if (e.target.classList.contains('ag-scrim')) return fechar();
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-next1')) { const v = num(document.getElementById('en-val').value); if (!v) { document.getElementById('en-val').focus(); return; } f.valor = v; f.passo = f.envelope ? 3 : 2; return passo(); }
    if (b.hasAttribute('data-back')) { lerCampos(); f.passo -= 1; return passo(); }
    if (b.dataset.env) { f.envelope = b.dataset.env; f.passo = 3; return passo(); }
    if (b.dataset.rec) { lerCampos(); f.recebido = b.dataset.rec === '1'; if (!f.recebido && f.data <= hoje()) { const d = new Date(); d.setDate(d.getDate() + 7); f.data = iso(d); } if (f.recebido && f.data > hoje()) f.data = hoje(); return passo(); }
    if (b.dataset.forma) { lerCampos(); f.forma = b.dataset.forma; if (f.forma === 'dinheiro') f.conta = null; return passo(); }
    if (b.dataset.dia) { lerCampos(); f.data = b.dataset.dia; return passo(); }
    if (b.hasAttribute('data-salvar')) {
      lerCampos(); b.disabled = true; b.textContent = 'Anotando…';
      const c = cat(f.envelope);
      const campos = { data: f.data, valor: f.valor, envelope: f.envelope, descricao: f.descricao || c[2], forma: f.recebido ? f.forma : 'a_receber',
        conta: f.recebido && f.forma !== 'dinheiro' ? f.conta : null, reembolsar: false, reembolso_de: null, parcelas: 1, parcela1: null };
      try {
        if (f.editId) await window.APP.gastos.atualizar(f.editId, campos); else await window.APP.gastos.salvar(campos);
        sh.querySelector('.en-body').innerHTML = `<div class="ag-big">${f.recebido ? '💚' : '⏳'}</div><p class="ag-q" style="text-align:center">${f.editId ? 'Alterado!' : 'Anotado!'}</p>
          <p class="ag-s">${c[1]} ${BRL.format(f.valor)} · ${f.recebido ? 'entrou em ' + dm(f.data) : 'a receber em ' + dm(f.data)}</p>
          <button type="button" class="ag-next en-next" data-outro>➕ Anotar outra entrada</button><button type="button" class="ag-sec" data-fim>Pronto</button>`;
        document.dispatchEvent(new Event('oikos:recarregar-gastos'));
      } catch (err) { console.error(err); b.disabled = false; b.textContent = 'Não anotou. Tentar de novo'; }
      return;
    }
    if (b.hasAttribute('data-outro')) return abrir();
    if (b.hasAttribute('data-fim')) return fechar();
  }

  // resumo para o Início: o que entrou no mês, o que falta receber e a sobra (entrou − saiu)
  function resumo(mes, saiu, entrouExtrato) {
    const L = lista();
    const rec = L.filter((g) => g.forma !== 'a_receber' && String(g.data).slice(0, 7) === mes);
    const ar = L.filter((g) => g.forma === 'a_receber').sort((a, b) => String(a.data).localeCompare(String(b.data)));
    const entrou = (entrouExtrato || 0) + rec.reduce((s, g) => s + +g.valor, 0);
    const aReceber = ar.reduce((s, g) => s + +g.valor, 0);
    return { entrou, aReceber, ar, sobra: entrou - saiu };
  }
  function card(mes, saiu, entrouExtrato) {
    const r = resumo(mes, saiu, entrouExtrato);
    const prox = r.ar[0];
    return `<div class="cs-card en-card">
      <div class="en-row">
        <div><span class="en-lbl">Entrou no mês</span><b class="en-v pos">${BRL0.format(r.entrou)}</b></div>
        <div><span class="en-lbl">Saiu</span><b class="en-v">${BRL0.format(saiu)}</b></div>
        <div><span class="en-lbl">${r.sobra >= 0 ? 'Sobrou' : 'Faltou'}</span><b class="en-v ${r.sobra >= 0 ? 'pos' : 'neg'}">${BRL0.format(Math.abs(r.sobra))}</b></div>
      </div>
      ${r.aReceber ? `<p class="en-ar">⏳ A receber: <b>${BRL0.format(r.aReceber)}</b>${prox ? ` · próximo: ${esc(prox.descricao)} em ${dm(prox.data)}` : ''}</p>` : ''}
      <button type="button" class="en-cta" data-entrada><span aria-hidden="true">＋</span> Anotar entrada <small>salário, serviço, ganho extra…</small></button>
    </div>`;
  }

  // lista na tela Gastos: entradas anotadas e a receber
  function listaTela() {
    const card = document.getElementById('card-lanc'); if (!card) return;
    let box = document.getElementById('en-lista');
    if (!box) { box = document.createElement('div'); box.id = 'en-lista'; box.className = 'ag-lista en-lista'; card.before(box); }
    const L = lista().filter((g) => g.origem !== 'extrato').slice().sort((a, b) => String(b.data).localeCompare(String(a.data)));
    if (!L.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<h3>Entradas anotadas</h3>' + L.slice(0, 30).map((g) => {
      const c = cat(g.envelope), ar = g.forma === 'a_receber';
      return `<div class="ag-it en-it${ar ? ' en-pend' : ''}"><span class="ag-ie">${c[1]}</span><span class="ag-in"><b>${esc(g.descricao || c[2])}</b><small>${ar ? '⏳ a receber em ' : ''}${dm(g.data)}${g.conta ? ' · ' + esc(g.conta) : ''}</small></span>
        <span class="ag-iv en-pos">+${BRL.format(+g.valor)}</span>
        <span class="en-acts">${ar ? `<button type="button" class="en-ok" data-recebi="${g.id}">✓ Recebi</button>` : ''}<button type="button" class="ag-edit" data-en-edit="${g.id}" aria-label="Editar">✏️</button><button type="button" class="ag-del" data-en-del="${g.id}" aria-label="Apagar">🗑️</button></span></div>`;
    }).join('');
  }

  function montar() {
    if (!window.APP || !window.APP.gastos) return;
    sh = document.createElement('div'); sh.className = 'ag-sheet en-sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-label', 'Anotar entrada');
    sh.innerHTML = '<div class="ag-scrim"></div><div class="ag-panel"><div class="ob-grab"></div><div class="en-body ag-body"></div></div>';
    sh.addEventListener('click', onClick);
    sh.addEventListener('keydown', (e) => { if (e.key === 'Enter' && f && f.passo === 1) { e.preventDefault(); sh.querySelector('[data-next1]').click(); } });
    document.body.append(sh);
    document.addEventListener('click', async (e) => {
      if (e.target.closest('[data-entrada]')) return abrir();
      const ed = e.target.closest('[data-en-edit]');
      if (ed) { const g = lista().find((x) => String(x.id) === ed.dataset.enEdit); if (g) abrir({ editId: g.id, prefill: { valor: +g.valor, envelope: g.envelope, recebido: g.forma !== 'a_receber', forma: g.forma === 'a_receber' ? 'pix' : g.forma, conta: g.conta || null, data: g.data, descricao: g.descricao || '' } }); return; }
      const ok = e.target.closest('[data-recebi]');
      if (ok) { ok.disabled = true; try { await window.APP.gastos.atualizar(ok.dataset.recebi, { forma: 'pix', data: hoje() }); } catch (err) { console.error(err); } document.dispatchEvent(new Event('oikos:recarregar-gastos')); return; }
      const d = e.target.closest('[data-en-del]');
      if (d) { if (!d.dataset.ok) { d.dataset.ok = '1'; d.textContent = 'Apagar?'; return; } try { await window.APP.gastos.apagar(d.dataset.enDel); } catch (err) { console.error(err); } document.dispatchEvent(new Event('oikos:recarregar-gastos')); }
    });
    document.addEventListener('oikos:gastos', listaTela);
    listaTela();
  }
  window.OIKOS_ENTRADAS = { abrir, card, resumo };
  document.addEventListener('DOMContentLoaded', () => setTimeout(montar, 40));
})();
