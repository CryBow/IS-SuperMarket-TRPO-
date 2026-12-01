window.addEventListener('DOMContentLoaded', async () => {
    // Данные профиля (адрес, баланс, бонусы) загружаются одним запросом ниже

    // Загрузка товаров из localStorage для оформления заказа
    const cartContainer = document.getElementById('checkout-items');
    const totalPriceDiv = document.getElementById('total-price');
    const submitBtn = document.getElementById('confirm-order-btn');
  
    // Корзина сохраняется в localStorage под ключом 'checkout_cart'
    const cart = JSON.parse(localStorage.getItem('checkout_cart')) || [];
    console.log('Корзина для оформления заказа:', cart);
  
    let total = 0;
    cartContainer.innerHTML = '';
  
    if (cart.length === 0) {
      cartContainer.innerHTML = '<p>Корзина пуста.</p>';
    } else {
      cart.forEach(item => {
        const price = Number(item.price);
        const basePrice = Number(item.basePrice ?? item.price);
        const discount = Number(item.discount) || 0;
        const hasDiscount = discount > 0 && basePrice > price;

        const itemTotal = price * item.quantity;
        total += itemTotal;

        const card = document.createElement('div');
        card.className = 'checkout-item';

        const priceHtml = hasDiscount
          ? `<p class="cart-price">Цена: <span class="old-price">${basePrice.toFixed(2)} ₽</span>
               <span class="new-price">${price.toFixed(2)} ₽</span></p>`
          : `<p>Цена: ${price.toFixed(2)} ₽</p>`;

        card.innerHTML = `
          ${hasDiscount ? `<div class="discount-badge">Скидка ${discount}%</div>` : ''}
          <img src="${item.image}" alt="${item.name}">
          <div class="info">
            <h2>${item.name}</h2>
            ${priceHtml}
            <p>Количество: ${item.quantity}</p>
            <p>Итого: ${itemTotal.toFixed(2)} ₽</p>
          </div>
        `;
        cartContainer.appendChild(card);
      });
    }
  
    totalPriceDiv.innerHTML = `<h2>Общая стоимость: ${total.toFixed(2)} ₽</h2>`;
  
    let userBalance = 0;
    let userBonuses = 0;
    let bonusUsed = 0;
    let bufferPayment = { bonusPayment: 0, balancePayment: 0 };

    const balanceAmount = document.getElementById('balance-amount');
    const balanceAfter = document.getElementById('balance-after');
    const bonusAmount = document.getElementById('bonus-amount');
    const bonusSlider = document.getElementById('bonus-slider');
    const bonusUsedSpan = document.getElementById('bonus-used');
    const finalPaymentSpan = document.getElementById('final-payment');
    const balanceHint = document.getElementById('balance-hint');

    // Единая точка пересчёта: вызывается при загрузке и при движении ползунка
    function updatePayment() {
      const maxBonus = Math.min(userBonuses, Math.floor(total / 2));
      if (parseInt(bonusSlider.value, 10) > maxBonus) {
        bonusSlider.value = String(maxBonus);
      }
      bonusUsed = parseInt(bonusSlider.value, 10) || 0;

      const toPay = Math.max(0, total - bonusUsed);
      const notEnough = userBalance < toPay;

      bonusUsedSpan.textContent = bonusUsed;
      finalPaymentSpan.textContent = `${toPay.toFixed(2)} ₽`;
      balanceAfter.textContent =
        `После оплаты: ${(userBalance - Math.min(userBalance, toPay)).toFixed(2)} ₽`;

      if (notEnough) {
        balanceHint.textContent = `Не хватает ${(toPay - userBalance).toFixed(2)} ₽ на балансе`;
      } 
      // else {
      //   balanceHint.textContent = `Спишется с баланса: ${toPay.toFixed(2)} ₽`;
      // }

      bufferPayment = { bonusPayment: bonusUsed, balancePayment: toPay };
    }

    try {
      const profileRes = await fetch('/api/profile');
      if (!profileRes.ok) {
        alert('Пользователь не авторизован! Перенаправляем на страницу входа.');
        window.location.href = '/login.html';
        return;
      }
      const user = await profileRes.json();
      document.getElementById('address').value = user['Адрес_доставки'] || user.address || '';
      userBalance = parseFloat(user['Баланс']) || 0;
      userBonuses = parseFloat(user['Баланс_баллов']) || 0;

      balanceAmount.textContent = `${userBalance.toFixed(2)} ₽`;
      bonusAmount.textContent = userBonuses;
      bonusSlider.max = Math.min(userBonuses, Math.floor(total / 2));
      bonusSlider.value = 0;

      updatePayment(); // инициализируем расчёт, даже если ползунок не трогали
    } catch (err) {
      console.error('Ошибка при загрузке профиля:', err);
      alert('Ошибка при загрузке данных профиля');
    }

    bonusSlider.addEventListener('input', updatePayment);



    // Обработчик кнопки "Оформить заказ"
    submitBtn.addEventListener('click', async () => {
      const address = document.getElementById('address').value.trim();
      if (!address) {
        alert('Адрес доставки не найден в профиле. Пожалуйста, обновите адрес в профиле.');
        return;
      }
      if (cart.length === 0) {
        alert('Корзина пуста!');
        return;
      }

      if (userBalance < Math.max(0, total - bonusUsed)) {
        alert('Недостаточно средств на балансе');
        return;
      }

      try {
        const response = await fetch('/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cart,
            address,
            bonusPayment: bufferPayment.bonusPayment
          })
        });

        if (!response.ok) {
          const errMsg = await response.text();
          alert('Ошибка при оформлении заказа: ' + errMsg);
          return;
        }

        const data = await response.json();
        alert(
          `Заказ №${data.orderId} оформлен!\n` +
          `Списано бонусов: ${data.bonusPayment}\n` +
          `Списано с баланса: ${data.balancePayment.toFixed(2)} ₽\n` +
          `Остаток на балансе: ${data.balance.toFixed(2)} ₽`
        );
        // Очищаем корзину: удаляем данные из localStorage и из куки
        localStorage.removeItem('checkout_cart');
        document.cookie = 'cart=; Max-Age=0; path=/;';
        window.location.href = '/profile';
      } catch (err) {
        console.error('Ошибка при создании заказа:', err);
        alert('Ошибка при оформлении заказа');
      }
    });
  });
  
  // Вспомогательная функция для чтения куки
  function getCookie(name) {
    const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
    return match ? decodeURIComponent(match[2]) : null;
  }
  