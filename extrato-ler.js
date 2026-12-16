// Denário — leitura de extratos bancários: OFX, CSV (Nubank e genérico) e PDF (Bradesco e Nubank).
// Só lê e organiza; não grava nada. Devolve [{ data:'AAAA-MM-DD', valor:+/-, descricao, ref? }].
(function (raiz) {
  const MESES = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
  const p2 = (n) => String(n).padStart(2, '0');
  const limpa = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  // "1.234,56" | "-1234.56" | "R$ 12,00" | "12,00-" → número
  function valorNum(s) {
    let t = String(s).replace(/R\$|\s/g, '');
    let neg = /^-|-$|^\(.*\)$|D$/i.test(t); t = t.replace(/[()\-+]|[DC]$/gi, '');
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
    let L = linhasCsv(txt, sep); if (L.length < 2) return [];
    const ehCab = (r) => { const j = r.join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return /\b(data|date)\b/.test(j) && /(valor|amount|value|credito|debito|quantia)/.test(j); };
    const ic = L.slice(0, 25).findIndex(ehCab); if (ic > 0) L = L.slice(ic);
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
  // ---------- PDF de qualquer banco: data + descrição + valor em cada linha ----------
  const RX_DATA = /(^|\s)(\d{2})[\/.-](\d{2})(?:[\/.-](\d{2,4}))?(?=\s|$)|(^|\s)(\d{1,2}) ?(?:de )?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?(?: ?(?:de )?(\d{4}))?(?=\s|$)/i;
  const RX_VAL = /(?:^|\s)(R\$\s?)?([-+]?\s?\d{1,3}(?:\.\d{3})*,\d{2}|[-+]?\d+,\d{2})(\s?[-DC])?(?=\s|$)/gi;
  const POS = /recebid|cr[ée]dito|dep[óo]sito|estorno|sal[áa]rio|resgate|rendimento|devolu|reembolso|entrada/i;
  const NEG = /enviad|pagamento|pagto|compra|d[ée]bito|saque|tarifa|juros|iof|encargo|aplica[çc][ãa]o|boleto|transfer[êe]ncia enviada|sa[íi]da|cobran/i;
  function pdfGenerico(linhas) {
    const txt = (l) => limpa(l.itens.map((i) => i.t).join(' '));
    const tudo = linhas.map(txt).join('\n');
    const anos = {}; (tudo.match(/\b\d{2}\/\d{2}\/(\d{4})\b/g) || []).forEach((d) => { const a = d.slice(-4); anos[a] = (anos[a] || 0) + 1; });
    let ano = +(Object.keys(anos).sort((a, b) => anos[b] - anos[a])[0] || new Date().getFullYear());
    const fatura = /fatura|cart[ãa]o de cr[ée]dito|limite dispon/i.test(tudo) && !/saldo anterior/i.test(tudo);
    let xCred = null, xDeb = null, sinalSecao = 0, data = null, saldoAnt = null, mesAnt = null; const out = [];
    for (let k = 0; k < linhas.length; k++) {
      const l = linhas[k]; let T = txt(l);
      const hc = l.itens.find((i) => /^(cr[ée]dito|entradas?)\b/i.test(i.t.trim())), hd = l.itens.find((i) => /^(d[ée]bito|sa[íi]das?)\b/i.test(i.t.trim()));
      if (hc && hd) { xCred = hc.x; xDeb = hd.x; continue; }
      if (/^(total de )?entradas\b/i.test(T) && !RX_VAL.test(T)) { sinalSecao = 1; continue; } RX_VAL.lastIndex = 0;
      if (/^(total de )?sa[íi]das\b/i.test(T) && !RX_VAL.test(T)) { sinalSecao = -1; continue; } RX_VAL.lastIndex = 0;
      const md = T.match(RX_DATA);
      if (md) {
        let d, m, a;
        if (md[2]) { d = +md[2]; m = +md[3]; a = md[4] ? (md[4].length === 2 ? 2000 + +md[4] : +md[4]) : null; }
        else { d = +md[6]; m = MESES[md[7].slice(0, 3).toUpperCase()]; a = md[8] ? +md[8] : null; }
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          if (!a) { if (mesAnt && m < mesAnt && mesAnt - m > 6) ano++; a = ano; if (new Date(a, m - 1, d) - Date.now() > 31 * 864e5) a -= 1; } mesAnt = m;
          data = `${a}-${p2(m)}-${p2(d)}`; T = limpa(T.replace(md[0], ' '));
        }
      }
      if (!data || /saldo (anterior|do dia|final|em conta|dispon)|^saldo\b|total (de|do|da)|subtotal|limite/i.test(T)) {
        const sv = [...T.matchAll(RX_VAL)]; if (/saldo/i.test(T) && sv.length) saldoAnt = valorNum(sv[sv.length - 1][2] + (sv[sv.length - 1][3] || ''));
        continue;
      }
      const vals = [...T.matchAll(RX_VAL)]; if (!vals.length) continue;
      const bruto = vals[0][2] + (vals[0][3] || ''); let v = valorNum(bruto); if (!isFinite(v) || !v) continue;
      let desc = limpa(T.slice(0, vals[0].index).replace(/R\$\s*$/, '')) || limpa(T.replace(vals[0][0], ' ').replace(RX_VAL, ' '));
      desc = desc.replace(/^\d{5,}\s+/, '').replace(/\s+\d{5,}$/, '');
      if (!desc || desc.length < 2) { const ant = k > 0 ? txt(linhas[k - 1]) : ''; if (ant && !RX_VAL.test(ant)) desc = ant; RX_VAL.lastIndex = 0; }
      let sinal = 0;
      if (/^-|-$|D$/i.test(bruto.replace(/\s/g, ''))) sinal = -1; else if (/C$/i.test(bruto.trim())) sinal = 1; else if (/^\+/.test(bruto.trim())) sinal = 1;
      if (!sinal && vals.length >= 2 && saldoAnt != null) { const sd = valorNum(vals[vals.length - 1][2] + (vals[vals.length - 1][3] || '')); const dif = Math.round((sd - saldoAnt) * 100) / 100; if (Math.abs(Math.abs(dif) - Math.abs(v)) < 0.02) sinal = dif > 0 ? 1 : -1; }
      if (!sinal && xCred != null) { const it = l.itens.find((i) => i.t.includes(vals[0][2].trim().replace(/^[-+]\s?/, ''))); if (it) sinal = Math.abs(it.x - xCred) < Math.abs(it.x - xDeb) ? 1 : -1; }
      if (!sinal && sinalSecao) sinal = sinalSecao;
      if (!sinal) sinal = fatura ? (/pagamento|estorno|cr[ée]dito/i.test(desc) ? 1 : -1) : POS.test(desc) ? 1 : NEG.test(desc) ? -1 : -1;
      if (vals.length >= 2) saldoAnt = valorNum(vals[vals.length - 1][2] + (vals[vals.length - 1][3] || ''));
      out.push({ data, valor: sinal * Math.abs(v), descricao: desc || 'Lançamento' });
    }
    return out;
  }
  function pdf(linhas) {
    const tudo = linhas.map((l) => l.itens.map((i) => i.t).join(' ')).join('\n');
    const BANCOS = [['Nubank', /nubank|nu pagamentos/i], ['Bradesco', /bradesco/i], ['Itaú', /ita[úu] unibanco|banco ita[úu]/i], ['Banco do Brasil', /banco do brasil/i],
      ['Caixa', /caixa econ[ôo]mica/i], ['Santander', /santander/i], ['Inter', /banco inter\b|inter&co/i], ['C6 Bank', /\bc6 ?bank\b/i], ['Sicoob', /sicoob/i], ['Sicredi', /sicredi/i],
      ['Mercado Pago', /mercado ?pago/i], ['PicPay', /picpay/i], ['PagBank', /pagbank|pagseguro/i], ['Neon', /\bneon\b/i], ['BTG', /\bbtg\b/i], ['XP', /\bxp investimentos\b/i], ['Cora', /\bcora\b/i], ['Banrisul', /banrisul/i]];
    const banco = (BANCOS.find(([, rx]) => rx.test(tudo)) || [null])[0];
    let itens = [];
    if (banco === 'Nubank' && /Total de (entradas|sa[ií]das)/i.test(tudo)) itens = pdfNubank(linhas);
    else if (banco === 'Bradesco') itens = pdfBradesco(linhas);
    if (!itens.length) itens = pdfGenerico(linhas);
    return { banco, itens };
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

  const api = { ofx, csv, pdf, pdfBradesco, pdfNubank, pdfGenerico, comRef, valorNum, dataIso };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.OIKOS_EXTRATO_LER = api;
})(typeof window !== 'undefined' ? window : globalThis);
