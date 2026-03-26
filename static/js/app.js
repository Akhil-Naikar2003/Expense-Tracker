/* ══════════════════════════════════════════════════
   ExpenseIQ — app.js
   ══════════════════════════════════════════════════ */

// ── State ──────────────────────────────────────────
const state = {
  currentMonth: new Date().toISOString().slice(0, 7), // YYYY-MM
  calYear:  new Date().getFullYear(),
  calMonth: new Date().getMonth() + 1,
  txnOffset: 0,
  txnLimit:  20,
  txnTotal:  0,
  editId: null,
  selectedType: 'expense',
  selectedCategory: '',
  charts: {},
};

// ── Helpers ────────────────────────────────────────
const fmt = n => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = d => {
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
const catMeta = name => CATEGORIES.find(c => c.name === name) || { icon: '📦', color: '#BDC3C7', name };

async function api(url, opts = {}) {
  const r = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!r.ok) { const e = await r.json(); throw new Error(e.error || 'Request failed'); }
  return r.json();
}

function toast(msg, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast ${type}`;
  setTimeout(() => el.classList.add('hidden'), 3000);
}

// ── Month Navigation ───────────────────────────────
function updateMonthLabel() {
  const [y, m] = state.currentMonth.split('-');
  const label = new Date(+y, +m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  document.getElementById('currentMonthLabel').textContent = label;
}

document.getElementById('prevMonth').addEventListener('click', () => {
  const d = new Date(state.currentMonth + '-01');
  d.setMonth(d.getMonth() - 1);
  state.currentMonth = d.toISOString().slice(0, 7);
  updateMonthLabel();
  refreshCurrentView();
});
document.getElementById('nextMonth').addEventListener('click', () => {
  const d = new Date(state.currentMonth + '-01');
  d.setMonth(d.getMonth() + 1);
  state.currentMonth = d.toISOString().slice(0, 7);
  updateMonthLabel();
  refreshCurrentView();
});

// ── View Routing ───────────────────────────────────
const viewTitles = {
  dashboard: 'Dashboard',
  transactions: 'Transactions',
  calendar: 'Calendar',
  budgets: 'Budgets',
  analytics: 'Analytics',
};
let currentView = 'dashboard';

function showView(name) {
  currentView = name;
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(`view-${name}`).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(a => {
    a.classList.toggle('active', a.dataset.view === name);
  });
  document.getElementById('pageTitle').textContent = viewTitles[name] || name;
  // close sidebar on mobile
  document.getElementById('sidebar').classList.remove('open');
  refreshCurrentView();
}

function refreshCurrentView() {
  if (currentView === 'dashboard')    loadDashboard();
  if (currentView === 'transactions') loadTransactions();
  if (currentView === 'calendar')     loadCalendar();
  if (currentView === 'budgets')      loadBudgets();
  if (currentView === 'analytics')    loadAnalytics();
}

document.querySelectorAll('.nav-item').forEach(a => {
  a.addEventListener('click', e => { e.preventDefault(); showView(a.dataset.view); });
});
document.querySelectorAll('.view-all').forEach(a => {
  a.addEventListener('click', e => { e.preventDefault(); showView(a.dataset.view); });
});

// hamburger
document.getElementById('hamburger').addEventListener('click', () => {
  document.getElementById('sidebar').classList.toggle('open');
});

// ── Dashboard ──────────────────────────────────────
async function loadDashboard() {
  const data = await api(`/api/summary?month=${state.currentMonth}`);

  document.getElementById('dash-income').textContent  = fmt(data.total_income);
  document.getElementById('dash-expense').textContent = fmt(data.total_expense);
  document.getElementById('dash-balance').textContent = fmt(data.balance);
  document.getElementById('dash-count').textContent   = data.total_count;

  // income/expense counts (not returned directly – derive from transactions call)
  api(`/api/transactions?month=${state.currentMonth}&type=income&limit=1`)
    .then(d => { document.getElementById('dash-income-count').textContent = `${d.total} transactions`; });
  api(`/api/transactions?month=${state.currentMonth}&type=expense&limit=1`)
    .then(d => { document.getElementById('dash-expense-count').textContent = `${d.total} transactions`; });

  // Balance color
  const balEl = document.getElementById('dash-balance');
  balEl.style.color = data.balance >= 0 ? 'var(--income)' : 'var(--expense)';

  buildDailyChart(data.daily);
  buildCategoryChart(data.by_category);

  // Recent
  const recent = await api(`/api/transactions?month=${state.currentMonth}&limit=8`);
  renderTxnList(document.getElementById('recentList'), recent.transactions, false);
}

// ── Transactions ───────────────────────────────────
async function loadTransactions(reset = false) {
  if (reset) state.txnOffset = 0;

  const search = document.getElementById('searchInput').value;
  const cat    = document.getElementById('filterCategory').value;
  const type   = document.getElementById('filterType').value;

  const params = new URLSearchParams({
    month:  state.currentMonth,
    limit:  state.txnLimit,
    offset: state.txnOffset,
  });
  if (search) params.set('search', search);
  if (cat)    params.set('category', cat);
  if (type)   params.set('type', type);

  const data = await api(`/api/transactions?${params}`);
  state.txnTotal = data.total;

  document.getElementById('txn-total-label').textContent = `${data.total} transaction${data.total !== 1 ? 's' : ''}`;

  // sum of visible page
  const sum = data.transactions.reduce((acc, t) => {
    return t.type === 'income' ? acc + t.amount : acc - t.amount;
  }, 0);
  document.getElementById('txn-sum-label').textContent = `Net: ${fmt(sum)}`;

  renderTxnList(document.getElementById('txnList'), data.transactions, true);
  buildPagination();
}

function buildPagination() {
  const total = state.txnTotal;
  const pages = Math.ceil(total / state.txnLimit);
  const current = Math.floor(state.txnOffset / state.txnLimit);
  const el = document.getElementById('pagination');
  el.innerHTML = '';
  if (pages <= 1) return;
  for (let i = 0; i < pages; i++) {
    const btn = document.createElement('button');
    btn.className = `page-btn${i === current ? ' active' : ''}`;
    btn.textContent = i + 1;
    btn.addEventListener('click', () => {
      state.txnOffset = i * state.txnLimit;
      loadTransactions();
    });
    el.appendChild(btn);
  }
}

// filter events
let searchTimer;
document.getElementById('searchInput').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadTransactions(true), 350);
});
document.getElementById('filterCategory').addEventListener('change', () => loadTransactions(true));
document.getElementById('filterType').addEventListener('change', () => loadTransactions(true));
document.getElementById('clearFilters').addEventListener('click', () => {
  document.getElementById('searchInput').value = '';
  document.getElementById('filterCategory').value = '';
  document.getElementById('filterType').value = '';
  loadTransactions(true);
});

// ── Render Transaction List ────────────────────────
function renderTxnList(container, items, showActions) {
  container.innerHTML = '';
  if (!items.length) {
    container.innerHTML = `<div class="empty-state"><div class="empty-icon">📭</div>No transactions found</div>`;
    return;
  }
  items.forEach(t => {
    const meta = catMeta(t.category);
    const div = document.createElement('div');
    div.className = 'txn-item';
    div.innerHTML = `
      <div class="txn-icon">${meta.icon}</div>
      <div class="txn-info">
        <div class="txn-title">${escHtml(t.title)}</div>
        <div class="txn-meta">${fmtDate(t.date)} · ${escHtml(t.category)}${t.note ? ' · ' + escHtml(t.note) : ''}</div>
      </div>
      <div class="txn-amount ${t.type}">${t.type === 'income' ? '+' : '-'}${fmt(t.amount)}</div>
      ${showActions ? `
      <div class="txn-actions">
        <button class="btn-icon edit" data-id="${t.id}" title="Edit">✏️</button>
        <button class="btn-icon del"  data-id="${t.id}" title="Delete">🗑️</button>
      </div>` : ''}
    `;
    if (showActions) {
      div.querySelector('.edit').addEventListener('click', e => { e.stopPropagation(); openEditModal(t); });
      div.querySelector('.del').addEventListener('click',  e => { e.stopPropagation(); deleteTransaction(t.id); });
    }
    container.appendChild(div);
  });
}

function escHtml(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Calendar ───────────────────────────────────────
async function loadCalendar() {
  const { calYear: y, calMonth: m } = state;
  document.getElementById('calMonthLabel').textContent =
    new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  const data = await api(`/api/calendar/${y}/${m}`);
  const dayMap = {};
  data.forEach(d => { dayMap[d.date] = d; });

  const grid = document.getElementById('calGrid');
  grid.innerHTML = '';

  const firstDay = new Date(y, m - 1, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(y, m, 0).getDate();
  const today = new Date().toISOString().slice(0, 10);

  // empty cells
  for (let i = 0; i < firstDay; i++) {
    const el = document.createElement('div');
    el.className = 'cal-day empty';
    grid.appendChild(el);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const info = dayMap[ds];
    const el = document.createElement('div');
    el.className = `cal-day${info ? ' has-data' : ''}${ds === today ? ' today' : ''}`;
    el.innerHTML = `
      <div class="cal-day-num">${d}</div>
      ${info ? `
        ${info.income  > 0 ? `<div class="cal-income">+${fmt(info.income)}</div>` : ''}
        ${info.expense > 0 ? `<div class="cal-expense">-${fmt(info.expense)}</div>` : ''}
      ` : ''}
    `;
    el.addEventListener('click', () => showDayDetail(ds));
    grid.appendChild(el);
  }
}

async function showDayDetail(date) {
  document.getElementById('calDayTitle').textContent = fmtDate(date);
  const data = await api(`/api/transactions?month=${date.slice(0,7)}&limit=100`);
  const day = data.transactions.filter(t => t.date === date);
  renderTxnList(document.getElementById('calDayList'), day, true);
  document.getElementById('calDayDetail').classList.remove('hidden');
}

document.getElementById('calPrev').addEventListener('click', () => {
  state.calMonth--;
  if (state.calMonth < 1) { state.calMonth = 12; state.calYear--; }
  loadCalendar();
});
document.getElementById('calNext').addEventListener('click', () => {
  state.calMonth++;
  if (state.calMonth > 12) { state.calMonth = 1; state.calYear++; }
  loadCalendar();
});
document.getElementById('closeDayDetail').addEventListener('click', () => {
  document.getElementById('calDayDetail').classList.add('hidden');
});

// ── Budgets ────────────────────────────────────────
async function loadBudgets() {
  const data = await api(`/api/budgets?month=${state.currentMonth}`);
  const list = document.getElementById('budgetList');
  list.innerHTML = '';

  if (!data.length) {
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">🎯</div>No budgets set for this month. Set one above!</div>`;
    return;
  }
  data.forEach(b => {
    const meta = catMeta(b.category);
    const pctCapped = Math.min(b.pct, 100);
    const cls = b.pct >= 100 ? 'over' : b.pct >= 80 ? 'warn' : '';
    const div = document.createElement('div');
    div.className = 'budget-item';
    div.innerHTML = `
      <div class="budget-item-top">
        <div class="budget-item-name">${meta.icon} ${escHtml(b.category)}</div>
        <div class="budget-item-amounts">
          <span style="color:var(--expense)">${fmt(b.spent)} spent</span>
          <span style="color:var(--text2)">of ${fmt(b.monthly_limit)}</span>
          <span style="color:${b.remaining>=0?'var(--income)':'var(--expense)'}">${fmt(Math.abs(b.remaining))} ${b.remaining>=0?'left':'over'}</span>
        </div>
        <button class="btn-icon del" data-id="${b.id}" title="Delete">🗑️</button>
      </div>
      <div class="budget-bar-track">
        <div class="budget-bar-fill ${cls}" style="width:${pctCapped}%"></div>
      </div>
      <div class="budget-pct">${b.pct}%</div>
    `;
    div.querySelector('.del').addEventListener('click', () => deleteBudget(b.id));
    list.appendChild(div);
  });
}

