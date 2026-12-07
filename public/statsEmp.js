// US7: расширенная статистика сборщика и курьера
document.addEventListener('DOMContentLoaded', async () => {
  const content = document.getElementById('statsContent');
  const subtitle = document.getElementById('statsSubtitle');

  let data = null;
  try {
    const res = await fetch('/api/stats/employee');

    if (res.status === 401) {
      window.location.href = '/employeeLogin';
      return;
    }

    if (!res.ok) {
      content.innerHTML = '<p class="stats-empty">Не удалось загрузить статистику.</p>';
      return;
    }

    data = await res.json();
  } catch (err) {
    console.error('Ошибка загрузки статистики:', err);
    content.innerHTML = '<p class="stats-empty">Ошибка соединения с сервером.</p>';
    return;
  }

  const blocks = Array.isArray(data.blocks) ? data.blocks : [];
  const roles = Array.isArray(data.roles) ? data.roles : [];

  // Раздел доступен только сборщику и курьеру
  if (blocks.length === 0) {
    subtitle.textContent = '';
    content.innerHTML = `
      <div class="stats-empty">
        <p>Раздел «Статистика» доступен только сотрудникам с ролью «Сборщик» или «Курьер».</p>
        <p class="stats-empty-hint">Ваши роли: ${roles.length ? roles.join(', ') : 'не назначены'}.</p>
      </div>
    `;
    return;
  }

  subtitle.textContent = blocks.length > 1
    ? 'Вы совмещаете роли — показатели по каждой считаются отдельно.'
    : '';

  content.innerHTML = '';
  blocks.forEach(block => content.appendChild(buildBlock(block)));
});

const money = value => Number(value || 0).toFixed(2);

