const urlParams = new URLSearchParams(window.location.search);
const orderId = urlParams.get('id');

// Редактировать заказ можно только пока он не собран
const EDITABLE_STATUSES = ['Оформлен', 'В сборке'];

let isEditable = false;
let itemStates = new Map();
let orderItems = [];

document.addEventListener('DOMContentLoaded', async () => {
  const titleEl = document.getElementById('orderTitle');
  const statusEl = document.getElementById('orderStatus');
  const customerCard = document.getElementById('customerCard');
  const completeBtn = document.getElementById('completeOrderBtn');
  const addBtn = document.getElementById('addProductsBtn');
  const cancelBtn = document.getElementById('cancelOrderBtn');

  if (!orderId) {
    titleEl.textContent = 'Заказ не выбран';
    statusEl.textContent = '';
    customerCard.innerHTML = '';
    lockEverything();
    return;
  }

  titleEl.textContent += orderId;

  let customer = {};
  try {
    const customerRes = await fetch(`/api/collector/order/${orderId}/customer`);
    customer = await customerRes.json();
  } catch (err) {
    console.error('Ошибка загрузки заказа:', err);
  }

  if (!customer || !customer['Статус_заказа']) {
    statusEl.textContent = 'Заказ не найден';
    customerCard.innerHTML = '';
    lockEverything();
    return;
  }

  statusEl.textContent = `Статус: ${customer['Статус_заказа']}`;
  customerCard.innerHTML = `
    <div>Имя: ${customer['Имя'] || ''}</div>
    <div>Телефон: ${customer['Телефон'] || ''}</div>
  `;

  isEditable = EDITABLE_STATUSES.includes(customer['Статус_заказа']);
  if (!isEditable) {
    document.getElementById('lockedNotice').hidden = false;
  }

  await loadOrderItems();
  await loadProductList();

  completeBtn.addEventListener('click', async () => {
    if (!isEditable || completeBtn.disabled) return;

    completeBtn.disabled = true;
    try {
      // Собираем то, что сборщик отметил: наличие, отсутствие и количества
      const items = Array.from(document.querySelectorAll('#orderItems .order-item')).map(row => ({
        id: Number(row.dataset.productId),
        quantity: Number(row.querySelector('.item-qty input').value),
        status: row.classList.contains('completed') ? 'done' : 'missing'
      }));

      const res = await fetch(`/api/collector/order/${orderId}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items })
      });
      if (!res.ok) {
        alert('Не удалось завершить сборку: ' + (await res.text()));
        completeBtn.disabled = false;
        return;
      }
      window.location.href = 'collectorPage.html';
    } catch (err) {
      console.error('Ошибка завершения сборки:', err);
      alert('Ошибка соединения');
      completeBtn.disabled = false;
    }
  });

  // Отмена заказа сборщиком: покупателю возвращаются деньги и бонусы
  cancelBtn.addEventListener('click', async () => {
    if (!isEditable) return;

    if (!confirm('Отменить заказ? Покупателю вернутся списанные деньги и бонусы.')) {
      return;
    }

    cancelBtn.disabled = true;
    try {
      const res = await fetch(`/api/collector/order/${orderId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });

      if (!res.ok) {
        alert('Не удалось отменить заказ: ' + (await res.text()));
        cancelBtn.disabled = false;
        return;
      }

      const data = await res.json();
      alert(
        `Заказ отменён.\n` +
        `Возвращено на баланс: ${formatMoney(data.refundMoney)} ₽\n` +
        `Возвращено бонусов: ${formatMoney(data.refundBonus)}`
      );
      window.location.href = 'collectorPage.html';
    } catch (err) {
      console.error('Ошибка отмены заказа:', err);
      alert('Ошибка соединения');
      cancelBtn.disabled = false;
    }
  });

  addBtn.addEventListener('click', async () => {
    if (!isEditable) return;

    const selected = document.querySelectorAll('#productList input[type=checkbox]:checked');
    const products = Array.from(selected).map(cb => {
      const id = cb.dataset.id;
      const qty = document.querySelector(`#qty-${id}`).value;
      return { id, qty: Number(qty) };
    });

    if (products.length === 0) {
      alert('Выберите хотя бы один товар');
      return;
    }

    addBtn.disabled = true;
    try {
      const res = await fetch(`/api/collector/order/${orderId}/add-products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ products })
      });

      if (!res.ok) {
        alert('Не удалось добавить товары: ' + (await res.text()));
        return;
      }

      await loadOrderItems();
      document.querySelectorAll('#productList input[type=checkbox]').forEach(cb => { cb.checked = false; });
    } catch (err) {
      console.error('Ошибка добавления товаров:', err);
      alert('Ошибка соединения');
    } finally {
      if (isEditable) addBtn.disabled = false;
    }
  });

  // Поиск по списку товаров для добавления
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      const query = searchInput.value.trim().toLowerCase();
      document.querySelectorAll('#productList .catalog-item').forEach(row => {
        const name = (row.dataset.name || '').toLowerCase();
        row.hidden = query !== '' && !name.includes(query);
      });
    });
  }

  if (!isEditable) {
    lockEverything();
  }
});

function formatMoney(value) {
  return Number(value || 0).toFixed(2);
}

// Разметка цены: со скидкой — старая цена, новая цена и процент скидки
function priceHtml(basePrice, finalPrice, discount) {
  const base = Number(basePrice) || 0;
  const final = Number(finalPrice) || 0;
  const percent = Number(discount) || 0;
  const hasDiscount = percent > 0 && final < base;

  if (!hasDiscount) {
    return `<span class="price-regular">${formatMoney(base)} ₽</span>`;
  }

  return `
    <span class="price-old">${formatMoney(base)} ₽</span>
    <span class="price-new">${formatMoney(final)} ₽</span>
    <span class="price-discount">Скидка ${percent}%</span>
  `;
}

async function loadOrderItems() {
  const res = await fetch(`/api/collector/order/${orderId}/items`);
  const items = await res.json();
  const container = document.getElementById('orderItems');
  container.innerHTML = '';
  itemStates = new Map();
  orderItems = Array.isArray(items) ? items : [];

  if (orderItems.length === 0) {
    container.innerHTML = '<p>В заказе нет товаров.</p>';
    updateCompleteState();
    updateSummary();
    return;
  }

  orderItems.forEach((item, index) => {
    const key = `${item['id_Товара']}-${index}`;
    itemStates.set(key, null);

    const basePrice = Number(item['Цена']) || 0;
    const finalPrice = Number(item['Цена_со_скидкой'] ?? item['Цена']) || 0;
    const discount = Number(item['Размер_скидки']) || 0;
    const quantity = Number(item['Количество']) || 0;

    const div = document.createElement('div');
    div.classList.add('order-item');
    div.dataset.productId = item['id_Товара'];
    div.dataset.price = finalPrice;
    div.innerHTML = `
      <div class="item-status">
        <label class="mark-toggle done" title="Товар есть">
          <input type="checkbox" class="check-done">
          <span>✓</span>
        </label>
      </div>
      <div class="item-name">
        <strong>${item['Название'] || ''}</strong>
        <div class="item-prices">${priceHtml(basePrice, finalPrice, discount)}</div>
      </div>
      <div class="item-qty">Кол-во: <input type="number" value="${quantity}" min="0"></div>
      <div class="item-line-total">${formatMoney(finalPrice * quantity)} ₽</div>
      <div class="item-status">
        <label class="mark-toggle missing" title="Товара нет в наличии">
          <input type="checkbox" class="check-missing">
          <span>✕</span>
        </label>
      </div>
    `;

    const done = div.querySelector('.check-done');
    const missing = div.querySelector('.check-missing');
    const qtyInput = div.querySelector('.item-qty input');
    const lineTotal = div.querySelector('.item-line-total');

    if (!isEditable) {
      done.disabled = true;
      missing.disabled = true;
      qtyInput.disabled = true;
    }

    // Количество влияет на сумму по позиции и на итоговую панель
    qtyInput.addEventListener('input', () => {
      const qty = Math.max(0, Number(qtyInput.value) || 0);
      lineTotal.textContent = `${formatMoney(finalPrice * qty)} ₽`;
      updateSummary();
    });

    done.addEventListener('change', () => {
      if (done.checked) {
        missing.checked = false;
        itemStates.set(key, 'done');
        div.classList.add('completed');
        div.classList.remove('missing');
      } else {
        itemStates.set(key, null);
        div.classList.remove('completed');
      }
      updateCompleteState();
      updateSummary();
    });

    missing.addEventListener('change', () => {
      if (missing.checked) {
        done.checked = false;
        itemStates.set(key, 'missing');
        div.classList.add('missing');
        div.classList.remove('completed');
      } else {
        itemStates.set(key, null);
        div.classList.remove('missing');
      }
      updateCompleteState();
      updateSummary();
    });

    container.appendChild(div);
  });

  updateCompleteState();
  updateSummary();
}

// Панель заказа: количество, сумма со скидкой и размер скидки
function updateSummary() {
  const panel = document.getElementById('orderSummary');
  if (!panel) return;

  const rows = Array.from(document.querySelectorAll('#orderItems .order-item'));
  if (rows.length === 0) {
    panel.innerHTML = '';
    panel.hidden = true;
    return;
  }

  let units = 0;
  let total = 0;
  let baseTotal = 0;

  rows.forEach(row => {
    // Отмеченные как отсутствующие при завершении сборки удаляются из заказа
    if (row.classList.contains('missing')) return;

    const item = orderItems.find(i => Number(i['id_Товара']) === Number(row.dataset.productId));
    if (!item) return;

    const qty = Math.max(0, Number(row.querySelector('.item-qty input').value) || 0);
    const basePrice = Number(item['Цена']) || 0;
    const finalPrice = Number(item['Цена_со_скидкой'] ?? item['Цена']) || 0;

    units += qty;
    total += finalPrice * qty;
    baseTotal += basePrice * qty;
  });

  const discountSum = Math.round((baseTotal - total) * 100) / 100;
  const positions = rows.filter(row => !row.classList.contains('missing')).length;

  panel.hidden = false;
  panel.innerHTML = `
    <div class="summary-row">
      <span>Позиций в заказе</span>
      <span>${positions} · ${units} ед.</span>
    </div>
    <div class="summary-row">
      <span>Сумма без скидки</span>
      <span>${formatMoney(baseTotal)} ₽</span>
    </div>
    ${discountSum > 0 ? `
    <div class="summary-row summary-discount">
      <span>Скидка по акциям</span>
      <span>−${formatMoney(discountSum)} ₽</span>
    </div>` : ''}
    <div class="summary-row summary-total">
      <span>Итого к оплате</span>
      <span>${formatMoney(total)} ₽</span>
    </div>
  `;
}

function updateCompleteState() {
  const completeBtn = document.getElementById('completeOrderBtn');
  const hint = document.getElementById('collectHint');
  if (!completeBtn) return;

  const total = itemStates.size;
  const resolved = Array.from(itemStates.values()).filter(v => v !== null).length;
  const allResolved = total > 0 && resolved === total;

  completeBtn.disabled = !isEditable || !allResolved;
  completeBtn.title = completeBtn.disabled && isEditable
    ? 'Отметьте наличие или отсутствие каждого товара'
    : '';

  if (!hint) return;

  hint.classList.toggle('ready', isEditable && allResolved);

  if (!isEditable) {
    hint.textContent = 'Заказ недоступен для редактирования';
  } else if (total === 0) {
    hint.textContent = 'В заказе нет товаров';
  } else if (allResolved) {
    hint.textContent = 'Все позиции отмечены, можно завершить сборку';
  } else {
    hint.textContent = `Отметьте наличие или отсутствие каждого товара: ${resolved} из ${total}`;
  }
}

async function loadProductList() {
  const res = await fetch('/api/collector/products');
  const products = await res.json();
  const container = document.getElementById('productList');
  container.innerHTML = '';

  products.forEach(p => {
    const div = document.createElement('div');
    div.classList.add('catalog-item');
    div.dataset.name = p['Название_товара'] || '';

    const basePrice = Number(p['Цена']) || 0;
    const finalPrice = Number(p['Цена_со_скидкой'] ?? p['Цена']) || 0;
    const discount = Number(p['Размер_скидки']) || 0;

    div.innerHTML = `
      <input type="checkbox" data-id="${p['id_Товара']}">
      <div class="item-name">
        <strong>${p['Название_товара'] || ''}</strong>
        <div class="item-prices">${priceHtml(basePrice, finalPrice, discount)}</div>
      </div>
      <div class="item-qty"><input id="qty-${p['id_Товара']}" type="number" min="1" value="1"></div>
    `;

    if (!isEditable) {
      div.querySelectorAll('input').forEach(el => { el.disabled = true; });
    }

    container.appendChild(div);
  });
}

// Полностью блокирует редактирование, оставляя шапку активной
function lockEverything() {
  document.querySelectorAll('.container').forEach(container => {
    container.classList.add('locked');
    container.querySelectorAll('input, button').forEach(el => { el.disabled = true; });
  });

  const notice = document.getElementById('lockedNotice');
  if (notice) notice.hidden = false;

  const addBtn = document.getElementById('addProductsBtn');
  if (addBtn) addBtn.disabled = true;
}
