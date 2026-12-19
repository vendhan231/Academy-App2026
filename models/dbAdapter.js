import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, '../data');
const DB_FILE = path.join(DATA_DIR, 'database.json');

// Production mode: MongoDB Atlas is the source of truth. The local JSON
// persistence engine is used ONLY in local development (no VERCEL/NODE_ENV=production).
export const IS_PRODUCTION_MODE =
  process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

let isMongoConnected = false;
let _mongooseErrorHandlerAttached = false;
let _mongooseConnection = null;

let localStore = {
  users: [],
  attendances: [],
  payments: [],
  academyInfo: null,
  archiveStudents: [],
  trainingSchedules: []
};

// Surface mongoose connection errors through the returned boolean instead of
// letting an unhandled 'error' event crash the serverless function.
function attachMongooseErrorHandler() {
  if (_mongooseErrorHandlerAttached) return;
  _mongooseErrorHandlerAttached = true;
  mongoose.connection.on('error', (err) => {
    isMongoConnected = false;
    console.error('[MongoDB] Connection error:', err.message);
  });
}

// Load the local JSON persistence engine (local development only).
function loadLocalStore() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, 'utf-8');
      localStore = JSON.parse(data);
      if (!Array.isArray(localStore.archiveStudents)) {
        localStore.archiveStudents = [];
      }
      if (!Array.isArray(localStore.payments)) {
        localStore.payments = [];
      }
      if (!Array.isArray(localStore.trainingSchedules)) {
        localStore.trainingSchedules = [];
      }
    }
  } catch (err) {
    console.error('Error reading local database file:', err.message);
  }
}

// Persist the local JSON persistence engine (local development only).
// Never writes to the deployment filesystem in production.
function persistLocalStore() {
  if (IS_PRODUCTION_MODE) return;
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(localStore, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error persisting local database file:', err.message);
  }
}

// Initialize the local JSON persistence engine only in local development.
// Vercel's deployment filesystem is read-only: do not mkdir/write to
// /var/task/data or any other deployment directory in production.
if (!IS_PRODUCTION_MODE) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  loadLocalStore();
}

export async function connectDB(mongoUri = process.env.MONGODB_URI) {
  attachMongooseErrorHandler();

  // Reuse an existing mongoose connection across serverless invocations and
  // prevent duplicate connection initialization.
  if (_mongooseConnection && _mongooseConnection.readyState === 1) {
    isMongoConnected = true;
    return true;
  }

  // Production must always provide MONGODB_URI; we never default to localhost.
  if (!mongoUri) {
    isMongoConnected = false;
    if (IS_PRODUCTION_MODE) {
      throw new Error('MONGODB_URI is not configured. Production requires MongoDB Atlas.');
    }
    console.log('[Database] No MONGODB_URI configured. Using embedded JSON persistence engine (local development only).');
    return false;
  }

  try {
    mongoose.set('strictQuery', false);
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
      socketTimeoutMS: 5000,
      family: 4,
      autoIndex: false
    });
    _mongooseConnection = mongoose.connection;
    isMongoConnected = true;
    console.log('[MongoDB] Connected to production database.');
    return true;
  } catch (err) {
    isMongoConnected = false;
    _mongooseConnection = null;
    // Log a diagnostic without exposing credentials.
    console.error('[Database] MongoDB connection failed:', err.message);
    if (IS_PRODUCTION_MODE) throw err;
    return false;
  }
}

export function getIsMongoConnected() {
  return isMongoConnected;
}

export function getLocalStore() {
  return localStore;
}

export { persistLocalStore };
