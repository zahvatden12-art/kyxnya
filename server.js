const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(bodyParser.json());
app.use(express.static(__dirname));

// --- ПОДКЛЮЧЕНИЕ К БАЗЕ ДАННЫХ ---
// Используем пул соединений для избежания зависаний
const pool = mysql.createPool({
    host: 'localhost',
    user: 'root',
    password: 'Qazwsx110$',
    database: 'kitchen_shop',
    port: 3306,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Проверка подключения к серверу MySQL
const testConnection = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: 'Qazwsx110$',
    port: 3306
});

testConnection.connect((err) => {
    if (err) {
        console.error('❌ ОШИБКА ПОДКЛЮЧЕНИЯ К MYSQL:', err.code);
        console.error('Текст ошибки:', err.message);
        
        if (err.code === 'ER_ACCESS_DENIED_ERROR') {
            console.log('⚠️  Неверный логин или пароль! Проверь:');
            console.log('   User: root');
            console.log('   Password: Qazwsx110$');
        }
        return;
    }
    
    console.log('✅ Подключение к серверу MySQL успешно!');
    
    // Создаем базу данных если её нет
    testConnection.query("CREATE DATABASE IF NOT EXISTS kitchen_shop", (err) => {
        if (err) {
            console.error('Ошибка создания базы:', err);
            return;
        }
        console.log('✅ База данных kitchen_shop проверена/создана');
        
        // Переключаемся на базу
        testConnection.query("USE kitchen_shop", (err) => {
            if (err) {
                console.error('Ошибка перехода к базе:', err);
                return;
            }
            
            // Создаем таблицу users
            const createTableQuery = `
                CREATE TABLE IF NOT EXISTS users (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    username VARCHAR(100) NOT NULL,
                    email VARCHAR(100) UNIQUE NOT NULL,
                    password VARCHAR(255) NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `;
            
            testConnection.query(createTableQuery, (err) => {
                if (err) {
                    console.error('Ошибка создания таблицы:', err);
                } else {
                    console.log('✅ Таблица users готова к работе');
                }
                
                // Закрываем тестовое соединение
                testConnection.end();
            });
        });
    });
});

// --- МАРШРУТЫ ---

// Проверка работы сервера
app.get('/health', (req, res) => {
    pool.getConnection((err, connection) => {
        if (err) {
            console.error('Ошибка получения соединения:', err);
            return res.json({ 
                status: 'error', 
                message: 'Нет соединения с БД',
                error: err.code 
            });
        }
        
        connection.ping((pingErr) => {
            connection.release(); // Важно: всегда возвращаем соединение!
            
            if (pingErr) {
                return res.json({ 
                    status: 'error', 
                    message: 'БД не отвечает' 
                });
            }
            
            res.json({ 
                status: 'ok', 
                message: 'Сервер и БД работают',
                database: 'kitchen_shop'
            });
        });
    });
});

