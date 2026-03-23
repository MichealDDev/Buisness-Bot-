import store from '../utils/store.js';
import { CONFIG, STATUSES } from '../config/index.js';
import { sendMessage, notifyOrderStatusChange } from '../services/notifications.js';

export async function handleSellerCommand(sock, phone, command, args) {
  const isAdmin = CONFIG.ADMIN_NUMBERS.includes(phone);
  if (!isAdmin) return;
  
  const [action, param] = command.split(' ');
  
  switch (action) {
    case 'accept':
    case 'reject':
    case 'deliver':
    case 'complete':
      await handleOrderStatusUpdate(sock, phone, action, param);
      break;
      
    case 'pending':
      await showPendingOrders(sock, phone);
      break;
      
    case 'today':
      await showTodaysOrders(sock, phone);
      break;
      
    case 'price':
      if (args[0]) {
        const newPrice = parseInt(args[0]);
        if (isNaN(newPrice) || newPrice < 100) {
          await sendMessage(sock, phone, '❌ Invalid price. Usage: .price 1500');
        } else {
          store.setSetting('pricePerKg', newPrice);
          await sendMessage(sock, phone, `✅ Price updated to ₦${newPrice}/kg. Customers will be notified.`);
          // Broadcast price change to all customers
          await broadcastPriceChange(sock, newPrice);
        }
      } else {
        const currentPrice = store.getSetting('pricePerKg');
        await sendMessage(sock, phone, `💰 Current price: ₦${currentPrice}/kg\n\nTo change: .price 1500`);
      }
      break;
      
    case 'customers':
      await showCustomerList(sock, phone);
      break;
      
    case 'summary':
      await showSalesSummary(sock, phone);
      break;
  }
}

async function handleOrderStatusUpdate(sock, phone, action, orderIdShort) {
  const orderId = `LG-${orderIdShort}`;
  const order = store.getOrder(orderId);
  
  if (!order) {
    await sendMessage(sock, phone, `❌ Order #${orderIdShort} not found.`);
    return;
  }
  
  let newStatus, customerMessage;
  
  switch (action) {
    case 'accept':
      newStatus = STATUSES.ACCEPTED;
      customerMessage = `✅ Your order #${orderIdShort} has been ACCEPTED! Delivery will start soon.`;
      break;
    case 'reject':
      newStatus = STATUSES.REJECTED;
      customerMessage = `❌ Your order #${orderIdShort} has been REJECTED. Please contact support.`;
      break;
    case 'deliver':
      newStatus = STATUSES.DELIVERING;
      customerMessage = `🚚 Your order #${orderIdShort} is on the way! Please have payment ready.`;
      break;
    case 'complete':
      newStatus = STATUSES.COMPLETED;
      customerMessage = `🎉 Order #${orderIdShort} completed! Thank you for your business!`;
      break;
  }
  
  store.updateOrderStatus(orderId, newStatus);
  await notifyOrderStatusChange(sock, order.customerPhone, customerMessage);
  await sendMessage(sock, phone, `✅ Order #${orderIdShort} marked as ${action.toUpperCase()}`);
}

async function showPendingOrders(sock, phone) {
  const orders = store.getPendingOrders();
  if (orders.length === 0) {
    await sendMessage(sock, phone, '📭 No pending orders.');
    return;
  }
  
  const message = orders.map(order => 
    `#${order.orderId.split('-')[1]}: ${order.name} - ${order.kg}kg - ₦${order.total} - ${order.area}`
  ).join('\n');
  
  await sendMessage(sock, phone, `📋 *PENDING ORDERS*\n\n${message}`);
}

async function showTodaysOrders(sock, phone) {
  const orders = store.getTodaysOrders();
  const summary = orders.reduce((acc, order) => {
    acc[order.status] = (acc[order.status] || 0) + 1;
    acc.total += order.total;
    return acc;
  }, { total: 0 });
  
  await sendMessage(sock, phone,
    `📊 *TODAY'S ORDERS*\n\n` +
    `Total: ${orders.length}\n` +
    `Pending: ${summary.pending || 0}\n` +
    `Accepted: ${summary.accepted || 0}\n` +
    `Delivering: ${summary.delivering || 0}\n` +
    `Completed: ${summary.completed || 0}\n` +
    `Rejected: ${summary.rejected || 0}\n\n` +
    `💰 Total Revenue: ₦${summary.total}`
  );
}

async function showCustomerList(sock, phone) {
  const customers = db.prepare('SELECT * FROM customers ORDER BY createdAt DESC LIMIT 20').all();
  const message = customers.map(c => 
    `${c.name} - ${c.phone} - ${c.area} - ${c.totalOrders} orders`
  ).join('\n');
  
  await sendMessage(sock, phone, `👥 *CUSTOMER LIST*\n\n${message}`);
}

async function showSalesSummary(sock, phone) {
  // Weekly summary
  const weekOrders = db.prepare(`
    SELECT * FROM orders 
    WHERE createdAt > datetime('now', '-7 days')
  `).all();
  
  const total = weekOrders.reduce((sum, o) => sum + o.total, 0);
  const avg = weekOrders.length > 0 ? Math.round(total / weekOrders.length) : 0;
  
  await sendMessage(sock, phone,
    `💰 *WEEKLY SALES SUMMARY*\n\n` +
    `Orders: ${weekOrders.length}\n` +
    `Total: ₦${total.toLocaleString()}\n` +
    `Average: ₦${avg.toLocaleString()}`
  );
}

async function broadcastPriceChange(sock, newPrice) {
  // Send to all customers who have ordered before
  const customers = db.prepare('SELECT DISTINCT phone FROM customers').all();
  for (const customer of customers) {
    await sendMessage(sock, `${customer.phone}@s.whatsapp.net`,
      `📢 *PRICE UPDATE*\n\n` +
      `New gas price: ₦${newPrice}/kg\n` +
      `Thank you for your continued patronage!`
    );
  }
}