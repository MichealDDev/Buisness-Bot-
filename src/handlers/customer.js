import store from '../utils/store.js';
import { CONFIG, STATUSES } from '../config/index.js';
import { sendMessage, notifyOrderStatusChange } from '../services/notifications.js';

export async function handleCustomerCommand(sock, phone, command, args, session) {
  const customer = store.getCustomer(phone);
  
  switch (command) {
    case 'order':
      session.state = 'awaiting_kg';
      const currentPrice = store.getSetting('pricePerKg');
      await sendMessage(sock, phone,
        `🛒 *NEW GAS ORDER*\n\n` +
        `Current price: ₦${currentPrice}/kg\n` +
        `Minimum order: ${CONFIG.MIN_ORDER_KG}kg\n\n` +
        `How many KG would you like to order?\n` +
        `_Example: 12_`
      );
      break;
      
    case 'support':
      const supportPhone = CONFIG.ADMIN_NUMBERS[0];
      await sendMessage(sock, phone,
        `📞 *CUSTOMER SUPPORT*\n\n` +
        `Please contact our support team:\n` +
        `📱 ${supportPhone}\n\n` +
        `Or describe your issue and we'll forward it.`
      );
      session.state = 'awaiting_support_message';
      break;
      
    case 'update':
      session.state = 'updating_address';
      await sendMessage(sock, phone,
        `✏️ *UPDATE ADDRESS*\n\n` +
        `Current address: ${customer.address}\n\n` +
        `Enter your new delivery address:`
      );
      break;
      
    case 'about':
      const price = store.getSetting('pricePerKg');
      const areas = Object.entries(CONFIG.DELIVERY_AREAS)
        .map(([area, fee]) => `• ${area}: ₦${fee}`)
        .join('\n');
        
      await sendMessage(sock, phone,
        `ℹ️ *ABOUT ${CONFIG.BUSINESS_NAME}*\n\n` +
        `💰 Gas Price: ₦${price}/kg\n` +
        `📦 Minimum Order: ${CONFIG.MIN_ORDER_KG}kg\n\n` +
        `🚚 Delivery Fees:\n${areas}\n\n` +
        `⏰ Operating Hours: ${CONFIG.OPERATING_HOURS.start} - ${CONFIG.OPERATING_HOURS.end}\n\n` +
        `Thank you for choosing us!`
      );
      break;
  }
}

export async function handleCustomerState(sock, phone, message, session) {
  const state = session.state;
  
  switch (state) {
    case 'awaiting_kg':
      const kg = parseInt(message);
      if (isNaN(kg) || kg < CONFIG.MIN_ORDER_KG) {
        await sendMessage(sock, phone, `❌ Minimum order is ${CONFIG.MIN_ORDER_KG}kg. Please try again:`);
        return;
      }
      
      const customer = store.getCustomer(phone);
      const pricePerKg = store.getSetting('pricePerKg');
      const deliveryFee = CONFIG.DELIVERY_AREAS[customer.area] || 0;
      const total = (kg * pricePerKg) + deliveryFee;
      
      session.tempOrder = {
        kg,
        pricePerKg,
        deliveryFee,
        total
      };
      
      session.state = 'awaiting_confirm';
      await sendMessage(sock, phone,
        `📋 *ORDER CONFIRMATION*\n\n` +
        `Quantity: ${kg}kg\n` +
        `Price: ₦${pricePerKg}/kg = ₦${kg * pricePerKg}\n` +
        `Delivery Fee: ₦${deliveryFee}\n` +
        `*Total: ₦${total}*\n\n` +
        `Reply *CONFIRM* to place order or *CANCEL* to abort.`
      );
      break;
      
    case 'awaiting_confirm':
      if (message.toLowerCase() === 'confirm') {
        const order = session.tempOrder;
        const customer = store.getCustomer(phone);
        const orderId = `LG-${Date.now().toString().slice(-4)}`;
        
        // Create order
        store.createOrder({
          orderId,
          customerPhone: phone,
          name: customer.name,
          address: customer.address,
          landmark: customer.landmark,
          area: customer.area,
          kg: order.kg,
          pricePerKg: order.pricePerKg,
          deliveryFee: order.deliveryFee,
          total: order.total,
          status: STATUSES.PENDING
        });
        
        // Notify sellers
        await notifyNewOrder(sock, {
          orderId,
          customer,
          ...order
        });
        
        // Clear session
        delete session.state;
        delete session.tempOrder;
        
        await sendMessage(sock, phone,
          `✅ *ORDER CREATED SUCCESSFULLY!*\n\n` +
          `📋 Order ID: *#${orderId}*\n` +
          `📦 Quantity: ${order.kg}kg\n` +
          `💰 Amount: ₦${order.total}\n` +
          `🏠 Address: ${customer.address}\n\n` +
          `📞 Payment: Please pay to\n` +
          `Account: 5939382948\n` +
          `Bank: Union Bank\n` +
          `Name: Ajao Martins\n\n` +
          `Forward payment receipt here.\n\n` +
          `You will be notified when delivery starts!`
        );
      } else if (message.toLowerCase() === 'cancel') {
        delete session.state;
        delete session.tempOrder;
        await sendMessage(sock, phone, '❌ Order cancelled.');
      } else {
        await sendMessage(sock, phone, '❓ Please reply *CONFIRM* or *CANCEL*:');
      }
      break;
      
    case 'awaiting_support_message':
      // Forward to sellers
      await sendMessage(sock, CONFIG.SELLER_GROUP_JID,
        `🎫 *SUPPORT TICKET*\n\n` +
        `From: ${phone}\n` +
        `Message: ${message}\n\n` +
        `_Customer needs assistance_`
      );
      
      delete session.state;
      await sendMessage(sock, phone, '✅ Your message has been forwarded to support. We will contact you shortly.');
      break;
      
    case 'updating_address':
      store.updateCustomerAddress(phone, message.trim());
      delete session.state;
      await sendMessage(sock, phone, '✅ Address updated successfully!');
      break;
  }
}

async function notifyNewOrder(sock, orderData) {
  const { orderId, customer, kg, pricePerKg, deliveryFee, total } = orderData;
  
  const message =
    `🔔 *NEW ORDER RECEIVED!*\n\n` +
    `📋 Order ID: #${orderId}\n` +
    `👤 Customer: ${customer.name}\n` +
    `📱 Phone: ${customer.phone}\n` +
    `🏠 Address: ${customer.address}\n` +
    `📍 Landmark: ${customer.landmark || 'N/A'}\n` +
    `🗺️ Area: ${customer.area}\n` +
    `📦 Quantity: ${kg}kg\n` +
    `💰 Price/kg: ₦${pricePerKg}\n` +
    `🚚 Delivery: ₦${deliveryFee}\n` +
    `💵 Total: ₦${total}\n\n` +
    `⏰ Time: ${new Date().toLocaleString()}\n\n` +
    `Reply with:\n` +
    `✅ *ACCEPT ${orderId.split('-')[1]}* - Accept\n` +
    `❌ *REJECT ${orderId.split('-')[1]}* - Reject`;
  
  // Send to group
  await sendMessage(sock, CONFIG.SELLER_GROUP_JID, message);
  
  // DM all admins
  for (const admin of CONFIG.ADMIN_NUMBERS) {
    await sendMessage(sock, `${admin}@s.whatsapp.net`, message);
  }
}