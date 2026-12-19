import fetch from 'node-fetch';

const BASE = 'http://localhost:3000';

async function login(username, password) {
  const res = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  return res.json();
}

async function main() {
  // Login as student1
  const studentLogin = await login('student1', 'vendhan@123');
  const studentToken = studentLogin.token;
  console.log(`Student1 token: ${studentToken ? 'obtained' : 'FAILED'}`);

  // Test student profile endpoint
  try {
    const res = await fetch(`${BASE}/api/students/student1/profile`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    const text = await res.text();
    console.log(`Student Profile - Status: ${res.status}`);
    console.log(`Body: ${text.slice(0, 500)}`);
  } catch (e) {
    console.log(`Student Profile Error: ${e.message}`);
  }

  // Login as admin
  const adminLogin = await login('admin', 'vendhan@123');
  const adminToken = adminLogin.token;

  // Test attendance endpoints
  const attendanceEndpoints = [
    '/api/attendance/today',
    '/api/attendance',
    '/api/attendance/monthly',
    '/api/attendance/history'
  ];

  for (const ep of attendanceEndpoints) {
    try {
      const res = await fetch(`${BASE}${ep}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const text = await res.text();
      console.log(`${ep} - Status: ${res.status}, Content-Type: ${res.headers.get('content-type')}`);
      console.log(`  Body: ${text.slice(0, 200)}`);
    } catch (e) {
      console.log(`${ep} Error: ${e.message}`);
    }
  }

  // Test fees endpoints
  const feesEndpoints = [
    '/api/fees/students',
    '/api/fees',
    '/api/fees/pending'
  ];

  for (const ep of feesEndpoints) {
    try {
      const res = await fetch(`${BASE}${ep}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const text = await res.text();
      console.log(`${ep} - Status: ${res.status}, Content-Type: ${res.headers.get('content-type')}`);
      console.log(`  Body: ${text.slice(0, 200)}`);
    } catch (e) {
      console.log(`${ep} Error: ${e.message}`);
    }
  }

  // Test events endpoints
  const eventsEndpoints = [
    '/api/events',
    '/api/events/upcoming'
  ];

  for (const ep of eventsEndpoints) {
    try {
      const res = await fetch(`${BASE}${ep}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const text = await res.text();
      console.log(`${ep} - Status: ${res.status}, Content-Type: ${res.headers.get('content-type')}`);
      console.log(`  Body: ${text.slice(0, 200)}`);
    } catch (e) {
      console.log(`${ep} Error: ${e.message}`);
    }
  }

  // Test schedule endpoints
  const scheduleEndpoints = [
    '/api/schedules',
    '/api/schedule'
  ];

  for (const ep of scheduleEndpoints) {
    try {
      const res = await fetch(`${BASE}${ep}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const text = await res.text();
      console.log(`${ep} - Status: ${res.status}, Content-Type: ${res.headers.get('content-type')}`);
      console.log(`  Body: ${text.slice(0, 200)}`);
    } catch (e) {
      console.log(`${ep} Error: ${e.message}`);
    }
  }
}

main().catch(err => console.error('Error:', err));