document.getElementById('saveBudgetBtn').addEventListener('click', async () => {
  const cat = document.getElementById('budgetCategory').value;
  const lim = document.getElementById('budgetLimit').value;
  if (!cat || !lim) { toast('Fill category and limit', 'error'); return; }
  await api('/api/budgets', {
    method: 'POST',
    body: JSON.stringify({ category: cat, limit: parseFloat(lim), month: state.currentMonth }),
  });
  document.getElementById('budgetCategory').value = '';
  document.getElementById('budgetLimit').value = '';
  toast('Budget saved!');
  loadBudgets();
});

async function deleteBudget(id) {
  if (!confirm('Delete this budget?')) return;
  await api(`/api/budgets/${id}`, { method: 'DELETE' });
  toast('Budget removed');
  loadBudgets();
}

// ── Analytics ──────────────────────────────────────
async function loadAnalytics() {
  const data = await api(`/api/summary?month=${state.currentMonth}`);
  const at = data.alltime;

  const container = document.getElementById('alltimeStats');
  container.innerHTML = `
    <div class="stat-card income">
      <div class="stat-label">All-Time Income</div>
      <div class="stat-value">${fmt(at.income)}</div>
      <div class="stat-sub">Since ${at.first_date ? fmtDate(at.first_date) : '—'}</div>
    </div>
    <div class="stat-card expense">
      <div class="stat-label">All-Time Expense</div>
      <div class="stat-value">${fmt(at.expense)}</div>
      <div class="stat-sub">${at.count} transactions total</div>
    </div>
    <div class="stat-card balance">
      <div class="stat-label">Net Worth Change</div>
      <div class="stat-value">${fmt(at.income - at.expense)}</div>
      <div class="stat-sub">income − expense</div>
    </div>
    <div class="stat-card total">
      <div class="stat-label">Avg Monthly Expense</div>
      <div class="stat-value">${data.trend.length ? fmt(data.trend.reduce((a,t)=>a+t.expense,0)/data.trend.length) : '₹0'}</div>
      <div class="stat-sub">Last ${data.trend.length} months</div>
    </div>
  `;

  buildTrendChart(data.trend);
  buildIEChart(data);

  // all-category bar
  const catData = await api(`/api/summary?month=${state.currentMonth}`);
  buildAllCatChart(catData.by_category);
}

