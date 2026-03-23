import { delay } from '../utils/helpers.js';

export async function sendMessage(sock, jid, text) {
  await delay(1000 + Math.random() * 1000); // Random 1-2s delay
  await sock.sendMessage(jid, { text });
}

export async function notifyOrderStatusChange(sock, customerPhone, message) {
  await sendMessage(sock, `${customerPhone}@s.whatsapp.net`, message);
}