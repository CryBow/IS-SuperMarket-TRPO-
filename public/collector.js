// Цвет овала статуса: зелёный — выполнено, красный — отменён, оранжевый — в работе
function getStatusClass(status) {
  switch (status) {
    case 'Собран':
    case 'В пути':
    case 'Доставлен':
      return 'status-green';
    case 'Отменён':
      return 'status-red';
    case 'В сборке':
    case 'Оформлен':
    default:
      return 'status-orange';
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const ordersContainer = document.getElementById('ordersContainer');
  const response = await fetch('/api/collector/orders');
  const orders = await response.json();

  if (!Array.isArray(orders) || orders.length === 0) {
    ordersContainer.innerHTML = '<p class="empty-orders">Заказов пока нет.</p>';
    return;
  }

  // Порядок задаёт сервер: сначала "Оформлен"/"В сборке", затем остальные по времени.
  orders.forEach(order => {
    const statusClass = getStatusClass(order.Статус_заказа);

    const card = document.createElement('div');
    card.classList.add('order-card');
    if (statusClass === 'status-green') card.classList.add('collected');
    if (statusClass === 'status-red') card.classList.add('cancelled');
    if (statusClass === 'status-orange') card.classList.add('pending');

    card.innerHTML = `
      <div class="order-left">
        <div>Заказ №${order.id_Заказа}</div>
        <div>Создан: ${new Date(order.Дата_создания).toLocaleString()}</div>
      </div>
      <div class="order-status ${statusClass}">
        ${order.Статус_заказа}
      </div>
    `;

    card.addEventListener('click', () => {
      window.location.href = `/order-collect.html?id=${order.id_Заказа}`;
    });

    ordersContainer.appendChild(card);
  });
});
