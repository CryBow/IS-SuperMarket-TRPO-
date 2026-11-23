const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
// const { Pool } = require('pg');
const { Pool } = require('pg');
const app = express();
const PORT = 3000;
const session = require('express-session'); // Для работы с сессиями
require('dotenv').config();


// Настройка EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));  // Папка с шаблонами

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));


// Настройка сессий
app.use(session({
  secret: process.env.SESSION_SECRET || 'secret',
  resave: false,
  saveUninitialized: false,
  cookie: { 
    maxAge: 3600000, // 1 час
    httpOnly: true, // защита от XSS
    sameSite: 'lax' // защита от CSRF
  }
}));


let isServerJustStarted = true;



const dbConfig = {
  user: 'postgres',
  host: 'localhost',
  database: 'supermarket_2',
  password: '1234',
  port: 5432,
};

const pool = new Pool(dbConfig);
pool.connect()
    .then(() => console.log('Connected to PostgreSQL database'))
    .catch(err => console.error('Error connecting to PostgreSQL database', err));







app.get('/', (req, res) => {
  console.log('Главная страница запрошена');
  res.sendFile(path.join(__dirname, 'form.html'));
});

app.get('/catalog', (req, res) => {
  res.sendFile(path.join(__dirname, 'catalog.html'));
});

app.get('/privacy-policy', (req, res) => {
  res.sendFile(path.join(__dirname, 'public/privacy-policy.html'));
});
app.get("/home", (req, res) => {
  res.sendFile(path.join(__dirname, "/form.html"));
});

app.get("/catalog", (req, res) => {
  res.sendFile(path.join(__dirname, "/catalog.html"));
});

app.get("/cart", (req, res) => {
  res.sendFile(path.join(__dirname, "/cart.html"));
});

app.get("/checkout", (req, res) => {
  res.sendFile(path.join(__dirname, "public/checkout.html"));
});


app.get('/api/session-info', (req, res) => {
  if (req.session.user) {
    res.json({ authorized: true, name: req.session.user.name });
  } else {
    res.json({ authorized: false });
  }
});


