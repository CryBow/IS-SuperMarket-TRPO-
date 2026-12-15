window.addEventListener('DOMContentLoaded', async () => {
    // При загрузке страницы пытаемся загрузить данные профиля
    try {
      const res = await fetch('/api/profile');
      if (!res.ok) {
        alert('Пользователь не авторизован! Перенаправляем на страницу входа.');
        window.location.href = '/login';
        return;
      }
      const user = await res.json();
      console.log('Данные профиля:', user);
  
      // Заполняем поля формы данными пользователя.
      document.getElementById('email').value = user.email || user.email || '';
      document.getElementById('first-name').value = user["Имя"] || user.firstName || '';
      document.getElementById('last-name').value = user["Фамилия"] || user.lastName || '';
      document.getElementById('middle-name').value = user["Отчество"] || user.middleName || '';
      document.getElementById('gender').value = user["Пол"] || user.gender || '';
      document.getElementById('phone').value = user["Телефон"] || user.phone || '';
      document.getElementById('address').value = user["Адрес_доставки"] || user.address || '';
  
      // if (user["Дата_Рождения"] || user.birthDate) {
      //   const isoDate = user["Дата_Рождения"] || user.birthDate;
      //   let d = new Date(isoDate);
      //   const formattedDate = d.toLocaleDateString('en-CA');
      //   document.getElementById('birth-date').value = formattedDate;

      // }
      document.getElementById('profile-password').value = '';
      
      const balanceSpan = document.getElementById('balance-amount');
      const bonusSpan = document.getElementById('bonus-amount');

      balanceSpan.textContent = parseFloat(user.Баланс).toFixed(2);
      bonusSpan.textContent = parseFloat(user.Баланс_баллов).toFixed(2);

    // Обработчик для кнопки «Пополнить»
    document.getElementById('top-up-btn').addEventListener('click', () => {
      window.location.href = '/balance.html';
    });

    } catch (err) {
      console.error('Ошибка при загрузке профиля:', err);
      alert('Ошибка при загрузке профиля');
    }
  
    const profileForm = document.getElementById('update-btn');
    const logoutBtn = document.getElementById('logout-btn');
    
    // Обработчик отправки формы "Обновить данные"
    if (profileForm) {
      profileForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const firstName = document.getElementById('first-name').value.trim();
        const lastName = document.getElementById('last-name').value.trim();
        const middleName = document.getElementById('middle-name').value.trim();
        const gender = document.getElementById('gender').value;
        const phone = document.getElementById('phone').value.trim();
        const address = document.getElementById('address').value.trim();
        // const birthDate = document.getElementById('birth-date').value.trim();
        const password = document.getElementById('profile-password').value.trim();
  
        const email = document.getElementById('email').value; 
  
        // Проверяем, что все обязательные поля заполнены
        if (!firstName || !lastName || !gender || !phone || !address || !birthDate || !password) {
          alert('Пожалуйста, заполните все обязательные поля');
          return;
        }
  
        try {
          const response = await fetch('/update-profile', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // Отправляем обновленные данные; 
            body: JSON.stringify({ firstName, lastName, middleName, gender, phone, address, birthDate, password })
          });
          if (!response.ok) {
            const errMsg = await response.text();
            alert('Ошибка при обновлении данных: ' + errMsg);
            return;
          }
          alert('Данные профиля успешно обновлены');
          fetch("/profile")
        } catch (err) {
          console.error('Ошибка при отправке данных профиля:', err);
          alert('Ошибка при обновлении данных');
        }
      });
    }
  
    // Обработчик кнопки "Выйти"
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async () => {
        try {
          const response = await fetch('/logout');
          if (response.ok) {
            alert('Вы успешно вышли');
            window.location.href = '/';
          } else {
            alert('Ошибка при выходе');
          }
        } catch (err) {
          console.error('Ошибка при выходе:', err);
          alert('Ошибка при выходе');
        }
      });
    }
    loadOrders();
    loadMyReviews();
});


// Цвет статуса заказа: жёлтый в работе, зелёный доставлен, красный отменён
function orderStatusClass(status) {
  if (status === 'Доставлен') return 'status-done';
  if (status === 'Отменён') return 'status-cancelled';
  return 'status-progress';
}

