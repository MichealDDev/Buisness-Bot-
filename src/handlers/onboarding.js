import store from '../utils/store.js';
import { CONFIG } from '../config/index.js';
import { sendMessage } from '../services/notifications.js';

export async function handleOnboarding(sock, phone, message, session) {
  const step = session.onboardingStep;
  
  switch (step) {
    case 'awaiting_name':
      if (message.trim().length < 2) {
        await sendMessage(sock, phone, '❌ Name too short. Please enter your full name:');
        return;
      }
      session.tempData = { name: message.trim() };
      session.onboardingStep = 'awaiting_address';
      await sendMessage(sock, phone, 
        `✅ Name saved: *${message.trim()}*\n\n` +
        `Now, please enter your delivery address:\n` +
        `_Example: 12 Palm Street, Ikeja_`
      );
      break;
      
    case 'awaiting_address':
      if (message.trim().length < 10) {
        await sendMessage(sock, phone, '❌ Address too short. Please provide a detailed address:');
        return;
      }
      session.tempData.address = message.trim();
      session.onboardingStep = 'awaiting_landmark';
      await sendMessage(sock, phone,
        `✅ Address saved!\n\n` +
        `Next, please provide a nearby landmark (optional but recommended):\n` +
        `_Example: Opposite GT Bank_`
      );
      break;
      
    case 'awaiting_landmark':
      session.tempData.landmark = message.trim() || null;
      session.onboardingStep = 'awaiting_area';
      
      const areasList = Object.entries(CONFIG.DELIVERY_AREAS)
        .map(([area, fee], i) => `${i + 1}. ${area} - ₦${fee}`)
        .join('\n');
        
      await sendMessage(sock, phone,
        `✅ Landmark saved!\n\n` +
        `Please select your area for delivery fee calculation:\n\n` +
        `${areasList}\n\n` +
        `Reply with the number (1-${Object.keys(CONFIG.DELIVERY_AREAS).length})`
      );
      break;
      
    case 'awaiting_area':
      const areaIndex = parseInt(message) - 1;
      const areas = Object.keys(CONFIG.DELIVERY_AREAS);
      
      if (isNaN(areaIndex) || areaIndex < 0 || areaIndex >= areas.length) {
        await sendMessage(sock, phone, '❌ Invalid selection. Please reply with a valid number:');
        return;
      }
      
      session.tempData.area = areas[areaIndex];
      session.onboardingStep = 'awaiting_alt_phone';
      await sendMessage(sock, phone,
        `✅ Area saved: *${areas[areaIndex]}*\n\n` +
        `Finally, provide an alternate phone number (optional):\n` +
        `_Type "skip" to skip_`
      );
      break;
      
    case 'awaiting_alt_phone':
      const altPhone = message.toLowerCase() === 'skip' ? null : message.trim();
      if (altPhone && !altPhone.match(/^234\d{10}$/)) {
        await sendMessage(sock, phone, '❌ Invalid phone format. Use 2348012345678 or type "skip":');
        return;
      }
      
      // Save customer
      const customerData = {
        phone: phone.split('@')[0],
        name: session.tempData.name,
        address: session.tempData.address,
        landmark: session.tempData.landmark,
        area: session.tempData.area,
        altPhone: altPhone
      };
      
      store.createCustomer(customerData);
      
      // Notify seller of new registration
      await notifySellerNewCustomer(sock, customerData);
      
      // Clear onboarding
      delete session.onboardingStep;
      delete session.tempData;
      
      await sendMessage(sock, phone,
        `🎉 Registration Complete!\n\n` +
        `⚠️ *IMPORTANT*: Your name cannot be changed later.\n` +
        `✅ You can update your address anytime with option 4.\n\n` +
        `Welcome to ${CONFIG.BUSINESS_NAME}! How can we help you today?`
      );
      
      // Show main menu
      return true; // Signal to show menu
  }
}

async function notifySellerNewCustomer(sock, customer) {
  const message = 
    `🆕 *NEW CUSTOMER REGISTRATION*\n\n` +
    `Name: ${customer.name}\n` +
    `Phone: ${customer.phone}\n` +
    `Address: ${customer.address}\n` +
    `Landmark: ${customer.landmark || 'N/A'}\n` +
    `Area: ${customer.area}\n` +
    `Alt Phone: ${customer.altPhone || 'N/A'}\n\n` +
    `Time: ${new Date().toLocaleString()}`;
    
  await sendMessage(sock, CONFIG.SELLER_GROUP_JID, message);
  // Also DM all admins
  for (const admin of CONFIG.ADMIN_NUMBERS) {
    await sendMessage(sock, `${admin}@s.whatsapp.net`, message);
  }
}