// API для получения данных профиля текущего пользователя
app.get('/api/profile', async (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Покупатель не авторизован' });
  }
  try {
    const result = await pool.query(
      `SELECT "id_Покупателя", "Фамилия", "Имя", "Отчество", "Пол", "Телефон",
              "email", "Адрес_доставки", "Дата_Рождения", "Баланс", "Баланс_баллов"
       FROM "Покупатель" WHERE "id_Покупателя" = $1`,
      [req.session.user["id_Покупателя"]]
    );
    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'Покупатель не авторизован' });
    }
    req.session.user = { ...req.session.user, ...result.rows[0] };
    res.json(result.rows[0]);
  } catch (err) {
    console.error('Ошибка при получении профиля:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.get('/api/profile-orders', async (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Покупатель не авторизован' });
  }
  
  try {
    const userId = req.session.user.id_Покупателя;
    const ordersQuery = `
      SELECT 
        z."id_Заказа", 
        z."Дата_создания", 
        z."Статус_заказа", 
        z."Стоимость_заказа",
        COALESCE(SUM(ct."Количество"), 0) AS total_items
      FROM "Заказы" z
      LEFT JOIN "Корзина" k ON k."id_Заказа" = z."id_Заказа"
      LEFT JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
      WHERE z."id_Покупателя" = $1
      GROUP BY z."id_Заказа", z."Дата_создания", z."Статус_заказа", z."Стоимость_заказа"
      ORDER BY z."Дата_создания" DESC;
    `;
    
    const result = await pool.query(ordersQuery, [userId]);
    console.log('История заказов для пользователя:', result.rows);
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка при получении заказов:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.get('/api/orders', async (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Покупатель не авторизован' });
  }
  
  try {
    const userId = req.session.user.id_Покупателя;
    const ordersQuery = `
      SELECT 
        z."id_Заказа", 
        z."Дата_создания", 
        z."Статус_заказа", 
        z."Стоимость_заказа",
        COALESCE(SUM(ct."Количество"), 0) AS total_items
      FROM "Заказы" z
      LEFT JOIN "Корзина" k ON k."id_Заказа" = z."id_Заказа"
      LEFT JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
      WHERE z."id_Покупателя" = $1
      GROUP BY z."id_Заказа", z."Дата_создания", z."Статус_заказа", z."Стоимость_заказа"
      ORDER BY z."Дата_создания" DESC;
    `;
    
    const result = await pool.query(ordersQuery, [userId]);
    console.log('История заказов для пользователя:', result.rows);
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка при получении заказов:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// app.get('/order-details/:id', async (req, res) => {
//   if (!req.session.user) {
//     return res.send(`
//       <script>
//         alert('Покупатель не авторизован!');
//         window.location.href = '/login';
//       </script>
//     `);
//   }
//   const orderId = req.params.id;
//   try {
//     // Получаем из базы данные заказа, включая товары
//     const orderQuery = `
//       SELECT 
//         z."id_Заказа", 
//         z."Дата_создания", 
//         z."Статус_заказа", 
//         z."Стоимость_заказа", 
//         u."Адрес_доставки"
//       FROM "Заказы" z
//       JOIN "Покупатель" u ON u."id_Покупателя" = z."id_Покупателя"
//       WHERE z."id_Заказа" = $1`;
//     const orderRes = await pool.query(orderQuery, [orderId]);
//     const order = orderRes.rows[0];

//     // Получаем товары для этого заказа
//     const itemsQuery = `
//       SELECT 
//         t."id_Товара" AS id,
//         t."Название_товара" AS name,
//         t."Цена" AS price,
//         t."Изображение" AS image,
//         ct."Количество" AS quantity
//       FROM "Корзина_Товар" ct
//       JOIN "Товар" t ON t."id_Товара" = ct."id_Товара"
//       WHERE ct."id_Корзины" = (
//         SELECT k."id_Корзины" FROM "Корзина" k WHERE k."id_Заказа" = $1
//       )`;
//     const itemsRes = await pool.query(itemsQuery, [orderId]);
//     const items = itemsRes.rows;
    
//     // Формируем объект заказа с нужными данными
//     const orderDetails = {
//       id_Заказа: order.id_Заказа,
//       status: order.Статус_заказа,
//       total: order.Стоимость_заказа,
//       address: order.Адрес_доставки,
//       items: items
//     };

//     // Рендерим шаблон order-details.ejs
//     res.render('order-details', { order: orderDetails });
//   } catch (err) {
//     console.error('Ошибка при получении деталей заказа:', err);
//     res.status(500).send('Ошибка сервера');
//   }
// });
  // GET /order-details/:id — страница деталей заказа с формой/просмотром отзыва
app.get('/order-details/:id', async (req, res) => {
  // Проверяем, что покупатель авторизован
  if (!req.session.user) {
    return res.send(`
      <script>
        alert('Покупатель не авторизован!');
        window.location.href = '/login';
      </script>
    `);
  }

  const orderId = req.params.id;
  try {
    // 1) Получаем из базы данные заказа (статус, адрес, сумма)
    const orderQuery = `
      SELECT 
        z."id_Заказа", 
        z."Статус_заказа", 
        z."Стоимость_заказа", 
        COALESCE(z."Адрес_доставки", u."Адрес_доставки") AS "Адрес_доставки"
      FROM "Заказы" z
      JOIN "Покупатель" u ON u."id_Покупателя" = z."id_Покупателя"
      WHERE z."id_Заказа" = $1
    `;
    const orderRes = await pool.query(orderQuery, [orderId]);
    if (orderRes.rows.length === 0) {
      return res.status(404).send('Заказ не найден');
    }
    const orderRow = orderRes.rows[0];

    // 2) Получаем товары для этого заказа
    const itemsQuery = `
      SELECT 
        t."id_Товара"   AS id,
        t."Название_товара" AS name,
        t."Цена"       AS price,
        t."Изображение" AS image,
        ct."Количество" AS quantity
      FROM "Корзина_Товар" ct
      JOIN "Корзина" k ON k."id_Корзины" = ct."id_Корзины"
      JOIN "Товар" t ON t."id_Товара" = ct."id_Товара"
      WHERE k."id_Заказа" = $1
    `;
    const itemsRes = await pool.query(itemsQuery, [orderId]);
    const items = itemsRes.rows;

    // 3) Проверяем, есть ли отзыв по этому заказу
    const reviewQuery = `
      SELECT 
        "Текст_отзыва",
        "Оценка",
        "Ответ_администратора"
      FROM "Отзывы"
      WHERE "id_Заказа" = $1
    `;
    const reviewRes = await pool.query(reviewQuery, [orderId]);
    const existingReview = reviewRes.rows[0] || null;

     // 4) Получаем телефоны сборщика и курьера из связи Заказ_Сотрудник
    const phoneQuery = `
      SELECT
        MAX(CASE WHEN zs."Роль" = 'Сборщик' THEN s."Телефон" END) AS picker_phone,
        MAX(CASE WHEN zs."Роль" = 'Курьер'   THEN s."Телефон" END) AS courier_phone
      FROM "Заказ_Сотрудник" zs
      JOIN "Сотрудники" s ON s."id_Сотрудника" = zs."id_Сотрудника"
      WHERE zs."id_Заказа" = $1
    `;
    const phoneRes = await pool.query(phoneQuery, [orderId]);
    const phonesRow = phoneRes.rows[0];


    // 5) Формируем объект orderDetails, который передадим в шаблон
    const orderDetails = {
      id_Заказа: orderRow.id_Заказа,
      status: orderRow.Статус_заказа,
      total: orderRow.Стоимость_заказа,
      address: orderRow.Адрес_доставки,
      items: items,
      review: existingReview,
      pickerPhone: phonesRow.picker_phone || null,
      courierPhone: phonesRow.courier_phone || null
    };

    // 6) Рендерим шаблон order-details.ejs и передаём orderDetails
    res.render('order-details', { order: orderDetails });
  } catch (err) {
    console.error('Ошибка при получении деталей заказа:', err);
    res.status(500).send('Ошибка сервера');
  }
});

// POST /submit-review — сохраняем новый отзыв
app.post('/submit-review', async (req, res) => {
  const { orderId, rating, reviewText } = req.body;
  if (!orderId || !rating || !reviewText) {
    return res.status(400).send('Неполные данные для отзыва');
  }

  try {
    // Вставка нового отзыва
    const insertQuery = `
      INSERT INTO "Отзывы" ("Текст_отзыва", "Оценка", "id_Заказа")
      VALUES ($1, $2, $3)
    `;
    await pool.query(insertQuery, [reviewText, rating, orderId]);
    // После сохранения возвращаемся на страницу деталей заказа
    res.redirect(`/order-details/${orderId}`);
  } catch (err) {
    console.error('Ошибка при сохранении отзыва:', err);
    res.status(500).send('Не удалось сохранить отзыв');
  }
});





// Страница профиля
app.get('/profile', (req, res) => {
  if (!req.session.user) {
    return res.send(`
      <script>
        alert('Покупатель не авторизован!');
        window.location.href = '/login';
      </script>
    `);
  }
  res.sendFile(path.join(__dirname, 'public', 'profile.html'));
});




app.get("/orders", (req, res) => {
  res.sendFile(path.join(__dirname, "/orders.html"));
});


app.use((req, res, next) => {
  if (isServerJustStarted) {
    res.clearCookie('cart', { path: '/' });
    console.log('Корзина очищена при запуске сервера');
    isServerJustStarted = false; 
  }
  next();
});



// Страница авторизации/входа
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// Страница регистрации
app.get('/register', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'register.html'));
});

