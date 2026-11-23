document.getElementById('employeeLogin-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;

  try {
    const response = await fetch('/login_employee', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });

    if (response.ok) {
      window.location.href = '/employeeForm';
    } else {
      const err = await response.text();
      alert('Ошибка входа: ' + (err || 'Неизвестная ошибка'));
    }
  } catch (error) {
    console.error(error);
    alert('Ошибка подключения');
  }
});