// ── Charts ─────────────────────────────────────────
const CHART_DEFAULTS = {
  color: '#F0F0F2',
  gridColor: 'rgba(255,255,255,0.06)',
};

function destroyChart(key) {
  if (state.charts[key]) { state.charts[key].destroy(); delete state.charts[key]; }
}

function buildDailyChart(daily) {
  destroyChart('daily');
  const ctx = document.getElementById('dailyChart').getContext('2d');
  const labels = daily.map(d => {
    const dt = new Date(d.date + 'T00:00:00');
    return dt.getDate();
  });
  state.charts.daily = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Income',  data: daily.map(d => d.income),  backgroundColor: 'rgba(34,197,94,.7)',  borderRadius: 4 },
        { label: 'Expense', data: daily.map(d => d.expense), backgroundColor: 'rgba(244,63,94,.7)', borderRadius: 4 },
      ],
    },
    options: { ...chartOpts(), plugins: { legend: { display: false } } },
  });
}

function buildCategoryChart(cats) {
  destroyChart('category');
  if (!cats.length) return;
  const ctx = document.getElementById('categoryChart').getContext('2d');
  state.charts.category = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: cats.map(c => c.category),
      datasets: [{ data: cats.map(c => c.total), backgroundColor: cats.map(c => c.color), borderWidth: 0 }],
    },
    options: {
      cutout: '65%',
      plugins: { legend: { position: 'bottom', labels: { color: CHART_DEFAULTS.color, font: { size: 11 }, boxWidth: 10 } } },
    },
  });
}

