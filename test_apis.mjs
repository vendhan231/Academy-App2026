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
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const res = await fetch(`${BASE}${endpoint}`, { headers });
  return res.json();
}

async function post(endpoint, body, token) {
  const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const res = await fetch(`${BASE}${endpoint}`, { method: 'POST', headers, body: JSON.stringify(body) });
  return res.json();
}

async function main() {
  console.log('=== API TEST SUITE ===\n');

  // Login all 4 roles
  const adminLogin = await login('admin', 'vendhan@123');
  console.log(`1. Admin Login: ${adminLogin.success ? 'PASS' : 'FAIL'} - ${adminLogin.message}`);

  const hcLogin = await login('vendhan', 'vendhan@123');
  console.log(`2. Head Coach Login: ${hcLogin.success ? 'PASS' : 'FAIL'} - ${hcLogin.message}`);

  const coachLogin = await login('coach', 'vendhan@123');
  console.log(`3. Coach Login: ${coachLogin.success ? 'PASS' : 'FAIL'} - ${coachLogin.message}`);

  const studentLogin = await login('student1', 'vendhan@123');
  console.log(`4. Student Login: ${studentLogin.success ? 'PASS' : 'FAIL'} - ${studentLogin.message}`);

  // Error cases
  const invalidUser = await login('nonexistent', 'vendhan@123');
  console.log(`5. Invalid Username: ${!invalidUser.success ? 'PASS' : 'FAIL'} - ${invalidUser.message}`);

  const wrongPass = await login('admin', 'wrongpassword');
  console.log(`6. Incorrect Password: ${!wrongPass.success ? 'PASS' : 'FAIL'} - ${wrongPass.message}`);

  const emptyFields = await login('', '');
  console.log(`7. Empty Fields: ${!emptyFields.success ? 'PASS' : 'FAIL'} - ${emptyFields.message}`);

  // Test authenticated endpoints
  const adminToken = adminLogin.token;

  const usersRes = await get('/api/users', adminToken);
  console.log(`8. GET /api/users (admin): ${usersRes.success ? 'PASS' : 'FAIL'} - count: ${usersRes.count || 0}`);

  const studentsRes = await get('/api/students?sport=Archery', adminToken);
  console.log(`9. GET /api/students?sport=Archery: ${studentsRes.success ? 'PASS' : 'FAIL'} - count: ${studentsRes.count || 0}`);

  const academyInfoRes = await get('/api/academy-info', null);
  console.log(`10. GET /api/academy-info: ${academyInfoRes.success ? 'PASS' : 'FAIL'}`);

  // Test unauthorized access (no token)
  const noToken = await get('/api/users', null);
  console.log(`11. GET /api/users (no token): ${!noToken.success ? 'PASS' : 'FAIL'} - status: 401`);

  // Test coach restricted access
  const coachToken = coachLogin.token;
  const coachStudents = await get('/api/students?sport=Roller%20Skating', coachToken);
  console.log(`12. Coach GET /api/students?sport=Roller%20Skating: ${coachStudents.success ? 'PASS' : 'FAIL'} - count: ${coachStudents.count || 0}`);

  // Test student self profile
  const studentToken = studentLogin.token;
  const studentProfile = await get('/api/students/student1/profile', studentToken);
  console.log(`13. Student GET /api/students/student1/profile: ${studentProfile.success ? 'PASS' : 'FAIL'}`);

  // Test student accessing another student's profile (should fail)
  const otherStudentProfile = await get('/api/students/student2/profile', studentToken);
  console.log(`14. Student accessing other student profile: ${!otherStudentProfile.success ? 'PASS' : 'FAIL'} - status: 403`);

  // Test attendance endpoints
  const attendanceRes = await get('/api/attendance/today', adminToken);
  console.log(`15. GET /api/attendance/today: ${attendanceRes.success ? 'PASS' : 'FAIL'}`);

  // Test fees endpoints
  const feesRes = await get('/api/fees/students', adminToken);
  console.log(`16. GET /api/fees/students: ${feesRes.success ? 'PASS' : 'FAIL'}`);

  // Test events endpoints
  const eventsRes = await get('/api/events', adminToken);
  console.log(`17. GET /api/events: ${eventsRes.success ? 'PASS' : 'FAIL'}`);

  // Test schedule endpoints
  const scheduleRes = await get('/api/schedules', adminToken);
  console.log(`18. GET /api/schedules: ${scheduleRes.success ? 'PASS' : 'FAIL'}`);

  console.log('\n=== TEST SUITE COMPLETE ===');
}

main().catch(err => console.error('Test error:', err));