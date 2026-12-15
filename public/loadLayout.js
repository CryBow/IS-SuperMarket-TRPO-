// Количество товаров и сумма корзины для индикаторов (бейдж в шапке)
async function fetchCartSummary() {
  const res = await fetch('/get-cart');
  if (!res.ok) throw new Error('Не удалось загрузить корзину');

  const cart = await res.json();
  const items = Array.isArray(cart) ? cart : [];

  let units = 0;
  let total = 0;

  items.forEach(item => {
    const quantity = Number(item.quantity) || 0;
    units += quantity;
    total += (Number(item.price) || 0) * quantity;
  });

  return { units, total: Math.round(total * 100) / 100 };
}

// «1 товар», «3 товара», «7 товаров»
function pluralizeProducts(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) return 'товар';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'товара';
  return 'товаров';
}

// Обновляет красный бейдж на кнопке «Корзина»
async function refreshCartIndicators() {
  let summary;
  try {
    summary = await fetchCartSummary();
  } catch (err) {
    console.error('Ошибка обновления индикаторов корзины:', err);
    return;
  }

  const badge = document.getElementById('cart-badge');
  if (badge) {
    if (summary.units > 0) {
      badge.textContent = summary.units > 99 ? '99+' : String(summary.units);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }
}

// Доступно из других скриптов страницы
window.refreshCartIndicators = refreshCartIndicators;
window.fetchCartSummary = fetchCartSummary;

window.addEventListener("DOMContentLoaded", async () => {
  // Загружаем header и footer
  const loadHTML = async (id, url) => {
    const container = document.getElementById(id);
    if (!container) return;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Ошибка загрузки ${url}`);
      const html = await response.text();
      container.innerHTML = html;
    } catch (err) {
      console.error(`Не удалось загрузить ${url}:`, err);
    }
  };

await Promise.all([
  loadHTML("header-placeholder", "/partials/header.html"),
  loadHTML("footer-placeholder", "/partials/footer.html"),
]);
  // После загрузки header — добавляем обработчики навигации
  const nav = [
    { id: "home-btn", path: "/home" },
    { id: "catalog-btn", path: "/catalog" },
    { id: "cart-btn", path: "/cart" },
    { id: "profile-btn", path: "/profile" },
  ];

  nav.forEach(({ id, path }) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener("click", () => {
        window.location.href = path;
      });
    }
  });

  // Обработка баннера cookie после полной загрузки DOM
  const overlay = document.getElementById('cookie-overlay');
  const acceptBtn = document.getElementById('accept-cookies');

  if (!document.cookie.includes('cookiesAccepted=true')) {
    overlay?.style?.setProperty('display', 'flex');
  }

  acceptBtn?.addEventListener('click', () => {
    document.cookie = "cookiesAccepted=true; max-age=" + (60 * 60 * 24 * 365) + "; path=/";
    overlay?.style?.setProperty('display', 'none');
  });
});
