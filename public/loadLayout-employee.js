window.addEventListener("DOMContentLoaded", async () => {
  // Загружаем header для сотрудников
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

  await loadHTML("header-placeholder", "/partials/header-employee.html");

  // Получаем профиль сотрудника: он нужен и для проверки входа, и для скрытия кнопок по ролям
  let profile = null;
  try {
    const res = await fetch('/api/employee/profile');
    if (res.status === 401) {
      window.location.href = '/employeeLogin';
      return;
    }
    if (res.ok) profile = await res.json();
  } catch (err) {
    console.error('Ошибка проверки авторизации сотрудника:', err);
  }

  const roles = (profile && profile.Роли) || [];

  const collectorBtn = document.getElementById('collector-page-btn');
  const courierBtn = document.getElementById('courier-page-btn');
  const adminBtn = document.getElementById('admin-btn');
  const statsBtn = document.getElementById('stats-btn');
  const profileBtn = document.getElementById('employeeForm');

  // Курьеру не показываем сборку, сборщику - доставку, остальным - админку
  if (collectorBtn && !roles.includes('Сборщик')) collectorBtn.style.display = 'none';
  if (courierBtn && !roles.includes('Курьер')) courierBtn.style.display = 'none';
  if (adminBtn && !roles.includes('Администратор')) adminBtn.style.display = 'none';

  // Профиль всегда последний в панели
  if (profileBtn && profileBtn.parentElement) {
    profileBtn.parentElement.appendChild(profileBtn);
  }

  // Статистика: сборщик и курьер видят личную, администратор — дашборд магазина
  const canSeeEmployeeStats = roles.includes('Сборщик') || roles.includes('Курьер');
  const isAdmin = roles.includes('Администратор');

  if (statsBtn) {
    if (canSeeEmployeeStats || isAdmin) {
      statsBtn.disabled = false;
      statsBtn.style.opacity = '';
      statsBtn.style.cursor = '';
      statsBtn.title = isAdmin && !canSeeEmployeeStats ? 'Статистика магазина' : 'Моя статистика';
    } else {
      statsBtn.disabled = true;
      statsBtn.style.opacity = '0.5';
      statsBtn.style.cursor = 'not-allowed';
      statsBtn.title = 'Статистика доступна сборщикам, курьерам и администраторам';
    }
  }

  const nav = [
    {
      id: 'employeeForm',
      handler: () => { window.location.href = '/employeeForm'; }
    },
    {
      id: 'stats-btn',
      handler: () => {
        if (isAdmin && !canSeeEmployeeStats) {
          window.location.href = '/statsAdmin';
        } else if (canSeeEmployeeStats) {
          window.location.href = '/statsEmp';
        } else {
          alert('Раздел «Статистика» доступен сборщикам, курьерам и администраторам');
        }
      }
    },
    {
      id: 'collector-page-btn',
      handler: () => {
        if (roles.includes('Сборщик')) window.location.href = '/collectorPage.html';
        else alert('У вас нет доступа к разделу "Сборка"');
      }
    },
    {
      id: 'courier-page-btn',
      handler: () => {
        if (roles.includes('Курьер')) window.location.href = '/courier.html';
        else alert('У вас нет доступа к разделу "Доставка"');
      }
    },
    {
      id: 'admin-btn',
      handler: () => {
        if (roles.includes('Администратор')) window.location.href = '/admin.html';
        else alert('У вас нет доступа к панели администратора');
      }
    },
  ];

  nav.forEach(({ id, handler }) => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', handler);
  });

  // Обработка cookie-баннера
  const overlay = document.getElementById("cookie-overlay");
  const acceptBtn = document.getElementById("accept-cookies");

  if (!document.cookie.includes("cookiesAccepted=true")) {
    overlay?.style?.setProperty("display", "flex");
  }

  acceptBtn?.addEventListener("click", () => {
    document.cookie = "cookiesAccepted=true; max-age=" + (60 * 60 * 24 * 365) + "; path=/";
    overlay?.style?.setProperty("display", "none");
  });
});
