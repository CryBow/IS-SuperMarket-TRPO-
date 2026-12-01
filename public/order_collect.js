const urlParams = new URLSearchParams(window.location.search);
const orderId = urlParams.get('id');

// Редактировать заказ можно только пока он не собран
const EDITABLE_STATUSES = ['Оформлен', 'В сборке'];

let isEditable = false;
let itemStates = new Map();

document.addEventListener('DOMContentLoaded', async () => {
  const titleEl = document.getElementById('orderTitle');
  const statusEl = document.getElementById('orderStatus');
  const customerCard = document.getElementById('customerCard');
  const completeBtn = document.getElementById('completeOrderBtn');
  const addBtn = document.getElementById('addProductsBtn');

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
    } catch (err) {
      console.error('Ошибка добавления товаров:', err);
      alert('Ошибка соединения');
    } finally {
      if (isEditable) addBtn.disabled = false;
    }
  });

  if (!isEditable) {
    lockEverything();
  }
});

async function loadOrderItems() {
  const res = await fetch(`/api/collector/order/${orderId}/items`);
  const items = await res.json();
  const container = document.getElementById('orderItems');
  container.innerHTML = '';
  itemStates = new Map();

  if (!Array.isArray(items) || items.length === 0) {
    container.innerHTML = '<p>В заказе нет товаров.</p>';
    updateCompleteState();
    return;
  }

  items.forEach((item, index) => {
    const key = `${item['id_Товара']}-${index}`;
    itemStates.set(key, null);

    const div = document.createElement('div');
    div.classList.add('order-item');
    div.dataset.productId = item['id_Товара'];
    div.innerHTML = `
      <div class="item-status">
        <label class="mark-toggle done" title="Товар есть">
          <input type="checkbox" class="check-done">
          <span>✓</span>
        </label>
      </div>
      <div class="item-name"><strong>${item['Название'] || ''}</strong></div>
      <div class="item-qty">Кол-во: <input type="number" value="${item['Количество'] || 0}" min="0"></div>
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

    if (!isEditable) {
      done.disabled = true;
      missing.disabled = true;
      qtyInput.disabled = true;
    }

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
    });

    container.appendChild(div);
  });

  updateCompleteState();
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

    div.innerHTML = `
      <input type="checkbox" data-id="${p['id_Товара']}">
      <div class="item-name"><strong>${p['Название_товара'] || ''}</strong></div>
      <div class="item-price">${p['Цена']} ₽</div>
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
