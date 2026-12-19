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
let _connectingPromise = null;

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

  // If already connected, reuse the existing connection.
  if (_mongooseConnection && _mongooseConnection.readyState === 1) {
    isMongoConnected = true;
    console.log('[MongoDB] Reusing existing connection. database:', _mongooseConnection.name);
    return true;
  }

  // If a connection is already in progress, wait for it to avoid duplicate
  // mongoose.connect() calls from concurrent serverless requests.
  if (_connectingPromise) {
    try {
      await _connectingPromise;
    } catch {
      // Connection failed; fall through to re-attempt below.
    }
    if (_mongooseConnection && _mongooseConnection.readyState === 1) {
      isMongoConnected = true;
      return true;
    }
    if (IS_PRODUCTION_MODE) {
      isMongoConnected = false;
      throw new Error('MongoDB connection failed. Previous connection attempt did not establish a connection.');
    }
    return false;
  }

  // Production must always provide MONGODB_URI; we never default to localhost.
  if (!mongoUri) {
    isMongoConnected = false;
    if (IS_PRODUCTION_MODE) {
      const err = new Error('MONGODB_URI is not configured. Production requires MongoDB Atlas.');
      console.error('[Database]', err.message);
      throw err;
    }
    console.log('[Database] No MONGODB_URI configured. Using embedded JSON persistence engine (local development only).');
    return false;
  }

  // Safe diagnostics — never log the actual connection string or credentials.
  console.log('[Database] MONGODB_URI present: true');
  console.log('[Database] Mongoose readyState before connect:', mongoose.connection.readyState);
  console.log('[Database] Connection attempt starting...');

  // Cache the in-progress connection promise so concurrent requests share it.
  _connectingPromise = (async () => {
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
      _connectingPromise = null;
      isMongoConnected = true;
      console.log('[MongoDB] Connected to production database.');
      console.log('[MongoDB] Database name:', _mongooseConnection.name);
      console.log('[MongoDB] Mongoose readyState:', _mongooseConnection.readyState);
      return true;
    } catch (err) {
      isMongoConnected = false;
      _mongooseConnection = null;
      _connectingPromise = null;
      // Categorize the error for safe diagnostics (no credentials exposed).
      const errMsg = err.message || String(err);
      const errName = err.name || '';
      const lower = errMsg.toLowerCase();
      let category = 'other';
      if (lower.includes('auth') || lower.includes('authentication') || errName === 'MongoAuthenticationError') {
        category = 'auth';
      } else if (lower.includes('connect timeout') || lower.includes('timed out') || lower.includes('timeout')) {
        category = 'timeout';
      } else if (lower.includes('dns') || lower.includes('enoent') || lower.includes('getaddrinfo')) {
        category = 'dns';
      } else if (lower.includes('tls') || lower.includes('ssl') || lower.includes('certificate')) {
        category = 'tls';
      } else if (lower.includes('network') || lower.includes('econnrefused') || lower.includes('ehostunreach')) {
        category = 'network';
      } else if (lower.includes('uri') || lower.includes('connection string') || lower.includes('invalid')) {
        category = 'config';
      }
      console.error('[Database] MongoDB connection failed (category:', category, '):', errMsg);
      if (IS_PRODUCTION_MODE) throw err;
      return false;
    }
  })();

  return _connectingPromise;
}

export function getIsMongoConnected() {
  return isMongoConnected;
}

export function getLocalStore() {
  return localStore;
}

export { persistLocalStore };
