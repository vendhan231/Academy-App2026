import app from '../server.js';
import { connectDB } from '../models/dbAdapter.js';
import { seedInitialData } from '../server.js';

// Initialize the database on every cold start. connectDB() and seedInitialData()
// must never throw during module import: the Express app is always exported so
// every API request receives a JSON response instead of a 500 error page.
// In production (VERCEL / NODE_ENV=production) the app uses MongoDB Atlas only
// — no local JSON fallback. seedInitialData runs ONLY after a successful
// database connection, so dummy accounts are never created when the DB is down.
let dbReady = false;
try {
  dbReady = await connectDB();
} catch (err) {
  console.error('[Vercel] connectDB failed during initialization:', err.message);
}

if (dbReady) {
  try {
    await seedInitialData();
  } catch (err) {
    console.error('[Vercel] seedInitialData failed during initialization:', err.message);
  }
} else {
  console.error('[Vercel] Skipping seedInitialData: database connection not established.');
}

console.log(`[Vercel] API function initialized (mongodb=${dbReady}).`);

export default app;
