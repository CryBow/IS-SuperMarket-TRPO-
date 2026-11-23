// Логика страницы профиля сотрудника

document.addEventListener('DOMContentLoaded', () => {
  loadEmployeeProfile();
  loadEmployeeRoles();

  const form = document.getElementById('employee-profile-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      saveEmployeeProfile();
    });
  }

  const logoutBtn = document.getElementById('logout-employee-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await fetch('/logout');
      window.location.href = '/employeeLogin';
    });
  }
});

async function loadEmployeeProfile() {
  try {
    const response = await fetch('/api/employee/profile');
    if (response.status === 401) {
      window.location.href = '/employeeLogin';
      return;
    }
    if (!response.ok) throw new Error('Ошибка загрузки профиля');

    const data = await response.json();
    console.log('Данные профиля сотрудника:', data);

    document.getElementById('employee-last-name').value = data.Фамилия || '';
    document.getElementById('employee-first-name').value = data.Имя || '';
    document.getElementById('employee-middle-name').value = data.Отчество || '';
    document.getElementById('employee-email').value = data.email || '';
    document.getElementById('employee-password').value = data.Пароль || '';
  } catch (err) {
    console.error('Ошибка при загрузке профиля:', err);
    alert('Ошибка при загрузке профиля, авторизуйтесь заново');
  }
}

async function loadEmployeeRoles() {
  try {
    const response = await fetch('/api/employee/profile');
    if (!response.ok) throw new Error('Ошибка загрузки профиля');

    const data = await response.json();
    const roles = data.Роли || [];
    const rolesList = document.getElementById('roles-list');
    if (!rolesList) return;

    if (roles.length === 0) {
      rolesList.innerHTML = '<p>Роли не найдены</p>';
      return;
    }

    rolesList.innerHTML = '';
    roles.forEach(role => {
      const roleCard = document.createElement('div');
      roleCard.className = 'role-card';
      roleCard.textContent = role;
      rolesList.appendChild(roleCard);
    });
  } catch (error) {
    console.error('Ошибка при загрузке ролей:', error);
    const rolesList = document.getElementById('roles-list');
    if (rolesList) rolesList.innerHTML = '<p>Ошибка загрузки ролей</p>';
  }
}

async function saveEmployeeProfile() {
  const updatedData = {
    lastName: document.getElementById('employee-last-name').value.trim(),
    firstName: document.getElementById('employee-first-name').value.trim(),
    middleName: document.getElementById('employee-middle-name').value.trim(),
    email: document.getElementById('employee-email').value.trim(),
    password: document.getElementById('employee-password').value.trim()
  };

  try {
    const res = await fetch('/api/employee/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedData)
    });

    if (res.ok) {
      alert('Профиль успешно обновлен');
    } else {
      alert('Ошибка обновления профиля');
    }
  } catch (err) {
    console.error('Ошибка сохранения профиля:', err);
    alert('Ошибка сохранения профиля');
  }
}
