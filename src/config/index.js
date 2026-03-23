import dotenv from 'dotenv';
dotenv.config();

export const CONFIG = {
  OWNER_NUMBER: process.env.OWNER_NUMBER,
  ADMIN_NUMBERS: JSON.parse(process.env.ADMIN_NUMBERS || '[]'),
  SELLER_GROUP_JID: process.env.SELLER_GROUP_JID,
  BUSINESS_NAME: process.env.BUSINESS_NAME || 'Lando Gas Ltd',
  MIN_ORDER_KG: parseInt(process.env.MIN_ORDER_KG) || 10,
  OPERATING_HOURS: {
    start: process.env.OPERATING_START || '08:00',
    end: process.env.OPERATING_END || '21:00'
  },
  DELIVERY_AREAS: JSON.parse(process.env.DELIVERY_AREAS || '{}'),
  DB_PATH: process.env.DB_PATH || './data/lando-gas.db'
};

export const STATUSES = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  DELIVERING: 'delivering',
  COMPLETED: 'completed',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled'
};