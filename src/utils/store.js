import Database from 'better-sqlite3';
import { CONFIG } from '../config/index.js';
import { logger } from './logger.js';
import path from 'path';
import fs from 'fs';

const dbDir = path.dirname(CONFIG.DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(CONFIG.DB_PATH);

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS customers (
    phone TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    landmark TEXT,
    area TEXT,
    altPhone TEXT,
    createdAt INTEGER,
    totalOrders INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS orders (
    orderId TEXT PRIMARY KEY,
    customerPhone TEXT,
    name TEXT,
    address TEXT,
    landmark TEXT,
    area TEXT,
    kg INTEGER,
    pricePerKg INTEGER,
    deliveryFee INTEGER,
    total INTEGER,
    status TEXT DEFAULT 'pending',
    createdAt INTEGER,
    updatedAt INTEGER,
    FOREIGN KEY (customerPhone) REFERENCES customers(phone)
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
`);

export const store = {
  // Customers
  getCustomer: (phone) => {
    return db.prepare('SELECT * FROM customers WHERE phone = ?').get(phone);
  },
  
  createCustomer: (data) => {
    const stmt = db.prepare(`
      INSERT INTO customers (phone, name, address, landmark, area, altPhone, createdAt, totalOrders)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    `);
    stmt.run(data.phone, data.name, data.address, data.landmark, data.area, data.altPhone, Date.now());
  },
  
  updateCustomerAddress: (phone, address) => {
    db.prepare('UPDATE customers SET address = ? WHERE phone = ?').run(address, phone);
  },

  // Orders
  createOrder: (order) => {
    const stmt = db.prepare(`
      INSERT INTO orders (orderId, customerPhone, name, address, landmark, area, kg, pricePerKg, deliveryFee, total, status, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      order.orderId, order.customerPhone, order.name, order.address, order.landmark, order.area,
      order.kg, order.pricePerKg, order.deliveryFee, order.total, order.status,
      Date.now(), Date.now()
    );
    
    // Increment customer order count
    db.prepare('UPDATE customers SET totalOrders = totalOrders + 1 WHERE phone = ?').run(order.customerPhone);
  },
  
  getOrder: (orderId) => {
    return db.prepare('SELECT * FROM orders WHERE orderId = ?').get(orderId);
  },
  
  updateOrderStatus: (orderId, status) => {
    db.prepare('UPDATE orders SET status = ?, updatedAt = ? WHERE orderId = ?').run(status, Date.now(), orderId);
  },
  
  getPendingOrders: () => {
    return db.prepare('SELECT * FROM orders WHERE status = ? ORDER BY createdAt DESC').all('pending');
  },
  
  getTodaysOrders: () => {
    const today = new Date().toDateString();
    return db.prepare('SELECT * FROM orders WHERE date(createdAt/1000, "unixepoch") = date("now")').all();
  },

  // Settings
  getSetting: (key) => {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? JSON.parse(row.value) : null;
  },
  
  setSetting: (key, value) => {
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
      .run(key, JSON.stringify(value));
  }
};

// Initialize default price
if (!store.getSetting('pricePerKg')) {
  store.setSetting('pricePerKg', 1200);
}

export default store;11