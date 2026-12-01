document.addEventListener('DOMContentLoaded', () => {

    const cartItems = {}; // { id_Товара: количество }

    function loadCategories() {
        fetch('/api/categories')
            .then(response => response.json())
            .then(categories => {
                const categorySelect = document.querySelector('#category-select');
                categorySelect.innerHTML = '';
                const defaultOption = document.createElement('option');
                defaultOption.value = '';
                defaultOption.textContent = 'Категории';
                categorySelect.appendChild(defaultOption);

                categories.forEach(category => {
                    const option = document.createElement('option');
                    option.value = category;
                    option.textContent = category;
                    categorySelect.appendChild(option);
                });
            })
            .catch(err => console.error('Ошибка при загрузке категорий:', err));
    }

    function createQuantityControls(product, container) {
    const controls = document.createElement('div');
    controls.className = 'quantity-controls';

    const btnMinus = document.createElement('button');
    btnMinus.textContent = '-';
    btnMinus.className = 'btn-minus';
    Object.assign(btnMinus.style, {
        backgroundColor: '#dc3545',
        color: 'white',
        border: 'none',
        borderRadius: '4px',
        padding: '4px 10px',
        cursor: 'pointer',
        fontSize: '16px'
    });

    const quantitySpan = document.createElement('span');
    quantitySpan.textContent = cartItems[product.id_Товара] || 1;
    Object.assign(quantitySpan.style, {
        margin: '0 10px',
        minWidth: '30px',
        textAlign: 'center',
        fontWeight: 'bold'
    });

    const btnPlus = document.createElement('button');
    btnPlus.textContent = '+';
    btnPlus.className = 'btn-plus';
    Object.assign(btnPlus.style, {
        backgroundColor: '#28a745',
        color: 'white',
        border: 'none',
        borderRadius: '4px',
        padding: '4px 10px',
        cursor: 'pointer',
        fontSize: '16px'
    });

    controls.appendChild(btnMinus);
    controls.appendChild(quantitySpan);
    controls.appendChild(btnPlus);

    // - обработчик
    btnMinus.addEventListener('click', e => {
        e.stopPropagation();
        const productId = product.id_Товара;
        const newQty = (cartItems[productId] || 1) - 1;

        if (newQty <= 0) {
            fetch('/remove-from-cart', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ productId })
            })
            .then(response => {
                if (!response.ok) throw new Error('Ошибка удаления');
                delete cartItems[productId];
                container.innerHTML = `<button class="add-to-cart-btn">Добавить в корзину</button>`;
                addAddToCartHandler(container.querySelector('.add-to-cart-btn'), product, container);
            })
            .catch(err => alert(err.message));
        } else {
            fetch('/update-cart', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ productId, quantity: newQty })
            })
            .then(response => {
                if (!response.ok) throw new Error('Ошибка обновления корзины');
                cartItems[productId] = newQty;
                quantitySpan.textContent = newQty;
            })
            .catch(err => alert(err.message));
        }
    });

    // + обработчик
    btnPlus.addEventListener('click', e => {
        e.stopPropagation();
        const productId = product.id_Товара;
        const newQty = (cartItems[productId] || 1) + 1;

        fetch('/update-cart', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productId, quantity: newQty })
        })
        .then(response => {
            if (!response.ok) throw new Error('Ошибка обновления корзины');
            cartItems[productId] = newQty;
            quantitySpan.textContent = newQty;
        })
        .catch(err => alert(err.message));
    });

    return controls;
}


    function addAddToCartHandler(button, product, container) {
        button.addEventListener('click', e => {
            e.stopPropagation();
            button.disabled = true;

            const productData = {
                id: product.id_Товара,
                name: product['Название_товара'],
                price: Number(product['Цена_со_скидкой'] ?? product['Цена']),
                image: product['Изображение'],
                category: product['Категория']
            };

            fetch('/add-to-cart', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ product: productData })
            })
            .then(response => {
                button.disabled = false;
                if (!response.ok) {
                    return response.text().then(text => { throw new Error(text); });
                }
                return response.json();
            })
            .then(data => {
                cartItems[product.id_Товара] = 1;
                container.innerHTML = '';
                container.appendChild(createQuantityControls(product, container));
            })
            .catch(err => {
                button.disabled = false;
                alert('Не удалось добавить товар в корзину.');
                console.error(err);
            });
        });
    }

    function loadProducts(search = '', sort = 'none', category = 'none') {
    if (category === 'none') category = '';
    const url = `/api/products?search=${encodeURIComponent(search)}&sort=${encodeURIComponent(sort)}&category=${encodeURIComponent(category)}`;

    // "Костыль" — запасы для первых 6 товаров
    const stockValues = [50, 45, 47, 49, 42, 41];

    fetch(url)
        .then(response => response.json())
        .then(products => {
            const container = document.querySelector('.product-grid');
            container.innerHTML = '';

            if (products.length === 0) {
                container.innerHTML = '<p>Нет товаров для отображения.</p>';
                return;
            }

            products.forEach((product, index) => {
                const card = document.createElement('div');
                card.className = 'product-card';

                // Получаем количество на складе из массива или 0, если больше 6 товаров
                const stock = index < stockValues.length ? stockValues[index] : 0;

                const basePrice = Number(product['Цена']);
                const finalPrice = Number(product['Цена_со_скидкой'] ?? product['Цена']);
                const discount = Number(product['Размер_скидки']) || 0;
                const hasDiscount = discount > 0 && finalPrice < basePrice;

                const priceBlock = hasDiscount
                    ? `<div class="price-block">
                         <span class="old-price">${basePrice.toFixed(2)} ₽</span>
                         <span class="new-price">${finalPrice.toFixed(2)} ₽</span>
                       </div>`
                    : `<div class="price-block">
                         <span class="new-price">${basePrice.toFixed(2)} ₽</span>
                       </div>`;

                card.innerHTML = `
                    ${hasDiscount ? `<div class="discount-badge">Скидка ${discount}%</div>` : ''}
                    <img src="${product['Изображение']}" alt="${product['Название_товара']}">
                    <h3>${product['Название_товара']}</h3>
                    <p>${product['Категория']}</p>
                    ${priceBlock}
                    <p class="stock-info">На складе: ${stock > 0 ? stock : 'нет в наличии'}</p>
                `;

                const btnContainer = document.createElement('div');
                card.appendChild(btnContainer);

                if (cartItems[product.id_Товара]) {
                    btnContainer.appendChild(createQuantityControls(product, btnContainer));
                } else {
                    const addBtn = document.createElement('button');
                    addBtn.className = 'add-to-cart-btn';
                    addBtn.textContent = 'Добавить в корзину';
                    btnContainer.appendChild(addBtn);
                    addAddToCartHandler(addBtn, product, btnContainer);
                }

                card.addEventListener('click', e => {
                    if (!e.target.closest('.add-to-cart-btn') &&
                        !e.target.closest('.btn-minus') &&
                        !e.target.closest('.btn-plus')) {
                        window.location.href = `/product/${product.id_Товара}`;
                    }
                });

                container.appendChild(card);
            });
        })
        .catch(err => console.error('Ошибка при загрузке товаров:', err));
}

    document.querySelector('.apply-filters-btn').addEventListener('click', () => {
        const search = document.querySelector('#search-input').value;
        const sort = document.querySelector('#sort-select').value;
        const category = document.querySelector('#category-select').value;
        loadProducts(search, sort, category);
    });

    document.querySelector('.reset-filters-btn').addEventListener('click', () => {
        document.querySelector('#search-input').value = '';
        document.querySelector('#sort-select').value = 'none';
        document.querySelector('#category-select').value = '';
        loadProducts();
    });

    loadCategories();
    loadProducts();
});
