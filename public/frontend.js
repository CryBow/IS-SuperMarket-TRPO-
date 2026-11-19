document.addEventListener('DOMContentLoaded', () => {
    const checkoutBtn = document.getElementById("checkout-btn");
    if (checkoutBtn) {
        checkoutBtn.addEventListener("click", () => {
            fetch("/checkout")
                .then(response => response.text())
                .then(html => {
                    document.open();
                    document.write(html);
                    document.close();
                });
        });
    }

    const ordersBtn = document.getElementById("orders-btn");
    if (ordersBtn) {
        ordersBtn.addEventListener("click", () => {
            fetch("/orders")
                .then(response => response.text())
                .then(html => {
                    document.open();
                    document.write(html);
                    document.close();
                });
        });
    }

    const statsBtn = document.getElementById("stats-btn");
    if (statsBtn) {
        statsBtn.addEventListener("click", () => {
            window.location.href = "/";
        });
    }

    // Обработчики кнопок "Добавить в корзину"
    document.querySelectorAll('.add-to-cart-btn').forEach(button => {
        button.addEventListener('click', async () => {
            const productId = button.dataset.id;
            const productName = button.dataset.name;
            const productPrice = parseFloat(button.dataset.price);
            const productImage = button.dataset.image;

            await fetch('/add-to-cart', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    product: {
                        id: productId,
                        name: productName,
                        price: productPrice,
                        image: productImage
                    }
                })
            });

            alert('Товар добавлен в корзину');
        });
    });

    // Авторизация
    (async () => {
        const loginSection = document.querySelector('.login-section');
        const loginBtn = document.getElementById('login-btn');
        if (!loginSection || !loginBtn) return;

        try {
            const res = await fetch('/api/session-info');
            const data = await res.json();

            if (data.authorized) {
                loginSection.querySelector('p').textContent = `Вы успешно авторизовались`;
                loginBtn.textContent = 'Вы вошли';
                loginBtn.style.backgroundColor = '#4CAF50';
                loginBtn.disabled = true;
            }
        } catch (err) {
            console.error('Ошибка получения данных о сессии:', err);
        }
    })();

    // Загрузка акционных товаров
    loadSalesProducts();
});

async function loadSalesProducts() {
    console.log("Загрузка акционных товаров...");
    try {
        const res = await fetch('/api/discount-products');
        const products = await res.json();

        const container = document.getElementById('saleCardsContainer');
        if (!container) {
            console.warn('Элемент #saleCardsContainer не найден на странице');
            return;
        }

        container.innerHTML = '';

        products.forEach(product => {
            const discountedPrice = (product.Цена * (1 - product.Размер_скидки / 100)).toFixed(2);

            const card = document.createElement('div');
            card.className = 'sale-card';
            card.innerHTML = `
                <img src="/${product.Изображение}" alt="${product.Название_товара}">
                <h3>${product.Название_товара}</h3>
                <div class="original-price">${product.Цена} ₽</div>
                <div class="discount-price">${discountedPrice} ₽</div>
            `;
            container.appendChild(card);
        });

        console.log('Акционные товары успешно загружены:', products);
    } catch (err) {
        console.error('Ошибка загрузки акционных товаров:', err);
    }
}
