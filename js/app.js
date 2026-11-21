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
    $('cancelEdit').onclick = resetProductionForm; $('exportJson').onclick = exportJson; $('importJson').onchange = importJson;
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
    const yes = !!session;

    $('loginBtn').classList.toggle('hidden', yes);
    $('logoutBtn').classList.toggle('hidden', !yes);

    // Calendario y gestión solamente para usuarios autenticados
    $('privatePanel').classList.toggle('hidden', !yes);

    $('connection').textContent = supabase
      ? (yes
        ? 'Conectado · ' + (session.user.email || 'Google')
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
  }
  function drawChart(rows, m, daysInMonth) {
    const chart = $('chart');

    const values = {};

    rows.forEach(x => {
      values[Number(x.production_date.slice(-2))] =
        Number(x.liters);
    });

    const max = Math.max(
      ...Object.values(values),
      1
    );

    chart.innerHTML = Array.from(
      { length: daysInMonth },
      (_, i) => {
        const day = i + 1;
        const liters = values[day] || 0;

        const height = liters > 0
          ? Math.max(3, liters / max * 130)
          : 2;

        return `
        <div class="bar-wrap"
             title="${day}: ${fmt(liters)} litros">

          <span class="bar-value">
            ${liters > 0 ? fmt(liters) : ''}
          </span>

          <div class="bar ${liters === 0 ? 'bar-empty' : ''}"
               style="height:${height}px">
          </div>

          <span class="bar-label">${day}</span>
        </div>
      `;
      }
    ).join('');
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