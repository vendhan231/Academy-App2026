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

async function get(endpoint, token) {
  const res = await fetch(`${BASE}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  const text = await res.text();
  try { return { status: res.status, json: JSON.parse(text) }; }
  catch { return { status: res.status, json: { _html: text.slice(0, 100) } }; }
}

async function main() {
  console.log('=== TESTING FIXES ===\n');

  // Login
  const studentLogin = await login('student1', 'vendhan@123');
  const adminLogin = await login('admin', 'vendhan@123');
  const studentToken = studentLogin.token;
  const adminToken = adminLogin.token;

  // Test student profile by username
  const profileByUsername = await get('/api/students/student1/profile', studentToken);
  console.log(`1. Student profile by username (student1): Status ${profileByUsername.status} - ${profileByUsername.json.success ? 'PASS' : 'FAIL'}`);
  if (profileByUsername.json.success) {
    console.log(`   Name: ${profileByUsername.json.data.name}, Username: ${profileByUsername.json.data.username}`);
  }

  // Get student ObjectId
  const students = await get('/api/students?sport=Roller%20Skating', adminToken);
  if (students.json.success && students.json.data.length > 0) {
    const studentId = students.json.data[0]._id;
    const profileById = await get(`/api/students/${studentId}/profile`, adminToken);
    console.log(`2. Student profile by ObjectId: Status ${profileById.status} - ${profileById.json.success ? 'PASS' : 'FAIL'}`);
    if (profileById.json.success) {
      console.log(`   Name: ${profileById.json.data.name}`);
    }
  }

  // Test student accessing another student's profile (should be 403)
  const otherProfile = await get('/api/students/student2/profile', studentToken);
  console.log(`3. Student accessing other student profile: Status ${otherProfile.status} - ${otherProfile.status === 403 ? 'PASS' : 'FAIL'}`);

  console.log('\n=== FIX TESTS COMPLETE ===');
}

main().catch(err => console.error('Error:', err));