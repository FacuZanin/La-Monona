(() => {
  const $ = id => document.getElementById(id);
  const fmt = n => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(Number(n || 0));
  const money = n => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 }).format(Number(n || 0));
  const monthNow = new Date().toISOString().slice(0, 7);
  let supabase = null, session = null, productions = [], prices = [];

  function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2800) }
  function configured() { const c = window.TAMBO_CONFIG || {}; return c.SUPABASE_URL?.startsWith('https://') && c.SUPABASE_ANON_KEY && !c.SUPABASE_ANON_KEY.startsWith('PEGAR') }
  function firstDay(m) { return `${m}-01` }
  function prevMonth(m) { const d = new Date(`${m}-01T12:00:00`); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7) }
  function monthName(value) {
    if (!value) return '—';

    // Acepta tanto YYYY-MM como YYYY-MM-DD
    const key = String(value).slice(0, 7);

    if (!/^\d{4}-\d{2}$/.test(key)) {
      return '—';
    }

    const [year, month] = key.split('-').map(Number);

    if (month < 1 || month > 12) {
      return '—';
    }

    const date = new Date(year, month - 1, 1, 12);

    return new Intl.DateTimeFormat('es-AR', {
      month: 'long',
      year: 'numeric'
    }).format(date);
  }
  function selectedMonth() { return $('monthPicker').value || monthNow }
  function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) }

  async function init() {
    $('monthPicker').value = monthNow; $('productionDate').value = new Date().toISOString().slice(0, 10); $('priceMonth').value = monthNow;
    $('monthPicker').addEventListener('change', render);
    $('loginBtn').onclick = login; $('logoutBtn').onclick = logout;
    $('productionForm').onsubmit = saveProduction; $('priceForm').onsubmit = savePrice;
    $('cancelEdit').onclick = resetProductionForm; $('exportJson').onclick = exportJson; $('exportExcel').onclick = exportExcel; $('importJson').onchange = importJson;
    if (!configured()) { $('connection').textContent = 'Falta configurar Supabase'; $('connection').classList.add('warning'); render(); return; }
    supabase = window.supabase.createClient(window.TAMBO_CONFIG.SUPABASE_URL, window.TAMBO_CONFIG.SUPABASE_ANON_KEY);
    const { data: { session: s } } = await supabase.auth.getSession(); session = s;
    supabase.auth.onAuthStateChange((_event, s) => { session = s; updateAuth(); loadData() });
    updateAuth(); await loadData();
    if (window.TAMBO_CONFIG.SIGLEA_FEED_URL) await syncSigleaFeed();
  }
  async function login() {
    if (!supabase) return toast('Primero configurá Supabase.');
    const redirect = location.href.split('#')[0];
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirect, queryParams: { access_type: 'offline', prompt: 'select_account' } } });
    if (error) toast(error.message);
  }
  async function logout() { await supabase.auth.signOut(); session = null; updateAuth(); await loadData() }


  function updateAuth() {
    const authorizedEmails = [
      'oskrquiroga@gmail.com',
      'facundozanin@gmail.com'
    ];

    const email = session?.user?.email?.toLowerCase() || '';
    const authorized = authorizedEmails.includes(email);
    const loggedIn = !!session;

    $('loginBtn').classList.toggle('hidden', loggedIn);
    $('logoutBtn').classList.toggle('hidden', !loggedIn);

    // Calendario y gestión privada solamente para usuarios autorizados
    $('privatePanel').classList.toggle('hidden', !authorized);

    $('connection').textContent = supabase
      ? (authorized
        ? 'Conectado · ' + email
        : loggedIn
          ? 'Acceso de solo lectura · ' + email
          : 'Datos públicos · solo lectura')
      : 'Modo de configuración';
  }


  async function loadData() {
    if (!supabase) { render(); return }
    const [p, r] = await Promise.all([
      supabase.from('production').select('*').order('production_date', { ascending: false }),
      supabase.from('siglea_prices').select('*').order('month', { ascending: false })
    ]);
    if (p.error || r.error) { $('connection').textContent = 'Error de conexión'; toast((p.error || r.error).message); return }
    productions = p.data || []; prices = r.data || []; render();
  }
  function render() {
    const m = selectedMonth();

    const rows = productions
      .filter(x => x.production_date?.startsWith(m))
      .sort((a, b) => a.production_date.localeCompare(b.production_date));

    const total = rows.reduce(
      (s, x) => s + Number(x.liters), 0
    );

    const average = rows.length ? total / rows.length : 0;

    const year = Number(m.slice(0, 4));
    const month = Number(m.slice(5, 7));

    const daysInMonth = new Date(year, month, 0).getDate();

    const estimatedTotal = rows.length
      ? average * daysInMonth
      : 0;

    // Litros equivalentes al 0,5%
    const commissionLiters = estimatedTotal * 0.005;

    // Precio del mes seleccionado y del mes anterior
    const current = prices.find(
      x => String(x.month).slice(0, 7) === m
    );

    const previousMonthKey = prevMonth(m);

    const previous = prices.find(
      x => String(x.month).slice(0, 7) === previousMonthKey
    );

    $('periodLabel').textContent = monthName(m);

    // Indicadores de producción
    $('monthLiters').textContent = fmt(total) + ' L';

    $('daysCount').textContent =
      `Días cargados: ${rows.length}`;

    $('dailyAverage').textContent = fmt(average) + ' L';

    $('estimatedMonthLiters').textContent =
      rows.length ? fmt(estimatedTotal) + ' L' : '—';

    // Precios SIGLEA
    $('previousPrice').textContent =
      previous ? money(previous.price) : '—';

    $('previousPriceMonth').textContent =
      previous ? monthName(previous.month) : `Falta cargar ${monthName(previousMonthKey)}`;

    $('currentPrice').textContent =
      current ? money(current.price) : '—';

    $('currentPriceMonth').textContent =
      current ? monthName(current.month) : 'Sin dato cargado';

    // Comisión estimada
    $('commissionLiters').textContent =
      rows.length ? fmt(commissionLiters) + ' L' : '—';

    $('commission').textContent =
      previous && rows.length
        ? money(commissionLiters * Number(previous.price))
        : 'Sin precio';

    $('priceNote').textContent = previous
      ? `${fmt(estimatedTotal)} L estimados × 0,5% = ${fmt(commissionLiters)} L. Precio SIGLEA de ${monthName(previous.month)}: ${money(previous.price)} por litro.`
      : `Falta cargar el precio SIGLEA de ${monthName(previousMonthKey)} para calcular la ganancia.`;

    // Gráfico
    $('chartTotal').textContent = fmt(total) + ' litros';

    drawChart(rows, m, daysInMonth);

    // Almanaque
    $('recordsCount').textContent = `${rows.length} registros`;

    drawCalendar(rows, m, daysInMonth);

    // Comparación mensual e historial de ganancias
    renderMonthlyComparison();
    renderEarningsHistory();
  }
  function drawChart(rows, m, daysInMonth) {
    const chart = $('chart');
    const values = {};

    rows.forEach(x => {
      const day = Number(x.production_date.slice(-2));
      values[day] = Number(x.liters);
    });

    const max = Math.max(...Object.values(values), 1);

    const points = Object.entries(values)
      .map(([day, liters]) => ({ day: Number(day), liters }))
      .sort((a, b) => a.day - b.day);

    const maximum = points.length ? Math.max(...points.map(p => p.liters)) : 0;
    const minimum = points.length ? Math.min(...points.map(p => p.liters)) : 0;
    const maxPoint = points.find(p => p.liters === maximum);
    const minPoint = points.find(p => p.liters === minimum);

    // Desktop: conserva las barras y destaca los extremos.
    const desktopChart = Array.from({ length: daysInMonth }, (_, i) => {
      const day = i + 1;
      const liters = values[day] || 0;
      const isMaximum = !!maxPoint && day === maxPoint.day;
      const isMinimum = !!minPoint && day === minPoint.day;
      const barHeight = liters > 0 ? Math.max(3, liters / max * 130) : 2;
      const extremeLabel = isMaximum
        ? `<span class="bar-extreme-label">MÁX.</span>`
        : isMinimum
          ? `<span class="bar-extreme-label">MÍN.</span>`
          : '';
      return `
        <div class="bar-wrap ${isMaximum ? 'bar-maximum' : ''} ${isMinimum ? 'bar-minimum' : ''}"
             title="${day}: ${fmt(liters)} litros${isMaximum ? ' · máximo' : ''}${isMinimum ? ' · mínimo' : ''}">
          ${extremeLabel}
          <span class="bar-value">${liters > 0 ? fmt(liters) : ''}</span>
          <div class="bar ${liters === 0 ? 'bar-empty' : ''}" style="height:${barHeight}px"></div>
          <span class="bar-label">${day}</span>
        </div>`;
    }).join('');

    if (!points.length) {
      chart.innerHTML = `
        <div class="chart-empty">No hay producción cargada para este mes.</div>
        <div class="chart-desktop">${desktopChart}</div>`;
      return;
    }

    const width = 1000;
    const height = 220;
    const left = 45;
    const right = 100;
    const top = 20;
    const bottom = 35;
    const usableWidth = width - left - right;
    const usableHeight = height - top - bottom;

    // Escala vertical dinámica: se acerca a los valores reales en vez de empezar en cero.
    const minValue = Math.min(...points.map(p => p.liters));
    const maxValue = Math.max(...points.map(p => p.liters));
    const spread = maxValue - minValue;
    const padding = Math.max(spread * 0.22, maxValue * 0.04, 10);
    const scaleMin = Math.max(0, minValue - padding);
    const scaleMax = maxValue + padding;
    const scaleRange = Math.max(scaleMax - scaleMin, 1);

    const x = day => left + ((day - 1) / Math.max(daysInMonth - 1, 1)) * usableWidth;
    const y = liters => top + usableHeight - ((liters - scaleMin) / scaleRange) * usableHeight;

    const linePoints = points.map(p => `${x(p.day)},${y(p.liters)}`).join(' ');

    // Cuadrícula y escala de litros a la derecha.
    const grid = [0, 1, 2, 3, 4].map(index => {
      const ratio = index / 4;
      const gy = top + usableHeight - ratio * usableHeight;
      const liters = scaleMin + ratio * scaleRange;
      return `
        <line x1="${left}" y1="${gy}" x2="${width - right}" y2="${gy}"
          stroke="#e4eae5" stroke-width="1" stroke-dasharray="4 5" />
        <text x="${width - 12}" y="${gy + 5}" text-anchor="end"
          fill="#718078" font-size="17">${fmt(liters)}</text>`;
    }).join('');

    const labels = Array.from({ length: daysInMonth }, (_, i) => i + 1)
      .filter(day => day === 1 || day % 5 === 0 || day === daysInMonth)
      .map(day => `
        <text x="${x(day)}" y="${height - 8}" text-anchor="middle"
          fill="#718078" font-size="17">${day}</text>`).join('');

    // Etiquetas de máximo y mínimo, sin agregar círculos visibles a la línea.
    const extremeLabels = [
      { point: maxPoint, label: 'MÁX.', offset: -13 },
      { point: minPoint, label: 'MÍN.', offset: 25 }
    ].map(item => {
      if (!item.point) return '';
      const px = x(item.point.day);
      const py = y(item.point.liters);
      const labelY = Math.max(14, Math.min(height - 12, py + item.offset));
      const valueText = `${item.label} ${fmt(item.point.liters)} L`;
      return `
        <text x="${px}" y="${labelY}" text-anchor="middle"
          fill="${item.label === 'MÁX.' ? '#24734a' : '#b34d45'}"
          font-size="17" font-weight="700"
          paint-order="stroke" stroke="#ffffff" stroke-width="5"
          stroke-linejoin="round">${valueText}</text>`;
    }).join('');

    // Solo áreas transparentes para poder tocar cada día; no se dibujan círculos visibles.
    const hitTargets = points.map(p => `
      <circle class="chart-point-hit" data-day="${p.day}" data-liters="${p.liters}"
        cx="${x(p.day)}" cy="${y(p.liters)}" r="22" fill="transparent" />`).join('');

    chart.innerHTML = `
      <div class="chart-desktop">${desktopChart}</div>
      <div class="chart-mobile">
        <div class="chart-line-container">
          <svg class="chart-line-svg" viewBox="0 0 ${width} ${height}"
            preserveAspectRatio="none" role="group" aria-label="Producción diaria del mes">
            ${grid}
            <polyline points="${linePoints}" fill="none" stroke="#78a88a"
              stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
            ${extremeLabels}
            ${labels}
            ${hitTargets}
          </svg>
          <div class="chart-tooltip hidden" id="chartTooltip">
            <strong id="chartTooltipDate"></strong>
            <span id="chartTooltipLiters"></span>
          </div>
        </div>
      </div>`;

    const tooltip = $('chartTooltip');
    const tooltipDate = $('chartTooltipDate');
    const tooltipLiters = $('chartTooltipLiters');
    const container = chart.querySelector('.chart-line-container');

    chart.querySelectorAll('.chart-point-hit').forEach(point => {
      point.addEventListener('click', () => {
        const day = Number(point.dataset.day);
        const liters = Number(point.dataset.liters);
        const date = `${m}-${String(day).padStart(2, '0')}`;
        const formattedDate = new Intl.DateTimeFormat('es-AR', {
          day: 'numeric', month: 'long'
        }).format(new Date(`${date}T12:00:00`));
        tooltipDate.textContent = formattedDate;
        tooltipLiters.textContent = `${fmt(liters)} litros`;

        const rect = container.getBoundingClientRect();
        const pointRect = point.getBoundingClientRect();
        const pointX = pointRect.left - rect.left + pointRect.width / 2;
        tooltip.style.left = `${Math.max(65, Math.min(pointX, rect.width - 65))}px`;
        tooltip.classList.remove('hidden');
      });
    });
  }

  // Calcula el resumen de un mes con la misma fórmula usada en el tablero.
  function monthlySummary(monthKey) {
    const rows = productions.filter(x => x.production_date?.startsWith(monthKey));
    const total = rows.reduce((sum, row) => sum + Number(row.liters || 0), 0);
    const days = new Date(Number(monthKey.slice(0, 4)), Number(monthKey.slice(5, 7)), 0).getDate();
    const average = rows.length ? total / rows.length : 0;
    const estimated = rows.length ? average * days : 0;
    const priceMonth = prevMonth(monthKey);
    const priceRow = prices.find(x => String(x.month).slice(0, 7) === priceMonth);
    const commissionLiters = estimated * 0.005;
    const earnings = priceRow && rows.length ? commissionLiters * Number(priceRow.price) : null;
    return { month: monthKey, rows, total, daysLoaded: rows.length, average, estimated,
      priceMonth, price: priceRow ? Number(priceRow.price) : null, commissionLiters, earnings };
  }

  function monthlyKeys() {
    return [...new Set(productions.map(x => String(x.production_date).slice(0, 7)))].sort().reverse();
  }

  function comparisonValue(current, previous, suffix = 'L') {
    const difference = current - previous;
    const percentage = previous === 0 ? null : (difference / previous) * 100;
    const sign = difference > 0 ? '+' : '';
    return `${sign}${fmt(difference)} ${suffix}${percentage === null ? '' : ` (${sign}${fmt(percentage)}%)`}`;
  }

  function renderMonthlyComparison() {
    const currentKey = selectedMonth();
    const previousKey = prevMonth(currentKey);
    const current = monthlySummary(currentKey);
    const previous = monthlySummary(previousKey);

    const metric = (label, currentValue, previousValue, suffix = 'L') => {
      const delta = current.daysLoaded && previous.daysLoaded
        ? comparisonValue(currentValue, previousValue, suffix)
        : (current.daysLoaded ? 'Aún no hay mes anterior para comparar' : 'Sin datos del mes');
      return `<article class="comparison-card">
        <span>${label}</span>
        <strong>${fmt(currentValue)} ${suffix}</strong>
        <small>Mes anterior: ${fmt(previousValue)} ${suffix}</small>
        <small class="comparison-delta">Variación: ${delta}</small>
      </article>`;
    };

    $('monthlyComparison').innerHTML = [
      metric('Producción acumulada', current.total, previous.total),
      metric('Promedio diario', current.average, previous.average),
      metric('Producción mensual estimada', current.estimated, previous.estimated)
    ].join('');
    $('comparisonPeriod').textContent = `${monthName(currentKey)} vs. ${monthName(previousKey)}`;
  }

  function renderEarningsHistory() {
    const summaries = monthlyKeys().map(monthlySummary);
    const body = $('earningsHistoryBody');
    if (!summaries.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty">Todavía no hay producción registrada.</td></tr>';
      $('earningsHistoryTotal').textContent = '—';
      return;
    }

    body.innerHTML = summaries.map(item => `
      <tr>
        <td>${escapeHtml(monthName(item.month))}</td>
        <td>${fmt(item.total)} L</td>
        <td>${fmt(item.estimated)} L</td>
        <td>${item.price === null ? 'Sin precio' : money(item.price)}</td>
        <td>${fmt(item.commissionLiters)} L</td>
        <td>${item.earnings === null ? 'Sin precio SIGLEA' : money(item.earnings)}</td>
      </tr>`).join('');

    const accumulated = summaries.reduce((sum, item) => sum + (item.earnings ?? 0), 0);
    const hasAnyEarnings = summaries.some(item => item.earnings !== null);
    $('earningsHistoryTotal').textContent = hasAnyEarnings ? money(accumulated) : 'Faltan precios SIGLEA';
  }

  function exportExcel() {
    if (!window.XLSX) return toast('No se pudo cargar el módulo de Excel. Recargá la página e intentá nuevamente.');
    const summaries = monthlyKeys().map(monthlySummary);
    const productionRows = [...productions]
      .sort((a, b) => a.production_date.localeCompare(b.production_date))
      .map(x => ({ Fecha: x.production_date, 'Litros producidos': Number(x.liters) }));
    const monthlyRows = summaries.map(x => ({
      Mes: x.month,
      'Días cargados': x.daysLoaded,
      'Producción total (L)': Number(x.total.toFixed(2)),
      'Promedio diario (L)': Number(x.average.toFixed(2)),
      'Producción estimada (L)': Number(x.estimated.toFixed(2)),
      'Mes del precio SIGLEA': x.priceMonth,
      'Precio SIGLEA ($/L)': x.price,
      'Comisión equivalente (L)': Number(x.commissionLiters.toFixed(2)),
      'Ganancia estimada ($)': x.earnings === null ? null : Number(x.earnings.toFixed(2))
    }));
    const priceRows = [...prices]
      .sort((a, b) => String(a.month).localeCompare(String(b.month)))
      .map(x => ({ Mes: String(x.month).slice(0, 7), 'Precio nacional ($/L)': Number(x.price), Fuente: x.source || '' }));

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(productionRows), 'Produccion diaria');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(monthlyRows), 'Resumen mensual');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(priceRows), 'Precios SIGLEA');
    XLSX.writeFile(workbook, `informe-tambo-${monthNow}.xlsx`);
    toast('Archivo Excel generado.');
  }

  function drawCalendar(rows, m, daysInMonth) {
    const calendar = $('calendarGrid');

    const year = Number(m.slice(0, 4));
    const month = Number(m.slice(5, 7));

    // El calendario comienza en lunes
    const firstWeekday =
      (new Date(year, month - 1, 1).getDay() + 6) % 7;

    const values = {};

    rows.forEach(x => {
      values[x.production_date] = x;
    });

    let html = '';

    // Espacios vacíos antes del primer día
    for (let i = 0; i < firstWeekday; i++) {
      html += `<div class="calendar-day calendar-empty"></div>`;
    }

    // Días del mes
    for (let day = 1; day <= daysInMonth; day++) {
      const date =
        `${m}-${String(day).padStart(2, '0')}`;

      const record = values[date];

      const liters = record
        ? fmt(record.liters) + ' L'
        : '';

      const today =
        date === new Date().toLocaleDateString('en-CA');

      html += `
      <div class="calendar-day
                  ${record ? 'has-production' : ''}
                  ${today ? 'calendar-today' : ''}">

        <div class="calendar-day-number">${day}</div>

        ${record
          ? `<div class="calendar-liters">${liters}</div>`
          : `<div class="calendar-no-data">—</div>`
        }

        ${session
          ? `
              ${record
            ? `
                    <button class="calendar-edit"
                            data-edit="${date}"
                            type="button">
                      Editar
                    </button>

                    <button class="calendar-delete"
                            data-delete="${date}"
                            type="button">
                      ×
                    </button>
                  `
            : `
                    <button class="calendar-add"
                            data-add="${date}"
                            type="button">
                      +
                    </button>
                  `
          }
            `
          : ''
        }

      </div>
    `;
    }

    calendar.innerHTML = html;

    // Editar registros existentes
    calendar.querySelectorAll('[data-edit]').forEach(button => {
      button.onclick = () =>
        editProduction(button.dataset.edit);
    });

    // Eliminar registros
    calendar.querySelectorAll('[data-delete]').forEach(button => {
      button.onclick = () =>
        deleteProduction(button.dataset.delete);
    });

    // Cargar producción en un día vacío
    calendar.querySelectorAll('[data-add]').forEach(button => {
      button.onclick = () => {
        $('editingDate').value = '';
        $('productionDate').value = button.dataset.add;
        $('liters').value = '';
        $('saveProduction').textContent = 'Guardar registro';
        $('cancelEdit').classList.add('hidden');

        $('editorPanel').scrollIntoView({
          behavior: 'smooth'
        });

        $('liters').focus();
      };
    });
  }
  async function saveProduction(e) {
    e.preventDefault(); if (!session) return;
    const date = $('productionDate').value, liters = Number($('liters').value), editing = $('editingDate').value;
    if (!date || !Number.isFinite(liters) || liters <= 0) return toast('Ingresá fecha y litros válidos.');
    let q;
    if (editing) { q = await supabase.from('production').update({ production_date: date, liters, updated_at: new Date().toISOString() }).eq('production_date', editing) }
    else { q = await supabase.from('production').upsert({ production_date: date, liters, updated_at: new Date().toISOString(), created_by: session.user.id }, { onConflict: 'production_date' }) }
    if (q.error) return toast(q.error.message);
    resetProductionForm(); toast('Producción guardada.'); await loadData();
  }
  function editProduction(date) { const r = productions.find(x => x.production_date === date); if (!r) return; $('editingDate').value = date; $('productionDate').value = date; $('liters').value = r.liters; $('saveProduction').textContent = 'Guardar cambios'; $('cancelEdit').classList.remove('hidden'); $('productionDate').focus(); $('editorPanel').scrollIntoView({ behavior: 'smooth' }) }
  function resetProductionForm() { $('editingDate').value = ''; $('productionDate').value = new Date().toISOString().slice(0, 10); $('liters').value = ''; $('saveProduction').textContent = 'Guardar registro'; $('cancelEdit').classList.add('hidden') }
  async function deleteProduction(date) { if (!confirm(`¿Eliminar el registro del ${date}?`)) return; const { error } = await supabase.from('production').delete().eq('production_date', date); if (error) return toast(error.message); toast('Registro eliminado.'); await loadData() }
  async function savePrice(e) {
    e.preventDefault(); if (!session) return; const month = $('priceMonth').value, price = Number($('priceValue').value), source = $('priceSource').value.trim();
    if (!month || !Number.isFinite(price) || price <= 0) return toast('Ingresá un mes y precio válidos.');
    const { error } = await supabase.from('siglea_prices').upsert({ month: firstDay(month), price, source, updated_at: new Date().toISOString(), updated_by: session.user.id }, { onConflict: 'month' });
    if (error) return toast(error.message); $('priceValue').value = ''; $('priceSource').value = ''; toast('Precio guardado.'); await loadData();
  }
  function exportJson() {
    const data = { format: 'tambo-control-v1', exported_at: new Date().toISOString(), production: productions, siglea_prices: prices };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = `respaldo-tambo-${monthNow}.json`; a.click(); URL.revokeObjectURL(url);
  }
  async function importJson(e) {
    const file = e.target.files[0]; if (!file) return; try {
      const data = JSON.parse(await file.text()); if (!Array.isArray(data.production) || !Array.isArray(data.siglea_prices)) throw Error('El JSON no tiene el formato esperado.');
      if (!confirm(`Se importarán ${data.production.length} registros y ${data.siglea_prices.length} precios. ¿Continuar?`)) return;
      const prod = data.production.map(x => ({ production_date: x.production_date, liters: Number(x.liters), updated_at: new Date().toISOString(), created_by: session.user.id }));
      const price = data.siglea_prices.map(x => ({ month: x.month.length === 7 ? firstDay(x.month) : x.month, price: Number(x.price), source: x.source || '', updated_at: new Date().toISOString(), updated_by: session.user.id }));
      const a = await supabase.from('production').upsert(prod, { onConflict: 'production_date' }); if (a.error) throw a.error;
      const b = await supabase.from('siglea_prices').upsert(price, { onConflict: 'month' }); if (b.error) throw b.error;
      toast('Respaldo importado.'); await loadData();
    } catch (err) { toast('No se pudo importar: ' + err.message) } finally { e.target.value = '' }
  }
  async function syncSigleaFeed() {
    try {
      const res = await fetch(window.TAMBO_CONFIG.SIGLEA_FEED_URL, { cache: 'no-store' }); if (!res.ok) throw Error('Feed no disponible'); const list = await res.json();
      // Feed debe contener datos validados: month YYYY-MM, price numérico y source.
      if (!Array.isArray(list)) throw Error('Formato de feed inválido');
      // La lectura automática se muestra como propuesta; la escritura requiere iniciar sesión.
      window._sigleaFeed = list;
      $('priceNote').textContent = 'Fuente automática disponible: ' + list.length + ' período(s). Iniciá sesión para importar y verificar los precios.';
      if (session) { for (const x of list) { if (!/^\\d{4}-\\d{2}$/.test(x.month) || !(Number(x.price) > 0)) continue; await supabase.from('siglea_prices').upsert({ month: firstDay(x.month), price: Number(x.price), source: x.source || window.TAMBO_CONFIG.SIGLEA_FEED_URL, updated_at: new Date().toISOString(), updated_by: session.user.id }, { onConflict: 'month' }) } await loadData() }
    } catch (e) { console.warn('SIGLEA feed:', e.message) }
  }
  init();
})();