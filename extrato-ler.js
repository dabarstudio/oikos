// Denário — leitura de extratos bancários: OFX, CSV (Nubank e genérico) e PDF (Bradesco e Nubank).
// Só lê e organiza; não grava nada. Devolve [{ data:'AAAA-MM-DD', valor:+/-, descricao, ref? }].
(function (raiz) {
  const MESES = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
  const p2 = (n) => String(n).padStart(2, '0');
  const limpa = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  // "1.234,56" | "-1234.56" | "R$ 12,00" | "12,00-" → número
  function valorNum(s) {
    let t = String(s).replace(/R\$|\s/g, '');
    let neg = /^-|-$|^\(.*\)$/.test(t); t = t.replace(/[()\-+]/g, '');
    if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
    const n = parseFloat(t); return isFinite(n) ? (neg ? -n : n) : NaN;
  }
  function dataIso(s) {
    s = limpa(s);
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) { const a = m[3].length === 2 ? '20' + m[3] : m[3]; return `${a}-${p2(m[2])}-${p2(m[1])}`; }
    m = s.match(/^(\d{4})(\d{2})(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    return null;
  }

  // ---------- OFX ----------
  function ofx(txt) {
    const out = [];
    const blocos = txt.split(/<STMTTRN>/i).slice(1);
    const tag = (b, t) => { const m = b.match(new RegExp('<' + t + '>([^<\\r\\n]*)', 'i')); return m ? limpa(m[1]) : ''; };
    for (const b of blocos) {
      const data = dataIso(tag(b, 'DTPOSTED')), valor = valorNum(tag(b, 'TRNAMT'));
      if (!data || !isFinite(valor) || !valor) continue;
      const nome = tag(b, 'NAME'), memo = tag(b, 'MEMO');
      const descricao = limpa(memo && nome && !memo.includes(nome) ? nome + ' – ' + memo : memo || nome) || 'Lançamento';
      out.push({ data, valor, descricao, ref: tag(b, 'FITID') || null });
    }
    return out;
  }

  // ---------- CSV ----------
  function linhasCsv(txt, sep) {
    const L = []; let row = [], cel = '', q = false;
    for (let i = 0; i < txt.length; i++) {
      const c = txt[i];
      if (q) { if (c === '"') { if (txt[i + 1] === '"') { cel += '"'; i++; } else q = false; } else cel += c; continue; }
      if (c === '"') q = true; else if (c === sep) { row.push(cel); cel = ''; } else if (c === '\n') { row.push(cel); L.push(row); row = []; cel = ''; } else if (c !== '\r') cel += c;
    }
    if (cel || row.length) { row.push(cel); L.push(row); }
    return L.filter((r) => r.some((x) => x.trim()));
  }
  function csv(txt) {
    const prim = txt.split('\n')[0] || '';
    const sep = (prim.match(/;/g) || []).length > (prim.match(/,/g) || []).length ? ';' : ',';
    const L = linhasCsv(txt, sep); if (L.length < 2) return [];
    const h = L[0].map((x) => limpa(x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
    const col = (...nomes) => h.findIndex((x) => nomes.some((n) => x === n || x.startsWith(n)));
    const iData = col('data', 'date', 'dt'), iValor = col('valor', 'amount', 'value', 'quantia');
    const iDesc = col('descricao', 'description', 'historico', 'title', 'estabelecimento', 'lancamento', 'memo');
    const iId = col('identificador', 'id');
    const iCred = col('credito', 'entrada'), iDeb = col('debito', 'saida');
    const cartao = h.includes('title') && h.includes('amount'); // fatura do Nubank: valor positivo = compra
    if (iData < 0 || (iValor < 0 && iCred < 0 && iDeb < 0)) return [];
    const out = [];
    for (const r of L.slice(1)) {
      const data = dataIso(r[iData] || ''); if (!data) continue;
      let valor;
      if (iValor >= 0) valor = valorNum(r[iValor]);
      else { const c = valorNum(r[iCred] || ''), d = valorNum(r[iDeb] || ''); valor = (isFinite(c) ? Math.abs(c) : 0) - (isFinite(d) ? Math.abs(d) : 0); }
      if (!isFinite(valor) || !valor) continue;
      if (cartao) valor = -valor;
      out.push({ data, valor, descricao: limpa(iDesc >= 0 ? r[iDesc] : '') || 'Lançamento', ref: iId >= 0 && r[iId] ? limpa(r[iId]) : null });
    }
    return out;
  }

  // ---------- PDF (texto com posições, vindo do pdf.js) ----------
  // linhas = [{ y, itens:[{x, t}] }] já agrupadas por página/altura
  const RX_V = /^-?\d{1,3}(\.\d{3})*,\d{2}-?$/;
  function pdfBradesco(linhas) {
    let xCred = null, xDeb = null, data = null; const out = [];
    const txt = (l) => limpa(l.itens.map((i) => i.t).join(' '));
    for (let k = 0; k < linhas.length; k++) {
      const l = linhas[k], T = txt(l);
      const hc = l.itens.find((i) => /^Cr[ée]dito/i.test(i.t)), hd = l.itens.find((i) => /^D[ée]bito/i.test(i.t));
      if (hc && hd) { xCred = hc.x; xDeb = hd.x; continue; }
      const vals = l.itens.filter((i) => RX_V.test(i.t.trim()));
      const dt = l.itens.find((i) => /^\d{2}\/\d{2}\/\d{4}$/.test(i.t.trim()));
      if (dt) data = dataIso(dt.t);
      if (!vals.length || !data || xCred == null || /saldo anterior|total/i.test(T)) continue;
      const v = vals[0]; // o 1º valor é o do lançamento; o último é o saldo
      if (vals.length < 2 && !/^\d{7}$/.test((l.itens.find((i) => /^\d{5,}$/.test(i.t.trim())) || {}).t || '')) continue;
      const credito = Math.abs(v.x - xCred) < Math.abs(v.x - xDeb);
      // descrição: linha anterior (tipo) + linha seguinte (DES:/REM:)
      const tipo = l.itens.filter((i) => i !== dt && !RX_V.test(i.t.trim()) && !/^\d{5,}$/.test(i.t.trim())).map((i) => i.t).join(' ');
      const ant = k > 0 ? txt(linhas[k - 1]) : '', prox = k + 1 < linhas.length ? txt(linhas[k + 1]) : '';
      const temValor = (s) => /\d{1,3}(\.\d{3})*,\d{2}/.test(s);
      let desc = /^(DES|REM)[:.]/i.test(prox) ? prox.replace(/^(DES|REM)[:.]\s*/i, '') : '';
      const t = limpa(tipo) || (!temValor(ant) && !/Data|Lan[çc]amento/i.test(ant) ? ant : '');
      desc = limpa(desc ? (t ? t + ' – ' : '') + desc : t) || 'Lançamento';
      const n = Math.abs(valorNum(v.t)); if (!n) continue;
      out.push({ data, valor: credito ? n : -n, descricao: desc });
    }
    return out;
  }
  function pdfNubank(linhas, ano) {
    const out = []; let data = null, sinal = -1;
    const txt = (l) => limpa(l.itens.map((i) => i.t).join(' '));
    for (let k = 0; k < linhas.length; k++) {
      const T = txt(linhas[k]);
      const md = T.match(/^(\d{2}) (JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ) (\d{4})/i);
      if (md) data = `${md[3]}-${p2(MESES[md[2].toUpperCase()])}-${md[1]}`;
      if (/Total de entradas/i.test(T)) { sinal = 1; continue; }
      if (/Total de sa[ií]das/i.test(T)) { sinal = -1; continue; }
      if (!data || /saldo|rendimento l[ií]quido|^total/i.test(T)) continue;
      const m = T.replace(/^\d{2} (JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ) \d{4}\s*/i, '').match(/^(.*\S)\s+([+-]?\s?\d{1,3}(\.\d{3})*,\d{2})$/);
      if (!m) continue;
      let desc = m[1];
      const prox = k + 1 < linhas.length ? txt(linhas[k + 1]) : '';
      if (prox && !/\d{1,3}(\.\d{3})*,\d{2}$/.test(prox) && !/^\d{2} (JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)/i.test(prox) && !/^Total/i.test(prox)) desc += ' – ' + prox.split(' - ')[0];
      out.push({ data, valor: sinal * Math.abs(valorNum(m[2])), descricao: limpa(desc) });
    }
    return out;
  }
  function pdf(linhas) {
    const tudo = linhas.map((l) => l.itens.map((i) => i.t).join(' ')).join('\n');
    if (/nubank|Nu Pagamentos/i.test(tudo) && /Total de (entradas|sa[ií]das)/i.test(tudo)) return { banco: 'Nubank', itens: pdfNubank(linhas) };
    if (/bradesco/i.test(tudo)) return { banco: 'Bradesco', itens: pdfBradesco(linhas) };
    const b = pdfBradesco(linhas); if (b.length) return { banco: null, itens: b };
    return { banco: null, itens: pdfNubank(linhas) };
  }

  // referência estável para não importar duas vezes a mesma linha
  function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function comRef(itens, conta) {
    const vistos = {};
    return itens.map((it) => {
      const base = [conta || '', it.data, it.valor.toFixed(2), it.descricao.toUpperCase()].join('|');
      vistos[base] = (vistos[base] || 0) + 1;
      return { ...it, ref: 'x:' + (it.ref ? hash((conta || '') + '|' + it.ref) : hash(base + '#' + vistos[base])) };
    });
  }

  const api = { ofx, csv, pdf, pdfBradesco, pdfNubank, comRef, valorNum, dataIso };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.OIKOS_EXTRATO_LER = api;
})(typeof window !== 'undefined' ? window : globalThis);