function buildTrendChart(trend) {
  destroyChart('trend');
  const ctx = document.getElementById('trendChart').getContext('2d');
  const labels = trend.map(t => {
    const [y, m] = t.m.split('-');
    return new Date(+y, +m-1, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
  });
  state.charts.trend = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Income',  data: trend.map(t => t.income),  borderColor: '#22C55E', backgroundColor: 'rgba(34,197,94,.1)', tension: .4, fill: true, pointRadius: 4 },
        { label: 'Expense', data: trend.map(t => t.expense), borderColor: '#F43F5E', backgroundColor: 'rgba(244,63,94,.1)', tension: .4, fill: true, pointRadius: 4 },
      ],
    },
    options: chartOpts(),
  });
}

function buildIEChart(data) {
  destroyChart('ie');
  const ctx = document.getElementById('ieChart').getContext('2d');
  state.charts.ie = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Income', 'Expense'],
      datasets: [{ data: [data.total_income, data.total_expense], backgroundColor: ['#22C55E','#F43F5E'], borderWidth: 0 }],
    },
    options: { cutout: '65%', plugins: { legend: { position: 'bottom', labels: { color: CHART_DEFAULTS.color, font: { size: 11 }, boxWidth: 10 } } } },
  });
}

function buildAllCatChart(cats) {
  destroyChart('allCat');
  if (!cats.length) return;
  const ctx = document.getElementById('allCatChart').getContext('2d');
  state.charts.allCat = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: cats.map(c => `${c.icon} ${c.category}`),
      datasets: [{ data: cats.map(c => c.total), backgroundColor: cats.map(c => c.color), borderRadius: 6 }],
    },
    options: { ...chartOpts(), indexAxis: 'y', plugins: { legend: { display: false } } },
  });
}

function chartOpts() {
  return {
    responsive: true,
    plugins: {
      legend: { labels: { color: CHART_DEFAULTS.color, font: { size: 11 }, boxWidth: 10 } },
    },
    scales: {
      x: { grid: { color: CHART_DEFAULTS.gridColor }, ticks: { color: CHART_DEFAULTS.color, font: { size: 10 } } },
      y: { grid: { color: CHART_DEFAULTS.gridColor }, ticks: { color: CHART_DEFAULTS.color, font: { size: 10 } } },
    },
  };
}