// Страница авторизации сотрудника
app.get('/employeeLogin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'employeeLogin.html'));
});

// Личный кабинет сотрудника
app.get('/employeeForm', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'employeeForm.html'));
});












// Авторизация (POST /login)
app.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).send({ error: 'Заполните все поля' });
  }
  try {
    const result = await pool.query(
      'SELECT * FROM "Покупатель" WHERE "email" = $1',
      [email]
    );
    const user = result.rows[0];
    if (!user || user["Пароль"] !== password) {
      return res.status(401).send({ error: 'Неверные учетные данные' });
    }
    // Сохраняем данные пользователя в сессии
    req.session.user = user;
    console.log('Покупатель авторизован:', user);
    res.redirect('/profile');
  } catch (err) {
    console.error('Ошибка при авторизации:', err);
    res.status(500).send({ error: 'Ошибка сервера' });
  }
});

// Регистрация (POST /register)
app.post('/register', async (req, res) => {
  const {
    lastName,
    firstName,
    middleName, 
    gender,
    phone,
    email,
    address,
    password,
    birthDate
  } = req.body;

  if (!lastName || !firstName || !gender || !phone || !email || !address || !password || !birthDate) {
    return res.status(400).send({ error: 'Пожалуйста, заполните все обязательные поля' });
  }
  try {
    const query = `INSERT INTO "Покупатель" 
      ("Фамилия", "Имя", "Отчество", "Пол", "Телефон", "email", "Адрес_доставки", "Пароль", "Дата_Рождения")
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`;
    const params = [
      lastName,
      firstName,
      middleName || '',
      gender,
      phone,
      email,
      address,
      password,
      birthDate
    ];
    const result = await pool.query(query, params);
    console.log('Покупатель зарегистрирован:', result.rows[0]);
    console.log('Покупатель зарегистрирован:');
    res.redirect('/login');
  } catch (err) {
    console.error('Ошибка при регистрации:', err);
    res.status(500).send({ error: 'Ошибка сервера при регистрации' });
  }
});

