// Denário — "Importar extrato": a família sobe o extrato do banco (OFX, CSV ou PDF), confere as categorias e importa.
// Lê no próprio celular (nada sai do aparelho além dos lançamentos escolhidos) e grava em gastos_app com origem 'extrato'.
(function () {
  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const SAI = [
    ['mercado', '🛒 Mercado'], ['acougue', '🥩 Açougue'], ['comerfora', '🍔 Comer fora'], ['combustivel', '⛽ Combustível'],
    ['transporte', '🚌 Ônibus / Uber / pedágio'], ['veiculo', '🔧 Carro (manutenção)'], ['saude', '💊 Saúde / Farmácia'], ['abner', '👶 Filhos'],
    ['casa', '🏠 Casa e contas'], ['lazer', '🎁 Lazer / Presentes'], ['dizimo', '🙏 Dízimo / Ofertas'], ['revenda', '🪙 Talento / revenda'], ['outros', '📦 Outros'],
  ];
  const ENT = [['entrada_salario', '💼 Salário / pró-labore'], ['entrada_servico', '🧾 Serviço prestado'], ['entrada_extra', '✨ Ganho extra'],
    ['entrada_venda', '🛍️ Venda'], ['entrada_reembolso', '↩️ Reembolso'], ['entrada_outros', '💰 Outras entradas']];
  const FORA = [['_transf', '↔️ Entre contas / investimento (não conta)'], ['_ignorar', '⛔ Não importar']];
  // palavras do histórico → categoria (o que não bater fica em "Outros", e a pessoa ajusta)
  const REGRAS = [
    [/aplica[çc][ãa]o|resgate|invest|xp invest|corretora|poupan[çc]a|cdb|tesouro|transf.*mesma titularidade|entre contas/i, '_transf'],
    [/supermerc|mercado|atacad|assa[ií]|carrefour|campe[ãa]o|supervi|hortifr|sacol[ãa]o|navi pro|jeriv/i, 'mercado'],
    [/a[çc]ougue|carnes|frigor/i, 'acougue'],
    [/restaur|lanch|grill|burger|bob.?s|pizz|sorvet|caf[eé]|padaria|confeit|kalzone|ifood|churrasc|quiosque|del[ií]cias|doce|chocolat|bar\b/i, 'comerfora'],
    [/posto|combust|shell|ipiranga|petrobr|br mania|gasolin/i, 'combustivel'],
    [/uber|\b99\b|conectcar|sem parar|estacion|ped[áa]gio|[ôo]nibus|park/i, 'transporte'],
    [/auto ?pe[çc]as|oficina|mec[âa]nic|pneu|borrach|funilar/i, 'veiculo'],
    [/drog|farm|sa[úu]de|odonto|cl[ií]nic|hospital|laborat|m[ée]dic/i, 'saude'],
    [/saneago|enel|equatorial|energia|[áa]gua|vivo|\btim\b|claro|\boi\b|internet|g[áa]s|americanas|daiso|constru|aluguel|condom/i, 'casa'],
    [/cinema|netflix|spotify|bytedance|tiktok|ebanx|amazon prime|disney|presente|loja|moda|cosm[ée]t/i, 'lazer'],
    [/igreja|cruzada|d[ií]zimo|oferta|minist[ée]rio/i, 'dizimo'],
    [/encargo|iof|tarifa|juros|anuidade|cesta/i, 'outros'],
  ];
  const REG_ENT = [[/sal[áa]rio|folha|pr[óo].?labore|vencimento|holerite/i, 'entrada_salario'], [/reembols|estorno|devolu/i, 'entrada_reembolso'],
    [/aplica[çc][ãa]o|resgate|invest|mesma titularidade|entre contas/i, '_transf']];
  const rotulo = (k) => ([...SAI, ...ENT, ...FORA].find((c) => c[0] === k) || ['', k])[1];
  const dm = (d) => String(d).split('-').reverse().join('/');
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let sh, st = null;

  function limpaDesc(s) {
    return String(s).replace(/Transfer[êe]ncia (enviada|recebida) pelo Pix/i, (m, a) => 'PIX ' + (a === 'enviada' ? 'enviado' : 'recebido'))
      .replace(/\s+-\s+(\d[\d./-]{6,}|•••[\d.•-]+).*$/, '').replace(/\s+–\s+–/g, ' –').replace(/\s+/g, ' ').trim();
  }
  function categoria(it, nomes) {
    if (it.valor > 0) {
      if (nomes.some((n) => n && it.descricao.toUpperCase().includes(n))) return '_transf';
      for (const [rx, k] of REG_ENT) if (rx.test(it.descricao)) return k;
      return 'entrada_outros';
    }
    if (nomes.some((n) => n && it.descricao.toUpperCase().includes(n)) && /pix|ted|transf/i.test(it.descricao)) return '_transf';
    for (const [rx, k] of REGRAS) if (rx.test(it.descricao)) return k;
    return 'outros';
  }

  async function carregaPdfjs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    await new Promise((ok, erro) => { const s = document.createElement('script'); s.src = PDFJS + 'pdf.min.js'; s.onload = ok; s.onerror = () => erro(new Error('Sem internet para ler PDF.')); document.head.append(s); });
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    return window.pdfjsLib;
  }
  async function linhasPdf(buf) {
    const lib = await carregaPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(buf) }).promise; const out = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const its = tc.items.filter((i) => i.str && i.str.trim()).map((i) => ({ x: i.transform[4], y: i.transform[5], t: i.str }));
      its.sort((a, b) => b.y - a.y || a.x - b.x);
      const ls = []; for (const it of its) { const l = ls.find((q) => Math.abs(q.y - it.y) < 2.5); if (l) l.itens.push(it); else ls.push({ y: it.y, itens: [it] }); }
      ls.forEach((l) => l.itens.sort((a, b) => a.x - b.x)); out.push(...ls);
    }
    return out;
  }
  function texto(buf) {
    const u = new TextDecoder('utf-8').decode(buf);
    return u.includes('�') ? new TextDecoder('windows-1252').decode(buf) : u;
  }
  async function ler(file) {
    const L = window.OIKOS_EXTRATO_LER, buf = await file.arrayBuffer(), nome = file.name.toLowerCase();
    if (nome.endsWith('.pdf') || file.type === 'application/pdf') {
      const ls = await linhasPdf(buf);
      if (!ls.length) throw new Error('Esse PDF é uma imagem (foto/digitalizado) e não tem texto para ler. Baixe o extrato em OFX, CSV, Excel ou no PDF do próprio app do banco.');
      const r = L.pdf(ls); return { banco: r.banco, itens: r.itens };
    }
    if (/\.(xlsx|xls|ods)$/.test(nome)) {
      if (!window.XLSX) await new Promise((ok, erro) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = ok; s.onerror = () => erro(new Error('Sem internet para ler Excel.')); document.head.append(s); });
      const wb = window.XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: false, raw: false });
      let itens = []; for (const n of wb.SheetNames) { itens = L.csv(window.XLSX.utils.sheet_to_csv(wb.Sheets[n], { FS: ';' })); if (itens.length) break; }
      return { banco: null, itens };
    }
    const t = texto(buf);
    if (/<OFX>|OFXHEADER/i.test(t)) return { banco: (t.match(/<ORG>([^<\r\n]+)/i) || [])[1] || null, itens: L.ofx(t) };
    return { banco: /nubank|nu pagamentos/i.test(t) ? 'Nubank' : null, itens: L.csv(t) };
  }

  // gastos anotados à mão que provavelmente são a mesma coisa (mesmo valor, até 3 dias de diferença)
  function anotadoIgual(it, usados) {
    const todos = [...(window.OIKOS_GASTOS ? window.OIKOS_GASTOS.lista() : []), ...(window.OIKOS_GASTOS && window.OIKOS_GASTOS.entradas ? window.OIKOS_GASTOS.entradas() : [])]
      .filter((g) => g.origem !== 'extrato' && !usados.has(g.id));
    const ent = it.valor > 0, alvo = Math.abs(it.valor), t = new Date(it.data + 'T12:00:00').getTime();
    return todos.find((g) => String(g.envelope || '').startsWith('entrada_') === ent && Math.abs(+g.valor - alvo) < 0.01 && Math.abs(new Date(g.data + 'T12:00:00').getTime() - t) <= 3 * 864e5);
  }

  // lançamentos que já estão no Denário (extratos lançados antes, aba Lançamentos): mesmo valor e sinal, até 2 dias
  function noLivro(it, usados) {
    const la = window.dash && dash.data('lancamentos'); if (!la || la.status !== 'ok') return null;
    const t = new Date(it.data + 'T12:00:00').getTime();
    return (la.data || []).find((r, i) => !usados.has('L' + i) && r.tipo !== 'Transferência' && Math.abs(Math.abs(+r.valor) - Math.abs(it.valor)) < 0.01 && Math.sign(+r.valor) === Math.sign(it.valor)
      && r.data && Math.abs(new Date(r.data + 'T12:00:00').getTime() - t) <= 2 * 864e5 && (usados.add('L' + i), true)) || null;
  }
  function abrir() { st = { passo: 1, conta: null, itens: [], erro: '' }; render(); document.body.classList.add('ex-open'); }
  const fechar = () => document.body.classList.remove('ex-open');

  function render() {
    const b = sh.querySelector('.ex-body');
    if (st.passo === 1) {
      b.innerHTML = `<p class="ag-q">📥 Importar extrato do banco</p>
        <p class="ex-p">Baixe o extrato no app do banco e escolha o arquivo aqui. Funciona com <b>qualquer banco</b>: <b>OFX</b> (o melhor), <b>CSV</b>, <b>Excel</b> ou o <b>PDF</b> do extrato. Confira as categorias antes de importar.</p>
        <p class="ag-l">De qual conta é o extrato? <small>(opcional)</small></p><div id="ex-bk"></div>
        <label class="ex-file"><input type="file" id="ex-arq" accept=".ofx,.qfx,.csv,.txt,.pdf,.xlsx,.xls,.ods,application/pdf,text/csv"><span>📄 Escolher o arquivo do extrato</span></label>
        <p class="ex-err" role="alert">${esc(st.erro)}</p>
        <details class="ex-ajuda"><summary>Como baixar o extrato?</summary><ul>
          <li><b>Nubank:</b> no app, toque em "Conta" → ícone de compartilhar ou "Pedir extrato" → escolha o período e o formato <b>OFX</b> ou <b>CSV</b> (chega no e-mail). Também serve o PDF.</li>
          <li><b>Bradesco:</b> no app, "Saldos e extratos" → "Extrato" → escolha o período → "Salvar PDF" ou "Exportar". No Internet Banking dá para baixar em <b>OFX</b>.</li>
          <li><b>Itaú, Santander, Caixa, BB, Inter, C6, Sicoob, Sicredi, Mercado Pago…:</b> no app ou Internet Banking, procure <b>"Exportar extrato"</b>, <b>"Salvar PDF"</b> ou <b>"OFX/Money"</b>.</li>
          <li><b>Fatura do cartão:</b> também dá (PDF, CSV ou OFX). Compras entram como gasto e o pagamento da fatura fica de fora.</li>
          <li>Foto ou PDF escaneado não funciona: precisa ser o arquivo gerado pelo banco.</li></ul></details>`;
      const bk = document.getElementById('ex-bk');
      if (window.OIKOS_BANCOS) window.OIKOS_BANCOS.montar(bk, st.conta, (v) => { st.conta = v; st.erro = ''; render(); });
      return;
    }
    if (st.passo === 2) {
      const sel = st.itens.filter((i) => i.cat && !i.cat.startsWith('_'));
      const ent = sel.filter((i) => i.valor > 0).reduce((s, i) => s + i.valor, 0), sai = sel.filter((i) => i.valor < 0).reduce((s, i) => s - i.valor, 0);
      const opts = (i) => (i.valor > 0 ? ENT : SAI).concat(FORA).map(([k, n]) => `<option value="${k}" ${i.cat === k ? 'selected' : ''}>${n}</option>`).join('');
      b.innerHTML = `<button type="button" class="ag-back" data-volta>‹ Outro arquivo</button>
        <p class="ag-q">${st.itens.length} lançamentos <small>${esc(st.conta)}${st.banco && st.banco !== st.conta ? ' · ' + esc(st.banco) : ''}</small></p>
        <div class="ex-sum"><span>Entradas <b class="pos">${BRL.format(ent)}</b></span><span>Saídas <b>${BRL.format(sai)}</b></span></div>
        <p class="ex-p">Confira a categoria de cada um. <b>⛔ Não importar</b> e <b>↔️ Entre contas</b> ficam de fora das contas do mês.</p>
        <div class="ex-lista">${st.itens.map((i, n) => `<div class="ex-it ${i.cat.startsWith('_') ? 'fora' : ''}">
          <div class="ex-l1"><span class="ex-d">${dm(i.data).slice(0, 5)}</span><span class="ex-desc">${esc(i.descricao)}</span><b class="${i.valor > 0 ? 'pos' : ''}">${i.valor > 0 ? '+' : '−'}${BRL.format(Math.abs(i.valor))}</b></div>
          <select data-n="${n}" aria-label="Categoria de ${esc(i.descricao)}">${opts(i)}</select>
          ${i.livro ? `<small class="ex-par">📒 Já está no Denário (${esc(i.livro.origem || '')} ${dm(i.livro.data).slice(0, 5)}) — fica de fora para não contar duas vezes</small>` : ''}
          ${i.par ? `<small class="ex-par">✍️ Já anotado à mão (${esc(i.par.descricao || '')}) — o anotado será trocado por este</small>` : ''}</div>`).join('')}</div>
        <button type="button" class="ag-next ex-go" data-importar ${sel.length ? '' : 'disabled'}>Importar ${sel.length} lançamento${sel.length === 1 ? '' : 's'}</button>`;
      return;
    }
    b.innerHTML = `<div class="ag-big">✅</div><p class="ag-q" style="text-align:center">Extrato importado!</p>
      <p class="ag-s">${st.feitos} lançamento${st.feitos === 1 ? ' entrou' : 's entraram'} no Denário${st.repetidos ? ` · ${st.repetidos} já tinha${st.repetidos === 1 ? '' : 'm'} sido importado${st.repetidos === 1 ? '' : 's'} antes` : ''}.</p>
      <button type="button" class="ag-next" data-fim>Pronto</button>
      <button type="button" class="ag-sec" data-desfazer>Desfazer esta importação</button>`;
  }

  async function escolheu(file) {
    st.erro = ''; const box = sh.querySelector('.ex-err'); if (box) box.textContent = 'Lendo o extrato…';
    try {
      const r = await ler(file);
      if (!r.itens.length) throw new Error('Não encontrei lançamentos nesse arquivo. Tente o formato OFX ou CSV.');
      if (!st.conta) st.conta = r.banco || 'Extrato';
      const nomes = (window.OIKOS_PESSOAS_NOMES || []).map((n) => n.toUpperCase());
      const usados = new Set();
      const itens = window.OIKOS_EXTRATO_LER.comRef(r.itens.map((i) => ({ ...i, descricao: limpaDesc(i.descricao) })), st.conta)
        .sort((a, b) => a.data.localeCompare(b.data))
        .map((i) => {
          const livro = noLivro(i, usados); if (livro) return { ...i, cat: '_ignorar', livro };
          const par = anotadoIgual(i, usados); if (par) usados.add(par.id); return { ...i, cat: par ? (par.envelope || categoria(i, nomes)) : categoria(i, nomes), par }; });
      Object.assign(st, { passo: 2, itens, banco: r.banco }); if (!st.conta) st.conta = r.banco || 'Extrato';
      render(); sh.querySelector('.ag-panel').scrollTop = 0;
    } catch (e) { console.error(e); st.erro = e.message || String(e); render(); }
  }

  async function importar(btn) {
    btn.disabled = true; btn.textContent = 'Importando…';
    const lote = 'ext-' + Date.now().toString(36);
    const sel = st.itens.filter((i) => !i.cat.startsWith('_'));
    const rows = sel.map((i) => ({ data: i.data, valor: Math.abs(i.valor), envelope: i.cat, descricao: i.descricao.slice(0, 120), forma: 'extrato', conta: st.conta, origem: 'extrato', ref: i.ref, lote, reembolsar: false, parcelas: 1 }));
    try {
      const n = await window.APP.gastos.importar(rows);
      for (const i of sel) if (i.par) { try { await window.APP.gastos.atualizar(i.par.id, { conciliado: true }); } catch (e) { console.error(e); } }
      Object.assign(st, { passo: 3, feitos: n, repetidos: rows.length - n, lote });
      render(); document.dispatchEvent(new Event('oikos:recarregar-gastos'));
    } catch (e) { console.error(e); btn.disabled = false; btn.textContent = 'Não importou. Tentar de novo'; }
  }

  function montar() {
    if (!window.APP || !window.APP.gastos || !window.APP.gastos.importar) return;
    sh = document.createElement('div'); sh.className = 'ag-sheet ex-sheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-label', 'Importar extrato');
    sh.innerHTML = '<div class="ag-scrim"></div><div class="ag-panel"><div class="ob-grab"></div><div class="ex-body ag-body"></div></div>';
    document.body.append(sh);
    sh.addEventListener('click', async (e) => {
      if (e.target.classList.contains('ag-scrim')) return fechar();
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-volta')) { st.passo = 1; return render(); }
      if (b.hasAttribute('data-importar')) return importar(b);
      if (b.hasAttribute('data-fim')) return fechar();
      if (b.hasAttribute('data-desfazer')) { b.disabled = true; try { await window.APP.gastos.desfazerLote(st.lote); } catch (er) { console.error(er); } document.dispatchEvent(new Event('oikos:recarregar-gastos')); fechar(); }
    });
    sh.addEventListener('change', (e) => {
      if (e.target.id === 'ex-arq' && e.target.files[0]) return escolheu(e.target.files[0]);
      if (e.target.dataset.n) { st.itens[+e.target.dataset.n].cat = e.target.value; const y = sh.querySelector('.ag-panel').scrollTop; render(); sh.querySelector('.ag-panel').scrollTop = y; }
    });
    // botão na tela Gastos
    const card = document.getElementById('card-lanc');
    if (card) {
      const c = document.createElement('button'); c.type = 'button'; c.className = 'ex-cta'; c.setAttribute('data-extrato', '');
      c.innerHTML = '<span aria-hidden="true">📥</span><span><b>Importar extrato do banco</b><small>Qualquer banco · OFX, CSV, Excel ou PDF</small></span>';
      card.before(c);
    }
    document.addEventListener('click', (e) => { if (e.target.closest('[data-extrato]')) abrir(); });
  }
  window.OIKOS_EXTRATO = { abrir };
  document.addEventListener('DOMContentLoaded', () => setTimeout(montar, 50));
})();
