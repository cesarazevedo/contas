/* ═══════════════════════════════════════════════════════════════════
   Contas Pessoais — app.js
   Fonte de dados: Google Sheets publicado como CSV
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

// ─── Chart.js defaults ───────────────────────────────────────────────
Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.font.size   = 12;
Chart.defaults.color       = '#6b7280';
Chart.defaults.plugins.legend.labels.boxWidth = 12;
Chart.defaults.plugins.legend.labels.padding  = 16;
Chart.register(ChartDataLabels);

// ─── Paleta de cores ─────────────────────────────────────────────────
const PALETTE = [
  '#4f8ef7','#10b981','#f59e0b','#ef4444','#8b5cf6',
  '#06b6d4','#f97316','#84cc16','#ec4899','#14b8a6',
  '#a78bfa','#fb923c','#34d399','#60a5fa','#fbbf24'
];

const CAT_COLORS = {};
function catColor(name, i) {
  if (!CAT_COLORS[name]) CAT_COLORS[name] = PALETTE[Object.keys(CAT_COLORS).length % PALETTE.length];
  return CAT_COLORS[name];
}

// ─── Estado global ────────────────────────────────────────────────────
let ALL_DATA    = [];   // todos os lançamentos
let ALL_METAS   = [];   // todas as metas
let filtered    = [];   // lançamentos filtrados
let currentPage = 1;
const PER_PAGE  = 25;

let currentYear  = new Date().getFullYear();
let currentMonth = new Date().getMonth(); // 0-based

let sortCol = 'data';
let sortDir = -1;

// Charts refs
let chartFluxo, chartCategorias, chartPatrimonio, chartTopCat;
let chartRelMensal, chartRelAcumulado, chartRelCatPie, chartRelCatBar, chartAnualHeat;

// ─── Utilitários ──────────────────────────────────────────────────────
const fmt = (v) => new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' }).format(v || 0);
const fmtPct = (v) => (v || 0).toFixed(1) + '%';
const parseVal = (s) => {
  if (typeof s === 'number') return s;
  let v = String(s).trim().replace(/[R$\s]/g,'');
  // Formato brasileiro: 1.234,56 → 1234.56
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(v)) v = v.replace(/\./g,'').replace(',','.');
  // Vírgula como decimal: 1234,56 → 1234.56
  else if (/^\d+(,\d+)$/.test(v)) v = v.replace(',','.');
  return parseFloat(v.replace(/[^\d.-]/g,'')) || 0;
};
const parseDate = (s) => {
  if (!s) return null;
  // Formatos: DD/MM/YYYY, YYYY-MM-DD, MM/DD/YYYY
  const parts = String(s).trim().split(/[\/\-]/);
  if (parts.length !== 3) return null;
  if (parts[2].length === 4) { // DD/MM/YYYY
    return new Date(+parts[2], +parts[1]-1, +parts[0]);
  }
  if (parts[0].length === 4) { // YYYY-MM-DD
    return new Date(+parts[0], +parts[1]-1, +parts[2]);
  }
  return new Date(s);
};
const monthKey = (d) => d ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}` : '';
const monthLabel = (y, m) => {
  const d = new Date(y, m, 1);
  return d.toLocaleDateString('pt-BR', { month:'short', year:'2-digit' }).replace(' de ', '/');
};
const MONTH_NAMES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho',
                     'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

// ─── Persistência ─────────────────────────────────────────────────────
const LS = {
  get: (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } },
  set: (k, v)   => localStorage.setItem(k, JSON.stringify(v)),
};

// ─── DEMO DATA ─────────────────────────────────────────────────────────
const DEMO_CSV = `Data,Descrição,Categoria,Tipo,Valor,Conta,Tags,Observação
02/01/2025,Salário Janeiro,Salário,Receita,6500.00,Nubank,fixo,Salário mensal
05/01/2025,Supermercado Extra,Alimentação,Despesa,480.50,Nubank,fixo,Compras da semana
08/01/2025,Conta de luz,Moradia,Despesa,185.00,Itaú,fixo,
10/01/2025,Netflix,Lazer,Despesa,55.90,Nubank,assinatura,
12/01/2025,Farmácia,Saúde,Despesa,89.00,Nubank,,Remédios
15/01/2025,Combustível,Transporte,Despesa,220.00,Itaú,carro,
20/01/2025,Academia,Saúde,Despesa,99.90,Nubank,fixo,Mensalidade
25/01/2025,Internet,Moradia,Despesa,99.90,Itaú,fixo,
28/01/2025,Aluguel,Moradia,Despesa,1400.00,Itaú,fixo,
30/01/2025,Restaurante,Alimentação,Despesa,135.00,Nubank,,Almoço com colegas
02/02/2025,Salário Fevereiro,Salário,Receita,6500.00,Nubank,fixo,
05/02/2025,Supermercado,Alimentação,Despesa,510.00,Nubank,fixo,
08/02/2025,Conta de luz,Moradia,Despesa,178.00,Itaú,fixo,
10/02/2025,Spotify,Lazer,Despesa,21.90,Nubank,assinatura,
12/02/2025,Plano de saúde,Saúde,Despesa,320.00,Itaú,fixo,
14/02/2025,Jantar Dia dos Namorados,Lazer,Despesa,280.00,Nubank,,Restaurante fino
15/02/2025,Combustível,Transporte,Despesa,210.00,Itaú,carro,
20/02/2025,Academia,Saúde,Despesa,99.90,Nubank,fixo,
25/02/2025,Internet,Moradia,Despesa,99.90,Itaú,fixo,
28/02/2025,Aluguel,Moradia,Despesa,1400.00,Itaú,fixo,
02/03/2025,Salário Março,Salário,Receita,6500.00,Nubank,fixo,
03/03/2025,Freelance Design,Renda Extra,Receita,1200.00,Nubank,,Projeto pontual
05/03/2025,Supermercado,Alimentação,Despesa,495.00,Nubank,fixo,
08/03/2025,Conta de luz,Moradia,Despesa,165.00,Itaú,fixo,
12/03/2025,Cinema,Lazer,Despesa,68.00,Nubank,,
15/03/2025,Combustível,Transporte,Despesa,195.00,Itaú,carro,
20/03/2025,Academia,Saúde,Despesa,99.90,Nubank,fixo,
22/03/2025,Manutenção carro,Transporte,Despesa,450.00,Itaú,,Revisão semestral
25/03/2025,Internet,Moradia,Despesa,99.90,Itaú,fixo,
28/03/2025,Aluguel,Moradia,Despesa,1400.00,Itaú,fixo,
02/04/2025,Salário Abril,Salário,Receita,6500.00,Nubank,fixo,
05/04/2025,Supermercado,Alimentação,Despesa,520.00,Nubank,fixo,
08/04/2025,Conta de luz,Moradia,Despesa,202.00,Itaú,fixo,
12/04/2025,Assinatura YouTube,Lazer,Despesa,27.90,Nubank,assinatura,
15/04/2025,Combustível,Transporte,Despesa,230.00,Itaú,carro,
18/04/2025,Consulta médica,Saúde,Despesa,250.00,Nubank,,Clínico geral
20/04/2025,Academia,Saúde,Despesa,99.90,Nubank,fixo,
25/04/2025,Internet,Moradia,Despesa,99.90,Itaú,fixo,
28/04/2025,Aluguel,Moradia,Despesa,1400.00,Itaú,fixo,
30/04/2025,Livros,Educação,Despesa,120.00,Nubank,,Cursos online
02/05/2025,Salário Maio,Salário,Receita,6800.00,Nubank,fixo,Reajuste salarial
05/05/2025,Supermercado,Alimentação,Despesa,488.00,Nubank,fixo,
08/05/2025,Conta de luz,Moradia,Despesa,190.00,Itaú,fixo,
10/05/2025,Netflix,Lazer,Despesa,55.90,Nubank,assinatura,
15/05/2025,Combustível,Transporte,Despesa,215.00,Itaú,carro,
20/05/2025,Academia,Saúde,Despesa,99.90,Nubank,fixo,
22/05/2025,Curso Online,Educação,Despesa,197.00,Nubank,,Udemy
25/05/2025,Internet,Moradia,Despesa,99.90,Itaú,fixo,
28/05/2025,Aluguel,Moradia,Despesa,1400.00,Itaú,fixo,
30/05/2025,Viagem Fim de Semana,Lazer,Despesa,850.00,Nubank,,Hotel e passeios
02/06/2025,Salário Junho,Salário,Receita,6800.00,Nubank,fixo,
05/06/2025,Supermercado,Alimentação,Despesa,502.00,Nubank,fixo,
08/06/2025,Conta de luz,Moradia,Despesa,195.00,Itaú,fixo,
12/06/2025,Combustível,Transporte,Despesa,218.00,Itaú,carro,
20/06/2025,Academia,Saúde,Despesa,99.90,Nubank,fixo,
25/06/2025,Internet,Moradia,Despesa,99.90,Itaú,fixo,
28/06/2025,Aluguel,Moradia,Despesa,1400.00,Itaú,fixo,`;

const DEMO_METAS_CSV = `Nome,Objetivo,Guardado,Prazo,Categoria,Ícone,Cor
Reserva de Emergência,20000,8500,31/12/2025,Poupança,🛡️,#10b981
Viagem para Europa,15000,3200,30/06/2026,Lazer,✈️,#4f8ef7
Troca do Carro,35000,5000,31/12/2026,Transporte,🚗,#f59e0b
Curso de Pós-graduação,8000,1500,31/03/2026,Educação,🎓,#8b5cf6
Reforma do Apartamento,12000,0,31/12/2027,Moradia,🏠,#ef4444`;

// ─── CSV Parser ────────────────────────────────────────────────────────
function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/\s+/g,'_'));
  return lines.slice(1).map(line => {
    // Handle quoted fields
    const cols = [];
    let cur = '', inQ = false;
    for (const ch of line + ',') {
      if (ch === '"') { inQ = !inQ; continue; }
      if (ch === ',' && !inQ) { cols.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    const obj = {};
    headers.forEach((h, i) => { obj[h] = cols[i] ?? ''; });
    return obj;
  }).filter(r => r[headers[0]]);
}

function normalizeLancamentos(rows) {
  if (!rows.length) return [];
  // Log available keys for debugging
  console.log('[Contas] Colunas detectadas:', Object.keys(rows[0]));
  return rows.map(r => {
    // Aceita variações de ortografia/idioma nas colunas
    const data      = r.data || r.date || r.dt || r.lancamento || r.data_lancamento || '';
    const descricao = r.descricao || r.descrição || r.descricção || r.description ||
                      r.historico || r.histórico || r.memo || r.lancamento || r.nome || '';
    const categoria = r.categoria || r.category || r.cat || r.grupo || r.subcategoria || '';
    const tipo      = capitalizeFirst(r.tipo || r.type || r.natureza || 'Despesa');
    const valor     = parseVal(r.valor || r.value || r.amount || r.quantia || r.total || 0);
    const conta     = r.conta || r.account || r.banco || r.cartao || r.cartão || r.origem || '';
    const tags      = r.tags || r.tag || r.etiqueta || r.marcador || '';
    const obs       = r.observacao || r.observação || r.obs || r.notes || r.nota || r.detalhes || '';
    const d         = parseDate(data);
    return { data, descricao, categoria, tipo, valor, conta, tags, obs, _date: d };
  }).filter(r => r._date && r.valor >= 0);
}

function capitalizeFirst(s) {
  if (!s) return 'Despesa';
  const low = s.toLowerCase().trim();
  // Normalize common variants
  if (['receita','entrada','credito','crédito','income','credit'].includes(low)) return 'Receita';
  if (['despesa','saida','saída','debito','débito','expense','debit'].includes(low)) return 'Despesa';
  if (['transferencia','transferência','transfer'].includes(low)) return 'Transferência';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function normalizeMetas(rows) {
  return rows.map(r => ({
    nome:      r.nome || r.name || '',
    objetivo:  parseVal(r.objetivo || r.goal || 0),
    guardado:  parseVal(r.guardado || r.saved || 0),
    prazo:     r.prazo || r.deadline || '',
    categoria: r.categoria || r.category || '',
    icone:     r.icone || r.ícone || r.icon || '🎯',
    cor:       r.cor || r.color || PALETTE[0],
  })).filter(r => r.nome);
}

// ─── Fetch data ────────────────────────────────────────────────────────
const PROXIES = [
  (url) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
  (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
];

async function fetchCSV(url) {
  // Try direct first
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (r.ok) { const t = await r.text(); if (t.trim()) return t; }
  } catch {}
  // Try each proxy
  for (const proxy of PROXIES) {
    try {
      const r = await fetch(proxy(url), { cache: 'no-cache' });
      if (r.ok) { const t = await r.text(); if (t.trim()) return t; }
    } catch {}
  }
  throw new Error('Não foi possível carregar a planilha. Verifique se ela está publicada como CSV.');
}

async function loadData(showLoading = true) {
  const sheetUrl = LS.get('sheetUrl', DEFAULT_SHEET_URL);
  const metasUrl = LS.get('metasUrl', '');

  if (!sheetUrl) {
    ALL_DATA  = normalizeLancamentos(parseCSV(DEMO_CSV));
    ALL_METAS = normalizeMetas(parseCSV(DEMO_METAS_CSV));
    setStatus('demo', 'Dados de demonstração');
    render();
    return;
  }

  if (showLoading) showLoader('Carregando dados...');
  setStatus('loading', 'Carregando...');

  try {
    const csv = await fetchCSV(sheetUrl);
    const rawRows = parseCSV(csv);
    ALL_DATA = normalizeLancamentos(rawRows);
    console.log(`[Contas] ${rawRows.length} linhas brutas → ${ALL_DATA.length} lançamentos válidos`);

    if (metasUrl) {
      try {
        const mCsv = await fetchCSV(metasUrl);
        ALL_METAS = normalizeMetas(parseCSV(mCsv));
      } catch {
        ALL_METAS = normalizeMetas(parseCSV(DEMO_METAS_CSV));
      }
    } else {
      ALL_METAS = LS.get('localMetas', normalizeMetas(parseCSV(DEMO_METAS_CSV)));
    }

    setStatus('connected', `${ALL_DATA.length} lançamentos`);
  } catch (e) {
    console.error('[Contas] Erro ao carregar planilha:', e);
    setStatus('error', 'Erro na conexão');
    // Fallback para demo e aviso visível
    ALL_DATA  = normalizeLancamentos(parseCSV(DEMO_CSV));
    ALL_METAS = normalizeMetas(parseCSV(DEMO_METAS_CSV));
    showBanner(`⚠️ Não foi possível carregar a planilha. Exibindo dados de demonstração.<br>
      <small>Vá em <strong>Configurações</strong> e clique em <strong>Testar Conexão</strong> para diagnosticar. Erro: ${e.message}</small>`, 'warning');
  } finally {
    hideLoader();
    render();
  }
}

// ─── Loader ────────────────────────────────────────────────────────────
function showLoader(msg = 'Carregando...') {
  let el = document.getElementById('loader');
  if (!el) {
    el = document.createElement('div');
    el.id = 'loader';
    el.className = 'loading-overlay';
    el.innerHTML = `<div class="spinner"></div><span>${msg}</span>`;
    document.body.appendChild(el);
  }
}
function hideLoader() {
  document.getElementById('loader')?.remove();
}

function showBanner(html, type = 'warning') {
  document.getElementById('siteBanner')?.remove();
  const colors = { warning: '#fef3c7:#92400e:#fde68a', error: '#fee2e2:#991b1b:#fca5a5', info: '#eff6ff:#1e40af:#bfdbfe' };
  const [bg, fg, border] = (colors[type] || colors.warning).split(':');
  const el = document.createElement('div');
  el.id = 'siteBanner';
  el.style.cssText = `background:${bg};color:${fg};border-bottom:1px solid ${border};padding:10px 24px;font-size:.82rem;line-height:1.5;display:flex;justify-content:space-between;align-items:center;gap:12px`;
  el.innerHTML = `<span>${html}</span><button onclick="this.parentElement.remove()" style="background:none;border:none;cursor:pointer;font-size:1rem;color:${fg};padding:0 4px">✕</button>`;
  document.querySelector('.main-wrapper')?.prepend(el);
}

// ─── Status ────────────────────────────────────────────────────────────
function setStatus(state, text) {
  const dot  = document.getElementById('statusDot');
  const span = document.getElementById('statusText');
  dot.className  = 'status-dot ' + (state === 'connected' ? 'connected' : state === 'error' ? 'error' : state === 'loading' ? 'loading' : '');
  span.textContent = text;
}

// ─── Period helpers ────────────────────────────────────────────────────
function updatePeriodLabel() {
  document.getElementById('periodLabel').textContent = `${MONTH_NAMES[currentMonth].slice(0,3)} ${currentYear}`;
}

function monthData(y = currentYear, m = currentMonth) {
  return ALL_DATA.filter(r => r._date && r._date.getFullYear() === y && r._date.getMonth() === m);
}

function last12Months() {
  const months = [];
  let y = currentYear, mo = currentMonth;
  for (let i = 0; i < 12; i++) {
    months.unshift({ y, mo, label: monthLabel(y, mo) });
    mo--; if (mo < 0) { mo = 11; y--; }
  }
  return months;
}

// ─── RENDER ────────────────────────────────────────────────────────────
function render() {
  updatePeriodLabel();
  renderDashboard();
  renderLancamentos();
  renderRelatorios();
  renderMetas();
}

// ─── DASHBOARD ─────────────────────────────────────────────────────────
function renderDashboard() {
  const d = monthData();
  const rec  = d.filter(r => r.tipo === 'Receita').reduce((s,r) => s + r.valor, 0);
  const desp = d.filter(r => r.tipo === 'Despesa').reduce((s,r) => s + r.valor, 0);
  const saldo = rec - desp;
  const poupPct = rec > 0 ? (saldo / rec * 100) : 0;

  // Previous month comparison
  let pm = currentMonth - 1, py = currentYear;
  if (pm < 0) { pm = 11; py--; }
  const dp = monthData(py, pm);
  const recP  = dp.filter(r => r.tipo === 'Receita').reduce((s,r) => s + r.valor, 0);
  const despP = dp.filter(r => r.tipo === 'Despesa').reduce((s,r) => s + r.valor, 0);

  const diffIcon = (cur, prev) => {
    if (!prev) return '—';
    const d = ((cur - prev) / prev * 100);
    return (d >= 0 ? '▲ ' : '▼ ') + Math.abs(d).toFixed(1) + '% vs mês anterior';
  };

  document.getElementById('kpiSaldo').textContent     = fmt(saldo);
  document.getElementById('kpiSaldo').className       = 'kpi-value ' + (saldo >= 0 ? 'positive' : 'negative');
  document.getElementById('kpiSaldoSub').textContent  = diffIcon(saldo, recP - despP);
  document.getElementById('kpiReceitas').textContent  = fmt(rec);
  document.getElementById('kpiReceitasSub').textContent  = diffIcon(rec, recP);
  document.getElementById('kpiDespesas').textContent  = fmt(desp);
  document.getElementById('kpiDespesasSub').textContent  = diffIcon(desp, despP);
  document.getElementById('kpiPoupanca').textContent  = fmtPct(poupPct);
  document.getElementById('kpiPoupancaSub').textContent  = `Guardados ${fmt(saldo)}`;

  renderChartFluxo();
  renderChartCategorias(d);
  renderChartPatrimonio();
  renderChartTopCat(d);
  renderRecentTransactions(d);
}

function renderRecentTransactions(d) {
  const rows = [...d].sort((a,b) => b._date - a._date).slice(0, 10);
  const tbody = document.getElementById('tbodyRecentes');
  if (!rows.length) { tbody.innerHTML = '<tr><td colspan="6" class="empty-row">Nenhum lançamento no período</td></tr>'; return; }
  tbody.innerHTML = rows.map(r => `
    <tr>
      <td>${r._date.toLocaleDateString('pt-BR')}</td>
      <td>${r.descricao}</td>
      <td><span class="tag">${r.categoria}</span></td>
      <td>${r.conta}</td>
      <td>${badgeTipo(r.tipo)}</td>
      <td class="text-right ${r.tipo==='Receita'?'positive':'negative'}">${fmt(r.valor)}</td>
    </tr>`).join('');
}

function badgeTipo(tipo) {
  const map = { Receita:'badge-income', Despesa:'badge-expense', 'Transferência':'badge-transfer' };
  return `<span class="badge ${map[tipo]||'badge-expense'}">${tipo}</span>`;
}

// ─── Chart: Fluxo de Caixa ────────────────────────────────────────────
function renderChartFluxo() {
  const months = last12Months();
  const rec  = months.map(({y,mo}) => monthData(y,mo).filter(r=>r.tipo==='Receita').reduce((s,r)=>s+r.valor,0));
  const desp = months.map(({y,mo}) => monthData(y,mo).filter(r=>r.tipo==='Despesa').reduce((s,r)=>s+r.valor,0));
  const labels = months.map(m => m.label);

  const ctx = document.getElementById('chartFluxo').getContext('2d');
  if (chartFluxo) chartFluxo.destroy();
  chartFluxo = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label:'Receitas', data: rec,  backgroundColor: '#10b98133', borderColor: '#10b981', borderWidth:2, borderRadius:4 },
        { label:'Despesas', data: desp, backgroundColor: '#ef444433', borderColor: '#ef4444', borderWidth:2, borderRadius:4 },
        { label:'Saldo',    data: rec.map((v,i)=>v-desp[i]), type:'line', borderColor:'#4f8ef7', borderWidth:2.5, pointRadius:4, fill:false, tension:.35, yAxisID:'y' }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: true,
      plugins: { legend: { position:'top' }, datalabels: { display: false } },
      scales: {
        y: { grid: { color:'#e2e8f011' }, ticks: { callback: v => 'R$' + (v/1000).toFixed(0) + 'k' } },
        x: { grid: { display: false } }
      }
    }
  });
}

// ─── Chart: Categorias ───────────────────────────────────────────────
function renderChartCategorias(d) {
  const despesas = d.filter(r => r.tipo === 'Despesa');
  const bycat = {};
  despesas.forEach(r => { bycat[r.categoria] = (bycat[r.categoria]||0) + r.valor; });
  const sorted = Object.entries(bycat).sort((a,b)=>b[1]-a[1]).slice(0,8);

  const ctx = document.getElementById('chartCategorias').getContext('2d');
  if (chartCategorias) chartCategorias.destroy();
  chartCategorias = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: sorted.map(e=>e[0]),
      datasets: [{ data: sorted.map(e=>e[1]), backgroundColor: sorted.map((_,i)=>PALETTE[i%PALETTE.length]), borderWidth: 2, borderColor: '#fff' }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: { position:'bottom', labels:{font:{size:11}} },
        datalabels: { display: false }
      }
    }
  });
}

// ─── Chart: Patrimônio ───────────────────────────────────────────────
function renderChartPatrimonio() {
  const months = last12Months();
  let acc = 0;
  const values = months.map(({y,mo}) => {
    const d = monthData(y,mo);
    const rec  = d.filter(r=>r.tipo==='Receita').reduce((s,r)=>s+r.valor,0);
    const desp = d.filter(r=>r.tipo==='Despesa').reduce((s,r)=>s+r.valor,0);
    acc += rec - desp;
    return acc;
  });

  const ctx = document.getElementById('chartPatrimonio').getContext('2d');
  if (chartPatrimonio) chartPatrimonio.destroy();
  chartPatrimonio = new Chart(ctx, {
    type: 'line',
    data: {
      labels: months.map(m=>m.label),
      datasets: [{
        label: 'Patrimônio acumulado',
        data: values,
        borderColor: '#4f8ef7', backgroundColor: '#4f8ef720',
        borderWidth: 2.5, fill: true, tension: .4, pointRadius: 3
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: true,
      plugins: { legend:{display:false}, datalabels:{display:false} },
      scales: {
        y: { grid:{color:'#e2e8f011'}, ticks:{callback:v=>'R$'+(v/1000).toFixed(0)+'k'} },
        x: { grid:{display:false} }
      }
    }
  });
}

// ─── Chart: Top Categorias ───────────────────────────────────────────
function renderChartTopCat(d) {
  const despesas = d.filter(r => r.tipo === 'Despesa');
  const bycat = {};
  despesas.forEach(r => { bycat[r.categoria] = (bycat[r.categoria]||0) + r.valor; });
  const sorted = Object.entries(bycat).sort((a,b)=>b[1]-a[1]).slice(0,7);

  const ctx = document.getElementById('chartTopCat').getContext('2d');
  if (chartTopCat) chartTopCat.destroy();
  chartTopCat = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: sorted.map(e=>e[0]),
      datasets: [{ data: sorted.map(e=>e[1]), backgroundColor: sorted.map((_,i)=>PALETTE[i%PALETTE.length]), borderRadius:4 }]
    },
    options: {
      indexAxis: 'y',
      responsive: true, maintainAspectRatio: true,
      plugins: {
        legend: { display:false },
        datalabels: {
          anchor:'end', align:'end', color:'#6b7280', font:{size:10},
          formatter: v => fmt(v).replace('R$ ','R$ ')
        }
      },
      scales: {
        x: { grid:{color:'#e2e8f011'}, ticks:{callback:v=>'R$'+(v/1000).toFixed(1)+'k'} },
        y: { grid:{display:false} }
      }
    }
  });
}

// ─── LANÇAMENTOS ─────────────────────────────────────────────────────
function renderLancamentos() {
  applyFilters();
}

function applyFilters() {
  const search = document.getElementById('searchLanc').value.toLowerCase();
  const tipo   = document.getElementById('filterTipo').value;
  const cat    = document.getElementById('filterCategoria').value;
  const conta  = document.getElementById('filterConta').value;

  // Populate filter options once
  populateFilterOptions();

  const period = monthData();
  filtered = period.filter(r => {
    if (tipo  && r.tipo !== tipo) return false;
    if (cat   && r.categoria !== cat) return false;
    if (conta && r.conta !== conta) return false;
    if (search && !(r.descricao.toLowerCase().includes(search) ||
                    r.categoria.toLowerCase().includes(search) ||
                    r.tags.toLowerCase().includes(search) ||
                    r.obs.toLowerCase().includes(search))) return false;
    return true;
  });

  // Sort
  filtered.sort((a,b) => {
    let va = a[sortCol], vb = b[sortCol];
    if (sortCol === 'data') { va = a._date; vb = b._date; }
    if (sortCol === 'valor') { va = a.valor; vb = b.valor; }
    if (va < vb) return sortDir;
    if (va > vb) return -sortDir;
    return 0;
  });

  currentPage = 1;
  renderTable();
  renderSummaryBar();
}

function populateFilterOptions() {
  const cats   = [...new Set(ALL_DATA.map(r=>r.categoria))].sort();
  const contas = [...new Set(ALL_DATA.map(r=>r.conta))].sort();
  const selCat = document.getElementById('filterCategoria');
  const selCon = document.getElementById('filterConta');
  const prev   = { cat: selCat.value, con: selCon.value };

  if (selCat.options.length - 1 !== cats.length) {
    selCat.innerHTML = '<option value="">Todas as categorias</option>' +
      cats.map(c=>`<option value="${c}">${c}</option>`).join('');
    selCat.value = prev.cat;
  }
  if (selCon.options.length - 1 !== contas.length) {
    selCon.innerHTML = '<option value="">Todas as contas</option>' +
      contas.map(c=>`<option value="${c}">${c}</option>`).join('');
    selCon.value = prev.con;
  }

  // datalist for modal
  document.getElementById('catList').innerHTML   = cats.map(c=>`<option value="${c}">`).join('');
  document.getElementById('contaList').innerHTML = contas.map(c=>`<option value="${c}">`).join('');
}

function renderTable() {
  const tbody = document.getElementById('tbodyLancamentos');
  const start = (currentPage - 1) * PER_PAGE;
  const page  = filtered.slice(start, start + PER_PAGE);

  document.getElementById('resultsCount').textContent = `${filtered.length} registro${filtered.length !== 1?'s':''}`;

  if (!page.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-row">Nenhum lançamento encontrado</td></tr>';
    document.getElementById('pagination').innerHTML = '';
    return;
  }

  tbody.innerHTML = page.map(r => {
    const tags = r.tags ? r.tags.split(',').map(t=>`<span class="tag">${t.trim()}</span>`).join(' ') : '';
    return `
    <tr>
      <td>${r._date.toLocaleDateString('pt-BR')}</td>
      <td>${r.descricao}</td>
      <td><span class="tag">${r.categoria}</span></td>
      <td>${r.conta}</td>
      <td>${badgeTipo(r.tipo)}</td>
      <td class="text-right ${r.tipo==='Receita'?'positive':'negative'}">${fmt(r.valor)}</td>
      <td>${tags}</td>
      <td title="${r.obs}" style="max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${r.obs}</td>
    </tr>`;
  }).join('');

  renderPagination();
}

function renderSummaryBar() {
  const rec  = filtered.filter(r=>r.tipo==='Receita').reduce((s,r)=>s+r.valor,0);
  const desp = filtered.filter(r=>r.tipo==='Despesa').reduce((s,r)=>s+r.valor,0);
  const sal  = rec - desp;
  document.getElementById('sumReceitas').textContent = fmt(rec);
  document.getElementById('sumDespesas').textContent = fmt(desp);
  const el = document.getElementById('sumSaldo');
  el.textContent = fmt(sal);
  el.className = 'summary-value ' + (sal >= 0 ? 'text-income' : 'text-expense');
}

function renderPagination() {
  const total = Math.ceil(filtered.length / PER_PAGE);
  const el = document.getElementById('pagination');
  if (total <= 1) { el.innerHTML = ''; return; }

  let html = `<button class="page-btn" onclick="goPage(${currentPage-1})" ${currentPage===1?'disabled':''}>‹</button>`;
  for (let i = 1; i <= total; i++) {
    if (total > 7 && Math.abs(i - currentPage) > 2 && i !== 1 && i !== total) {
      if (i === 2 || i === total - 1) html += '<span style="padding:0 4px;color:var(--text-light)">…</span>';
      continue;
    }
    html += `<button class="page-btn ${i===currentPage?'active':''}" onclick="goPage(${i})">${i}</button>`;
  }
  html += `<button class="page-btn" onclick="goPage(${currentPage+1})" ${currentPage===total?'disabled':''}>›</button>`;
  el.innerHTML = html;
}

window.goPage = (p) => {
  currentPage = p;
  renderTable();
  document.querySelector('.card')?.scrollIntoView({ behavior:'smooth', block:'start' });
};

// ─── RELATÓRIOS ────────────────────────────────────────────────────────
function renderRelatorios() {
  renderTabMensal();
  renderTabCategorias();
  renderTabContas();
  renderTabAnual();
}

function renderTabMensal() {
  const months = last12Months();
  const rows = months.map(({y, mo, label}) => {
    const d = monthData(y, mo);
    const rec  = d.filter(r=>r.tipo==='Receita').reduce((s,r)=>s+r.valor,0);
    const desp = d.filter(r=>r.tipo==='Despesa').reduce((s,r)=>s+r.valor,0);
    const saldo = rec - desp;
    const poup  = rec > 0 ? saldo/rec*100 : 0;
    return { label, rec, desp, saldo, poup };
  });

  // Chart
  const ctx1 = document.getElementById('chartRelMensal').getContext('2d');
  if (chartRelMensal) chartRelMensal.destroy();
  chartRelMensal = new Chart(ctx1, {
    type: 'bar',
    data: {
      labels: rows.map(r=>r.label),
      datasets: [
        { label:'Receitas', data:rows.map(r=>r.rec),  backgroundColor:'#10b98166', borderColor:'#10b981', borderWidth:2, borderRadius:4 },
        { label:'Despesas', data:rows.map(r=>r.desp), backgroundColor:'#ef444466', borderColor:'#ef4444', borderWidth:2, borderRadius:4 },
      ]
    },
    options: {
      responsive:true, maintainAspectRatio:true,
      plugins:{ legend:{position:'top'}, datalabels:{display:false} },
      scales:{ y:{ ticks:{callback:v=>'R$'+(v/1000).toFixed(0)+'k'} }, x:{grid:{display:false}} }
    }
  });

  // Acumulado
  let acc = 0;
  const ctx2 = document.getElementById('chartRelAcumulado').getContext('2d');
  if (chartRelAcumulado) chartRelAcumulado.destroy();
  chartRelAcumulado = new Chart(ctx2, {
    type: 'line',
    data: {
      labels: rows.map(r=>r.label),
      datasets: [{
        label:'Saldo Acumulado', data: rows.map(r=>{ acc+=r.saldo; return acc; }),
        borderColor:'#4f8ef7', backgroundColor:'#4f8ef720', fill:true, tension:.4, pointRadius:3
      }]
    },
    options: {
      responsive:true, maintainAspectRatio:true,
      plugins:{ legend:{display:false}, datalabels:{display:false} },
      scales:{ y:{ ticks:{callback:v=>'R$'+(v/1000).toFixed(0)+'k'} }, x:{grid:{display:false}} }
    }
  });

  // Table
  const tbody = document.getElementById('tbodyRelMensal');
  tbody.innerHTML = [...rows].reverse().map(r => `
    <tr>
      <td>${r.label}</td>
      <td class="text-right positive">${fmt(r.rec)}</td>
      <td class="text-right negative">${fmt(r.desp)}</td>
      <td class="text-right ${r.saldo>=0?'positive':'negative'}">${fmt(r.saldo)}</td>
      <td class="text-right">${fmtPct(r.poup)}</td>
      <td>${r.saldo>=0 ? '<span class="badge badge-income">Positivo</span>' : '<span class="badge badge-expense">Negativo</span>'}</td>
    </tr>`).join('');
}

function renderTabCategorias() {
  const d = ALL_DATA.filter(r => r.tipo === 'Despesa');
  const bycat = {};
  d.forEach(r => { bycat[r.categoria] = (bycat[r.categoria]||0) + r.valor; });
  const sorted = Object.entries(bycat).sort((a,b)=>b[1]-a[1]);
  const total  = sorted.reduce((s,e)=>s+e[1],0);
  const months = last12Months().length;

  // Pie
  const ctx3 = document.getElementById('chartRelCatPie').getContext('2d');
  if (chartRelCatPie) chartRelCatPie.destroy();
  chartRelCatPie = new Chart(ctx3, {
    type: 'doughnut',
    data: {
      labels: sorted.slice(0,8).map(e=>e[0]),
      datasets: [{ data:sorted.slice(0,8).map(e=>e[1]), backgroundColor:PALETTE.slice(0,8), borderWidth:2, borderColor:'#fff' }]
    },
    options: {
      responsive:true, maintainAspectRatio:false, cutout:'60%',
      plugins:{ legend:{position:'bottom',labels:{font:{size:11}}}, datalabels:{display:false} }
    }
  });

  // Bar by month (top 5 cats)
  const top5 = sorted.slice(0,5).map(e=>e[0]);
  const mths = last12Months();
  const ctx4 = document.getElementById('chartRelCatBar').getContext('2d');
  if (chartRelCatBar) chartRelCatBar.destroy();
  chartRelCatBar = new Chart(ctx4, {
    type: 'bar',
    data: {
      labels: mths.map(m=>m.label),
      datasets: top5.map((cat,i) => ({
        label: cat,
        data: mths.map(({y,mo}) => monthData(y,mo).filter(r=>r.tipo==='Despesa'&&r.categoria===cat).reduce((s,r)=>s+r.valor,0)),
        backgroundColor: PALETTE[i] + '99', borderColor: PALETTE[i], borderWidth:1.5, borderRadius:3
      }))
    },
    options: {
      responsive:true, maintainAspectRatio:true,
      plugins:{ legend:{position:'top'}, datalabels:{display:false} },
      scales:{ x:{stacked:true,grid:{display:false}}, y:{stacked:true,ticks:{callback:v=>'R$'+(v/1000).toFixed(0)+'k'}} }
    }
  });

  // Table
  const tbody = document.getElementById('tbodyRelCat');
  const allRec = ALL_DATA.filter(r=>r.tipo==='Receita');
  const bycatAll = {};
  allRec.forEach(r=>{ bycatAll[r.categoria]=(bycatAll[r.categoria]||0)+r.valor; });
  const allCats = { ...bycat };
  Object.entries(bycatAll).forEach(([k,v])=>{ allCats[k]=(allCats[k]||0); }); // only expenses in table

  tbody.innerHTML = sorted.map(([cat, tot]) => {
    const cnt = d.filter(r=>r.categoria===cat).length;
    return `<tr>
      <td><span class="tag" style="background:${catColor(cat)}22;color:${catColor(cat)}">${cat}</span></td>
      <td><span class="badge badge-expense">Despesa</span></td>
      <td class="text-right negative">${fmt(tot)}</td>
      <td class="text-right">${fmtPct(tot/total*100)}</td>
      <td class="text-right">${fmt(tot/months)}</td>
      <td class="text-right">${cnt}</td>
    </tr>`;
  }).join('');
}

function renderTabContas() {
  const contas = [...new Set(ALL_DATA.map(r=>r.conta))].sort();
  const el = document.getElementById('kpiContas');
  el.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px;margin-bottom:20px';

  el.innerHTML = contas.map((conta, i) => {
    const d    = ALL_DATA.filter(r=>r.conta===conta);
    const ent  = d.filter(r=>r.tipo==='Receita').reduce((s,r)=>s+r.valor,0);
    const sai  = d.filter(r=>r.tipo==='Despesa').reduce((s,r)=>s+r.valor,0);
    const sal  = ent - sai;
    const cor  = PALETTE[i % PALETTE.length];
    return `<div class="kpi-card">
      <div class="kpi-icon" style="background:${cor}22;color:${cor}">🏦</div>
      <div class="kpi-body">
        <span class="kpi-label">${conta}</span>
        <span class="kpi-value ${sal>=0?'positive':'negative'}">${fmt(sal)}</span>
        <span class="kpi-sub">${d.length} lançamentos</span>
      </div>
    </div>`;
  }).join('');

  const tbody = document.getElementById('tbodyRelContas');
  tbody.innerHTML = contas.map(conta => {
    const d   = ALL_DATA.filter(r=>r.conta===conta);
    const ent = d.filter(r=>r.tipo==='Receita').reduce((s,r)=>s+r.valor,0);
    const sai = d.filter(r=>r.tipo==='Despesa').reduce((s,r)=>s+r.valor,0);
    const sal = ent - sai;
    return `<tr>
      <td><strong>${conta}</strong></td>
      <td class="text-right positive">${fmt(ent)}</td>
      <td class="text-right negative">${fmt(sai)}</td>
      <td class="text-right ${sal>=0?'positive':'negative'}">${fmt(sal)}</td>
      <td class="text-right">${d.length}</td>
    </tr>`;
  }).join('');
}

function renderTabAnual() {
  const year = currentYear;
  const cats = [...new Set(ALL_DATA.filter(r=>r.tipo==='Despesa'&&r._date?.getFullYear()===year).map(r=>r.categoria))].sort();

  // Table header
  const thead = document.getElementById('theadAnual');
  thead.innerHTML = `<tr><th>Categoria</th>${MONTH_NAMES.map(m=>`<th class="text-right">${m.slice(0,3)}</th>`).join('')}<th class="text-right">Total</th></tr>`;

  const tbody = document.getElementById('tbodyAnual');
  tbody.innerHTML = cats.map(cat => {
    const vals = Array.from({length:12}, (_,m) =>
      ALL_DATA.filter(r=>r.tipo==='Despesa'&&r.categoria===cat&&r._date?.getFullYear()===year&&r._date?.getMonth()===m)
              .reduce((s,r)=>s+r.valor,0)
    );
    const tot = vals.reduce((s,v)=>s+v,0);
    const max = Math.max(...vals);
    return `<tr>
      <td><span class="tag">${cat}</span></td>
      ${vals.map(v=>`<td class="text-right" style="font-size:.78rem;${v===max&&v>0?'font-weight:700;color:var(--expense)':''}">${v>0?fmt(v):'-'}</td>`).join('')}
      <td class="text-right negative"><strong>${fmt(tot)}</strong></td>
    </tr>`;
  }).join('');

  // Heatmap (bar chart)
  const totPerMonth = Array.from({length:12}, (_,m) =>
    ALL_DATA.filter(r=>r.tipo==='Despesa'&&r._date?.getFullYear()===year&&r._date?.getMonth()===m)
            .reduce((s,r)=>s+r.valor,0)
  );
  const ctx = document.getElementById('chartAnualHeat').getContext('2d');
  if (chartAnualHeat) chartAnualHeat.destroy();
  const maxV = Math.max(...totPerMonth);
  chartAnualHeat = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: MONTH_NAMES.map(m=>m.slice(0,3)),
      datasets: [{
        label: 'Despesas',
        data: totPerMonth,
        backgroundColor: totPerMonth.map(v => {
          const intensity = v / maxV;
          return `rgba(239,68,68,${0.2 + intensity * 0.7})`;
        }),
        borderRadius: 6
      }]
    },
    options: {
      responsive:true, maintainAspectRatio:true,
      plugins:{ legend:{display:false}, datalabels:{display:false} },
      scales:{ y:{ticks:{callback:v=>'R$'+(v/1000).toFixed(0)+'k'}}, x:{grid:{display:false}} }
    }
  });
}

// ─── METAS ────────────────────────────────────────────────────────────
function renderMetas() {
  const metas = ALL_METAS.length ? ALL_METAS : LS.get('localMetas', normalizeMetas(parseCSV(DEMO_METAS_CSV)));

  const ativas    = metas.filter(m => (m.guardado / m.objetivo * 100) < 100).length;
  const concluidas= metas.filter(m => (m.guardado / m.objetivo * 100) >= 100).length;
  const totGuard  = metas.reduce((s,m)=>s+m.guardado,0);
  const totObj    = metas.reduce((s,m)=>s+m.objetivo,0);

  document.getElementById('metasAtivas').textContent     = ativas;
  document.getElementById('metasConcluidas').textContent = concluidas;
  document.getElementById('metasTotalGuardado').textContent = fmt(totGuard);
  document.getElementById('metasTotalObjetivo').textContent = fmt(totObj);

  const grid = document.getElementById('goalsGrid');
  if (!metas.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px;color:var(--text-light)">
      Nenhuma meta cadastrada. Clique em "+ Nova Meta" para começar!
    </div>`;
    return;
  }

  grid.innerHTML = metas.map((m, i) => {
    const pct    = Math.min((m.guardado / m.objetivo * 100), 100);
    const falta  = Math.max(m.objetivo - m.guardado, 0);
    const prazo  = m.prazo ? parseDate(m.prazo) : null;
    const diasR  = prazo ? Math.ceil((prazo - new Date()) / 86400000) : null;
    const cor    = m.cor || PALETTE[i % PALETTE.length];
    const concl  = pct >= 100;

    return `
    <div class="goal-card ${concl?'goal-completed':''}">
      <div class="goal-header">
        <div class="goal-icon" style="background:${cor}22;color:${cor}">${m.icone || '🎯'}</div>
        <div>
          <div class="goal-title">${m.nome}</div>
          <div class="goal-category">${m.categoria || ''}</div>
        </div>
        ${concl ? '<span class="badge badge-income" style="margin-left:auto">✓ Concluída</span>' : ''}
      </div>
      <div class="goal-body">
        <div class="goal-values">
          <span>${fmt(m.guardado)} guardados</span>
          <span style="font-weight:600">${pct.toFixed(0)}%</span>
          <span>Meta: ${fmt(m.objetivo)}</span>
        </div>
        <div class="goal-progress-bar">
          <div class="goal-progress-fill" style="width:${pct}%;background:${cor}"></div>
        </div>
        <div class="goal-stats">
          <span>${concl ? '🎉 Meta alcançada!' : `Faltam ${fmt(falta)}`}</span>
          <span>${diasR !== null ? (diasR > 0 ? `${diasR} dias restantes` : `Prazo: ${m.prazo}`) : ''}</span>
        </div>
      </div>
    </div>`;
  }).join('');
}

// ─── MODALS ────────────────────────────────────────────────────────────
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id){ document.getElementById(id).classList.remove('open'); }

document.getElementById('btnNovoLancamento').addEventListener('click', () => {
  document.getElementById('lancData').value = new Date().toISOString().split('T')[0];
  document.getElementById('csvOutputGroup').style.display = 'none';
  openModal('modalLancamento');
});
document.getElementById('closeLanc').addEventListener('click',   () => closeModal('modalLancamento'));
document.getElementById('cancelLanc').addEventListener('click',  () => closeModal('modalLancamento'));

document.getElementById('btnNovaMeta').addEventListener('click', () => openModal('modalMeta'));
document.getElementById('closeMeta').addEventListener('click',   () => closeModal('modalMeta'));
document.getElementById('cancelMeta').addEventListener('click',  () => closeModal('modalMeta'));

// Close on backdrop click
['modalLancamento','modalMeta'].forEach(id => {
  document.getElementById(id).addEventListener('click', e => {
    if (e.target.id === id) closeModal(id);
  });
});

document.getElementById('confirmLanc').addEventListener('click', () => {
  const data     = document.getElementById('lancData').value;
  const tipo     = document.getElementById('lancTipo').value;
  const descricao= document.getElementById('lancDescricao').value.trim();
  const categoria= document.getElementById('lancCategoria').value.trim();
  const conta    = document.getElementById('lancConta').value.trim();
  const valor    = document.getElementById('lancValor').value;
  const tags     = document.getElementById('lancTags').value.trim();
  const obs      = document.getElementById('lancObs').value.trim();

  if (!data || !descricao || !categoria || !conta || !valor) {
    alert('Preencha todos os campos obrigatórios (*)');
    return;
  }

  const [y,m,d] = data.split('-');
  const dataFmt = `${d}/${m}/${y}`;
  const csv = `${dataFmt},"${descricao}","${categoria}",${tipo},${parseFloat(valor).toFixed(2)},"${conta}","${tags}","${obs}"`;

  document.getElementById('csvOutput').value = csv;
  document.getElementById('csvOutputGroup').style.display = 'block';
});

document.getElementById('btnCopiarCSV').addEventListener('click', () => {
  const el = document.getElementById('csvOutput');
  el.select();
  document.execCommand('copy');
  document.getElementById('btnCopiarCSV').textContent = '✅ Copiado!';
  setTimeout(() => document.getElementById('btnCopiarCSV').textContent = '📋 Copiar', 2000);
});

document.getElementById('confirmMeta').addEventListener('click', () => {
  const nome     = document.getElementById('metaNome').value.trim();
  const objetivo = parseFloat(document.getElementById('metaObjetivo').value) || 0;
  const guardado = parseFloat(document.getElementById('metaGuardado').value) || 0;
  const prazo    = document.getElementById('metaPrazo').value;
  const icone    = document.getElementById('metaIcone').value.trim() || '🎯';
  const cor      = document.getElementById('metaCor').value;

  if (!nome || !objetivo) { alert('Preencha Nome e Objetivo'); return; }

  const metas = LS.get('localMetas', []);
  metas.push({ nome, objetivo, guardado, prazo, categoria:'', icone, cor });
  LS.set('localMetas', metas);
  ALL_METAS = metas;
  renderMetas();
  closeModal('modalMeta');

  // Reset
  ['metaNome','metaObjetivo','metaGuardado','metaPrazo'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('metaIcone').value = '';
  document.getElementById('metaCor').value = '#4f8ef7';
});

// ─── CONFIGURAÇÕES ─────────────────────────────────────────────────────
function showConfigMsg(msg, type) {
  const el = document.getElementById('configMsg');
  el.textContent = msg;
  el.className = 'config-msg ' + type;
  setTimeout(() => { el.className = 'config-msg'; }, 5000);
}

document.getElementById('btnSalvarConfig').addEventListener('click', async () => {
  const url  = document.getElementById('sheetUrl').value.trim();
  const mUrl = document.getElementById('metasUrl').value.trim();
  if (!url) { showConfigMsg('Insira a URL da planilha', 'error'); return; }
  LS.set('sheetUrl', url);
  LS.set('metasUrl', mUrl);
  showConfigMsg('Configurações salvas! Carregando dados...', 'info');
  await loadData();
  render();
});

document.getElementById('btnTestarConexao').addEventListener('click', async () => {
  const url = document.getElementById('sheetUrl').value.trim();
  if (!url) { showConfigMsg('Insira uma URL primeiro', 'error'); return; }
  showConfigMsg('Testando conexão...', 'info');
  try {
    const text = await fetchCSV(url);
    const rows = parseCSV(text);
    showConfigMsg(`✅ Conexão bem-sucedida! ${rows.length} linhas encontradas.`, 'success');
  } catch (e) {
    showConfigMsg('❌ Falha: ' + e.message, 'error');
  }
});

document.getElementById('btnSalvarPrefs').addEventListener('click', () => {
  LS.set('userName',   document.getElementById('userName').value);
  LS.set('currency',   document.getElementById('currency').value);
  LS.set('startMonth', document.getElementById('startMonth').value);
  showConfigMsg('✅ Preferências salvas!', 'success');
});

document.getElementById('btnDownloadModelo').addEventListener('click', () => {
  downloadCSV(DEMO_CSV, 'modelo-lancamentos.csv');
});

document.getElementById('btnDownloadMetas').addEventListener('click', () => {
  downloadCSV(DEMO_METAS_CSV, 'modelo-metas.csv');
});

document.getElementById('btnCarregarDemo').addEventListener('click', () => {
  ALL_DATA  = normalizeLancamentos(parseCSV(DEMO_CSV));
  ALL_METAS = normalizeMetas(parseCSV(DEMO_METAS_CSV));
  setStatus('demo', 'Dados de demonstração');
  render();
  showConfigMsg('✅ Dados de demonstração carregados!', 'success');
});

function downloadCSV(content, filename) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ─── EXPORT CSV ────────────────────────────────────────────────────────
document.getElementById('btnExportCSV').addEventListener('click', () => {
  const header = 'Data,Descrição,Categoria,Tipo,Valor,Conta,Tags,Observação\n';
  const rows = filtered.map(r =>
    `${r._date.toLocaleDateString('pt-BR')},"${r.descricao}","${r.categoria}",${r.tipo},${r.valor.toFixed(2)},"${r.conta}","${r.tags}","${r.obs}"`
  ).join('\n');
  downloadCSV(header + rows, `lancamentos-${currentYear}-${String(currentMonth+1).padStart(2,'0')}.csv`);
});

// ─── NAVIGATION ────────────────────────────────────────────────────────
const pages = { dashboard:'Dashboard', lancamentos:'Lançamentos', relatorios:'Relatórios', metas:'Metas', configuracoes:'Configurações' };

function navigate(page) {
  document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
  const el = document.getElementById('page-' + page);
  if (el) el.classList.add('active');
  document.querySelector(`.nav-item[data-page="${page}"]`)?.classList.add('active');
  document.getElementById('pageTitle').textContent = pages[page] || page;
  closeSidebar();
}

document.querySelectorAll('.nav-item, .link-ver-todos').forEach(el => {
  el.addEventListener('click', e => {
    const page = el.dataset.page;
    if (page) { e.preventDefault(); navigate(page); }
  });
});

// ─── PERIOD ────────────────────────────────────────────────────────────
document.getElementById('prevMonth').addEventListener('click', () => {
  currentMonth--;
  if (currentMonth < 0) { currentMonth = 11; currentYear--; }
  render();
});

document.getElementById('nextMonth').addEventListener('click', () => {
  const now = new Date();
  if (currentYear === now.getFullYear() && currentMonth === now.getMonth()) return;
  currentMonth++;
  if (currentMonth > 11) { currentMonth = 0; currentYear++; }
  render();
});

document.getElementById('btnRefresh').addEventListener('click', () => loadData());

// ─── FILTERS ───────────────────────────────────────────────────────────
['searchLanc','filterTipo','filterCategoria','filterConta'].forEach(id => {
  document.getElementById(id)?.addEventListener('input', applyFilters);
  document.getElementById(id)?.addEventListener('change', applyFilters);
});

document.getElementById('btnLimparFiltros').addEventListener('click', () => {
  document.getElementById('searchLanc').value = '';
  document.getElementById('filterTipo').value = '';
  document.getElementById('filterCategoria').value = '';
  document.getElementById('filterConta').value = '';
  applyFilters();
});

// ─── SORT ──────────────────────────────────────────────────────────────
document.querySelectorAll('.sortable').forEach(th => {
  th.addEventListener('click', () => {
    const col = th.dataset.sort;
    if (sortCol === col) { sortDir *= -1; }
    else { sortCol = col; sortDir = -1; }
    document.querySelectorAll('.sortable').forEach(t => t.classList.remove('sort-asc','sort-desc'));
    th.classList.add(sortDir === -1 ? 'sort-desc' : 'sort-asc');
    renderTable();
  });
});

// ─── REPORT TABS ───────────────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + tab)?.classList.add('active');
  });
});

// ─── SIDEBAR (mobile) ─────────────────────────────────────────────────
function openSidebar()  { document.getElementById('sidebar').classList.add('open'); document.getElementById('overlay').classList.add('open'); }
function closeSidebar() { document.getElementById('sidebar').classList.remove('open'); document.getElementById('overlay').classList.remove('open'); }

document.getElementById('menuBtn').addEventListener('click', openSidebar);
document.getElementById('sidebarToggle').addEventListener('click', closeSidebar);
document.getElementById('overlay').addEventListener('click', closeSidebar);

// ─── URL padrão da planilha ────────────────────────────────────────────
const DEFAULT_SHEET_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTtFvW4E8NxZi6bPUCp0gEM4RnPh9nOs19tLm5PWM1TGSoVAYbXNNyvcjjIHkPkmmA5L_lKMyglyUn2/pub?gid=0&single=true&output=csv';

// ─── LOAD SAVED PREFS ──────────────────────────────────────────────────
function loadPrefs() {
  // Usa a URL padrão se ainda não houver uma salva
  const url  = LS.get('sheetUrl', DEFAULT_SHEET_URL);
  const mUrl = LS.get('metasUrl', '');
  document.getElementById('sheetUrl').value = url;
  if (mUrl) document.getElementById('metasUrl').value = mUrl;
  const name = LS.get('userName', '');
  if (name) document.getElementById('userName').value = name;
}

// ─── INIT ─────────────────────────────────────────────────────────────
(async function init() {
  loadPrefs();
  updatePeriodLabel();
  await loadData(false);
  render();
  hideLoader();
})();