// Обновление профиля пользователя
app.post('/update-profile', async (req, res) => {
  if (!req.session.user) {
    return res.status(401).send({ error: 'Покупатель не авторизован' });
  }

  const { firstName, lastName, middleName, gender, phone, address, birthDate, password } = req.body;
  if (!firstName || !lastName || !gender || !phone || !address || !birthDate || !password) {
    return res.status(400).send({ error: 'Пожалуйста, заполните все обязательные поля' });
  }

  try {
    const query = `
      UPDATE "Покупатель"
      SET "Имя" = $1, "Фамилия" = $2, "Отчество" = $3, "Пол" = $4, "Телефон" = $5, "Адрес_доставки" = $6,
          "Пароль" = $7, "Дата_Рождения" = $8
      WHERE "email" = $9
      RETURNING *;
    `;
    const params = [
      firstName,
      lastName,
      middleName || '',
      gender,
      phone,
      address,
      password,
      birthDate,
      req.session.user.email
    ];
    const result = await pool.query(query, params);
    // Обновляем сессию пользователя
    req.session.user = result.rows[0];
    console.log('Данные профиля обновлены:', result.rows[0]);
    res.redirect('/profile');
  } catch (err) {
    console.error('Ошибка при обновлении профиля:', err);
    res.status(500).send({ error: 'Ошибка сервера при обновлении профиля' });
  }
});



// Выход из профиля (GET /logout)
app.get('/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) {
      console.error('Ошибка при выходе:', err);
      return res.status(500).send({ error: 'Ошибка сервера при выходе' });
    }
    res.sendFile(path.join(__dirname, "/form.html"));
  });
});


// ===== Сотрудники =====

// POST /login_employee
app.post('/login_employee', async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await pool.query(
      'SELECT * FROM "Сотрудники" WHERE email = $1 AND "Пароль" = $2',
      [email, password]
    );

    if (result.rows.length > 0) {
      req.session.employeeId = result.rows[0].id_Сотрудника;
      console.log('Логин сотрудника успешен, employeeId:', req.session.employeeId);
      res.send('Успешный вход');
    } else {
      res.status(401).send('Неверный логин или пароль');
    }
  } catch (error) {
    console.error('Ошибка при авторизации сотрудника', error);
    res.status(500).send('Ошибка сервера');
  }
});

// Получить профиль сотрудника
app.get('/api/employee/profile', (req, res) => {
  const employeeId = req.session.employeeId;

  if (!employeeId) {
    return res.status(401).json({ error: 'Не авторизован' });
  }

  const query = `
    SELECT s."Фамилия", s."Имя", s."Отчество", s.email, s."Пароль",
           array_agg(r."Название") AS "Роли"
    FROM "Сотрудники" s
    LEFT JOIN "Сотрудник_Роли" sr ON s."id_Сотрудника" = sr."id_Сотрудника"
    LEFT JOIN "Роли_Сотрудников" r ON sr."id_Роли" = r."id_Роли"
    WHERE s."id_Сотрудника" = $1
    GROUP BY s."id_Сотрудника"
  `;

  pool.query(query, [employeeId])
    .then(result => {
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Профиль не найден' });
      }
      res.json(result.rows[0]);
    })
    .catch(err => {
      console.error('Ошибка получения профиля сотрудника:', err);
      res.status(500).json({ error: 'Ошибка сервера' });
    });
});

// Обновить профиль сотрудника
app.put('/api/employee/profile', async (req, res) => {
  const employeeId = req.session.employeeId;
  const { lastName, firstName, middleName, email, password } = req.body;

  if (!employeeId) {
    return res.status(401).json({ error: 'Не авторизован' });
  }

  try {
    await pool.query(`
      UPDATE "Сотрудники"
      SET "Фамилия" = $1, "Имя" = $2, "Отчество" = $3, email = $4, "Пароль" = $5
      WHERE "id_Сотрудника" = $6
    `, [lastName, firstName, middleName, email, password, employeeId]);

    res.sendStatus(200);
  } catch (err) {
    console.error('Ошибка обновления данных:', err);
    res.status(500).send('Ошибка обновления данных');
  }
});

// ===== Сборщик =====

