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

// Цена товара с учётом действующей акции.
// Принимает алиас таблицы "Товар" в запросе (по умолчанию t).
function discountedPriceSql(alias = 't') {
  return `COALESCE((
    SELECT ROUND(${alias}."Цена" * (1 - a."Размер_скидки" / 100.0), 2)
    FROM "Акции" a
    WHERE a."id_Товара" = ${alias}."id_Товара"
      AND a."Дата_начала" <= NOW()
      AND a."Дата_конца" >= NOW()
    ORDER BY a."Размер_скидки" DESC
    LIMIT 1
  ), ${alias}."Цена")`;
}

// Размер действующей скидки в процентах (0, если акции нет)
function discountPercentSql(alias = 't') {
  return `COALESCE((
    SELECT a."Размер_скидки"
    FROM "Акции" a
    WHERE a."id_Товара" = ${alias}."id_Товара"
      AND a."Дата_начала" <= NOW()
      AND a."Дата_конца" >= NOW()
    ORDER BY a."Размер_скидки" DESC
    LIMIT 1
  ), 0)`;
}

// Период для статистики: день, месяц или всё время.
// Считается от даты создания заказа (алиас таблицы "Заказы" по умолчанию z).
function statsPeriodFilter(period, alias = 'z') {
  if (period === 'day') return `${alias}."Дата_создания" >= date_trunc('day', NOW())`;
  if (period === 'month') return `${alias}."Дата_создания" >= date_trunc('month', NOW())`;
  return 'TRUE';
}

// Сколько дней показывает график активности у сотрудника
const STATS_CHART_DAYS = 14;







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
        COALESCE(SUM(ct."Количество"), 0) AS total_items,
        (SELECT COUNT(*) FROM "Отзывы" o WHERE o."id_Заказа" = z."id_Заказа") AS review_count,
        COALESCE((SELECT (o."Ответ_администратора" IS NOT NULL)
           FROM "Отзывы" o WHERE o."id_Заказа" = z."id_Заказа" LIMIT 1), false) AS review_answered
      FROM "Заказы" z
      LEFT JOIN "Корзина" k ON k."id_Заказа" = z."id_Заказа"
      LEFT JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
      WHERE z."id_Покупателя" = $1
      GROUP BY z."id_Заказа", z."Дата_создания", z."Статус_заказа", z."Стоимость_заказа"
      ORDER BY z."Дата_создания" DESC;
    `;
    
    const result = await pool.query(ordersQuery, [userId]);
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка при получении заказов:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.get('/api/my-reviews', async (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Покупатель не авторизован' });
  }

  try {
    const result = await pool.query(`
      SELECT o."id_Отзыва" AS id,
             o."id_Заказа" AS "orderId",
             o."Текст_отзыва" AS "текст",
             o."Оценка" AS "оценка",
             o."Ответ_администратора" AS "ответ",
             o."Дата_оставления" AS "дата",
             CASE
               WHEN o."Ответ_администратора" IS NULL THEN 'На проверке'
               ELSE 'Опубликован'
             END AS status
      FROM "Отзывы" o
      JOIN "Заказы" z ON z."id_Заказа" = o."id_Заказа"
      WHERE z."id_Покупателя" = $1
      ORDER BY o."Дата_оставления" DESC
    `, [req.session.user.id_Покупателя]);

    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка при получении отзывов покупателя:', err);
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
      WHERE z."id_Заказа" = $1 AND z."id_Покупателя" = $2
    `;
    const orderRes = await pool.query(orderQuery, [orderId, req.session.user.id_Покупателя]);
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