// Бейдж состояния отзыва в ленте заказов
function reviewBadge(order) {
  const hasReview = Number(order.review_count) > 0;
  const finished = order.Статус_заказа === 'Доставлен' || order.Статус_заказа === 'Отменён';

  if (!finished) return '';

  if (!hasReview) {
    return '<span class="review-badge review-needed">Оставьте отзыв</span>';
  }

  if (!order.review_answered) {
    return '<span class="review-badge review-pending">Отзыв на рассмотрении</span>';
  }

  return '<span class="review-badge review-published">Отзыв опубликован</span>';
}

// Функция загрузки истории заказов
async function loadOrders() {
    try {
      const res = await fetch('/api/profile-orders');
      if (!res.ok) {
        console.error('Не удалось загрузить историю заказов');
        return;
      }
      const orders = await res.json();
      console.log('История заказов:', orders);
      const ordersContainer = document.getElementById('order-history');
      ordersContainer.innerHTML = '';
  
      if (orders.length === 0) {
        ordersContainer.innerHTML = '<p>Заказов не найдено.</p>';
      } else {
        orders.forEach(order => {
          const orderCard = document.createElement('div');
          orderCard.className = 'order-card';
          orderCard.innerHTML = `
            <div class="order-card-header">
              <p class="order-number"><strong>Заказ №${order.id_Заказа}</strong></p>
              <span class="order-status-badge ${orderStatusClass(order.Статус_заказа)}">${order.Статус_заказа}</span>
            </div>
            <p><strong>Дата создания:</strong> ${new Date(order.Дата_создания).toLocaleString()}</p>
            <p><strong>Сумма:</strong> ${Number(order.Стоимость_заказа).toFixed(2)} ₽</p>
            <p><strong>Количество позиций:</strong> ${order.total_items}</p>
            ${reviewBadge(order)}
            <div class="order-card-actions">
              <button type="button" class="order-action-btn repeat-btn"
                      data-repeat-order="${order.id_Заказа}">Повторить заказ</button>
              ${order.Статус_заказа === 'Оформлен' ? `
                <button type="button" class="order-action-btn cancel-btn"
                        data-cancel-order="${order.id_Заказа}">Отменить заказ</button>
              ` : ''}
            </div>
          `;

          orderCard.addEventListener('click', (e) => {
            // Кнопки действий обрабатываются отдельно — не открываем детали заказа
            if (e.target.closest('.order-action-btn')) return;
            window.location.href = `/order-details/${order.id_Заказа}`;
          });
          
          ordersContainer.appendChild(orderCard);
        });
      }
    } catch (err) {
      console.error('Ошибка загрузки истории заказов:', err);
    }
  }

// Функция загрузки отзывов покупателя
async function loadMyReviews() {
  const container = document.getElementById('my-reviews-list');
  if (!container) return;

  try {
    const res = await fetch('/api/my-reviews');
    if (!res.ok) {
      container.innerHTML = '<p>Не удалось загрузить отзывы.</p>';
      return;
    }

    const reviews = await res.json();
    container.innerHTML = '';

    if (reviews.length === 0) {
      container.innerHTML = '<p>Вы пока не оставляли отзывов.</p>';
      return;
    }

    reviews.forEach(r => {
      const card = document.createElement('div');
      card.className = 'my-review-card';

      const stars = [1, 2, 3, 4, 5]
        .map(i => `<span class="review-star ${i <= r.оценка ? 'filled' : ''}">${i <= r.оценка ? '★' : '☆'}</span>`)
        .join('');

      const statusClass = r.status === 'Опубликован' ? 'published' : 'pending';

      card.innerHTML = `
        <div class="my-review-header">
          <strong>Заказ №${r.orderId}</strong>
          <span class="review-badge ${statusClass}">${r.status}</span>
        </div>
        <div class="my-review-stars">${stars}</div>
        <p class="my-review-text">${r.текст}</p>
        <div class="my-review-answer">
          ${r.ответ
            ? `<strong>Ответ администратора:</strong> ${r.ответ}`
            : 'Администратор пока не ответил.'}
        </div>
      `;

      card.addEventListener('click', () => {
        window.location.href = `/order-details/${r.orderId}`;
      });

      container.appendChild(card);
    });
  } catch (err) {
    console.error('Ошибка загрузки отзывов:', err);
    container.innerHTML = '<p>Ошибка загрузки отзывов.</p>';
  }
}

  