// Получение заказов сборщика
app.get('/api/collector/orders', async (req, res) => {
  const id_Сотрудника = req.session.employeeId;
  const query = `
    SELECT з."id_Заказа", з."Дата_создания", з."Статус_заказа"
    FROM "Заказы" з
    JOIN "Заказ_Сотрудник" зс ON зс."id_Заказа" = з."id_Заказа"
    WHERE зс."id_Сотрудника" = $1 AND зс."Роль" = 'Сборщик'
    ORDER BY з."id_Заказа" DESC
  `;
  try {
    const result = await pool.query(query, [id_Сотрудника]);
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка получения заказов сборщика:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Данные покупателя и статус заказа
app.get('/api/collector/order/:id/customer', async (req, res) => {
  const query = `
    SELECT п."Имя", п."Телефон", з."Статус_заказа"
    FROM "Заказы" з
    JOIN "Покупатель" п ON з."id_Покупателя" = п."id_Покупателя"
    WHERE з."id_Заказа" = $1
  `;
  try {
    const result = await pool.query(query, [req.params.id]);
    res.json(result.rows[0] || {});
  } catch (err) {
    console.error('Ошибка получения покупателя по заказу:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Получить товары в заказе
app.get('/api/collector/order/:id/items', async (req, res) => {
  const query = `
    SELECT т."id_Товара", т."Название_товара" AS "Название", кт."Количество"
    FROM "Заказы" з
    JOIN "Корзина" к ON к."id_Заказа" = з."id_Заказа"
    JOIN "Корзина_Товар" кт ON кт."id_Корзины" = к."id_Корзины"
    JOIN "Товар" т ON т."id_Товара" = кт."id_Товара"
    WHERE з."id_Заказа" = $1
  `;
  try {
    const result = await pool.query(query, [req.params.id]);
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка получения товаров заказа:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Завершить заказ (только если он еще не собран)
app.post('/api/collector/order/:id/complete', async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE "Заказы"
       SET "Статус_заказа" = 'Собран'
       WHERE "id_Заказа" = $1
         AND "Статус_заказа" IN ('Оформлен', 'В сборке')`,
      [req.params.id]
    );

    if (result.rowCount === 0) {
      return res.status(409).send('Заказ уже собран или недоступен для изменения');
    }

    res.sendStatus(200);
  } catch (err) {
    console.error('Ошибка завершения сборки заказа:', err);
    res.status(500).send('Ошибка сервера');
  }
});

// Получить все товары
app.get('/api/collector/products', async (req, res) => {
  try {
    const result = await pool.query('SELECT "id_Товара", "Название_товара", "Цена" FROM "Товар"');
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка получения товаров:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Добавить товары в заказ
app.post('/api/collector/order/:id/add-products', async (req, res) => {
  const { products } = req.body;
  const orderId = req.params.id;

  if (!Array.isArray(products)) {
    return res.status(400).send('Не передан список товаров');
  }

  try {
    const orderRes = await pool.query(
      'SELECT "Статус_заказа" FROM "Заказы" WHERE "id_Заказа" = $1',
      [orderId]
    );
    if (orderRes.rowCount === 0) {
      return res.status(404).send('Заказ не найден');
    }
    if (!['Оформлен', 'В сборке'].includes(orderRes.rows[0]["Статус_заказа"])) {
      return res.status(409).send('Заказ уже собран или недоступен для изменения');
    }

    const basketRes = await pool.query(
      'SELECT "id_Корзины" FROM "Корзина" WHERE "id_Заказа" = $1',
      [orderId]
    );
    const basketId = basketRes.rows[0]?.["id_Корзины"];
    if (!basketId) {
      return res.status(404).send('Корзина заказа не найдена');
    }

    for (const p of products) {
      await pool.query(`
        INSERT INTO "Корзина_Товар" ("id_Корзины", "id_Товара", "Количество")
        VALUES ($1, $2, $3)
        ON CONFLICT ("id_Корзины", "id_Товара")
        DO UPDATE SET "Количество" = "Корзина_Товар"."Количество" + EXCLUDED."Количество"
      `, [basketId, p.id, p.qty]);
    }

    res.sendStatus(200);
  } catch (err) {
    console.error('Ошибка добавления товаров в заказ:', err);
    res.status(500).send('Ошибка сервера');
  }
});

// ===== Курьер =====

app.get('/api/courier/orders', async (req, res) => {
  const employeeId = req.session.employeeId;

  try {
    const result = await pool.query(`
      SELECT з."id_Заказа", з."Статус_заказа",
             COALESCE(з."Адрес_доставки", п."Адрес_доставки") AS "Адрес_доставки",
             п."Фамилия", п."Имя", п."Телефон"
      FROM "Заказы" з
      JOIN "Покупатель" п ON з."id_Покупателя" = п."id_Покупателя"
      JOIN "Заказ_Сотрудник" зс ON з."id_Заказа" = зс."id_Заказа"
      WHERE зс."id_Сотрудника" = $1
        AND зс."Роль" = 'Курьер'
        AND з."Статус_заказа" IN ('Собран', 'В пути', 'Доставлен', 'Отменён')
      ORDER BY
        CASE
          WHEN з."Статус_заказа" IN ('Доставлен', 'Отменён') THEN 1
          ELSE 0
        END,
        з."Дата_создания" ASC
    `, [employeeId]);

    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка получения заказов курьера:', err);
    res.status(500).send('Ошибка при получении заказов');
  }
});

// Обновить статус заказа
app.put('/api/courier/orders/:id/status', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  try {
    await pool.query(`
      UPDATE "Заказы"
      SET "Статус_заказа" = $1
      WHERE "id_Заказа" = $2
    `, [status, id]);
    console.log('Обновление статуса заказа:', { id, status });
    res.sendStatus(200);
  } catch (err) {
    console.error('Ошибка при обновлении статуса заказа:', err);
    res.status(500).send('Ошибка при обновлении статуса');
  }
});


// фильтры

// Новый маршрут для получения всех категорий
app.get('/api/categories', async (req, res) => {
  try {
    const result = await pool.query('SELECT DISTINCT "Категория" FROM Товар');
    const categories = result.rows.map(row => row.Категория);
    console.log('Полученные категории из БД:', categories);
    res.json(categories);
  } catch (err) {
    console.error('Ошибка при получении категорий из БД:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});


app.get('/api/products', async (req, res) => {
  const { search, sort, category } = req.query;
  console.log('Получены параметры фильтров с клиента:', { search, sort, category });

  let query = 'SELECT * FROM Товар WHERE 1=1';
  const params = [];

  // Фильтрация по названию товара
  if (search && search !== '') {
    params.push(`%${search}%`);
    query += ` AND "Название_товара" ILIKE $${params.length}`;
  }

  // Фильтрация по категории
  if (category && category !== 'Не выбрано' && category !== '') {
    params.push(category);
    query += ` AND "Категория" = $${params.length}`;
  }

  // Сортировка по цене
  if (sort === 'price-asc') {
    query += ' ORDER BY "Цена" ASC';
  } else if (sort === 'price-desc') {
    query += ' ORDER BY "Цена" DESC';
  }

  try {
    console.log('Запрос SQL:', query);
    console.log('Параметры для запроса:', params);

    const result = await pool.query(query, params);
    const products = result.rows;
    console.log('Товары из БД с фильтрами:', products);
    res.json(products);
  } catch (err) {
    console.error('Ошибка при получении товаров из БД:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});


// API для добавления товара в корзину (используем куки для буферной корзины)
app.post('/add-to-cart', (req, res) => {
  const { product } = req.body;
  console.log('Получен продукт для добавления в корзину:', product);

  let cart = req.cookies.cart ? JSON.parse(req.cookies.cart) : [];

  const existing = cart.find(item => item.id === product.id);
  if (existing) {
    existing.quantity += 1;
  } else {
    cart.push({ ...product, quantity: 1 });
  }

  res.cookie('cart', JSON.stringify(cart), { httpOnly: false });
  console.log('Обновленная корзина:', cart);
  res.send({ success: true });
});


app.post('/update-cart', (req, res) => {
  const { productId, quantity } = req.body;

  if (!productId || typeof quantity !== 'number' || quantity < 1) {
    return res.status(400).json({ error: 'Неверные данные' });
  }

  let cart = req.cookies.cart ? JSON.parse(req.cookies.cart) : [];

  const index = cart.findIndex(item => item.id === productId);
  if (index !== -1) {
    cart[index].quantity = quantity;
  } else {
    return res.status(404).json({ error: 'Товар не найден в корзине' });
  }

  res.cookie('cart', JSON.stringify(cart), { httpOnly: false });
  res.json({ success: true });
});

// API для получения корзины
app.get('/get-cart', (req, res) => {
  const cart = req.cookies.cart ? JSON.parse(req.cookies.cart) : [];
  console.log('Текущая корзина из cookies:', cart); // Логируем корзину
  res.send(cart);
});
app.get('/get-checkout', (req, res) => {
  const checkout = req.cookies.cart ? JSON.parse(req.cookies.cart) : [];
  console.log('Текущая корзина из cookies:', checkout); // Логируем корзину
  res.send(checkout);
});
// API для удаления товара из корзины
app.post('/remove-from-cart', (req, res) => {
  const { productId } = req.body;
  console.log('Удаляем товар с productId:', productId, typeof productId);
  
  // Получаем корзину из cookies
  let cart = req.cookies.cart ? JSON.parse(req.cookies.cart) : [];
  console.log('Корзина перед удалением:', cart);
  
  // Удаляем товар, сравнивая числовое значение
  cart = cart.filter(item => item.id !== Number(productId));
  
  console.log('Корзина после удаления:', cart);
  
  // Обновляем куки с новой корзиной (срок жизни куки – 1 час )
  res.cookie('cart', JSON.stringify(cart), { httpOnly: false, maxAge: 1000 * 60 * 60 });
  
  res.send({ success: true });
});

// Маршрут для страницы товара
app.get('/product/:id', (req, res) => {
  const productId = req.params.id;

  const query = `
    SELECT 
      Товар.*, 
      Единицы_Измерения.Название AS Единицы_измерения
    FROM 
      Товар
    JOIN 
      Единицы_Измерения ON Товар.ID_Единицы_Измерения = Единицы_Измерения.ID_Единицы_Измерения
    WHERE 
      Товар.ID_Товара = $1
  `;

  pool.query(query, [productId], (err, result) => {
    if (err) {
      console.error('Ошибка при получении товара:', err);
      return res.status(500).send('Ошибка на сервере');
    }

    const product = result.rows[0];
    if (!product) {
      return res.status(404).send('Товар не найден');
    }

    res.render('product', { product });
  });
});





// Маршрут для создания заказа
app.post('/create-order', async (req, res) => {
  const user = req.session.user;
  if (!user) return res.status(401).send('Не авторизован');

  const { cart, address } = req.body;
  const bonusPayment = Number(req.body.bonusPayment) || 0;

  if (!Array.isArray(cart) || cart.length === 0) {
    return res.status(400).send('Корзина пуста');
  }
  if (!address || !String(address).trim()) {
    return res.status(400).send('Не указан адрес доставки');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Сумма всегда считается на сервере по актуальным ценам из БД
    const quantities = new Map();
    for (const item of cart) {
      const id = Number(item.id);
      const qty = Number(item.quantity);
      if (!Number.isInteger(id) || !Number.isInteger(qty) || qty <= 0) {
        const e = new Error('Некорректный товар или количество в корзине');
        e.status = 400;
        throw e;
      }
      quantities.set(id, (quantities.get(id) || 0) + qty);
    }
    const ids = [...quantities.keys()];

    const goodsRes = await client.query(
      `SELECT "id_Товара", "Цена" FROM "Товар" WHERE "id_Товара" = ANY($1::int[])`,
      [ids]
    );
    if (goodsRes.rowCount !== ids.length) {
      const e = new Error('В корзине есть товар, которого нет в каталоге');
      e.status = 400;
      throw e;
    }

    let total = 0;
    const positions = goodsRes.rows.map(g => {
      const qty = quantities.get(Number(g["id_Товара"]));
      const price = Number(g["Цена"]);
      total += price * qty;
      return { id: Number(g["id_Товара"]), qty };
    });

    // Блокируем покупателя, чтобы два заказа не списали одно и то же
    const userRes = await client.query(
      `SELECT "Баланс", "Баланс_баллов" FROM "Покупатель"
       WHERE "id_Покупателя" = $1 FOR UPDATE`,
      [user.id_Покупателя]
    );
    if (userRes.rowCount === 0) {
      const e = new Error('Покупатель не найден');
      e.status = 401;
      throw e;
    }
    const balance = Number(userRes.rows[0]["Баланс"]) || 0;
    const bonuses = Number(userRes.rows[0]["Баланс_баллов"]) || 0;

    const maxBonus = Math.min(bonuses, Math.floor(total / 2));
    if (!Number.isInteger(bonusPayment) || bonusPayment < 0 || bonusPayment > maxBonus) {
      const e = new Error(`Бонусами можно списать от 0 до ${maxBonus}`);
      e.status = 400;
      throw e;
    }

    const toPay = total - bonusPayment;
    if (balance < toPay) {
      const e = new Error('Недостаточно средств на балансе');
      e.status = 400;
      throw e;
    }
    const balancePayment = toPay;

    // Создаем заказ в таблице Заказы (адрес доставки сохраняем в самом заказе)
    const orderRes = await client.query(
      `INSERT INTO "Заказы"
         ("Статус_заказа", "Стоимость_заказа", "Оплачено_баллами", "Оплачено_картой", "Адрес_доставки", "id_Покупателя")
       VALUES ('Оформлен', $1, $2, $3, $4, $5)
       RETURNING "id_Заказа"`,
      [total, bonusPayment, balancePayment, String(address).trim(), user.id_Покупателя]
    );
    const orderId = orderRes.rows[0]["id_Заказа"];

    // Привязываем заказ к сборщику и курьеру, иначе он не попадет в их списки
    for (const role of ['Сборщик', 'Курьер']) {
      const employeeRes = await client.query(
        `SELECT sr."id_Сотрудника"
         FROM "Сотрудник_Роли" sr
         JOIN "Роли_Сотрудников" r ON r."id_Роли" = sr."id_Роли"
         LEFT JOIN "Заказ_Сотрудник" zs
                ON zs."id_Сотрудника" = sr."id_Сотрудника" AND zs."Роль" = $1
         LEFT JOIN "Заказы" z
                ON z."id_Заказа" = zs."id_Заказа"
               AND z."Статус_заказа" NOT IN ('Доставлен', 'Отменён')
         WHERE r."Название" = $1
         GROUP BY sr."id_Сотрудника"
         ORDER BY COUNT(z."id_Заказа") ASC, sr."id_Сотрудника" ASC
         LIMIT 1`,
        [role]
      );

      if (employeeRes.rowCount > 0) {
        await client.query(
          `INSERT INTO "Заказ_Сотрудник" ("id_Заказа", "id_Сотрудника", "Роль")
           VALUES ($1, $2, $3)`,
          [orderId, employeeRes.rows[0]["id_Сотрудника"], role]
        );
      }
    }

    // Создаем запись в таблице Корзина
    const basketRes = await client.query(
      `INSERT INTO "Корзина" ("Общая_сумма", "id_Заказа")
       VALUES ($1, $2) RETURNING "id_Корзины"`,
      [total, orderId]
    );
    const basketId = basketRes.rows[0]["id_Корзины"];

    // Заполняем таблицу Корзина_Товар для каждого товара из корзины
    for (const p of positions) {
      await client.query(
        `INSERT INTO "Корзина_Товар" ("id_Корзины", "id_Товара", "Количество")
         VALUES ($1, $2, $3)`,
        [basketId, p.id, p.qty]
      );
    }

    // Списываем бонусы и деньги, обновляем адрес
    const updated = await client.query(
      `UPDATE "Покупатель"
       SET "Баланс" = "Баланс" - $1,
           "Баланс_баллов" = "Баланс_баллов" - $2,
           "Адрес_доставки" = $3
       WHERE "id_Покупателя" = $4
         AND "Баланс" >= $1
         AND "Баланс_баллов" >= $2
       RETURNING "Баланс", "Баланс_баллов"`,
      [balancePayment, bonusPayment, String(address).trim(), user.id_Покупателя]
    );
    if (updated.rowCount === 0) {
      const e = new Error('Недостаточно средств на балансе или бонусов');
      e.status = 400;
      throw e;
    }

    await client.query('COMMIT');

    // Обновляем сессию, чтобы профиль сразу показал новые значения
    req.session.user = {
      ...user,
      "Баланс": updated.rows[0]["Баланс"],
      "Баланс_баллов": updated.rows[0]["Баланс_баллов"],
      "Адрес_доставки": String(address).trim()
    };

    res.send({
      success: true,
      orderId,
      total,
      bonusPayment,
      balancePayment,
      balance: Number(updated.rows[0]["Баланс"]),
      bonuses: Number(updated.rows[0]["Баланс_баллов"])
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Ошибка при создании заказа:', err);
    res.status(err.status || 500).send(err.status ? err.message : 'Ошибка сервера');
  } finally {
    client.release();
  }
});


app.get('/api/check-auth', (req, res) => {
  if (req.session.user) {
    res.json({ authenticated: true });
  } else {
    res.json({ authenticated: false });
  }
});


//Акции
app.get('/api/discount-products', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT t.id_Товара, t.Название_товара, t.Цена, t.Изображение, t.Категория, a.Размер_скидки
      FROM Акции a
      JOIN Товар t ON a.id_Товара = t.id_Товара
      WHERE a.Дата_начала <= NOW() AND a.Дата_конца >= NOW()
    `);
    
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка при получении акционных товаров:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});





app.listen(PORT, () => {
  console.log(`Сервер запущен на http://localhost:${PORT}`);
  

  
});
