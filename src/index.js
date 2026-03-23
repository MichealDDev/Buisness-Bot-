import makeWASocket, { DisconnectReason, useMultiFileAuthState } from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import { logger } from './utils/logger.js';
import store from './utils/store.js';
import { CONFIG } from './config/index.js';
import { handleOnboarding } from './handlers/onboarding.js';
import { handleCustomerCommand, handleCustomerState } from './handlers/customer.js';
import { handleSellerCommand } from './handlers/seller.js';
import { sendMessage } from './services/notifications.js';

const sessions = new Map();

function getSession(jid) {
  if (!sessions.has(jid)) {
    sessions.set(jid, {
      state: null,
      tempData: {},
      onboardingStep: null,
      lastActivity: Date.now()
    });
  }
  return sessions.get(jid);
}

function isAdmin(jid) {
  const phone = jid.split('@')[0].replace(/\D/g, '');
  return CONFIG.ADMIN_NUMBERS.includes(phone) || phone === CONFIG.OWNER_NUMBER;
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('./auth_info');
  const sock = makeWASocket({
    auth: state,
    logger,
    printQRInTerminal: false,
    browser: [CONFIG.BUSINESS_NAME, 'Chrome', '1.0.0']
  });

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      console.log('📱 Scan QR Code:');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) setTimeout(startBot, 3000);
    }
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('messages.upsert', async (m) => {
    const msg = m.messages[0];
    if (!msg || msg.key.fromMe || msg.key.remoteJid === 'status@broadcast') return;
    
    const jid = msg.key.remoteJid;
    const phone = jid.split('@')[0].replace(/\D/g, '');
    const session = getSession(jid);
    const text = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
    
    if (!text) return;
    
    // Check if onboarding needed
    const customer = store.getCustomer(phone);
    if (!customer && !text.startsWith('.')) {
      if (!session.onboardingStep) {
        session.onboardingStep = 'awaiting_name';
        await sendMessage(sock, jid,
          `👋 Welcome to *${CONFIG.BUSINESS_NAME}*!\n\n` +
          `Let's get you registered.\n\n` +
          `What is your full name?`
        );
        return;
      }
      
      const completed = await handleOnboarding(sock, phone, text, session);
      if (completed) {
        // Show main menu
        await sendMainMenu(sock, jid, customer);
      }
      return;
    }
    
    // Check session state (ordering, support, etc.)
    if (session.state) {
      await handleCustomerState(sock, phone, text, session);
      return;
    }
    
    // Check onboarding state
    if (session.onboardingStep) {
      const completed = await handleOnboarding(sock, phone, text, session);
      if (completed) {
        await sendMainMenu(sock, jid, customer);
      }
      return;
    }
    
    // Handle commands
    const cmd = text.toLowerCase().trim();
    
    // Seller commands in DMs
    if (isAdmin(jid) && cmd.startsWith('.')) {
      const command = cmd.slice(1).split(' ')[0];
      const args = cmd.slice(1).split(' ').slice(1);
      await handleSellerCommand(sock, phone, command, args);
      return;
    }
    
    // Customer menu
    if (customer) {
      switch (cmd) {
        case '1':
        case 'order':
          await handleCustomerCommand(sock, phone, 'order', [], session);
          break;
        case '2':
        case 'status':
          await sendMessage(sock, jid, '⏳ This feature is coming soon!');
          break;
        case '3':
        case 'history':
          await sendMessage(sock, jid, '⏳ This feature is coming soon!');
          break;
        case '4':
        case 'update':
          await handleCustomerCommand(sock, phone, 'update', [], session);
          break;
        case '5':
        case 'support':
          await handleCustomerCommand(sock, phone, 'support', [], session);
          break;
        case '6':
        case 'about':
          await handleCustomerCommand(sock, phone, 'about', [], session);
          break;
        default:
          await sendMainMenu(sock, jid, customer);
      }
    }
  });
}

async function sendMainMenu(sock, jid, customer) {
  const price = store.getSetting('pricePerKg');
  const welcomeText = customer 
    ? `Welcome back, *${customer.name}*! 👋`
    : `Welcome to *${CONFIG.BUSINESS_NAME}*! 👋`;
    
  await sendMessage(sock, jid,
    `${welcomeText}\n\n` +
    `💰 Current Price: ₦${price}/kg\n` +
    `📦 Min Order: ${CONFIG.MIN_ORDER_KG}kg\n\n` +
    `What would you like to do?\n\n` +
    `1️⃣ 🛒 Order Gas\n` +
    `2️⃣ 📦 Check Order Status\n` +
    `3️⃣ 📜 Order History\n` +
    `4️⃣ ✏️ Update My Info\n` +
    `5️⃣ 📞 Contact Support\n` +
    `6️⃣ ℹ️ About / Pricing\n\n` +
    `_Reply with the number or command_`
  );
}

console.log(`🚀 Starting ${CONFIG.BUSINESS_NAME} Bot...`);
startBot().catch(err => {
  logger.error('Bot startup error:', err);
  process.exit(1);
});

process.on('SIGINT', async () => {
  logger.info('Shutting down gracefully...');
  process.exit(0);
});