// ── Modal ──────────────────────────────────────────
function openAddModal(prefillDate) {
  state.editId = null;
  document.getElementById('modalTitle').textContent = 'Add Transaction';
  document.getElementById('formTitle').value  = '';
  document.getElementById('formAmount').value = '';
  document.getElementById('formDate').value   = prefillDate || new Date().toISOString().slice(0,10);
  document.getElementById('formNote').value   = '';
  document.getElementById('formError').classList.add('hidden');
  state.selectedCategory = '';
  setType('expense');
  refreshCatGrid();
  document.getElementById('modalOverlay').classList.remove('hidden');
  document.getElementById('formTitle').focus();
}

function openEditModal(t) {
  state.editId = t.id;
  document.getElementById('modalTitle').textContent = 'Edit Transaction';
  document.getElementById('formTitle').value  = t.title;
  document.getElementById('formAmount').value = t.amount;
  document.getElementById('formDate').value   = t.date;
  document.getElementById('formNote').value   = t.note || '';
  document.getElementById('formError').classList.add('hidden');
  state.selectedCategory = t.category;
  setType(t.type);
  refreshCatGrid();
  document.getElementById('modalOverlay').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modalOverlay').classList.add('hidden');
}

document.getElementById('openAddBtn').addEventListener('click', () => openAddModal());
document.getElementById('closeModal').addEventListener('click', closeModal);
document.getElementById('modalOverlay').addEventListener('click', e => {
  if (e.target === document.getElementById('modalOverlay')) closeModal();
});

// type toggle
document.querySelectorAll('.type-btn').forEach(btn => {
  btn.addEventListener('click', () => setType(btn.dataset.type));
});
function setType(type) {
  state.selectedType = type;
  document.querySelectorAll('.type-btn').forEach(b => b.classList.toggle('active', b.dataset.type === type));
}

// category grid
function refreshCatGrid() {
  const grid = document.getElementById('catGrid');
  grid.innerHTML = '';
  CATEGORIES.forEach(cat => {
    const btn = document.createElement('button');
    btn.className = `cat-btn${state.selectedCategory === cat.name ? ' active' : ''}`;
    btn.type = 'button';
    btn.innerHTML = `<span class="cat-icon">${cat.icon}</span><span class="cat-label">${cat.name}</span>`;
    btn.addEventListener('click', () => {
      state.selectedCategory = cat.name;
      refreshCatGrid();
    });
    grid.appendChild(btn);
  });
}

// submit
document.getElementById('submitBtn').addEventListener('click', async () => {
  const errEl = document.getElementById('formError');
  errEl.classList.add('hidden');

  const body = {
    title:    document.getElementById('formTitle').value.trim(),
    amount:   document.getElementById('formAmount').value,
    type:     state.selectedType,
    category: state.selectedCategory,
    date:     document.getElementById('formDate').value,
    note:     document.getElementById('formNote').value.trim(),
  };

  if (!body.title)    { showErr('Title is required'); return; }
  if (!body.amount)   { showErr('Amount is required'); return; }
  if (!body.category) { showErr('Please select a category'); return; }
  if (!body.date)     { showErr('Date is required'); return; }

  try {
    if (state.editId) {
      await api(`/api/transactions/${state.editId}`, { method: 'PUT', body: JSON.stringify(body) });
      toast('Transaction updated ✓');
    } else {
      await api('/api/transactions', { method: 'POST', body: JSON.stringify(body) });
      toast('Transaction added ✓');
    }
    closeModal();
    refreshCurrentView();
  } catch (e) { showErr(e.message); }

  function showErr(msg) {
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
  }
});

async function deleteTransaction(id) {
  if (!confirm('Delete this transaction?')) return;
  await api(`/api/transactions/${id}`, { method: 'DELETE' });
  toast('Deleted');
  refreshCurrentView();
}

// ── Populate Category Selects ──────────────────────
function populateCategorySelects() {
  const filterSel = document.getElementById('filterCategory');
  const budgetSel = document.getElementById('budgetCategory');
  CATEGORIES.forEach(cat => {
    filterSel.innerHTML += `<option value="${cat.name}">${cat.icon} ${cat.name}</option>`;
    budgetSel.innerHTML += `<option value="${cat.name}">${cat.icon} ${cat.name}</option>`;
  });
}

// ── Init ───────────────────────────────────────────
function init() {
  updateMonthLabel();
  populateCategorySelects();
  refreshCatGrid();
  loadDashboard();
}

init();