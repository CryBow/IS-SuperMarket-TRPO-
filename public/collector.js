function getStatusClass(status) {
  switch (status) {
    case 'Собран':
    case 'В пути':
    case 'Доставлен':
      return 'status-green';
    case 'Отменён':
      return 'status-red';
    case 'В сборке':
    default:
      return 'status-orange';
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const ordersContainer = document.getElementById('ordersContainer');
  const response = await fetch('/api/collector/orders');
  const orders = await response.json();

  orders.forEach(order => {
    const statusClass = getStatusClass(order.Статус_заказа);


   const card = document.createElement('div');
    card.classList.add('order-card');
    if (statusClass === 'status-green') card.classList.add('collected');
    if (statusClass === 'status-red') card.classList.add('cancelled');
    card.innerHTML = `
      <div class="order-left">
        <div>Заказ №${order.id_Заказа}</div>
        <div>Создан: ${new Date(order.Дата_создания).toLocaleString()}</div>
      </div>
      <div class="order-status ${order.Статус_заказа === 'Собран' ? 'collected' : ''}">
        ${order.Статус_заказа}
      </div>
    `;

    card.addEventListener('click', () => {
      window.location.href = `/order-collect.html?id=${order.id_Заказа}`;
    });

    if (order.Статус_заказа === 'Собран' || order.Статус_заказа === 'В пути' || order.Статус_заказа === 'Доставлен') {
      ordersContainer.appendChild(card);
    } else {
      ordersContainer.prepend(card);
    }
  });
});
