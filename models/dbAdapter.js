import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, '../data');
const DB_FILE = path.join(DATA_DIR, 'database.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

let isMongoConnected = false;
let _mongooseErrorHandlerAttached = false;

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

let localStore = {
  users: [],
  attendances: [],
  payments: [],
  academyInfo: null,
  archiveStudents: [],
  trainingSchedules: []
};

// Load or save local storage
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

function persistLocalStore() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(localStore, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error persisting local database file:', err.message);
  }
}

loadLocalStore();

export async function connectDB(mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sports_academy') {
  attachMongooseErrorHandler();
  try {
    mongoose.set('strictQuery', false);
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 3000,
      connectTimeoutMS: 3000,
      socketTimeoutMS: 3000,
      family: 4
    });
    isMongoConnected = true;
    console.log(`[MongoDB] Connected successfully to: ${mongoose.connection.host}`);
  } catch (err) {
    isMongoConnected = false;
    console.log(`[Database] MongoDB not reachable (${err.message}). Using resilient embedded JSON persistence engine.`);
  }
  return isMongoConnected;
}

export function getIsMongoConnected() {
  return isMongoConnected;
}

export function getLocalStore() {
  return localStore;
}

export { persistLocalStore };
