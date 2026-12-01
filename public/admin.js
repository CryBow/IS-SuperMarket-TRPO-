// Логика админ-панели: отзывы покупателей и управление акциями

document.addEventListener('DOMContentLoaded', async () => {
  const ok = await checkAdminAccess();
  if (!ok) return;

  await loadReviews();
  await loadPromotions();
  await loadProductsToSelect();

  const form = document.getElementById('promotionForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const body = {
      title: form.title.value.trim(),
      productId: form.productId.value,
      discount: Number(form.discount.value),
      startDate: form.startDate.value,
      endDate: form.endDate.value
    };

    if (!body.title) {
      alert('Укажите название акции');
      return;
    }
    if (!Number.isInteger(body.discount) || body.discount < 1 || body.discount > 99) {
      alert('Размер скидки должен быть от 1 до 99%');
      return;
    }
    if (!body.startDate || !body.endDate) {
      alert('Укажите даты начала и окончания');
      return;
    }
    if (new Date(body.endDate) <= new Date(body.startDate)) {
      alert('Дата окончания должна быть позже даты начала');
      return;
    }

    try {
      const res = await fetch('/api/admin/promotions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (!res.ok) {
        alert('Не удалось создать акцию: ' + (await res.text()));
        return;
      }

      form.reset();
      await loadPromotions();
    } catch (err) {
      console.error('Ошибка создания акции:', err);
      alert('Ошибка соединения');
    }
  });
});

// Проверка, что пользователь авторизован как администратор
async function checkAdminAccess() {
  try {
    const res = await fetch('/api/employee/profile');
    if (res.status === 401) {
      window.location.href = '/employeeLogin';
      return false;
    }
    if (!res.ok) return false;

    const profile = await res.json();
    const roles = profile.Роли || [];
    if (!roles.includes('Администратор')) {
      alert('У вас нет доступа к панели администратора');
      window.location.href = '/employeeForm';
      return false;
    }
    return true;
  } catch (err) {
    console.error('Ошибка проверки доступа:', err);
    return false;
  }
}

function reviewStatus(ответ) {
  return ответ ? 'Опубликован' : 'На проверке';
}

async function loadReviews() {
  const container = document.getElementById('reviewsList');
  try {
    const res = await fetch('/api/admin/reviews');
    if (!res.ok) {
      container.innerHTML = '<p>Не удалось загрузить отзывы.</p>';
      return;
    }

    const reviews = await res.json();
    container.innerHTML = '';

    if (reviews.length === 0) {
      container.innerHTML = '<p>Пока нет отзывов.</p>';
      return;
    }

    reviews.forEach(r => {
      const div = document.createElement('div');
      div.className = 'review-card';
      if (r.ответ) div.classList.add('answered');

      const bodyId = `review-body-${r.id}`;
      const status = reviewStatus(r.ответ);
      const statusClass = r.ответ ? 'published' : 'pending';

      div.innerHTML = `
        <div class="review-header" data-target="${bodyId}">
          <div class="review-header-main">
            <strong>Заказ #${r.orderId}</strong>
            <span class="review-status ${statusClass}">${status}</span>
          </div>
          <div class="rating-result">
            ${[1, 2, 3, 4, 5].map(i => `<span class="${i <= r.оценка ? 'active' : ''}">★</span>`).join('')}
          </div>
        </div>
        <div class="review-body" id="${bodyId}">
          <p class="review-date">${r.дата ? new Date(r.дата).toLocaleString() : ''}</p>
          <p class="review-text">${r.текст}</p>
          ${r.ответ
            ? `<p class="review-answer"><strong>Ваш ответ:</strong> ${r.ответ}</p>`
            : `<textarea placeholder="Ответ администратора..."></textarea>
               <button type="button" class="send-response-btn">Отправить ответ</button>`}
        </div>
      `;

      const header = div.querySelector('.review-header');
      header.addEventListener('click', () => {
        div.querySelector('.review-body').classList.toggle('open');
      });

      const sendBtn = div.querySelector('.send-response-btn');
      if (sendBtn) {
        sendBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          sendResponse(r.id, sendBtn);
        });
      }

      container.appendChild(div);
    });
  } catch (err) {
    console.error('Ошибка загрузки отзывов:', err);
    container.innerHTML = '<p>Ошибка загрузки отзывов.</p>';
  }
}

async function sendResponse(id, btn) {
  const textarea = btn.previousElementSibling;
  const text = textarea.value.trim();
  if (!text) {
    alert('Введите текст ответа');
    return;
  }

  btn.disabled = true;
  try {
    const res = await fetch('/api/admin/reviews/' + id, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ответ: text })
    });

    if (!res.ok) {
      alert('Не удалось отправить ответ: ' + (await res.text()));
      btn.disabled = false;
      return;
    }

    await loadReviews();
  } catch (err) {
    console.error('Ошибка отправки ответа:', err);
    alert('Ошибка соединения');
    btn.disabled = false;
  }
}

async function loadProductsToSelect() {
  try {
    const res = await fetch('/api/products/names');
    if (!res.ok) return;
    const products = await res.json();
    const select = document.getElementById('productSelect');
    select.innerHTML = products
      .map(p => `<option value="${p.id}">${p.name}</option>`)
      .join('');
  } catch (err) {
    console.error('Ошибка загрузки списка товаров:', err);
  }
}

function promoStatusClass(status) {
  if (status === 'Активна') return 'active';
  if (status === 'Запланирована') return 'planned';
  return 'finished';
}

async function loadPromotions() {
  const container = document.getElementById('promotionsList');
  try {
    const res = await fetch('/api/admin/promotions');
    if (!res.ok) {
      container.innerHTML = '<p>Не удалось загрузить акции.</p>';
      return;
    }

    const promos = await res.json();

    if (promos.length === 0) {
      container.innerHTML = '<p>Акций пока нет.</p>';
      return;
    }

    container.innerHTML = promos.map(p => `
      <div class="promo-card">
        <div class="promo-header">
          <strong>${p.title}</strong>
          <span class="promo-status ${promoStatusClass(p.status)}">${p.status}</span>
        </div>
        <div class="promo-info">
          ${p.product} — скидка ${p.discount}%
        </div>
        <div class="promo-dates">
          ${new Date(p.start).toLocaleString()} — ${new Date(p.end).toLocaleString()}
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error('Ошибка загрузки акций:', err);
    container.innerHTML = '<p>Ошибка загрузки акций.</p>';
  }
}