// Регистрация - ИСПРАВЛЕННАЯ ВЕРСИЯ
app.post('/register', (req, res) => {
    console.log('Получен запрос на регистрацию:', req.body);
    
    const { username, email, password } = req.body;
    
    // Проверяем все ли поля заполнены
    if (!username || !email || !password) {
        console.log('Не все поля заполнены');
        return res.status(400).json({ 
            success: false, 
            message: 'Заполните все поля' 
        });
    }
    
    // Простая валидация email
    if (!email.includes('@') || !email.includes('.')) {
        return res.status(400).json({ 
            success: false, 
            message: 'Введите корректный email' 
        });
    }
    
    // Получаем соединение из пула
    pool.getConnection((err, connection) => {
        if (err) {
            console.error('Ошибка получения соединения:', err);
            return res.status(500).json({ 
                success: false, 
                message: 'Ошибка подключения к базе данных' 
            });
        }
        
        console.log('Проверяем, существует ли email:', email);
        
        // Сначала проверяем, нет ли такого email
        const checkEmailQuery = "SELECT id FROM users WHERE email = ?";
        connection.query(checkEmailQuery, [email], (checkErr, checkResults) => {
            if (checkErr) {
                connection.release(); // Важно: освобождаем соединение!
                console.error('Ошибка проверки email:', checkErr);
                return res.status(500).json({ 
                    success: false, 
                    message: 'Ошибка базы данных при проверке email' 
                });
            }
            
            if (checkResults.length > 0) {
                connection.release(); // Освобождаем соединение!
                console.log('Email уже занят:', email);
                return res.status(400).json({ 
                    success: false, 
                    message: 'Этот email уже зарегистрирован' 
                });
            }
            
            console.log('Добавляем нового пользователя:', username);
            
            // Добавляем пользователя
            const insertQuery = "INSERT INTO users (username, email, password) VALUES (?, ?, ?)";
            connection.query(insertQuery, [username, email, password], (insertErr, insertResults) => {
                connection.release(); // Важно: освобождаем соединение после запроса!
                
                if (insertErr) {
                    console.error('Ошибка добавления пользователя:', insertErr);
                    
                    if (insertErr.code === 'ER_DUP_ENTRY') {
                        return res.status(400).json({ 
                            success: false, 
                            message: 'Email уже занят' 
                        });
                    }
                    
                    return res.status(500).json({ 
                        success: false, 
                        message: 'Ошибка при регистрации пользователя' 
                    });
                }
                
                console.log('✅ Пользователь успешно зарегистрирован. ID:', insertResults.insertId);
                
                res.json({ 
                    success: true, 
                    message: 'Регистрация успешна!',
                    userId: insertResults.insertId
                });
            });
        });
    });
});

// Вход
app.post('/login', (req, res) => {
    console.log('Получен запрос на вход:', req.body);
    
    const { email, password } = req.body;
    
    if (!email || !password) {
        return res.status(400).json({ 
            success: false, 
            message: 'Заполните все поля' 
        });
    }
    
    pool.getConnection((err, connection) => {
        if (err) {
            console.error('Ошибка получения соединения:', err);
            return res.status(500).json({ 
                success: false, 
                message: 'Ошибка подключения к базе данных' 
            });
        }
        
        const query = "SELECT id, username, email FROM users WHERE email = ? AND password = ?";
        
        connection.query(query, [email, password], (queryErr, results) => {
            connection.release(); // Важно: освобождаем соединение!
            
            if (queryErr) {
                console.error('Ошибка запроса:', queryErr);
                return res.status(500).json({ 
                    success: false, 
                    message: 'Ошибка базы данных' 
                });
            }
            
            if (results.length === 0) {
                return res.status(401).json({ 
                    success: false, 
                    message: 'Неверный email или пароль' 
                });
            }
            
            console.log('✅ Успешный вход пользователя:', results[0].email);
            
            res.json({ 
                success: true, 
                message: 'Вход выполнен',
                user: results[0]
            });
        });
    });
});

// Получить всех пользователей (для тестирования)
app.get('/users', (req, res) => {
    pool.getConnection((err, connection) => {
        if (err) {
            console.error('Ошибка получения соединения:', err);
            return res.status(500).json({ 
                success: false, 
                message: 'Ошибка БД' 
            });
        }
        
        connection.query("SELECT id, username, email, created_at FROM users", (queryErr, results) => {
            connection.release();
            
            if (queryErr) {
                console.error('Ошибка запроса:', queryErr);
                return res.status(500).json({ 
                    success: false, 
                    message: 'Ошибка БД' 
                });
            }
            
            res.json({
                success: true,
                users: results
            });
        });
    });
});

// Главная страница
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Запуск сервера
app.listen(PORT, () => {
    console.log(`🚀 Сервер запущен: http://localhost:${PORT}`);
    console.log(`📊 Проверь состояние сервера: http://localhost:${PORT}/health`);
    console.log(`👥 Список пользователей: http://localhost:${PORT}/users`);
});

// Обработка ошибок для избежания падения сервера
process.on('uncaughtException', (err) => {
    console.error('Неперехваченная ошибка:', err);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Неперехваченный Promise rejection:', reason);
});