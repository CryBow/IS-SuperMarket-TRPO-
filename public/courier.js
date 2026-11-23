document.addEventListener("DOMContentLoaded", () => {
    loadOrders();
});

async function loadOrders() {
    const res = await fetch('/api/courier/orders');
    const orders = await res.json();

    const container = document.getElementById("orders-container");
    container.innerHTML = "";

    // Сначала активные
    const activeOrders = orders.filter(o => o.Статус_заказа !== 'Доставлен' && o.Статус_заказа !== 'Отменён');
    const inactiveOrders = orders.filter(o => o.Статус_заказа === 'Доставлен' || o.Статус_заказа === 'Отменён');

    [...activeOrders, ...inactiveOrders].forEach(order => {
        const card = document.createElement("div");
        card.className = "card";
        if (order.Статус_заказа === "Доставлен" || order.Статус_заказа === "Отменён") {
            card.style.opacity = 0.5;
        }

        card.innerHTML = `
            <h2>Информация о заказе</h2>
            <p><strong>Имя:</strong> ${order.Имя} ${order.Фамилия}</p>
            <p><strong>Телефон:</strong> ${order.Телефон}</p>
            <p><strong>Адрес доставки:</strong> ${order.Адрес_доставки}</p>
            <div class="status-buttons-card">
                <div class="button-group" data-id="${order.id_Заказа}" data-status="${order.Статус_заказа}">
                    ${getButtonsHTML(order.Статус_заказа)}
                </div>
            </div>
        `;

        container.appendChild(card);
        setEventListeners(card);
    });
}

function getButtonsHTML(status) {
    if (status === "Собран") {
        return `
            <button class="btn-status btn-green btn-received">Заказ получен</button>
            <button class="btn-status btn-red btn-cancel">Отменить заказ</button>
        `;
    } else if (status === "В пути") {
        return `
            <button class="btn-status btn-green btn-delivered">Заказ доставлен</button>
            <button class="btn-status btn-red btn-cancel">Отменить заказ</button>
        `;
    } else {
        return `
            <button class="btn-status" disabled>Завершён</button>
            <button class="btn-status" disabled>Отменить</button>
        `;
    }
}

function setEventListeners(card) {
    const group = card.querySelector(".button-group");
    const orderId = group.dataset.id;

    const receivedBtn = card.querySelector(".btn-received");
    if (receivedBtn) {
        receivedBtn.addEventListener("click", () => {
            updateStatus(orderId, "В пути");
        });
    }

    const deliveredBtn = card.querySelector(".btn-delivered");
    if (deliveredBtn) {
        deliveredBtn.addEventListener("click", () => {
            updateStatus(orderId, "Доставлен");
        });
    }

    const cancelBtn = card.querySelector(".btn-cancel");
    if (cancelBtn) {
        cancelBtn.addEventListener("click", () => {
            updateStatus(orderId, "Отменён");
        });
    }
}

async function updateStatus(orderId, newStatus) {
    
     if (!orderId) {
        console.error("❌ orderId не передан!");
        return;
    }

    await fetch(`/api/courier/orders/${orderId}/status`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus })
    });
    loadOrders(); // перезагрузить список
}
