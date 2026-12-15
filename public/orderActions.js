// US9: отмена заказа покупателем, US10: повтор заказа из истории
// Делегирование событий: кнопки есть и на серверной странице деталей заказа,
// и в ленте истории профиля, которая строится скриптом уже после загрузки страницы.
document.addEventListener('click', (e) => {
  const repeatBtn = e.target.closest('[data-repeat-order]');
  if (repeatBtn) {
    e.preventDefault();
    e.stopPropagation();
    repeatOrder(repeatBtn);
    return;
  }

  const cancelBtn = e.target.closest('[data-cancel-order]');
  if (cancelBtn) {
    e.preventDefault();
    e.stopPropagation();
    cancelOrder(cancelBtn);
  }
});

// ---------- US10: повтор заказа ----------

async function repeatOrder(btn) {
  const orderId = btn.dataset.repeatOrder;
  if (!orderId || btn.disabled) return;

  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Добавляем…';

  try {
    // Сервер заменяет корзину товарами заказа по актуальным ценам
    const res = await fetch(`/api/orders/${orderId}/repeat`, { method: 'POST' });

    if (!res.ok) {
      showMessage(`Не удалось повторить заказ: ${await res.text()}`, 'error');
      btn.disabled = false;
      btn.textContent = originalText;
      return;
    }

    const data = await res.json();

    if (!data.added || data.added.length === 0) {
      showMessage('В этом заказе не осталось товаров, доступных к заказу.', 'error');
      btn.disabled = false;
      btn.textContent = originalText;
      return;
    }

    if (window.refreshCartIndicators) await window.refreshCartIndicators();

    let text = `Корзина заполнена товарами заказа: ${data.added.length}.`;
    if (data.skippedCount > 0) {
      text += ` Пропущено товаров, которых нет в каталоге: ${data.skippedCount}.`;
    }
    showMessage(text, 'success');

    // Переходим в корзину
    setTimeout(() => { window.location.href = '/cart'; }, 700);
  } catch (err) {
    console.error('Ошибка повторения заказа:', err);
    showMessage('Ошибка соединения с сервером.', 'error');
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

// ---------- US9: отмена заказа покупателем ----------

async function cancelOrder(btn) {
  const orderId = btn.dataset.cancelOrder;
  if (!orderId || btn.disabled) return;

  const confirmed = await askConfirmation(
    'Отменить заказ?',
    'Деньги и бонусы вернутся на ваш баланс. Отменить заказ можно только до начала сборки.'
  );

  // При отказе от подтверждения статус заказа не меняется
  if (!confirmed) return;

  btn.disabled = true;
  const originalText = btn.textContent;
  btn.textContent = 'Отменяем…';

  try {
    const res = await fetch(`/api/orders/${orderId}/cancel`, { method: 'POST' });

    if (!res.ok) {
      showMessage(`Не удалось отменить заказ: ${await res.text()}`, 'error');
      btn.disabled = false;
      btn.textContent = originalText;
      highlightAction(btn);
      return;
    }

    const data = await res.json();

    const text =
      `Заказ отменён. Возвращено на баланс: ${Number(data.refundMoney).toFixed(2)} ₽, ` +
      `бонусов: ${Number(data.refundBonus).toFixed(2)}.`;
    showMessage(text, 'success');

    // На странице деталей обновляем разметку на месте, без перезагрузки
    const isDetailsPage = !!document.getElementById('orderActionMessage');

    if (isDetailsPage) {
      updateDetailsAfterCancel(btn);
      // Прокручиваем к блоку действий и подсвечиваем его — как якорь
      highlightAction(document.querySelector('.order-actions') || btn);
    } else {
      // В ленте профиля просто перечитываем список
      setTimeout(() => { window.location.reload(); }, 1200);
    }
  } catch (err) {
    console.error('Ошибка отмены заказа:', err);
    showMessage('Ошибка соединения с сервером.', 'error');
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

// Обновляет статус на странице деталей и убирает кнопку отмены
function updateDetailsAfterCancel(btn) {
  const badge = document.querySelector('.order-summary .order-status-badge');
  if (badge) {
    badge.textContent = 'Отменён';
    badge.classList.remove('status-progress', 'status-done');
    badge.classList.add('status-cancelled');
  }

  // Кнопку отмены больше показывать нельзя
  btn.remove();

  // Блок отзыва становится доступен — подсказываем перезагрузить страницу
  const lockedReview = document.querySelector('.review-card.locked');
  if (lockedReview) {
    lockedReview.innerHTML = '<p>Заказ отменён. Обновите страницу, чтобы оставить отзыв.</p>';
  }
}

// Прокручивает элемент в зону видимости и на секунду подсвечивает
function highlightAction(element) {
  if (!element) return;

  element.classList.remove('is-highlighted');
  // Перезапуск анимации, если она уже играла
  void element.offsetWidth;

  element.scrollIntoView({ behavior: 'smooth', block: 'center' });
  element.classList.add('is-highlighted');

  setTimeout(() => element.classList.remove('is-highlighted'), 1600);
}

// ---------- Диалог подтверждения ----------

function askConfirmation(title, text) {
  return new Promise(resolve => {
    const previouslyFocused = document.activeElement;

    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';
    overlay.innerHTML = `
      <div class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">
        <h3 id="confirmTitle" class="confirm-title">${title}</h3>
        <p class="confirm-text">${text}</p>
        <div class="confirm-actions">
          <button type="button" class="confirm-btn confirm-cancel" data-confirm="no">Оставить заказ</button>
          <button type="button" class="confirm-btn confirm-ok" data-confirm="yes">Да, отменить</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const finish = (result) => {
      overlay.remove();
      document.removeEventListener('keydown', onKeyDown);
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
      resolve(result);
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape') finish(false);
    };

    overlay.addEventListener('click', (event) => {
      const button = event.target.closest('[data-confirm]');
      if (button) {
        finish(button.dataset.confirm === 'yes');
        return;
      }
      // Клик по затемнению закрывает диалог без изменений
      if (event.target === overlay) finish(false);
    });

    document.addEventListener('keydown', onKeyDown);

    const okButton = overlay.querySelector('[data-confirm="yes"]');
    if (okButton) okButton.focus();
  });
}

// Сообщение о результате: в деталях заказа — свой блок, иначе alert
function showMessage(text, type) {
  const box = document.getElementById('orderActionMessage');
  if (!box) {
    alert(text);
    return;
  }

  box.textContent = text;
  box.className = `order-action-message ${type === 'error' ? 'is-error' : 'is-success'}`;
  box.hidden = false;
}
