// US8: дашборд администратора — сводка заказов, динамика, продажи, сотрудники
document.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('adminStats');
  const periodButtons = [...document.querySelectorAll('.period-btn')];

  let currentPeriod = 'month';

  // Проверяем, что пользователь — администратор
  try {
    const res = await fetch('/api/employee/profile');
    if (res.status === 401) {
      window.location.href = '/employeeLogin';
      return;
    }
    if (!res.ok) {
      container.innerHTML = '<p class="stats-empty">Не удалось проверить права доступа.</p>';
      return;
    }

    const profile = await res.json();
    const roles = profile['Роли'] || [];
    if (!roles.includes('Администратор')) {
      window.location.href = '/employeeForm';
      return;
    }
  } catch (err) {
    console.error('Ошибка проверки доступа:', err);
    container.innerHTML = '<p class="stats-empty">Ошибка соединения с сервером.</p>';
    return;
  }

  const money = value => Number(value || 0).toFixed(2);

  // «1 заказ», «2 заказа», «5 заказов»
  const plural = (count, one, few, many) => {
    const n = Math.abs(Number(count) || 0);
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  };

  // Подпись к графику зависит от периода
  const chartCaption = (period) => {
    if (period === 'day') return 'За последние 24 часа по часам.';
    if (period === 'all') return 'По месяцам за всё время.';
    return 'За последние 30 дней по дням.';
  };

  function buildSection(title, innerHtml, extraClass = '') {
    const section = document.createElement('section');
    section.className = `stats-block ${extraClass}`.trim();
    section.innerHTML = `<h2 class="stats-block-title">${title}</h2>${innerHtml}`;
    return section;
  }

  function tableHtml(headers, rows) {
    return `
      <div class="stats-table-wrap">
        <table class="stats-table">
          <thead>
            <tr>${headers.map(h => `<th class="${h.num ? 'num' : ''}">${h.label}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${rows.map(cells => `
              <tr>${cells.map(c => `<td class="${c.num ? 'num' : ''}">${c.value}</td>`).join('')}</tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  async function loadStats(period) {
    container.innerHTML = '<p class="stats-loading">Загрузка данных…</p>';

    let data;
    try {
      const res = await fetch(`/api/admin/stats?period=${encodeURIComponent(period)}`);
      if (!res.ok) {
        container.innerHTML = '<p class="stats-empty">Не удалось загрузить статистику.</p>';
        return;
      }
      data = await res.json();
    } catch (err) {
      console.error('Ошибка загрузки статистики:', err);
      container.innerHTML = '<p class="stats-empty">Ошибка соединения с сервером.</p>';
      return;
    }

    container.innerHTML = '';

    const orders = data.orders || {};
    const payments = data.payments || {};
    const customers = data.customers || {};
    const products = Array.isArray(data.products) ? data.products : [];
    const categories = Array.isArray(data.categories) ? data.categories : [];
    const statuses = Array.isArray(data.statuses) ? data.statuses : [];
    const chart = Array.isArray(data.chart) ? data.chart : [];
    const employees = data.employees || { collectors: [], couriers: [] };

    const hasData = Number(orders.count) > 0 || Number(orders.cancelled) > 0;

    // --- 1. Ключевые показатели ---
    if (!hasData) {
      container.appendChild(buildSection(
        'Заказы',
        `<div class="stats-empty">
           <p>За выбранный период данных нет.</p>
           <p class="stats-empty-hint">Попробуйте выбрать другой период.</p>
         </div>`
      ));
    } else {
      container.appendChild(buildSection('Ключевые показатели', `
        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-value">${orders.count}</span>
            <span class="kpi-label">${plural(orders.count, 'заказ', 'заказа', 'заказов')} за период</span>
          </div>
          <div class="kpi-card kpi-accent">
            <span class="kpi-value">${money(orders.sum)} ₽</span>
            <span class="kpi-label">сумма заказов</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-value">${money(orders.avgCheck)} ₽</span>
            <span class="kpi-label">средний чек</span>
          </div>
          <div class="kpi-card ${Number(orders.cancelled) > 0 ? 'kpi-danger' : 'kpi-muted'}">
            <span class="kpi-value">${orders.cancelled}</span>
            <span class="kpi-label">отменено · ${orders.cancelRate}%</span>
          </div>
        </div>
      `));
    }

    // --- 2. Динамика с двумя линиями ---
    const chartSection = buildSection('Динамика', `
      <div class="stats-chart-host"></div>
      <div class="chart-legend">
        <span class="legend-item"><span class="legend-line primary"></span>Заказы</span>
        ${chart.some(p => Number(p.cancelled) > 0)
          ? '<span class="legend-item"><span class="legend-line secondary"></span>Отменённые</span>'
          : ''}
      </div>
      <p class="stats-note">${chartCaption(period)}</p>
    `);
    container.appendChild(chartSection);

    renderLineChart(chartSection.querySelector('.stats-chart-host'), chart.map(point => ({
      label: point.label,
      value: point.count,
      secondary: point.cancelled
    })), {
      color: '#394871',
      secondaryColor: '#e53935',
      showSecondary: true,
      primaryLabel: 'Заказы',
      secondaryLabel: 'Отменено',
      ariaLabel: 'Динамика заказов и отмен',
      formatValue: v => String(v)
    });

    // --- 3. Две колонки: товары и категории ---
    const twoCol = document.createElement('div');
    twoCol.className = 'stats-two-col';

    twoCol.appendChild(buildSection('Продажи по товарам',
      products.length === 0
        ? '<div class="stats-empty"><p>За выбранный период продаж не было.</p></div>'
        : tableHtml(
            [{ label: 'Товар' }, { label: 'Ед.', num: true }, { label: 'Выручка', num: true }],
            products.map(p => [
              { value: p.name },
              { value: p.units, num: true },
              { value: `${money(p.revenue)} ₽`, num: true }
            ])
          )
    ));

    twoCol.appendChild(buildSection('Выручка по категориям',
      categories.length === 0
        ? '<div class="stats-empty"><p>Данных по категориям нет.</p></div>'
        : tableHtml(
            [{ label: 'Категория' }, { label: 'Ед.', num: true }, { label: 'Выручка', num: true }],
            categories.map(c => [
              { value: c.name },
              { value: c.units, num: true },
              { value: `${money(c.revenue)} ₽`, num: true }
            ])
          )
    ));

    container.appendChild(twoCol);

    // --- 4. Две колонки: статусы и оплата/клиенты ---
    const twoCol2 = document.createElement('div');
    twoCol2.className = 'stats-two-col';

    const statusLabel = {
      'Оформлен': 'Оформлен',
      'В сборке': 'В сборке',
      'Собран': 'Собран',
      'В пути': 'В пути',
      'Доставлен': 'Доставлен',
      'Отменён': 'Отменён'
    };

    twoCol2.appendChild(buildSection('Статусы заказов',
      statuses.length === 0
        ? '<div class="stats-empty"><p>Заказов за период нет.</p></div>'
        : `<div class="status-list">
             ${statuses.map(s => {
               const share = orders.count + orders.cancelled > 0
                 ? Math.round((Number(s.count) / (orders.count + orders.cancelled)) * 100)
                 : 0;
               const cls = s.status === 'Отменён' ? 'is-cancelled'
                 : (s.status === 'Доставлен' ? 'is-done' : 'is-progress');
               return `
                 <div class="status-row ${cls}">
                   <span class="status-name">${statusLabel[s.status] || s.status}</span>
                   <span class="status-bar"><span style="width:${share}%"></span></span>
                   <span class="status-count">${s.count}</span>
                 </div>
               `;
             }).join('')}
           </div>`
    ));

    twoCol2.appendChild(buildSection('Оплата и клиенты', `
      <div class="mini-stats">
        <div class="mini-stat">
          <span class="mini-value">${money(payments.card)} ₽</span>
          <span class="mini-label">оплачено с баланса</span>
        </div>
        <div class="mini-stat">
          <span class="mini-value">${money(payments.bonuses)} ₽</span>
          <span class="mini-label">оплачено бонусами</span>
        </div>
        <div class="mini-stat">
          <span class="mini-value">${customers.active || 0}</span>
          <span class="mini-label">покупателей за период</span>
        </div>
        <div class="mini-stat">
          <span class="mini-value">${customers.total || 0}</span>
          <span class="mini-label">всего в базе</span>
        </div>
      </div>
    `));

    container.appendChild(twoCol2);

    // --- 5. Работа сотрудников ---
    const employeesTable = (title, rows, unit) => {
      // Пустые блоки тоже должны быть видимы, чтобы колонки стояли ровно
      return `<div class="stats-subblock">
                <h3>${title}</h3>
                ${rows.length === 0
                  ? '<div class="stats-empty"><p>Нет выполненных заказов за период.</p></div>'
                  : tableHtml(
                      [{ label: 'Сотрудник' }, { label: unit, num: true }, { label: 'Сумма', num: true }],
                      rows.map(e => [
                        { value: e.name },
                        { value: e.count, num: true },
                        { value: `${money(e.sum)} ₽`, num: true }
                      ])
                    )}
              </div>`;
    };

    container.appendChild(buildSection('Работа сотрудников', `
      <div class="stats-two-col stats-two-col-inner">
        ${employeesTable('Сборщики', employees.collectors, 'Собрано')}
        ${employeesTable('Курьеры', employees.couriers, 'Доставлено')}
      </div>
    `));
  }

  // Переключение периода без перезагрузки страницы
  periodButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const period = btn.dataset.period;
      if (!period || period === currentPeriod) return;

      currentPeriod = period;
      periodButtons.forEach(b => b.classList.toggle('is-active', b === btn));
      loadStats(period);
    });
  });

  await loadStats(currentPeriod);
});