// US9: отмена заказа покупателем с возвратом денег и бонусов
app.post('/api/orders/:id/cancel', async (req, res) => {
  if (!req.session.user) {
    return res.status(401).send('Покупатель не авторизован');
  }

  const orderId = req.params.id;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT "id_Заказа", "Статус_заказа", "Оплачено_баллами", "Оплачено_картой",
              "Стоимость_заказа", "id_Покупателя"
       FROM "Заказы"
       WHERE "id_Заказа" = $1 FOR UPDATE`,
      [orderId]
    );

    if (orderRes.rowCount === 0) {
      const e = new Error('Заказ не найден');
      e.status = 404;
      throw e;
    }

    const order = orderRes.rows[0];

    // Отменять можно только собственный заказ
    if (Number(order["id_Покупателя"]) !== Number(req.session.user["id_Покупателя"])) {
      const e = new Error('Заказ не найден');
      e.status = 404;
      throw e;
    }

    if (order["Статус_заказа"] !== 'Оформлен') {
      // Показываем фактический статус — так понятно, почему отмена невозможна
      const e = new Error(
        `Отменить можно только заказ в статусе «Оформлен». Сейчас заказ в статусе «${order["Статус_заказа"]}».`
      );
      e.status = 409;
      throw e;
    }

    const refund = await cancelOrderWithRefund(client, order);

    await client.query('COMMIT');

    res.json({ success: true, ...refund });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Ошибка отмены заказа покупателем:', err);
    res.status(err.status || 500).send(err.status ? err.message : 'Ошибка сервера');
  } finally {
    client.release();
  }
});

// US10: повтор заказа — товары добавляются в корзину по текущим ценам
app.post('/api/orders/:id/repeat', async (req, res) => {
  if (!req.session.user) {
    return res.status(401).send('Покупатель не авторизован');
  }

  const orderId = req.params.id;

  try {
    const orderRes = await pool.query(
      'SELECT "id_Заказа" FROM "Заказы" WHERE "id_Заказа" = $1 AND "id_Покупателя" = $2',
      [orderId, req.session.user["id_Покупателя"]]
    );
    if (orderRes.rowCount === 0) {
      return res.status(404).send('Заказ не найден');
    }

    // Товары заказа, которые ещё есть в каталоге, с актуальными ценами (с учётом действующих акций)
    const itemsRes = await pool.query(
      `SELECT ct."id_Товара" AS id,
              ct."Количество" AS quantity,
              t."Название_товара" AS name,
              t."Изображение" AS image,
              ${discountedPriceSql('t')} AS price
       FROM "Корзина" k
       JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
       JOIN "Товар" t ON t."id_Товара" = ct."id_Товара"
       WHERE k."id_Заказа" = $1
       ORDER BY t."Название_товара"`,
      [orderId]
    );

    // Проверяем, что все товары заказа ещё существуют в каталоге
    const orderedIdsRes = await pool.query(
      `SELECT ct."id_Товара" AS id
       FROM "Корзина" k
       JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
       WHERE k."id_Заказа" = $1`,
      [orderId]
    );
    const orderedIds = orderedIdsRes.rows.map(r => Number(r.id));

    const existingRes = orderedIds.length
      ? await pool.query('SELECT "id_Товара" AS id FROM "Товар" WHERE "id_Товара" = ANY($1::int[])', [orderedIds])
      : { rows: [] };
    const existingIds = new Set(existingRes.rows.map(r => Number(r.id)));
    const missingIds = orderedIds.filter(id => !existingIds.has(id));

    // Повтор заказа заменяет текущую корзину товарами из заказа,
    // а не добавляется к ней
    const cart = [];
    const added = [];

    for (const item of itemsRes.rows) {
      const id = Number(item.id);
      const quantity = Number(item.quantity) || 1;

      // На случай, если один и тот же товар встретится дважды — суммируем
      const existing = cart.find(entry => entry.id === id);
      if (existing) {
        existing.quantity += quantity;
      } else {
        cart.push({
          id,
          name: item.name,
          // Цена актуальная на момент повтора, с учётом действующих акций
          price: Number(item.price),
          image: item.image,
          quantity
        });
      }

      added.push({ id, name: item.name, quantity, price: Number(item.price) });
    }

    res.cookie('cart', JSON.stringify(cart), { httpOnly: false, maxAge: 1000 * 60 * 60 });

    res.json({
      success: true,
      added,
      skippedCount: missingIds.length,
      // Товары, которых больше нет в каталоге
      skipped: missingIds.map(id => ({ id })),
      cartSize: cart.length
    });
  } catch (err) {
    console.error('Ошибка повторения заказа:', err);
    res.status(500).send('Ошибка сервера');
  }
});

// POST /submit-review — сохраняем новый отзыв
app.post('/submit-review', async (req, res) => {
  if (!req.session.user) {
    return res.status(401).send('Покупатель не авторизован');
  }

  const { orderId, rating, reviewText } = req.body;
  const ratingValue = Number(rating);
  const text = (reviewText || '').trim();

  if (!orderId || !text) {
    return res.status(400).send('Неполные данные для отзыва');
  }
  if (!Number.isInteger(ratingValue) || ratingValue < 1 || ratingValue > 5) {
    return res.status(400).send('Оценка должна быть от 1 до 5');
  }

  try {
    // Отзыв можно оставить только за свой заказ в статусе "Доставлен" или "Отменён"
    const orderRes = await pool.query(
      `SELECT "Статус_заказа" FROM "Заказы"
       WHERE "id_Заказа" = $1 AND "id_Покупателя" = $2`,
      [orderId, req.session.user.id_Покупателя]
    );

    if (orderRes.rowCount === 0) {
      return res.status(404).send('Заказ не найден');
    }

    const status = orderRes.rows[0]["Статус_заказа"];
    if (!['Доставлен', 'Отменён'].includes(status)) {
      return res.status(409).send('Отзыв можно оставить только после завершения заказа');
    }

    const existingRes = await pool.query(
      'SELECT 1 FROM "Отзывы" WHERE "id_Заказа" = $1',
      [orderId]
    );
    if (existingRes.rowCount > 0) {
      return res.status(409).send('Отзыв по этому заказу уже оставлен');
    }

    // Новый отзыв сохраняется без ответа администратора, то есть "На проверке"
    await pool.query(
      `INSERT INTO "Отзывы" ("Текст_отзыва", "Оценка", "id_Заказа")
       VALUES ($1, $2, $3)`,
      [text, ratingValue, orderId]
    );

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

// Страница личной статистики сотрудника (сборщик/курьер) — US7
app.get('/statsEmp', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'statsEmp.html'));
});

// Страница дашборда администратора — US8
app.get('/statsAdmin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'statsAdmin.html'));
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
  // Сначала заказы, требующие работы ("Оформлен", "В сборке"), затем все остальные
  // (Собран, В пути, Доставлен, Отменён) — внутри каждой группы по времени создания.
  const query = `
    SELECT з."id_Заказа", з."Дата_создания", з."Статус_заказа"
    FROM "Заказы" з
    JOIN "Заказ_Сотрудник" зс ON зс."id_Заказа" = з."id_Заказа"
    WHERE зс."id_Сотрудника" = $1 AND зс."Роль" = 'Сборщик'
    ORDER BY
      CASE
        WHEN з."Статус_заказа" IN ('Оформлен', 'В сборке') THEN 0
        ELSE 1
      END,
      з."Дата_создания" DESC,
      з."id_Заказа" DESC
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

// Получить товары в заказе (с ценами с учётом действующих акций)
app.get('/api/collector/order/:id/items', async (req, res) => {
  const query = `
    SELECT т."id_Товара", т."Название_товара" AS "Название", кт."Количество",
           т."Цена",
           ${discountedPriceSql('т')} AS "Цена_со_скидкой",
           ${discountPercentSql('т')} AS "Размер_скидки"
    FROM "Заказы" з
    JOIN "Корзина" к ON к."id_Заказа" = з."id_Заказа"
    JOIN "Корзина_Товар" кт ON кт."id_Корзины" = к."id_Корзины"
    JOIN "Товар" т ON т."id_Товара" = кт."id_Товара"
    WHERE з."id_Заказа" = $1
    ORDER BY т."Название_товара"
  `;
  try {
    const result = await pool.query(query, [req.params.id]);
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка получения товаров заказа:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Завершить заказ: применяем изменения состава и ставим статус "Собран"
app.post('/api/collector/order/:id/complete', async (req, res) => {
  const orderId = req.params.id;
  const items = Array.isArray(req.body.items) ? req.body.items : null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT "id_Заказа", "Статус_заказа", "Стоимость_заказа",
              "Оплачено_баллами", "Оплачено_картой", "id_Покупателя"
       FROM "Заказы"
       WHERE "id_Заказа" = $1 FOR UPDATE`,
      [orderId]
    );
    if (orderRes.rowCount === 0) {
      const e = new Error('Заказ не найден');
      e.status = 404;
      throw e;
    }
    if (!['Оформлен', 'В сборке'].includes(orderRes.rows[0]["Статус_заказа"])) {
      const e = new Error('Заказ уже собран или недоступен для изменения');
      e.status = 409;
      throw e;
    }

    const order = orderRes.rows[0];

    const basketRes = await client.query(
      'SELECT "id_Корзины" FROM "Корзина" WHERE "id_Заказа" = $1',
      [orderId]
    );
    const basketId = basketRes.rows[0]?.["id_Корзины"];

    // Применяем то, что сборщик отметил на странице: чего нет - удаляем, количество - обновляем
    if (items && basketId) {
      for (const item of items) {
        const productId = Number(item.id);
        const quantity = Number(item.quantity);

        if (!Number.isInteger(productId)) continue;

        if (item.status === 'missing' || !Number.isFinite(quantity) || quantity <= 0) {
          await client.query(
            'DELETE FROM "Корзина_Товар" WHERE "id_Корзины" = $1 AND "id_Товара" = $2',
            [basketId, productId]
          );
        } else {
          await client.query(
            `UPDATE "Корзина_Товар" SET "Количество" = $1
             WHERE "id_Корзины" = $2 AND "id_Товара" = $3`,
            [Math.floor(quantity), basketId, productId]
          );
        }
      }

      // Пересчитываем стоимость заказа по фактически собранным товарам (с учётом акций)
      const totalRes = await client.query(
        `SELECT COALESCE(SUM(${discountedPriceSql('t')} * ct."Количество"), 0) AS total
         FROM "Корзина_Товар" ct
         JOIN "Товар" t ON t."id_Товара" = ct."id_Товара"
         WHERE ct."id_Корзины" = $1`,
        [basketId]
      );
      const newTotal = Math.round((Number(totalRes.rows[0].total) || 0) * 100) / 100;

      await client.query(
        'UPDATE "Корзина" SET "Общая_сумма" = $1 WHERE "id_Корзины" = $2',
        [newTotal, basketId]
      );

      // Пересчитываем списанные бонусы и деньги от новой суммы заказа
      const buyerRes = await client.query(
        'SELECT "Баланс", "Баланс_баллов" FROM "Покупатель" WHERE "id_Покупателя" = $1 FOR UPDATE',
        [order["id_Покупателя"]]
      );
      if (buyerRes.rowCount === 0) {
        const e = new Error('Покупатель не найден');
        e.status = 404;
        throw e;
      }

      const buyerBalance = Number(buyerRes.rows[0]["Баланс"]) || 0;

      let originalBonus = Number(order["Оплачено_баллами"]) || 0;
      let originalMoney = Number(order["Оплачено_картой"]) || 0;
      const originalCost = Number(order["Стоимость_заказа"]) || 0;

      // Старые заказы без разбивки оплаты: считаем, что остаток оплачен с баланса
      if (originalBonus === 0 && originalMoney === 0 && originalCost > 0) {
        originalMoney = originalCost;
      }

      // Бонусов не больше, чем было списано, и не больше 50% новой суммы
      const newBonus = Math.min(originalBonus, Math.floor(newTotal / 2), newTotal);
      const newMoney = Math.round((newTotal - newBonus) * 100) / 100;
      const moneyDelta = Math.round((newMoney - originalMoney) * 100) / 100;
      const bonusDelta = newBonus - originalBonus;

      if (moneyDelta > 0 && buyerBalance < moneyDelta) {
        const e = new Error(
          `Недостаточно средств на балансе для доплаты ${moneyDelta.toFixed(2)} ₽`
        );
        e.status = 409;
        throw e;
      }

      // Отрицательная дельта возвращает деньги и бонусы покупателю
      await client.query(
        `UPDATE "Покупатель"
         SET "Баланс" = "Баланс" - $1,
             "Баланс_баллов" = "Баланс_баллов" - $2
         WHERE "id_Покупателя" = $3`,
        [moneyDelta, bonusDelta, order["id_Покупателя"]]
      );

      await client.query(
        `UPDATE "Заказы"
         SET "Стоимость_заказа" = $1,
             "Оплачено_баллами" = $2,
             "Оплачено_картой" = $3
         WHERE "id_Заказа" = $4`,
        [newTotal, newBonus, newMoney, orderId]
      );
    }

    await client.query(
      `UPDATE "Заказы" SET "Статус_заказа" = 'Собран' WHERE "id_Заказа" = $1`,
      [orderId]
    );

    await client.query('COMMIT');
    res.sendStatus(200);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Ошибка завершения сборки заказа:', err);
    res.status(err.status || 500).send(err.status ? err.message : 'Ошибка сервера');
  } finally {
    client.release();
  }
});

// Получить все товары (с ценами с учётом действующих акций)
app.get('/api/collector/products', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT t."id_Товара", t."Название_товара", t."Цена",
             ${discountedPriceSql('t')} AS "Цена_со_скидкой",
             ${discountPercentSql('t')} AS "Размер_скидки"
      FROM "Товар" t
      ORDER BY t."Название_товара"
    `);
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

// Отмена заказа с возвратом денег и бонусов покупателю.
// Вызывается внутри уже открытой транзакции, заказ должен быть заблокирован FOR UPDATE.
// Значения "Оплачено_баллами" и "Оплачено_картой" сохраняются для истории.
async function cancelOrderWithRefund(client, order) {
  let refundBonus = Number(order["Оплачено_баллами"]) || 0;
  let refundMoney = Number(order["Оплачено_картой"]) || 0;

  // Старые заказы без разбивки оплаты: считаем, что вся сумма списана с баланса
  if (refundBonus === 0 && refundMoney === 0) {
    refundMoney = Number(order["Стоимость_заказа"]) || 0;
  }

  await client.query(
    `UPDATE "Покупатель"
     SET "Баланс" = "Баланс" + $1,
         "Баланс_баллов" = "Баланс_баллов" + $2
     WHERE "id_Покупателя" = $3`,
    [refundMoney, refundBonus, order["id_Покупателя"]]
  );

  await client.query(
    `UPDATE "Заказы" SET "Статус_заказа" = 'Отменён' WHERE "id_Заказа" = $1`,
    [order["id_Заказа"]]
  );

  return {
    refundMoney: Math.round(refundMoney * 100) / 100,
    refundBonus: Math.round(refundBonus * 100) / 100
  };
}

// Отмена заказа сборщиком: деньги и бонусы возвращаются покупателю
app.post('/api/collector/order/:id/cancel', async (req, res) => {
  const orderId = req.params.id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT "id_Заказа", "Статус_заказа", "Оплачено_баллами", "Оплачено_картой",
              "Стоимость_заказа", "id_Покупателя"
       FROM "Заказы"
       WHERE "id_Заказа" = $1 FOR UPDATE`,
      [orderId]
    );

    if (orderRes.rowCount === 0) {
      const e = new Error('Заказ не найден');
      e.status = 404;
      throw e;
    }

    const order = orderRes.rows[0];
    if (!['Оформлен', 'В сборке'].includes(order["Статус_заказа"])) {
      const e = new Error('Отменить можно только заказ в статусе «Оформлен»');
      e.status = 409;
      throw e;
    }

    const refund = await cancelOrderWithRefund(client, order);

    await client.query('COMMIT');

    res.json({ success: true, ...refund });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Ошибка отмены заказа сборщиком:', err);
    res.status(err.status || 500).send(err.status ? err.message : 'Ошибка сервера');
  } finally {
    client.release();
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

  let query = `SELECT t.*,
    ${discountedPriceSql('t')} AS "Цена_со_скидкой",
    ${discountPercentSql('t')} AS "Размер_скидки"
    FROM "Товар" t WHERE 1=1`;
  const params = [];

  // Фильтрация по названию товара
  if (search && search !== '') {
    params.push(`%${search}%`);
    query += ` AND t."Название_товара" ILIKE $${params.length}`;
  }

  // Фильтрация по категории
  if (category && category !== 'Не выбрано' && category !== '') {
    params.push(category);
    query += ` AND t."Категория" = $${params.length}`;
  }

  // Сортировка по итоговой цене (с учётом скидки)
  if (sort === 'price-asc') {
    query += ' ORDER BY "Цена_со_скидкой" ASC';
  } else if (sort === 'price-desc') {
    query += ' ORDER BY "Цена_со_скидкой" DESC';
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

// Обогащает позиции корзины актуальными ценами из БД (с учётом действующих акций)
async function enrichCartWithPrices(cart) {
  if (!Array.isArray(cart) || cart.length === 0) return [];

  const ids = cart
    .map(item => Number(item.id))
    .filter(id => Number.isInteger(id));

  if (ids.length === 0) return cart;

  const result = await pool.query(
    `SELECT t."id_Товара" AS id,
            t."Название_товара" AS name,
            t."Изображение" AS image,
            t."Цена" AS "basePrice",
            ${discountedPriceSql('t')} AS price,
            ${discountPercentSql('t')} AS discount
     FROM "Товар" t
     WHERE t."id_Товара" = ANY($1::int[])`,
    [ids]
  );

  const byId = new Map(result.rows.map(row => [Number(row.id), row]));

  return cart.map(item => {
    const fresh = byId.get(Number(item.id));
    if (!fresh) return item;

    return {
      id: Number(item.id),
      name: fresh.name || item.name,
      image: fresh.image || item.image,
      quantity: Number(item.quantity) || 1,
      price: Number(fresh.price),
      basePrice: Number(fresh.basePrice),
      discount: Number(fresh.discount) || 0
    };
  });
}

// API для получения корзины
app.get('/get-cart', async (req, res) => {
  const cart = req.cookies.cart ? JSON.parse(req.cookies.cart) : [];
  try {
    res.send(await enrichCartWithPrices(cart));
  } catch (err) {
    console.error('Ошибка при получении корзины:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.get('/get-checkout', async (req, res) => {
  const checkout = req.cookies.cart ? JSON.parse(req.cookies.cart) : [];
  try {
    res.send(await enrichCartWithPrices(checkout));
  } catch (err) {
    console.error('Ошибка при получении корзины для оформления:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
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
      t.*, 
      u."Название" AS "Единицы_измерения",
      ${discountedPriceSql('t')} AS "Цена_со_скидкой",
      ${discountPercentSql('t')} AS "Размер_скидки"
    FROM "Товар" t
    JOIN "Единицы_Измерения" u ON t."id_Единицы_Измерения" = u."id_Единицы_Измерения"
    WHERE t."id_Товара" = $1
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
      `SELECT t."id_Товара", t."Цена", ${discountedPriceSql('t')} AS "Цена_со_скидкой"
       FROM "Товар" t WHERE t."id_Товара" = ANY($1::int[])`,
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
      // Цена с учётом действующей акции на момент оформления
      const price = Number(g["Цена_со_скидкой"]);
      total += price * qty;
      return { id: Number(g["id_Товара"]), qty };
    });
    total = Math.round(total * 100) / 100;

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


// ===== Администратор =====

// Названия товаров для выпадающего списка в форме акции
app.get('/api/products/names', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT "id_Товара" AS id, "Название_товара" AS name FROM "Товар" ORDER BY "Название_товара"'
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка получения названий товаров:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Доступ к админским API только для роли "Администратор"
app.use('/api/admin', async (req, res, next) => {
  const employeeId = req.session.employeeId;
  if (!employeeId) {
    return res.status(401).json({ error: 'Не авторизован' });
  }

  try {
    const result = await pool.query(
      `SELECT 1
       FROM "Сотрудник_Роли" sr
       JOIN "Роли_Сотрудников" r ON r."id_Роли" = sr."id_Роли"
       WHERE sr."id_Сотрудника" = $1 AND r."Название" = 'Администратор'`,
      [employeeId]
    );

    if (result.rowCount === 0) {
      return res.status(403).json({ error: 'Нет прав администратора' });
    }

    next();
  } catch (err) {
    console.error('Ошибка проверки прав администратора:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// Список отзывов с ответами администратора
app.get('/api/admin/reviews', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT o."id_Отзыва" AS id,
             o."Текст_отзыва" AS "текст",
             o."Оценка" AS "оценка",
             o."Ответ_администратора" AS "ответ",
             o."Дата_оставления" AS "дата",
             o."id_Заказа" AS "orderId"
      FROM "Отзывы" o
      ORDER BY o."Дата_оставления" DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка получения отзывов:', err);
    res.status(500).send('Ошибка получения отзывов');
  }
});

// Ответ администратора на отзыв
app.post('/api/admin/reviews/:id', async (req, res) => {
  const { id } = req.params;
  const ответ = (req.body.ответ || '').trim();

  if (!ответ) {
    return res.status(400).send('Пустой ответ');
  }

  try {
    const result = await pool.query(
      'UPDATE "Отзывы" SET "Ответ_администратора" = $1 WHERE "id_Отзыва" = $2',
      [ответ, id]
    );

    if (result.rowCount === 0) {
      return res.status(404).send('Отзыв не найден');
    }

    res.sendStatus(200);
  } catch (err) {
    console.error('Ошибка добавления ответа:', err);
    res.status(500).send('Ошибка при добавлении ответа');
  }
});

// Список всех акций со статусом
app.get('/api/admin/promotions', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT a."id_Акции" AS id,
             a."Название" AS title,
             t."Название_товара" AS product,
             a."Размер_скидки" AS discount,
             a."Дата_начала" AS start,
             a."Дата_конца" AS end,
             CASE
               WHEN NOW() < a."Дата_начала" THEN 'Запланирована'
               WHEN NOW() > a."Дата_конца" THEN 'Завершена'
               ELSE 'Активна'
             END AS status
      FROM "Акции" a
      JOIN "Товар" t ON t."id_Товара" = a."id_Товара"
      ORDER BY a."Дата_начала" DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка получения акций:', err);
    res.status(500).send('Ошибка получения акций');
  }
});

// Создание акции
app.post('/api/admin/promotions', async (req, res) => {
  const { title, productId, discount, startDate, endDate } = req.body;

  // Даты из поля datetime-local приходят без часового пояса ("2026-12-01T18:00").
  // Сохраняем их как есть, чтобы сравнение с NOW() не сдвигалось на разницу зон.
  const toLocalTimestamp = (value) => {
    if (!value) return null;
    const normalized = String(value).trim().replace('T', ' ');
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(normalized)) return null;
    return normalized.length === 16 ? `${normalized}:00` : normalized;
  };

  const start = toLocalTimestamp(startDate);
  const end = toLocalTimestamp(endDate);
  const discountValue = Number(discount);

  if (!title || !String(title).trim()) {
    return res.status(400).send('Укажите название акции');
  }
  if (!Number.isInteger(discountValue) || discountValue < 1 || discountValue > 99) {
    return res.status(400).send('Размер скидки должен быть от 1 до 99%');
  }
  if (!start || !end) {
    return res.status(400).send('Некорректные даты акции');
  }
  if (end <= start) {
    return res.status(400).send('Дата окончания должна быть позже даты начала');
  }

  try {
    const productRes = await pool.query(
      'SELECT 1 FROM "Товар" WHERE "id_Товара" = $1',
      [productId]
    );
    if (productRes.rowCount === 0) {
      return res.status(400).send('Товар не найден');
    }

    await pool.query(
      `INSERT INTO "Акции" ("Название", "Дата_начала", "Дата_конца", "Размер_скидки", "id_Товара")
       VALUES ($1, $2, $3, $4, $5)`,
      [String(title).trim(), start, end, discountValue, productId]
    );

    res.sendStatus(201);
  } catch (err) {
    console.error('Ошибка создания акции:', err);
    res.status(500).send('Ошибка создания акции');
  }
});


//Акции на главной странице: только действующие сейчас
app.get('/api/discount-products', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT DISTINCT ON (t."id_Товара")
             t."id_Товара", t."Название_товара", t."Цена", t."Изображение",
             t."Категория", a."Размер_скидки"
      FROM "Акции" a
      JOIN "Товар" t ON t."id_Товара" = a."id_Товара"
      WHERE a."Дата_начала" <= NOW() AND a."Дата_конца" >= NOW()
      ORDER BY t."id_Товара", a."Размер_скидки" DESC
    `);
    
    res.json(result.rows);
  } catch (err) {
    console.error('Ошибка при получении акционных товаров:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ===== US7: личная статистика сотрудника (сборщик и курьер) =====
app.get('/api/stats/employee', async (req, res) => {
  const employeeId = req.session.employeeId;
  if (!employeeId) {
    return res.status(401).json({ error: 'Не авторизован' });
  }

  try {
    const rolesRes = await pool.query(
      `SELECT r."Название" AS role
       FROM "Сотрудник_Роли" sr
       JOIN "Роли_Сотрудников" r ON r."id_Роли" = sr."id_Роли"
       WHERE sr."id_Сотрудника" = $1
       ORDER BY r."Название"`,
      [employeeId]
    );
    const roles = rolesRes.rows.map(r => r.role);

    const dayF = statsPeriodFilter('day', 'z');
    const monthF = statsPeriodFilter('month', 'z');

    const statsFor = async (role) => {
      // Сборщик считает заказы, прошедшие сборку (их статус уже сменился на «В пути»/«Доставлен»),
      // курьер — только фактически доставленные.
      const doneStatuses = role === 'Сборщик'
        ? ['Собран', 'В пути', 'Доставлен']
        : ['Доставлен'];
      // Заказы, которые сейчас ждут именно этого сотрудника
      const activeStatuses = role === 'Сборщик'
        ? ['Оформлен', 'В сборке']
        : ['Собран', 'В пути'];

      // 1) Выполненные заказы и суммы
      const ordersRes = await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE ${dayF})   AS today,
           COUNT(*) FILTER (WHERE ${monthF}) AS month,
           COUNT(*)                          AS total,
           COALESCE(SUM(z."Стоимость_заказа") FILTER (WHERE ${dayF}), 0)   AS sum_today,
           COALESCE(SUM(z."Стоимость_заказа") FILTER (WHERE ${monthF}), 0) AS sum_month,
           COALESCE(SUM(z."Стоимость_заказа"), 0)                          AS sum_total
         FROM "Заказ_Сотрудник" zs
         JOIN "Заказы" z ON z."id_Заказа" = zs."id_Заказа"
         WHERE zs."id_Сотрудника" = $1
           AND zs."Роль" = $2
           AND z."Статус_заказа" = ANY($3::text[])`,
        [employeeId, role, doneStatuses]
      );

      // 2) Единицы товара и число позиций в выполненных заказах
      const itemsRes = await pool.query(
        `SELECT
           COALESCE(SUM(ct."Количество") FILTER (WHERE ${dayF}), 0)   AS units_today,
           COALESCE(SUM(ct."Количество") FILTER (WHERE ${monthF}), 0) AS units_month,
           COALESCE(SUM(ct."Количество"), 0)                          AS units_total,
           COUNT(ct."id_Товара") FILTER (WHERE ${dayF})   AS pos_today,
           COUNT(ct."id_Товара") FILTER (WHERE ${monthF}) AS pos_month,
           COUNT(ct."id_Товара")                          AS pos_total
         FROM "Заказ_Сотрудник" zs
         JOIN "Заказы" z ON z."id_Заказа" = zs."id_Заказа"
         JOIN "Корзина" k ON k."id_Заказа" = z."id_Заказа"
         JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
         WHERE zs."id_Сотрудника" = $1
           AND zs."Роль" = $2
           AND z."Статус_заказа" = ANY($3::text[])`,
        [employeeId, role, doneStatuses]
      );

      // 3) Отменённые заказы, закреплённые за сотрудником
      const cancelledRes = await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE ${dayF})   AS today,
           COUNT(*) FILTER (WHERE ${monthF}) AS month,
           COUNT(*)                          AS total
         FROM "Заказ_Сотрудник" zs
         JOIN "Заказы" z ON z."id_Заказа" = zs."id_Заказа"
         WHERE zs."id_Сотрудника" = $1
           AND zs."Роль" = $2
           AND z."Статус_заказа" = 'Отменён'`,
        [employeeId, role]
      );

      // 4) Заказы, ожидающие сотрудника прямо сейчас, и сколько они уже ждут
      const activeRes = await pool.query(
        `SELECT COUNT(*) AS count,
                COALESCE(AVG(EXTRACT(EPOCH FROM (NOW() - z."Дата_создания"))), 0) AS avg_seconds,
                COALESCE(MAX(EXTRACT(EPOCH FROM (NOW() - z."Дата_создания"))), 0) AS max_seconds
         FROM "Заказ_Сотрудник" zs
         JOIN "Заказы" z ON z."id_Заказа" = zs."id_Заказа"
         WHERE zs."id_Сотрудника" = $1
           AND zs."Роль" = $2
           AND z."Статус_заказа" = ANY($3::text[])`,
        [employeeId, role, activeStatuses]
      );

      // 5) Активность по дням за последние STATS_CHART_DAYS дней
      const chartRes = await pool.query(
        `SELECT to_char(d.day, 'DD.MM') AS label,
                COALESCE(agg.cnt, 0)   AS count,
                COALESCE(agg.units, 0) AS units
         FROM generate_series(
                date_trunc('day', NOW()) - ($4::int || ' days')::interval,
                date_trunc('day', NOW()),
                '1 day'
              ) AS d(day)
         LEFT JOIN (
           SELECT date_trunc('day', z."Дата_создания") AS day,
                  COUNT(DISTINCT z."id_Заказа")        AS cnt,
                  COALESCE(SUM(ct."Количество"), 0)    AS units
           FROM "Заказ_Сотрудник" zs
           JOIN "Заказы" z ON z."id_Заказа" = zs."id_Заказа"
           LEFT JOIN "Корзина" k ON k."id_Заказа" = z."id_Заказа"
           LEFT JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
           WHERE zs."id_Сотрудника" = $1
             AND zs."Роль" = $2
             AND z."Статус_заказа" = ANY($3::text[])
           GROUP BY 1
         ) agg ON agg.day = d.day
         ORDER BY d.day`,
        [employeeId, role, doneStatuses, STATS_CHART_DAYS - 1]
      );

      const o = ordersRes.rows[0];
      const it = itemsRes.rows[0];
      const c = cancelledRes.rows[0];
      const a = activeRes.rows[0];

      const done = Number(o.total) || 0;
      const cancelledTotal = Number(c.total) || 0;

      return {
        role,
        title: role === 'Сборщик' ? 'Сборка' : 'Доставка',
        unit: role === 'Сборщик' ? 'собрано заказов' : 'доставлено заказов',

        today: Number(o.today) || 0,
        month: Number(o.month) || 0,
        total: done,

        sumToday: Math.round(Number(o.sum_today) * 100) / 100,
        sumMonth: Math.round(Number(o.sum_month) * 100) / 100,
        sumTotal: Math.round(Number(o.sum_total) * 100) / 100,

        units: {
          today: Number(it.units_today) || 0,
          month: Number(it.units_month) || 0,
          total: Number(it.units_total) || 0
        },
        positions: {
          today: Number(it.pos_today) || 0,
          month: Number(it.pos_month) || 0,
          total: Number(it.pos_total) || 0
        },
        cancelled: {
          today: Number(c.today) || 0,
          month: Number(c.month) || 0,
          total: cancelledTotal
        },

        // Доля отмен среди закреплённых заказов
        cancelRate: done + cancelledTotal > 0
          ? Math.round((cancelledTotal / (done + cancelledTotal)) * 1000) / 10
          : 0,

        active: {
          count: Number(a.count) || 0,
          avgHours: Math.round((Number(a.avg_seconds) / 3600) * 10) / 10,
          maxHours: Math.round((Number(a.max_seconds) / 3600) * 10) / 10
        },

        chart: chartRes.rows.map(r => ({
          label: r.label,
          count: Number(r.count) || 0,
          units: Number(r.units) || 0
        }))
      };
    };

    const blocks = [];
    if (roles.includes('Сборщик')) blocks.push(await statsFor('Сборщик'));
    if (roles.includes('Курьер')) blocks.push(await statsFor('Курьер'));

    res.json({ roles, chartDays: STATS_CHART_DAYS, blocks });
  } catch (err) {
    console.error('Ошибка получения статистики сотрудника:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// ===== US8: дашборд администратора =====
app.get('/api/admin/stats', async (req, res) => {
  const period = ['day', 'month', 'all'].includes(req.query.period) ? req.query.period : 'month';
  const filter = statsPeriodFilter(period, 'z');

  // Динамика: день — по часам, месяц — по дням, всё время — по месяцам
  const chartSql = {
    day: `
      SELECT to_char(d.bucket, 'HH24:00') AS label,
             COALESCE(agg.cnt, 0) AS count,
             COALESCE(agg.sum, 0) AS sum,
             COALESCE(agg.cancelled, 0) AS cancelled
      FROM generate_series(
             date_trunc('hour', NOW()) - interval '23 hours',
             date_trunc('hour', NOW()),
             interval '1 hour') AS d(bucket)
      LEFT JOIN (
        SELECT date_trunc('hour', z."Дата_создания") AS bucket,
               COUNT(*) FILTER (WHERE z."Статус_заказа" <> 'Отменён') AS cnt,
               COALESCE(SUM(z."Стоимость_заказа") FILTER (WHERE z."Статус_заказа" <> 'Отменён'), 0) AS sum,
               COUNT(*) FILTER (WHERE z."Статус_заказа" = 'Отменён') AS cancelled
        FROM "Заказы" z GROUP BY 1
      ) agg ON agg.bucket = d.bucket
      ORDER BY d.bucket`,
    month: `
      SELECT to_char(d.bucket, 'DD.MM') AS label,
             COALESCE(agg.cnt, 0) AS count,
             COALESCE(agg.sum, 0) AS sum,
             COALESCE(agg.cancelled, 0) AS cancelled
      FROM generate_series(
             date_trunc('day', NOW()) - interval '29 days',
             date_trunc('day', NOW()),
             interval '1 day') AS d(bucket)
      LEFT JOIN (
        SELECT date_trunc('day', z."Дата_создания") AS bucket,
               COUNT(*) FILTER (WHERE z."Статус_заказа" <> 'Отменён') AS cnt,
               COALESCE(SUM(z."Стоимость_заказа") FILTER (WHERE z."Статус_заказа" <> 'Отменён'), 0) AS sum,
               COUNT(*) FILTER (WHERE z."Статус_заказа" = 'Отменён') AS cancelled
        FROM "Заказы" z GROUP BY 1
      ) agg ON agg.bucket = d.bucket
      ORDER BY d.bucket`,
    all: `
      WITH months AS (
        SELECT generate_series(
                 date_trunc('month', COALESCE((SELECT MIN("Дата_создания") FROM "Заказы"), NOW())),
                 date_trunc('month', NOW()),
                 interval '1 month') AS bucket
      )
      SELECT to_char(m.bucket, 'MM.YY') AS label,
             COALESCE(agg.cnt, 0) AS count,
             COALESCE(agg.sum, 0) AS sum,
             COALESCE(agg.cancelled, 0) AS cancelled
      FROM months m
      LEFT JOIN (
        SELECT date_trunc('month', z."Дата_создания") AS bucket,
               COUNT(*) FILTER (WHERE z."Статус_заказа" <> 'Отменён') AS cnt,
               COALESCE(SUM(z."Стоимость_заказа") FILTER (WHERE z."Статус_заказа" <> 'Отменён'), 0) AS sum,
               COUNT(*) FILTER (WHERE z."Статус_заказа" = 'Отменён') AS cancelled
        FROM "Заказы" z GROUP BY 1
      ) agg ON agg.bucket = m.bucket
      ORDER BY m.bucket`,
  };

  try {
    // Сводка по заказам за период
    const ordersRes = await pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE z."Статус_заказа" <> 'Отменён') AS count,
         COALESCE(SUM(z."Стоимость_заказа") FILTER (WHERE z."Статус_заказа" <> 'Отменён'), 0) AS sum,
         COUNT(*) FILTER (WHERE z."Статус_заказа" = 'Отменён') AS cancelled,
         COALESCE(SUM(z."Оплачено_баллами") FILTER (WHERE z."Статус_заказа" <> 'Отменён'), 0) AS bonuses,
         COALESCE(SUM(z."Оплачено_картой") FILTER (WHERE z."Статус_заказа" <> 'Отменён'), 0) AS card
       FROM "Заказы" z
       WHERE ${filter}`
    );

    const ordersRow = ordersRes.rows[0];

    // Распределение заказов по статусам
    const statusesRes = await pool.query(
      `SELECT z."Статус_заказа" AS status, COUNT(*) AS count
       FROM "Заказы" z
       WHERE ${filter}
       GROUP BY 1
       ORDER BY count DESC`
    );

    // Продажи по товарам: выручка распределяется пропорционально фактически оплаченной сумме заказа
    const productsRes = await pool.query(
      `WITH base AS (
         SELECT k."id_Заказа" AS order_id,
                SUM(t."Цена" * ct."Количество") AS base_sum
         FROM "Корзина" k
         JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
         JOIN "Товар" t ON t."id_Товара" = ct."id_Товара"
         GROUP BY k."id_Заказа"
       )
       SELECT t."id_Товара" AS id,
              t."Название_товара" AS name,
              t."Категория" AS category,
              SUM(ct."Количество") AS units,
              ROUND(SUM(
                ct."Количество" * t."Цена" *
                CASE WHEN COALESCE(b.base_sum, 0) > 0
                     THEN z."Стоимость_заказа" / b.base_sum
                     ELSE 1 END
              )::numeric, 2) AS revenue
       FROM "Заказы" z
       JOIN "Корзина" k ON k."id_Заказа" = z."id_Заказа"
       JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
       JOIN "Товар" t ON t."id_Товара" = ct."id_Товара"
       LEFT JOIN base b ON b.order_id = z."id_Заказа"
       WHERE z."Статус_заказа" <> 'Отменён'
         AND ${filter}
       GROUP BY t."id_Товара", t."Название_товара", t."Категория"
       ORDER BY revenue DESC, units DESC`
    );

    // Выручка по категориям товаров
    const categoriesRes = await pool.query(
      `WITH base AS (
         SELECT k."id_Заказа" AS order_id,
                SUM(t."Цена" * ct."Количество") AS base_sum
         FROM "Корзина" k
         JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
         JOIN "Товар" t ON t."id_Товара" = ct."id_Товара"
         GROUP BY k."id_Заказа"
       )
       SELECT COALESCE(t."Категория", 'Без категории') AS name,
              SUM(ct."Количество") AS units,
              ROUND(SUM(
                ct."Количество" * t."Цена" *
                CASE WHEN COALESCE(b.base_sum, 0) > 0
                     THEN z."Стоимость_заказа" / b.base_sum
                     ELSE 1 END
              )::numeric, 2) AS revenue
       FROM "Заказы" z
       JOIN "Корзина" k ON k."id_Заказа" = z."id_Заказа"
       JOIN "Корзина_Товар" ct ON ct."id_Корзины" = k."id_Корзины"
       JOIN "Товар" t ON t."id_Товара" = ct."id_Товара"
       LEFT JOIN base b ON b.order_id = z."id_Заказа"
       WHERE z."Статус_заказа" <> 'Отменён'
         AND ${filter}
       GROUP BY 1
       ORDER BY revenue DESC`
    );

    // Клиенты: всего в базе и сколько покупали за период
    const customersRes = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM "Покупатель") AS total,
         COUNT(DISTINCT z."id_Покупателя") AS active
       FROM "Заказы" z
       WHERE ${filter} AND z."Статус_заказа" <> 'Отменён'`
    );

    // Динамика за выбранный период
    const chartRes = await pool.query(chartSql[period]);

    // Статистика по сотрудникам: сборщики и курьеры отдельно
    const employeesRes = await pool.query(
      `SELECT s."id_Сотрудника" AS id,
              TRIM(CONCAT_WS(' ', s."Фамилия", s."Имя")) AS name,
              zs."Роль" AS role,
              COUNT(*) AS count,
              COALESCE(SUM(z."Стоимость_заказа"), 0) AS sum
       FROM "Заказ_Сотрудник" zs
       JOIN "Заказы" z ON z."id_Заказа" = zs."id_Заказа"
       JOIN "Сотрудники" s ON s."id_Сотрудника" = zs."id_Сотрудника"
       WHERE ${filter}
         AND (
           (zs."Роль" = 'Сборщик' AND z."Статус_заказа" IN ('Собран', 'В пути', 'Доставлен'))
           OR (zs."Роль" = 'Курьер' AND z."Статус_заказа" = 'Доставлен')
         )
       GROUP BY s."id_Сотрудника", s."Фамилия", s."Имя", zs."Роль"
       ORDER BY count DESC`
    );

    const count = Number(ordersRow.count) || 0;
    const sum = Math.round(Number(ordersRow.sum) * 100) / 100;
    const cancelled = Number(ordersRow.cancelled) || 0;
    const totalOrders = count + cancelled;

    res.json({
      period,
      orders: {
        count,
        sum,
        cancelled,
        avgCheck: count > 0 ? Math.round((sum / count) * 100) / 100 : 0,
        cancelRate: totalOrders > 0 ? Math.round((cancelled / totalOrders) * 1000) / 10 : 0
      },
      payments: {
        bonuses: Math.round(Number(ordersRow.bonuses) * 100) / 100,
        card: Math.round(Number(ordersRow.card) * 100) / 100
      },
      statuses: statusesRes.rows.map(r => ({
        status: r.status,
        count: Number(r.count) || 0
      })),
      customers: {
        total: Number(customersRes.rows[0].total) || 0,
        active: Number(customersRes.rows[0].active) || 0
      },
      chart: chartRes.rows.map(r => ({
        label: r.label,
        count: Number(r.count) || 0,
        sum: Math.round(Number(r.sum) * 100) / 100,
        cancelled: Number(r.cancelled) || 0
      })),
      products: productsRes.rows.map(p => ({
        id: p.id,
        name: p.name,
        category: p.category,
        units: Number(p.units) || 0,
        revenue: Number(p.revenue) || 0
      })),
      categories: categoriesRes.rows.map(c => ({
        name: c.name,
        units: Number(c.units) || 0,
        revenue: Number(c.revenue) || 0
      })),
      employees: {
        collectors: employeesRes.rows
          .filter(e => e.role === 'Сборщик')
          .map(e => ({ id: e.id, name: e.name, count: Number(e.count), sum: Math.round(Number(e.sum) * 100) / 100 })),
        couriers: employeesRes.rows
          .filter(e => e.role === 'Курьер')
          .map(e => ({ id: e.id, name: e.name, count: Number(e.count), sum: Math.round(Number(e.sum) * 100) / 100 }))
      }
    });
  } catch (err) {
    console.error('Ошибка получения статистики администратора:', err);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});



app.listen(PORT, () => {
  console.log(`Сервер запущен на http://localhost:${PORT}`);
  

  
});
