import app from '../server.js';
import { connectDB } from '../models/dbAdapter.js';
import { seedInitialData } from '../server.js';

// Initialize the database and seed default credentials on every cold start.
// These must never throw: if MongoDB is unreachable in production the app falls
// back to the embedded JSON store, but the Express app must still be exported
// so every API request receives a JSON response instead of a 500 error page.
let dbReady = false;
try {
  dbReady = await connectDB();
} catch (err) {
  console.error('[Vercel] connectDB failed during initialization:', err.message);
}

try {
  await seedInitialData();
} catch (err) {
  console.error('[Vercel] seedInitialData failed during initialization:', err.message);
}

console.log(`[Vercel] API function initialized (mongodb=${dbReady}).`);

export default app;