// «1 заказ», «2 заказа», «5 заказов»
function plural(count, one, few, many) {
  const n = Math.abs(Number(count) || 0);
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

// «2 ч 15 мин», «45 мин», «меньше минуты»
function formatDuration(hours) {
  const totalMinutes = Math.round((Number(hours) || 0) * 60);
  if (totalMinutes < 1) return 'меньше минуты';
  if (totalMinutes < 60) return `${totalMinutes} мин`;

  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m > 0 ? `${h} ч ${m} мин` : `${h} ч`;
}

function buildBlock(block) {
  const section = document.createElement('section');
  section.className = 'stats-block';

  const isCollector = block.role === 'Сборщик';
  const doneWord = isCollector ? 'собран' : 'доставлен';

  // Нет выполненных заказов — показываем уведомление вместо нулевых карточек
  if (block.total === 0 && block.active.count === 0) {
    section.innerHTML = `
      <h2 class="stats-block-title">${block.title}</h2>
      <div class="stats-empty">
        <p>Выполненных заказов пока нет.</p>
        <p class="stats-empty-hint">Как только появится первый ${doneWord}ный заказ, здесь появятся показатели.</p>
      </div>
    `;
    return section;
  }

  // --- 1. Основные показатели ---
  const mainCards = `
    <div class="stats-cards">
      <div class="stats-card">
        <span class="stats-value">${block.today}</span>
        <span class="stats-label">за сегодня</span>
      </div>
      <div class="stats-card">
        <span class="stats-value">${block.month}</span>
        <span class="stats-label">за текущий месяц</span>
      </div>
      <div class="stats-card">
        <span class="stats-value">${block.total}</span>
        <span class="stats-label">всего ${block.unit}</span>
      </div>
      <div class="stats-card stats-card-accent">
        <span class="stats-value">${block.units.total}</span>
        <span class="stats-label">${plural(block.units.total, 'единица товара', 'единицы товара', 'единиц товара')}</span>
      </div>
    </div>
  `;

  // --- 2. График активности ---
  const chartWrap = document.createElement('div');
  chartWrap.className = 'stats-chart-block';

  // --- 3. Дополнительные показатели ---
  const detailCards = `
    <div class="stats-cards stats-cards-compact">
      <div class="stats-card stats-card-muted">
        <span class="stats-value">${block.positions.total}</span>
        <span class="stats-label">${plural(block.positions.total, 'позиция', 'позиции', 'позиций')} в заказах</span>
      </div>
      <div class="stats-card stats-card-muted">
        <span class="stats-value">${money(block.sumTotal)} ₽</span>
        <span class="stats-label">сумма ${doneWord}ных заказов</span>
      </div>
      <div class="stats-card ${block.cancelled.total > 0 ? 'stats-card-danger' : 'stats-card-muted'}">
        <span class="stats-value">${block.cancelled.total}</span>
        <span class="stats-label">${plural(block.cancelled.total, 'отменённый заказ', 'отменённых заказа', 'отменённых заказов')}</span>
      </div>
      <div class="stats-card stats-card-muted">
        <span class="stats-value">${block.cancelRate}%</span>
        <span class="stats-label">доля отмен</span>
      </div>
    </div>
  `;

  // --- 4. Что происходит прямо сейчас ---
  const activeBlock = block.active.count > 0
    ? `
      <div class="stats-active">
        <div class="stats-active-head">
          <span class="stats-active-count">${block.active.count}</span>
          ${plural(block.active.count, 'заказ ждёт', 'заказа ждут', 'заказов ждут')}
          ${isCollector ? 'сборки' : 'доставки'}
        </div>
        <div class="stats-active-times">
          <span>Среднее ожидание: <strong>${formatDuration(block.active.avgHours)}</strong></span>
          <span>Самое долгое: <strong>${formatDuration(block.active.maxHours)}</strong></span>
        </div>
      </div>
    `
    : `
      <div class="stats-active stats-active-clear">
        <span>Очередь пуста — нет заказов, ожидающих ${isCollector ? 'сборки' : 'доставки'}.</span>
      </div>
    `;

  // --- 5. Разбивка день/месяц ---
  const breakdownRows = [
    ['Заказы', block.today, block.month, block.total],
    ['Единиц товара', block.units.today, block.units.month, block.units.total],
    ['Позиций', block.positions.today, block.positions.month, block.positions.total],
    ['Отменено', block.cancelled.today, block.cancelled.month, block.cancelled.total],
    ['Сумма, ₽', money(block.sumToday), money(block.sumMonth), money(block.sumTotal)]
  ];

  const breakdownTable = `
    <div class="stats-table-wrap">
      <table class="stats-table">
        <thead>
          <tr>
            <th>Показатель</th>
            <th class="num">Сегодня</th>
            <th class="num">Месяц</th>
            <th class="num">Всего</th>
          </tr>
        </thead>
        <tbody>
          ${breakdownRows.map(([name, d, m, t]) => `
            <tr>
              <td>${name}</td>
              <td class="num">${d}</td>
              <td class="num">${m}</td>
              <td class="num">${t}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  section.innerHTML = `
    <h2 class="stats-block-title">${block.title}</h2>
    ${mainCards}
    <h3 class="stats-subtitle-line">Активность за две недели</h3>
    <div class="stats-chart-host"></div>
    ${detailCards}
    <h3 class="stats-subtitle-line">Сейчас в работе</h3>
    ${activeBlock}
    <h3 class="stats-subtitle-line">Разбивка по периодам</h3>
    ${breakdownTable}
  `;

  // График рисуем после вставки разметки
  const host = section.querySelector('.stats-chart-host');
  const chartData = (block.chart || []).map(point => ({
    label: point.label,
    value: point.count
  }));
  renderLineChart(host, chartData, {
    color: isCollector ? '#394871' : '#2e7d32',
    ariaLabel: `Активность: ${block.title.toLowerCase()} за две недели`,
    primaryLabel: isCollector ? 'Собрано' : 'Доставлено',
    formatValue: v => String(v)
  });

  return section;
}
