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
        fetch(path)
          .then(res => res.text())
          .then(html => {
            document.open();
            document.write(html);
            document.close();
          })
          .catch(err => console.error(`Ошибка перехода по ${path}:`, err));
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
