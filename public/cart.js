window.addEventListener('DOMContentLoaded', async () => {
  const cartContainer = document.getElementById('cart-items');
  const totalPriceDiv = document.getElementById('total-price');

  // Последняя загруженная корзина с актуальными ценами (с учётом акций)
  let currentCart = [];

  async function loadCart() {
    try {
      const response = await fetch('/get-cart');
      const cart = await response.json();
      currentCart = cart;
      console.log('Данные корзины:', cart);

      // Держим localStorage в актуальном состоянии (в т.ч. после повтора заказа)
      localStorage.setItem('checkout_cart', JSON.stringify(cart));

      let total = 0;

      cartContainer.innerHTML = '';

      if (cart.length === 0) {
        const noProductsMessage = document.createElement('p');
        noProductsMessage.textContent = "Корзина пуста.";
        cartContainer.appendChild(noProductsMessage);
      }

      cart.forEach(item => {
        const price = Number(item.price);
        const basePrice = Number(item.basePrice ?? item.price);
        const discount = Number(item.discount) || 0;
        const hasDiscount = discount > 0 && basePrice > price;

        const itemTotal = price * item.quantity;
        total += itemTotal;

        const card = document.createElement('div');
        card.className = 'cart-item';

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
            <button class="remove-btn" data-id="${item.id}">&times;</button>
          `;

        // Добавляем обработчик для удаления товара
        card.querySelector('.remove-btn').addEventListener('click', async (e) => {
          const productId = e.target.getAttribute('data-id');
          console.log('Удаляем товар с ID:', productId);

          const delRes = await fetch('/remove-from-cart', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productId })
          });

          if (!delRes.ok) {
            alert('Не удалось удалить товар');
            return;
          }

          // Перезагружаем корзину
          loadCart();
        });

        cartContainer.appendChild(card);
      });

      totalPriceDiv.innerHTML = `<h2>Общая стоимость: ${total.toFixed(2)} ₽</h2>`;
    } catch (err) {
      console.error('Ошибка при загрузке корзины:', err);
    }
  }

  loadCart();

  // Оформление заказа: передаём корзину с актуальными ценами
  const checkoutBtn = document.querySelector('.checkout-btn');
  if (checkoutBtn) {
    checkoutBtn.addEventListener('click', async () => {
      console.log('Нажата кнопка Оформить заказ');

      if (!currentCart || currentCart.length === 0) {
        alert('Корзина пуста');
        return;
      }

      try {
        // Проверяем авторизацию через сессию
        const response = await fetch('/api/check-auth');
        const data = await response.json();

        if (!data.authenticated) {
          alert('Пожалуйста, авторизуйтесь');
          window.location.href = '/login';
          return;
        }

        localStorage.setItem('checkout_cart', JSON.stringify(currentCart));
        window.location.href = '/checkout.html';
      } catch (error) {
        console.error('Ошибка при проверке авторизации:', error);
      }
    });
  }
});


function updateTotalPrice() {
  fetch('/get-cart')
    .then(res => res.json())
    .then(cart => {
      let total = 0;
      cart.forEach(item => {
        total += Number(item.price) * item.quantity;
      });
      document.getElementById('total-price').innerHTML = `<h2>Общая стоимость: ${total.toFixed(2)} ₽</h2>`;
    });
}
