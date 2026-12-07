// Минимальный отрисовщик линейного графика на чистом SVG — без внешних библиотек.
// Используется на страницах статистики сотрудника и администратора.
// Поддерживает вторую линию (например, отменённые заказы) и наведение мышью.

/**
 * @param {HTMLElement} container — куда вставить график
 * @param {Array<{label: string, value: number, secondary?: number}>} data — точки
 * @param {{
 *   color?: string,
 *   secondaryColor?: string,
 *   showSecondary?: boolean,
 *   formatValue?: (v:number)=>string,
 *   primaryLabel?: string,
 *   secondaryLabel?: string,
 *   height?: number,
 *   ariaLabel?: string
 * }} options
 */
function renderLineChart(container, data, options = {}) {
  if (!container) return;

  const points = Array.isArray(data) ? data : [];
  if (points.length === 0) {
    container.innerHTML = '<p class="chart-empty">Нет данных для графика.</p>';
    return;
  }

  const color = options.color || '#394871';
  const secondaryColor = options.secondaryColor || '#e53935';
  const hasSecondary = options.showSecondary === true
    && points.some(p => Number(p.secondary) > 0);
  const height = options.height || 240;
  const formatValue = options.formatValue || (v => String(v));
  const primaryLabel = options.primaryLabel || 'Заказы';
  const secondaryLabel = options.secondaryLabel || 'Отменённые';

  // Геометрия в координатах viewBox, масштабируется по ширине контейнера
  const width = 800;
  const padding = { top: 18, right: 14, bottom: 30, left: 46 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  const primaryValues = points.map(p => Number(p.value) || 0);
  const secondaryValues = hasSecondary ? points.map(p => Number(p.secondary) || 0) : [];
  const rawMax = Math.max(...primaryValues, ...secondaryValues, 1);

  // Округляем верхнюю границу до «красивого» числа
  const step = Math.pow(10, Math.floor(Math.log10(rawMax))) || 1;
  const max = Math.ceil(rawMax / step) * step || 1;

  const xAt = (index) => {
    if (points.length === 1) return padding.left + plotWidth / 2;
    return padding.left + (plotWidth * index) / (points.length - 1);
  };
  const yAt = (value) => padding.top + plotHeight - (plotHeight * value) / max;

  // --- линии сетки и подписи оси Y ---
  const gridLines = [];
  const gridCount = 4;
  for (let i = 0; i <= gridCount; i++) {
    const value = (max * i) / gridCount;
    const y = yAt(value);
    gridLines.push(`
      <line x1="${padding.left}" y1="${y}" x2="${width - padding.right}" y2="${y}"
            stroke="#e6ebf4" stroke-width="1" />
      <text x="${padding.left - 8}" y="${y + 4}" text-anchor="end"
            font-size="11" fill="#9aa4b8">${formatValue(Math.round(value))}</text>
    `);
  }

  // --- основная линия и заливка ---
  const linePoints = points.map((p, i) => `${xAt(i)},${yAt(Number(p.value) || 0)}`).join(' ');
  const areaPath = [
    `M ${xAt(0)},${yAt(0)}`,
    ...points.map((p, i) => `L ${xAt(i)},${yAt(Number(p.value) || 0)}`),
    `L ${xAt(points.length - 1)},${yAt(0)}`,
    'Z'
  ].join(' ');

  // --- вторая линия (отменённые) ---
  const secondaryLine = hasSecondary
    ? `<polyline points="${points.map((p, i) => `${xAt(i)},${yAt(Number(p.secondary) || 0)}`).join(' ')}"
                fill="none" stroke="${secondaryColor}" stroke-width="2"
                stroke-dasharray="5 4" stroke-linejoin="round" stroke-linecap="round" />`
    : '';

  // --- подписи оси X: показываем не все, чтобы не было каши ---
  const labelStep = Math.max(1, Math.ceil(points.length / 7));
  const xLabels = points.map((p, i) => {
    const showLabel = i % labelStep === 0 || i === points.length - 1;
    if (!showLabel) return '';
    return `<text x="${xAt(i)}" y="${height - 8}" text-anchor="middle"
                  font-size="11" fill="#9aa4b8">${p.label}</text>`;
  }).join('');

  // --- невидимые зоны наведения на каждую точку ---
  const slotWidth = points.length > 1 ? plotWidth / (points.length - 1) : plotWidth;
  const hoverZones = points.map((p, i) => `
    <rect class="chart-hit" data-index="${i}"
          x="${xAt(i) - slotWidth / 2}" y="${padding.top}"
          width="${slotWidth}" height="${plotHeight}"
          fill="transparent" />
  `).join('');

  const gradientId = `chart-grad-${Math.random().toString(36).slice(2, 9)}`;

  container.innerHTML = `
    <div class="chart-wrap">
      <svg class="line-chart" viewBox="0 0 ${width} ${height}" role="img"
           aria-label="${options.ariaLabel || 'График'}">
        <defs>
          <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="0.28" />
            <stop offset="100%" stop-color="${color}" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        ${gridLines.join('')}
        <path d="${areaPath}" fill="url(#${gradientId})" />
        <polyline points="${linePoints}" fill="none" stroke="${color}"
                  stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
        ${secondaryLine}
        <line class="chart-crosshair" x1="0" y1="${padding.top}" x2="0" y2="${padding.top + plotHeight}"
              stroke="#394871" stroke-width="1" stroke-dasharray="3 3" opacity="0" />
        <g class="chart-dots">
          ${points.map((p, i) => {
            const value = Number(p.value) || 0;
            return `<circle class="chart-dot" data-index="${i}"
                           cx="${xAt(i)}" cy="${yAt(value)}" r="${value > 0 ? 4 : 2.5}"
                           fill="${value > 0 ? color : '#cdd6e6'}" stroke="#fff" stroke-width="1.5" />`;
          }).join('')}
          ${hasSecondary ? points.map((p, i) => {
            const value = Number(p.secondary) || 0;
            if (value <= 0) return '';
            return `<circle class="chart-dot-secondary" cx="${xAt(i)}" cy="${yAt(value)}" r="3"
                           fill="${secondaryColor}" stroke="#fff" stroke-width="1" />`;
          }).join('') : ''}
        </g>
        ${xLabels}
        ${hoverZones}
      </svg>
      <div class="chart-tooltip" hidden></div>
    </div>
  `;

  // ---------- Наведение: крупная подсказка ----------
  const wrap = container.querySelector('.chart-wrap');
  const svg = container.querySelector('svg');
  const tooltip = container.querySelector('.chart-tooltip');
  const crosshair = container.querySelector('.chart-crosshair');
  const dots = [...container.querySelectorAll('.chart-dot')];
  const hitZones = [...container.querySelectorAll('.chart-hit')];

  const hideTooltip = () => {
    tooltip.hidden = true;
    crosshair.setAttribute('opacity', '0');
    dots.forEach(d => d.setAttribute('r', d.dataset.baseRadius || d.getAttribute('r')));
  };

  const showTooltip = (index, event) => {
    const point = points[index];
    if (!point) return;

    const value = Number(point.value) || 0;
    const secondaryValue = Number(point.secondary) || 0;

    tooltip.innerHTML = `
      <div class="chart-tooltip-title">${point.label}</div>
      <div class="chart-tooltip-row">
        <span class="chart-tooltip-dot" style="background:${color}"></span>
        <span class="chart-tooltip-name">${primaryLabel}</span>
        <span class="chart-tooltip-value">${formatValue(value)}</span>
      </div>
      ${hasSecondary ? `
        <div class="chart-tooltip-row">
          <span class="chart-tooltip-dot" style="background:${secondaryColor}"></span>
          <span class="chart-tooltip-name">${secondaryLabel}</span>
          <span class="chart-tooltip-value">${secondaryValue}</span>
        </div>` : ''}
    `;

    tooltip.hidden = false;

    // Позиционируем подсказку рядом с курсором, не выходя за границы
    const wrapRect = wrap.getBoundingClientRect();
    const clientX = event ? event.clientX : wrapRect.left + wrapRect.width / 2;
    const clientY = event ? event.clientY : wrapRect.top + wrapRect.height / 2;

    let left = clientX - wrapRect.left + 14;
    let top = clientY - wrapRect.top - tooltip.offsetHeight - 10;

    if (left + tooltip.offsetWidth > wrapRect.width) {
      left = clientX - wrapRect.left - tooltip.offsetWidth - 14;
    }
    if (left < 0) left = 0;
    if (top < 0) top = clientY - wrapRect.top + 16;

    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;

    // Вертикальная линия и увеличенная точка
    crosshair.setAttribute('x1', xAt(index));
    crosshair.setAttribute('x2', xAt(index));
    crosshair.setAttribute('opacity', '1');

    dots.forEach(d => {
      const isCurrent = Number(d.dataset.index) === index;
      if (!d.dataset.baseRadius) d.dataset.baseRadius = d.getAttribute('r');
      d.setAttribute('r', isCurrent ? 6 : d.dataset.baseRadius);
    });
  };

  hitZones.forEach(zone => {
    zone.addEventListener('mouseenter', (e) => showTooltip(Number(zone.dataset.index), e));
    zone.addEventListener('mousemove', (e) => showTooltip(Number(zone.dataset.index), e));
  });

  wrap.addEventListener('mouseleave', hideTooltip);
}
