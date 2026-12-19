import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import fs from 'fs';
import fetch from 'node-fetch';

import { connectDB, getIsMongoConnected, IS_PRODUCTION_MODE, getLocalStore, persistLocalStore } from './models/dbAdapter.js';
import User from './models/User.js';
import Attendance from './models/Attendance.js';
import Payment from './models/Payment.js';
import AcademyInfo from './models/AcademyInfo.js';
import ArchiveStudent from './models/ArchiveStudent.js';
import Schedule from './models/Schedule.js';
import Notification from './models/Notification.js';
import { aiSensyService } from './services/aiSensy.js';
import { notificationQueue } from './services/notificationQueue.js';
import {
  NOTIFICATION_TEMPLATES,
  TEMPLATE_NAMES,
  renderTemplate,
  validateTemplateParams
} from './services/notificationTemplates.js';
import {
  TRAINING_GROUPS,
  deriveTrainingGroup,
  normalizeTrainingGroup,
  isValidTrainingGroup,
  accessibleGroups,
  describeSchedule,
  scheduleDaysLabel,
  WEEKDAY_NAMES
} from './models/trainingGroups.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'vendhan_sports_academy_secure_jwt_secret_token_2026';

// Middlewares
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Serve frontend static files
app.use(express.static(path.join(__dirname, 'public')));

// -------------------------------------------------------------
// Authentication & Authorization Middlewares
// -------------------------------------------------------------
export const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: 'Authentication required. No token provided.' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET);

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid token: user not found.' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired token.' });
  }
};

export const authorize = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Access requires one of the following roles: [${allowedRoles.join(', ')}]`
      });
    }
    next();
  };
};

// Middleware: ensure MongoDB is connected before any /api/* route operates.
// In production this prevents authentication/data operations from succeeding
// against a local JSON fallback when MongoDB Atlas is unreachable.
// /api/health is exempt so it can report database status.
// If not connected, attempt a fresh connection before refusing (handles
// transient cold-start failures and warm invocations after a prior failure).
export const requireDatabase = async (req, res, next) => {
  // /api/health must always work so it can report database status.
  if (req.path === '/api/health' || req.path === '/health' || req.originalUrl === '/api/health') {
    return next();
  }
  if (IS_PRODUCTION_MODE && !getIsMongoConnected()) {
    try {
      await connectDB();
    } catch (err) {
      console.error('[Database] Connection attempt in route middleware failed:', err.message);
    }
  }
  if (IS_PRODUCTION_MODE && !getIsMongoConnected()) {
    return res.status(503).json({
      success: false,
      message: 'Database unavailable. MongoDB Atlas is not connected. Please try again later.'
    });
  }
  next();
};

// -------------------------------------------------------------
// Batch / Sport / Monthly-Fee helpers (Batch 1: Mon & Wed, Batch 2: Tue & Thu)
// -------------------------------------------------------------
const BATCHES = [
  { name: 'Batch 1', days: 'Monday & Wednesday' },
  { name: 'Batch 2', days: 'Tuesday & Thursday' }
];

function normalizeBatch(value) {
  if (value === undefined || value === null) return '';
  const v = String(value).trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (v === 'batch1' || v === '1') return 'Batch 1';
  if (v === 'batch2' || v === '2') return 'Batch 2';
  return '';
}

const SPORT_ALIASES = {
  'Yoga': ['Yoga', 'Yoga & Flexibility'],
  'Yoga & Flexibility': ['Yoga', 'Yoga & Flexibility'],
  'Physical Fitness': ['Physical Fitness', 'Physical Fitness & Cross Training'],
  'Physical Fitness & Cross Training': ['Physical Fitness', 'Physical Fitness & Cross Training']
};

function sportVariants(sport) {
  return SPORT_ALIASES[sport] || [sport];
}

function canonicalSport(sport) {
  if (sport === 'Yoga & Flexibility') return 'Yoga';
  if (sport === 'Physical Fitness & Cross Training') return 'Physical Fitness';
  return sport || '';
}

function effectiveMonthlyFee(student) {
  const monthly = Number(student?.monthlyFee || 0);
  if (monthly > 0) return monthly;
  const total = Number(student?.fees?.total || 0);
  return total > 0 ? Math.round(total / 12) : 0;
}

function coachCanAccessSport(reqUser, sport) {
  if (!reqUser || reqUser.role !== 'coach') return true;
  if (!reqUser.sport || reqUser.sport === 'All') return true;
  return canonicalSport(sport) === canonicalSport(reqUser.sport) || sportVariants(reqUser.sport).includes(sport);
}

function monthPaymentStatus(monthFee, amountPaid) {
  if (monthFee > 0 && amountPaid >= monthFee) return 'Paid';
  if (amountPaid > 0) return 'Partially Paid';
  return 'Pending';
}

function studentMatchesSearch(student, search) {
  if (!search) return true;
  const q = String(search).trim().toLowerCase();
  if (!q) return true;
  return [student.name, student.username, String(student._id || student.id || '')]
    .some((v) => String(v || '').toLowerCase().includes(q));
}

const ENROLLMENT_SPORTS = ['Roller Skating', 'Archery', 'Badminton', 'Football', 'Yoga', 'Physical Fitness', 'Silambam', 'All'];

function studentEnrollments(student) {
  if (!Array.isArray(student?.enrollments) || student.enrollments.length === 0) {
    return student?.role === 'student'
      ? [{ sport: student.sport || 'Physical Fitness', trainingGroup: deriveTrainingGroup(student) }]
      : [];
  }

  return student.enrollments.map((enrollment) => {
    const sport = enrollment.sport || student.sport || 'Physical Fitness';
    const trainingGroup = normalizeTrainingGroup(enrollment.trainingGroup)
      || (sport === student.sport
        ? deriveTrainingGroup(student)
        : deriveTrainingGroup({ sport, sportLevel: student.sportLevel }));
    return { sport, trainingGroup };
  });
}

function findStudentEnrollment(student, sport, group, coachUser) {
  const coachGroups = coachUser ? accessibleGroups(coachUser) : [];
  return studentEnrollments(student).find((enrollment) => {
    if (sport && sport !== 'All' && canonicalSport(enrollment.sport) !== canonicalSport(sport)) return false;
    if (group && enrollment.trainingGroup !== group) return false;
    if (coachUser && !coachCanAccessSport(coachUser, enrollment.sport)) return false;
    if (coachGroups.length && !coachGroups.includes(enrollment.trainingGroup)) return false;
    return true;
  }) || null;
}

function normalizeStudentEnrollments(sport, trainingGroup, enrollments) {
  const requested = Array.isArray(enrollments)
    ? enrollments
    : [{ sport, trainingGroup }];
  const normalized = [];
  const seen = new Set();

  for (const enrollment of requested) {
    const enrollmentSport = String(enrollment?.sport || '').trim();
    if (!ENROLLMENT_SPORTS.includes(enrollmentSport)) {
      return { error: `Invalid enrollment sport: ${enrollmentSport || 'missing sport'}.` };
    }
    if (enrollment.trainingGroup && !isValidTrainingGroup(enrollment.trainingGroup)) {
      return { error: 'Unknown training group. Use one of: archery, skating-juniors, silambam, skating-seniors.' };
    }

    let group = normalizeTrainingGroup(enrollment.trainingGroup);
    if (!group) group = deriveTrainingGroup({ sport: enrollmentSport });
    const groupMeta = TRAINING_GROUPS.find((item) => item.group === group);
    if (groupMeta && canonicalSport(groupMeta.sport) !== canonicalSport(enrollmentSport)) {
      return { error: `${groupMeta.label} does not match ${enrollmentSport}.` };
    }

    const key = `${canonicalSport(enrollmentSport)}|${group}`;
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push({ sport: enrollmentSport, trainingGroup: group });
  }

  return normalized.length ? { enrollments: normalized } : { error: 'At least one sport enrollment is required.' };
}

function serializeStudent(student, enrollment) {
  const plain = typeof student.toJSON === 'function' ? student.toJSON() : { ...student };
  delete plain.comparePassword;
  delete plain.save;
  plain.batch = plain.batch || '';
  plain.enrollments = studentEnrollments(plain);
  if (enrollment) {
    plain.sport = enrollment.sport;
    plain.trainingGroup = enrollment.trainingGroup;
  } else {
    plain.trainingGroup = deriveTrainingGroup(plain);
  }
  plain.monthlyFee = effectiveMonthlyFee(plain);
  return plain;
}

// Training-group helpers: a coach may only work with groups matching their
// assigned sport; admins/head coaches may use every group.
function coachCanAccessGroup(reqUser, group) {
  return accessibleGroups(reqUser).includes(group);
}

function weekdayOfDate(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.getDay();
}

// Returns an error message when `date` is not a scheduled training day for
// `group` (and makeup sessions are not enabled for that group), else null.
async function trainingSessionError(group, date) {
  const schedule = await Schedule.findByGroup(group);
  if (!schedule) return `Unknown training group "${group}".`;
  const weekday = weekdayOfDate(date);
  if (weekday === null) return 'A valid date (YYYY-MM-DD) is required.';
  if (schedule.days.includes(weekday)) return null;
  if (schedule.allowMakeup) return null;
  const meta = TRAINING_GROUPS.find((g) => g.group === group);
  return `${meta ? meta.label : group} trains on ${scheduleDaysLabel(schedule.days)}. ${date} is a ${WEEKDAY_NAMES[weekday]}, which is not a scheduled training day. Choose a training day, or enable makeup sessions for this group in Training Schedules.`;
}

async function leastBusyBatch(sport) {
  const students = await User.find({ role: 'student' });
  const scoped = students.filter((s) => sportVariants(sport || '').includes(s.sport));
  const batch1 = scoped.filter((s) => s.batch === 'Batch 1').length;
  const batch2 = scoped.filter((s) => s.batch === 'Batch 2').length;
  return batch1 <= batch2 ? 'Batch 1' : 'Batch 2';
}

function isCurrentStudent(student) {
  return student?.status !== 'Archived' && student?.status !== 'Deleted';
}

function isNotDeleted(user) {
  return user?.status !== 'Deleted';
}

function todayISODate(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizePhoneDigits(value) {
  return String(value || '').replace(/\D+/g, '').slice(-10);
}

async function findDuplicateStudent({ name, phone, email, excludeId }) {
  const normName = String(name || '').trim().toLowerCase();
  if (!normName) return null;
  const normPhone = normalizePhoneDigits(phone);
  const normEmail = String(email || '').trim().toLowerCase();
  if (!normPhone && !normEmail) return null;

  const students = (await User.find({ role: 'student' })).filter((s) => isNotDeleted(s));
  return students.find((s) => {
    if (excludeId && String(s._id || s.id) === String(excludeId)) return false;
    if (String(s.name || '').trim().toLowerCase() !== normName) return false;
    const sPhones = [s.phone, s.contactNumbers, s.contactNumber].map(normalizePhoneDigits).filter((p) => p.length >= 7);
    const phoneMatch = normPhone.length >= 7 && sPhones.includes(normPhone);
    const emailMatch = normEmail && String(s.email || '').trim().toLowerCase() === normEmail;
    return phoneMatch || emailMatch;
  }) || null;
}

// -------------------------------------------------------------
// Auto-Seeding Routine
// -------------------------------------------------------------
export async function seedInitialData() {
  try {
    console.log('[Seed] Verifying system credentials, 6 sports disciplines, and dual fee accounts...');

    const adminUsername = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || 'vendhan@123';
    // 1. Ensure Admin exists
    let adminUser = await User.findOne({ username: adminUsername });
    if (!adminUser) {
      adminUser = await User.create({
        username: adminUsername,
        password: adminPassword,
        name: 'Super Administrator',
        role: 'admin',
        phone: '+91 98765 43210',
        sport: 'All',
        fees: { total: 0, paid: 0, due: 0 },
        kitFees: { total: 0, paid: 0, due: 0 },
        coachSalary: { amount: 0, status: 'Paid' }
      });
      console.log('[Seed] Seeded default admin account: admin');
    } else if (adminUser.role !== 'admin') {
      adminUser.role = 'admin';
      await adminUser.save();
    }

    const headCoachUsername = (process.env.HEAD_COACH_USERNAME || 'vendhan').trim().toLowerCase();
    const headCoachPassword = process.env.HEAD_COACH_PASSWORD || 'vendhan@123';
    // 2. Ensure Head Coach exists
    let headCoachUser = await User.findOne({ username: headCoachUsername });
    if (!headCoachUser) {
      headCoachUser = await User.create({
        username: headCoachUsername,
        password: headCoachPassword,
        name: 'Master Vendhan (Head Coach & Founder)',
        role: 'head_coach',
        phone: '+91 98765 43211',
        sport: 'All',
        fees: { total: 0, paid: 0, due: 0 },
        kitFees: { total: 0, paid: 0, due: 0 },
        coachSalary: { amount: 65000, status: 'Paid' }
      });
      console.log('[Seed] Seeded default Head Coach: vendhan');
    } else if (headCoachUser.role !== 'head_coach') {
      headCoachUser.role = 'head_coach';
      headCoachUser.name = 'Master Vendhan (Head Coach & Founder)';
      await headCoachUser.save();
      console.log('[Seed] Updated vendhan account to role: head_coach');
    }

    // Legacy alias headcoach if needed
    const legacyHeadCoach = await User.findOne({ username: 'headcoach' });
    if (!legacyHeadCoach) {
      await User.create({
        username: 'headcoach',
        password: 'vendhan@123',
        name: 'Master Rajesh Kumar',
        role: 'head_coach',
        sport: 'Physical Fitness',
        phone: '+91 98765 11001',
        coachSalary: { amount: 55000, status: 'Paid' },
        fees: { total: 0, paid: 0, due: 0 },
        kitFees: { total: 0, paid: 0, due: 0 }
      });
    }

    // 3. Ensure Regular Coach exists: "coach" / "vendhan@123"
    let defaultRegularCoach = await User.findOne({ username: 'coach' });
    if (!defaultRegularCoach) {
      defaultRegularCoach = await User.create({
        username: 'coach',
        password: 'vendhan@123',
        name: 'Coach R. Ramanathan',
        role: 'coach',
        sport: 'Roller Skating',
        phone: '+91 98765 22001',
        coachSalary: { amount: 38000, status: 'Paid' },
        fees: { total: 0, paid: 0, due: 0 },
        kitFees: { total: 0, paid: 0, due: 0 }
      });
      console.log('[Seed] Seeded default Regular Coach: coach');
    }

    // 3. Ensure Disciplines Coaches exist across all 6 core sports
    const defaultCoaches = [
      {
        username: 'coach_skating',
        name: 'Arun Victor',
        role: 'coach',
        sport: 'Roller Skating',
        phone: '+91 98765 22002',
        coachSalary: { amount: 38000, status: 'Paid' }
      },
      {
        username: 'coach_archery',
        name: 'Deepika Kumari',
        role: 'coach',
        sport: 'Archery',
        phone: '+91 98765 44004',
        coachSalary: { amount: 40000, status: 'Paid' }
      },
      {
        username: 'coach_football',
        name: 'Marcus Sterling',
        role: 'coach',
        sport: 'Football',
        phone: '+91 98765 33003',
        coachSalary: { amount: 42000, status: 'Pending' }
      },
      {
        username: 'coach_yoga',
        name: 'Sunita Acharya',
        role: 'coach',
        sport: 'Yoga',
        phone: '+91 98765 55005',
        coachSalary: { amount: 32000, status: 'Paid' }
      },
      {
        username: 'coach_fitness',
        name: 'Sanjay Verma',
        role: 'coach',
        sport: 'Physical Fitness',
        phone: '+91 98765 66006',
        coachSalary: { amount: 35000, status: 'Paid' }
      },
      {
        username: 'coach_silambam',
        name: 'Karthik Raja (Aasan)',
        role: 'coach',
        sport: 'Silambam',
        phone: '+91 98765 77007',
        coachSalary: { amount: 39000, status: 'Paid' }
      }
    ];

    for (const c of defaultCoaches) {
      const exists = await User.findOne({ username: c.username });
      if (!exists) {
        await User.create({
          ...c,
          password: 'vendhan@123',
          fees: { total: 0, paid: 0, due: 0 },
          kitFees: { total: 0, paid: 0, due: 0 }
        });
        console.log(`[Seed] Seeded coach: ${c.username} (${c.sport})`);
      }
    }

    // 4. Ensure Students exist across all 6 core sports with dual fee structures
    const defaultStudents = [
      {
        username: 'student1',
        name: 'Kavya Ramesh',
        role: 'student',
        sport: 'Roller Skating',
        phone: '+91 98401 12345',
        fees: { total: 18000, paid: 15000, due: 3000 },
        kitFees: { total: 4500, paid: 4500, due: 0 }
      },
      {
        username: 'student2',
        name: 'Rohit Sharma',
        role: 'student',
        sport: 'Football',
        phone: '+91 98402 23456',
        fees: { total: 20000, paid: 20000, due: 0 },
        kitFees: { total: 3500, paid: 2000, due: 1500 }
      },
      {
        username: 'student3',
        name: 'Ananya Iyer',
        role: 'student',
        sport: 'Archery',
        phone: '+91 98403 34567',
        fees: { total: 22000, paid: 12000, due: 10000 },
        kitFees: { total: 6000, paid: 3000, due: 3000 }
      },
      {
        username: 'student4',
        name: 'Vihaan Patel',
        role: 'student',
        sport: 'Yoga',
        phone: '+91 98404 45678',
        fees: { total: 14000, paid: 7000, due: 7000 },
        kitFees: { total: 2500, paid: 2500, due: 0 }
      },
      {
        username: 'student5',
        name: 'Aditya Nair',
        role: 'student',
        sport: 'Physical Fitness',
        phone: '+91 98405 56789',
        fees: { total: 16000, paid: 16000, due: 0 },
        kitFees: { total: 3000, paid: 1500, due: 1500 }
      },
      {
        username: 'student6',
        name: 'Murugan Vel',
        role: 'student',
        sport: 'Silambam',
        phone: '+91 98406 67890',
        fees: { total: 15000, paid: 10000, due: 5000 },
        kitFees: { total: 4000, paid: 2000, due: 2000 }
      }
    ];

    for (const s of defaultStudents) {
      const exists = await User.findOne({ username: s.username });
      if (!exists) {
        await User.create({
          ...s,
          password: 'vendhan@123',
          coachSalary: { amount: 0, status: 'Paid' }
        });
        console.log(`[Seed] Seeded student: ${s.username} (${s.sport})`);
      } else if (!exists.kitFees) {
        // Upgrade existing records with kitFees
        await User.findByIdAndUpdate(exists._id, { kitFees: s.kitFees });
      }
    }

    // 4b. Additive migration: students enrolled before batches existed have
    // no batch/monthlyFee. Assign them per sport in enrolment order
    // (alternating Batch 1 / Batch 2) and derive a monthly fee from the
    // annual total. Records are only augmented — never deleted or rewritten.
    // Admins/Head Coaches can reassign any student afterwards.
    try {
      const legacyStudents = await User.find({ role: 'student' });
      const groups = {};
      [...legacyStudents]
        .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.username || '').localeCompare(String(b.username || '')))
        .forEach((s) => {
          const key = canonicalSport(s.sport || 'Physical Fitness');
          if (!groups[key]) groups[key] = [];
          groups[key].push(s);
        });

      let migrated = 0;
      for (const key of Object.keys(groups)) {
        let position = 0;
        for (const s of groups[key]) {
          const update = {};
          const hasExplicitEnrollments = Array.isArray(s.enrollments) && s.enrollments.length > 0;
          if (!hasExplicitEnrollments && !normalizeBatch(s.batch)) {
            update.batch = position % 2 === 0 ? 'Batch 1' : 'Batch 2';
          }
          position += 1;
          if (!hasExplicitEnrollments && !Number(s.monthlyFee) && Number(s.fees?.total || 0) > 0) {
            update.monthlyFee = Math.round(Number(s.fees.total) / 12);
          }
          if (Object.keys(update).length > 0) {
            await User.findByIdAndUpdate(s._id || s.id, update);
            migrated += 1;
          }
        }
      }
      if (migrated > 0) {
        console.log(`[Seed] Assigned batch + monthly fee defaults to ${migrated} existing student record(s).`);
      }
    } catch (backfillErr) {
      console.error('[Seed] Batch backfill skipped:', backfillErr);
    }

    // 5. Ensure Academy Info exists with all 6 sports
    const academyInfo = await AcademyInfo.findOne();
    if (!academyInfo.sportsAvailable.includes('Silambam')) {
      await AcademyInfo.updateInfo({
        sportsAvailable: [
          'Roller Skating',
          'Archery',
          'Football',
          'Yoga',
          'Physical Fitness',
          'Silambam'
        ]
      });
    }

    // 6. Ensure historical attendance records exist
    const attCount = await Attendance.countDocuments();
    if (attCount === 0) {
      const coaches = await User.find({ role: 'coach' });
      const students = await User.find({ role: 'student' });
      const adminUser = await User.findOne({ username: 'admin' });
      const headUser = await User.findOne({ username: 'headcoach' });

      const today = new Date();
      const dates = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        dates.push(d.toISOString().slice(0, 10));
      }

      for (const d of dates) {
        // Coaches attendance
        for (const coach of coaches) {
          const statuses = ['Present', 'Present', 'Present', 'Late', 'Present'];
          const st = statuses[Math.floor(Math.random() * statuses.length)];
          await Attendance.create({
            targetUserId: coach._id,
            targetRole: 'coach',
            sport: coach.sport || 'Physical Fitness',
            date: d,
            status: st,
            markedBy: headUser ? headUser._id : adminUser._id
          });
        }

        // Students attendance
        for (const st of students) {
          const statuses = ['Present', 'Present', 'Late', 'Present', 'Absent'];
          const s = statuses[Math.floor(Math.random() * statuses.length)];
          await Attendance.create({
            targetUserId: st._id,
            targetRole: 'student',
            sport: st.sport || 'Physical Fitness',
            date: d,
            status: s,
            markedBy: coaches[0] ? coaches[0]._id : adminUser._id
          });
        }
      }
      console.log('[Seed] Seeded historical attendance logs for all 6 disciplines.');
    }

    // 7. Ensure Historical Archive Students (85 legacy admissions) are seeded
    const archiveCount = await ArchiveStudent.countDocuments();
    if (archiveCount === 0) {
      const seedFilePath = path.join(__dirname, 'data', 'archiveStudentsSeed.json');
      if (fs.existsSync(seedFilePath)) {
        const rawSeed = fs.readFileSync(seedFilePath, 'utf-8');
        const seedData = JSON.parse(rawSeed);
        await ArchiveStudent.insertMany(seedData);
        console.log(`[Seed] Successfully auto-seeded all ${seedData.length} historical archive student records into database.`);
      }
    }

    console.log('[Seed] Auto-seeding completed successfully.');
  } catch (err) {
    console.error('[Seed] Error during seeding:', err);
  }
}

// -------------------------------------------------------------
// API Endpoints
// -------------------------------------------------------------

// Guard all /api/* routes (except /api/health) so no data/auth operation
// runs without a live MongoDB connection in production.
app.use('/api', requireDatabase);

// 1. POST /api/login: Authenticate and return JWT token + user profile
app.post('/api/login', async (req, res) => {
  try {
    // In production, refuse login outright if MongoDB Atlas is not connected.
    // Never authenticate against a local JSON fallback when the DB is down.
    if (IS_PRODUCTION_MODE && !getIsMongoConnected()) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. MongoDB Atlas is not connected. Please try again later.'
      });
    }

    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Please provide both username and password.' });
    }

    const user = await User.findOne({ username: username.trim().toLowerCase() });
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid username or password.' });
    }
    if (user.status === 'Deleted') {
      return res.status(403).json({ success: false, message: 'This account has been deleted. Please contact the administrator.' });
    }
    if (user.status === 'Archived') {
      return res.status(403).json({ success: false, message: 'This account is archived. Please contact the administrator.' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid username or password.' });
    }

    const payload = {
      id: user._id,
      username: user.username,
      role: user.role,
      name: user.name,
      sport: user.sport
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });

    return res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        username: user.username,
        role: user.role,
        name: user.name,
        sport: user.sport,
        batch: user.batch || '',
        monthlyFee: effectiveMonthlyFee(user),
        phone: user.phone,
        fees: user.fees || { total: 0, paid: 0, due: 0 },
        kitFees: user.kitFees || { total: 0, paid: 0, due: 0 },
        coachSalary: user.coachSalary
      }
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ success: false, message: 'Server error during authentication.' });
  }
});

// 2. GET /api/academy-info & PUT /api/academy-info
app.get('/api/academy-info', async (req, res) => {
  try {
    const info = await AcademyInfo.findOne();
    return res.json({ success: true, data: info });
  } catch (err) {
    console.error('Error fetching academy info:', err);
    return res.status(500).json({ success: false, message: 'Unable to retrieve academy information.' });
  }
});

app.put('/api/academy-info', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const updated = await AcademyInfo.updateInfo(req.body);
    return res.json({
      success: true,
      message: 'Academy CMS details updated successfully.',
      data: updated
    });
  } catch (err) {
    console.error('Error updating academy info:', err);
    return res.status(500).json({ success: false, message: 'Failed to update academy details.' });
  }
});

// Admin Only: Upload and update academy logo
app.post('/api/academy-logo', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { logoUrl } = req.body;
    if (!logoUrl) {
      return res.status(400).json({ success: false, message: 'logoUrl is required.' });
    }
    const updated = await AcademyInfo.updateInfo({ logoUrl });
    return res.json({
      success: true,
      message: 'Academy logo updated successfully by Administrator.',
      logoUrl: updated.logoUrl
    });
  } catch (err) {
    console.error('Error saving academy logo:', err);
    return res.status(500).json({ success: false, message: 'Error saving academy logo.' });
  }
});

// 3. POST /api/users: [Admin] Create new student/coach with fee and kit fee structures
app.post('/api/users', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { username, password, role, name, sport, phone, contactNumbers, contactNumber, email, parentName, address, dateOfBirth, gender, sportLevel, status, kitType, assignedCoach, enrollmentDate, bio, fees, kitFees, coachSalary, batch, monthlyFee, trainingGroup } = req.body;

    if (!username || !role || !name) {
      return res.status(400).json({
        success: false,
        message: 'Username, role, and name are required fields.'
      });
    }

    const validRoles = ['admin', 'head_coach', 'coach', 'student'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: `Invalid role. Must be one of: ${validRoles.join(', ')}`
      });
    }

    const enrollmentResult = role === 'student'
      ? normalizeStudentEnrollments(sport || 'Physical Fitness', trainingGroup, req.body.enrollments)
      : { enrollments: [] };
    if (enrollmentResult.error) {
      return res.status(400).json({ success: false, message: enrollmentResult.error });
    }

    const existing = await User.findOne({ username: username.trim().toLowerCase() });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Username is already taken. Please choose another.' });
    }

    if (role === 'student' && !req.body.allowDuplicate) {
      const dup = await findDuplicateStudent({ name, phone: phone || contactNumbers || contactNumber, email });
      if (dup) {
        return res.status(409).json({
          success: false,
          message: `A student named "${dup.name}" with the same phone/email already exists (${dup.username}). Edit the existing profile to assign additional sports instead of creating a duplicate.`
        });
      }
    }

    const totalFee = Number(fees?.total || 0);
    const paidFee = Number(fees?.paid || 0);
    const dueFee = Math.max(0, totalFee - paidFee);

    const kitTotal = Number(kitFees?.total || 0);
    const kitPaid = Number(kitFees?.paid || 0);
    const kitDue = Math.max(0, kitTotal - kitPaid);

    const assignedBatch = normalizeBatch(batch);

    const newUser = await User.create({
      username: username.trim().toLowerCase(),
      password: password || 'vendhan@123',
      role,
      name: name.trim(),
      sport: role === 'student' ? (sport || enrollmentResult.enrollments[0].sport) : (sport || 'Physical Fitness'),
      batch: assignedBatch,
      trainingGroup: role === 'student' ? enrollmentResult.enrollments[0].trainingGroup : normalizeTrainingGroup(trainingGroup),
      enrollments: enrollmentResult.enrollments,
      monthlyFee: Number(monthlyFee) > 0 ? Number(monthlyFee) : (totalFee > 0 ? Math.round(totalFee / 12) : 0),
      phone: phone || '',
       contactNumbers: contactNumbers || contactNumber || '',
       contactNumber: contactNumber || contactNumbers || '',
       parentName: parentName || '',
       address: address || '',
       dateOfBirth: dateOfBirth || null,
       gender: gender || '',
      fees: {
        total: totalFee,
        paid: paidFee,
        due: dueFee
      },
      kitFees: {
        total: kitTotal,
        paid: kitPaid,
        due: kitDue
      },
      coachSalary: {
        amount: Number(coachSalary?.amount || 0),
        status: coachSalary?.status || 'Pending'
      }
    });

    return res.status(201).json({
      success: true,
      message: `User created successfully as ${role}.`,
      user: newUser.toJSON ? newUser.toJSON() : newUser
    });
  } catch (err) {
    console.error('Error creating user:', err);
    return res.status(500).json({ success: false, message: err.message || 'Error creating user.' });
  }
});

// 4. GET /api/users: Fetch users filtered by role and optional sport query
app.get('/api/users', authenticate, authorize(['admin', 'head_coach', 'coach']), async (req, res) => {
  try {
    const { role, sport } = req.query;
    const wantGroup = normalizeTrainingGroup(req.query.group);
    if (req.query.group && !wantGroup) {
      return res.status(400).json({ success: false, message: 'Unknown training group. Use one of: archery, skating-juniors, silambam, skating-seniors.' });
    }
    if (wantGroup && req.user.role === 'coach' && !coachCanAccessGroup(req.user, wantGroup)) {
      return res.status(403).json({ success: false, message: 'Coaches can only view students in their assigned training group.' });
    }
    const query = {};

    if (role) {
      query.role = role;
    } else {
      if (req.user.role === 'head_coach') {
        // Head Coach oversees coaches and can also view students across all sports
        query.role = { $in: ['coach', 'student'] };
      } else if (req.user.role === 'coach') {
        query.role = 'student';
      }
    }

    let users = (await User.find(query)).filter(isNotDeleted);
    // Student rosters exclude archived students unless explicitly requested
    // (?status=Archived). Unfiltered /api/users also excludes archived students
    // unless ?status=Archived or ?status=All is requested so dashboard totals
    // accurately reflect active students.
    const wantedStatus = req.query.status;
    users = users.filter((u) => {
      if (u.role !== 'student') return true;
      if (wantedStatus === 'All') return true;
      if (wantedStatus) return String(u.status || 'Active') === wantedStatus;
      return isCurrentStudent(u);
    });
    const selectedEnrollments = new Map();
    users = users.filter((user) => {
      if (user.role !== 'student') {
        if (sport && sport !== 'All' && canonicalSport(user.sport || '') !== canonicalSport(sport)) return false;
        return !wantGroup || deriveTrainingGroup(user) === wantGroup;
      }
      const enrollment = findStudentEnrollment(
        user,
        sport,
        wantGroup,
        req.user.role === 'coach' ? req.user : null
      );
      if (!enrollment) return false;
      selectedEnrollments.set(String(user._id || user.id), enrollment);
      return true;
    });
    const sanitized = users.map((u) => {
      if (u.role === 'student') {
        return serializeStudent(u, selectedEnrollments.get(String(u._id || u.id)));
      }
      const plain = u.toJSON ? u.toJSON() : { ...u };
      delete plain.comparePassword;
      delete plain.save;
      plain.trainingGroup = deriveTrainingGroup(plain);
      return plain;
    });

    return res.json({ success: true, count: sanitized.length, data: sanitized });
  } catch (err) {
    console.error('Error fetching users:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving users.' });
  }
});

// 4.1 POST /api/students: [Admin, Head Coach] Register a new regular active student
app.post('/api/students', authenticate, authorize(['admin', 'head_coach']), async (req, res) => {
  try {
    const { username, password, name, sport, phone, contactNumbers, contactNumber, email, parentName, address, dateOfBirth, gender, sportLevel, status, kitType, assignedCoach, fees, kitFees, enrollmentDate, bio, batch, monthlyFee, trainingGroup, enrollments } = req.body;
    const enrollmentResult = normalizeStudentEnrollments(sport || 'Physical Fitness', trainingGroup, enrollments);
    if (enrollmentResult.error) {
      return res.status(400).json({ success: false, message: enrollmentResult.error });
    }

    if (!username || !name || !String(name).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Student username (Login ID) and student full name are required.'
      });
    }

    const existing = await User.findOne({ username: username.trim().toLowerCase() });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `Student ID "${username}" is already in use. Please allocate a unique student ID.`
      });
    }

    if (!req.body.allowDuplicate) {
      const dup = await findDuplicateStudent({ name, phone: phone || contactNumbers || contactNumber, email });
      if (dup) {
        return res.status(409).json({
          success: false,
          message: `A student named "${dup.name}" with the same phone/email already exists (${dup.username}). Edit the existing profile to assign additional sports instead of creating a duplicate.`
        });
      }
    }

    const totalFee = Number(fees?.total !== undefined ? fees.total : req.body.totalFee || 0);
    const paidFee = Number(fees?.paid !== undefined ? fees.paid : req.body.paidFee || 0);
    const dueFee = Math.max(0, totalFee - paidFee);

    const kitTotal = Number(kitFees?.total !== undefined ? kitFees.total : req.body.kitTotal || 0);
    const kitPaid = Number(kitFees?.paid !== undefined ? kitFees.paid : req.body.kitPaid || 0);
    const kitDue = Math.max(0, kitTotal - kitPaid);

    const assignedBatch = normalizeBatch(batch);

    const newStudent = await User.create({
      username: username.trim().toLowerCase(),
      password: password || 'vendhan@123',
      role: 'student',
      name: name.trim(),
      sport: sport || enrollmentResult.enrollments[0].sport,
      batch: assignedBatch,
      trainingGroup: enrollmentResult.enrollments[0].trainingGroup,
      enrollments: enrollmentResult.enrollments,
      monthlyFee: Number(monthlyFee) > 0 ? Number(monthlyFee) : (totalFee > 0 ? Math.round(totalFee / 12) : 0),
      phone: phone || '',
       contactNumbers: contactNumbers || contactNumber || '',
       contactNumber: contactNumber || contactNumbers || '',
      email: email || '',
      parentName: parentName || '',
      address: address || '',
      dateOfBirth: dateOfBirth || null,
      gender: gender || '',
      sportLevel: sportLevel || 'Beginner',
      status: status || 'Active',
      kitType: kitType || 'No Kit',
      assignedCoach: assignedCoach || '',
      enrollmentDate: enrollmentDate || new Date(),
      bio: bio || '',
      fees: {
        total: totalFee,
        paid: paidFee,
        due: dueFee,
        paymentMethod: fees?.paymentMethod || ''
      },
      kitFees: {
        total: kitTotal,
        paid: kitPaid,
        due: kitDue,
        paymentMethod: kitFees?.paymentMethod || ''
      },
      coachSalary: {
        amount: 0,
        status: 'Paid'
      }
    });

    const initialPayDate = (fees?.paymentDate && /^\d{4}-\d{2}-\d{2}$/.test(String(fees.paymentDate)))
      ? String(fees.paymentDate)
      : todayISODate();
    const [payYear, payMonth] = initialPayDate.split('-').map(Number);
    if (paidFee > 0) {
      await Payment.create({
        studentId: newStudent._id,
        sport: newStudent.sport || '',
        batch: newStudent.batch || '',
        year: payYear || new Date().getFullYear(),
        month: payMonth || (new Date().getMonth() + 1),
        amount: paidFee,
        method: fees?.paymentMethod || 'Cash',
        category: 'tuition',
        note: 'Initial enrollment tuition payment',
        paymentDate: initialPayDate,
        recordedBy: req.user._id
      });
    }
    if (kitPaid > 0) {
      await Payment.create({
        studentId: newStudent._id,
        sport: newStudent.sport || '',
        batch: newStudent.batch || '',
        year: payYear || new Date().getFullYear(),
        month: payMonth || (new Date().getMonth() + 1),
        amount: kitPaid,
        method: kitFees?.paymentMethod || fees?.paymentMethod || 'Cash',
        category: 'kit',
        kitType: newStudent.kitType || '',
        note: `Initial kit payment (${newStudent.kitType || 'Kit'})`,
        paymentDate: initialPayDate,
        recordedBy: req.user._id
      });
    }

    return res.status(201).json({
      success: true,
      message: `Student ${newStudent.name} successfully registered in ${newStudent.sport}.`,
      student: newStudent.toJSON ? newStudent.toJSON() : newStudent
    });
  } catch (err) {
    console.error('Error adding regular student:', err);
    return res.status(500).json({ success: false, message: err.message || 'Error registering active student.' });
  }
});

// 4.2b GET /api/students/:id/profile: Accessible by Admin, Head Coach, Coach, and the authenticated student (self only)
app.get('/api/students/:id/profile', authenticate, async (req, res) => {
  try {
    const allowedRoles = ['admin', 'head_coach', 'coach', 'student'];
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    let student;
    // req.params.id may be a MongoDB ObjectId or a username; handle both safely
    try {
      student = await User.findById(req.params.id);
    } catch (e) {
      // Not a valid ObjectId — fall through to username lookup below
      student = null;
    }
    if (!student) student = await User.findOne({ username: req.params.id });
    if (!student || student.role !== 'student' || student.status === 'Deleted') {
      return res.status(404).json({ success: false, message: 'Student record not found.' });
    }

    if (req.user.role === 'student' && String(req.user.id || req.user._id) !== String(student._id || student.id)) {
      return res.status(403).json({ success: false, message: 'Access denied to other student profiles.' });
    }

    if (req.user.role === 'coach' && !studentEnrollments(student).some((enrollment) =>
      coachCanAccessSport(req.user, enrollment.sport) &&
      (!accessibleGroups(req.user).length || accessibleGroups(req.user).includes(enrollment.trainingGroup)))) {
      return res.status(403).json({ success: false, message: 'Access denied to students outside your assigned sport or training group.' });
    }

    return res.json({ success: true, data: serializeStudent(student) });
  } catch (err) {
    console.error('Error fetching student profile:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving student profile.' });
  }
});

// 4.2c PUT /api/students/:id: [Admin, Head Coach only] Update personal bio, contact details, join date, and fee structures
app.put('/api/students/:id', authenticate, authorize(['admin', 'head_coach']), async (req, res) => {
  try {
    let student;
    try {
      student = await User.findById(req.params.id);
    } catch (e) {
      student = null;
    }
    if (!student) student = await User.findOne({ username: req.params.id });
    if (!student || student.role !== 'student' || student.status === 'Deleted') {
      return res.status(404).json({ success: false, message: 'Student record not found.' });
    }

    const {
      name, sport, phone, contactNumbers, contactNumber, email, parentName, address, dateOfBirth, gender,
      sportLevel, enrollmentDate, bio, profilePhoto, status, kitType, assignedCoach, fees, kitFees, batch, monthlyFee, trainingGroup, enrollments
    } = req.body;
    if (trainingGroup !== undefined && trainingGroup !== '' && !isValidTrainingGroup(trainingGroup)) {
      return res.status(400).json({ success: false, message: 'Unknown training group. Use one of: archery, skating-juniors, silambam, skating-seniors.' });
    }

    const update = {};
    if (name !== undefined) update.name = name;
    if (sport !== undefined) update.sport = sport;
    if (phone !== undefined) update.phone = phone;
     if (contactNumbers !== undefined) update.contactNumbers = contactNumbers;
     if (contactNumber !== undefined) update.contactNumber = contactNumber;
    if (email !== undefined) update.email = email;
    if (parentName !== undefined) update.parentName = parentName;
    if (address !== undefined) update.address = address;
    if (dateOfBirth !== undefined) update.dateOfBirth = dateOfBirth;
    if (gender !== undefined) update.gender = gender;
    if (sportLevel !== undefined) update.sportLevel = sportLevel;
    if (enrollmentDate !== undefined) update.enrollmentDate = enrollmentDate;
    if (bio !== undefined) update.bio = bio;
    if (profilePhoto !== undefined) update.profilePhoto = profilePhoto;
    if (status !== undefined) update.status = status;
    if (kitType !== undefined) update.kitType = kitType;
    if (assignedCoach !== undefined) update.assignedCoach = assignedCoach;
    if (batch !== undefined) update.batch = normalizeBatch(batch);
    if (trainingGroup !== undefined) update.trainingGroup = normalizeTrainingGroup(trainingGroup);
    if (enrollments !== undefined) {
      const enrollmentResult = normalizeStudentEnrollments(sport ?? student.sport, trainingGroup ?? student.trainingGroup, enrollments);
      if (enrollmentResult.error) {
        return res.status(400).json({ success: false, message: enrollmentResult.error });
      }
      update.enrollments = enrollmentResult.enrollments;
      update.sport = enrollmentResult.enrollments[0].sport;
      update.trainingGroup = enrollmentResult.enrollments[0].trainingGroup;
    } else if (sport !== undefined || trainingGroup !== undefined) {
      const currentEnrollments = studentEnrollments(student);
      const primary = currentEnrollments[0] || { sport: student.sport, trainingGroup: student.trainingGroup };
      const nextSport = sport !== undefined ? sport : primary.sport;
      const nextGroup = trainingGroup !== undefined
        ? trainingGroup
        : (sport !== undefined && sport !== primary.sport ? deriveTrainingGroup({ sport: nextSport, sportLevel: student.sportLevel }) : primary.trainingGroup);
      const enrollmentResult = normalizeStudentEnrollments(nextSport, nextGroup, [
        { sport: nextSport, trainingGroup: nextGroup },
        ...currentEnrollments.slice(1)
      ]);
      if (enrollmentResult.error) {
        return res.status(400).json({ success: false, message: enrollmentResult.error });
      }
      update.enrollments = enrollmentResult.enrollments;
      update.sport = enrollmentResult.enrollments[0].sport;
      update.trainingGroup = enrollmentResult.enrollments[0].trainingGroup;
    }
    if (monthlyFee !== undefined) update.monthlyFee = Math.max(0, Number(monthlyFee) || 0);
    if (fees !== undefined) update.fees = fees;
    if (kitFees !== undefined) update.kitFees = kitFees;

    const updated = await User.findByIdAndUpdate(student._id, update, { new: true });
    return res.json({ success: true, message: 'Student profile updated.', data: updated.toJSON ? updated.toJSON() : updated });
  } catch (err) {
    console.error('Error updating student:', err);
    return res.status(500).json({ success: false, message: 'Error updating student profile.' });
  }
});

// 4.2d DELETE /api/students/:id: [Admin, Head Coach] Soft-archive a student.
// Historical attendance and fee records are preserved; the student is marked
// Archived so they no longer appear in current student lists.
app.delete('/api/students/:id', authenticate, authorize(['admin', 'head_coach']), async (req, res) => {
  try {
    let student;
    try {
      student = await User.findById(req.params.id);
    } catch (e) {
      student = null;
    }
    if (!student) student = await User.findOne({ username: req.params.id });
    if (!student || student.role !== 'student' || student.status === 'Deleted') {
      return res.status(404).json({ success: false, message: 'Student record not found.' });
    }

    if (student.status === 'Archived') {
      return res.status(400).json({ success: false, message: 'Student is already archived.' });
    }

    const updated = await User.findByIdAndUpdate(student._id, { status: 'Archived' }, { new: true });
    return res.json({ success: true, message: `Student "${updated.name}" archived. Historical attendance and fee records are preserved.`, data: updated.toJSON ? updated.toJSON() : updated });
  } catch (err) {
    console.error('Error archiving student:', err);
    return res.status(500).json({ success: false, message: 'Error archiving student record.' });
  }
});

// 4.2e DELETE /api/students/:id/permanent: [Admin only] Delete a student record.
// Distinct from Archive: if the student has no attendance or payment history,
// removes the record permanently; if dependent history exists, performs a safe
// soft-deletion (status='Deleted') so the student is removed from active and
// archive lists while preserving all attendance and financial history intact.
app.delete('/api/students/:id/permanent', authenticate, authorize(['admin']), async (req, res) => {
  try {
    let student;
    try {
      student = await User.findById(req.params.id);
    } catch (e) {
      student = null;
    }
    if (!student) student = await User.findOne({ username: req.params.id });
    if (!student || student.role !== 'student' || student.status === 'Deleted') {
      return res.status(404).json({ success: false, message: 'Student record not found.' });
    }
    const [attendanceCount, paymentCount] = await Promise.all([
      Attendance.countDocuments({ targetUserId: String(student._id || student.id) }),
      Payment.countDocuments({ studentId: String(student._id || student.id) })
    ]);
    if (attendanceCount || paymentCount) {
      await User.findByIdAndUpdate(
        student._id,
        {
          status: 'Deleted',
          deletedAt: new Date().toISOString(),
          deletedBy: String(req.user._id || req.user.id || '')
        },
        { new: true }
      );
      return res.json({
        success: true,
        softDeleted: true,
        preserved: { attendanceCount, paymentCount },
        message: `Student "${student.name}" deleted from active roster. ${attendanceCount} attendance and ${paymentCount} payment history record(s) preserved safely.`,
        data: { _id: student._id, username: student.username, name: student.name, status: 'Deleted' }
      });
    }
    const deleted = await User.findByIdAndDelete(student._id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Student record not found.' });
    }
    return res.json({
      success: true,
      softDeleted: false,
      message: `Student "${student.name}" permanently deleted.`,
      data: { _id: student._id, username: student.username, name: student.name }
    });
  } catch (err) {
    console.error('Error deleting student:', err);
    return res.status(500).json({ success: false, message: 'Error deleting student record.' });
  }
});

// Restore a soft-archived student account without changing its enrollment or history.
app.post('/api/students/:id/restore', authenticate, authorize(['admin', 'head_coach']), async (req, res) => {
  try {
    let student;
    try { student = await User.findById(req.params.id); } catch { student = null; }
    if (!student) student = await User.findOne({ username: req.params.id });
    if (!student || student.role !== 'student') {
      return res.status(404).json({ success: false, message: 'Student record not found.' });
    }
    if (student.status !== 'Archived') {
      return res.status(409).json({ success: false, message: 'Student is not archived.' });
    }
    const restored = await User.findByIdAndUpdate(student._id, { status: 'Active' }, { new: true });
    return res.json({ success: true, message: `Student "${restored.name}" restored.`, data: restored.toJSON ? restored.toJSON() : restored });
  } catch (err) {
    console.error('Error restoring student:', err);
    return res.status(500).json({ success: false, message: 'Error restoring student record.' });
  }
});

// 4.2 GET /api/students: [Admin, Head Coach, Coach] Fetch active regular students (filterable by ?sport=)
app.get('/api/students', authenticate, authorize(['admin', 'head_coach', 'coach']), async (req, res) => {
  try {
    const { sport } = req.query;
    const wantGroup = normalizeTrainingGroup(req.query.group);
    if (req.query.group && !wantGroup) {
      return res.status(400).json({ success: false, message: 'Unknown training group. Use one of: archery, skating-juniors, silambam, skating-seniors.' });
    }
    if (wantGroup && req.user.role === 'coach' && !coachCanAccessGroup(req.user, wantGroup)) {
      return res.status(403).json({ success: false, message: 'Coaches can only view students in their assigned training group.' });
    }
    let students = (await User.find({ role: 'student' })).filter(isNotDeleted);
    // Active roster by default; archived students only when explicitly requested.
    if (req.query.status === 'All') {
      // keep all non-deleted students
    } else if (req.query.status) {
      students = students.filter((s) => String(s.status || 'Active') === req.query.status);
    } else {
      students = students.filter((s) => isCurrentStudent(s));
    }
    const coachUser = req.user.role === 'coach' ? req.user : null;
    const filtered = students.map((student) => ({
      student,
      enrollment: findStudentEnrollment(student, sport, wantGroup, coachUser)
    })).filter(({ enrollment }) => Boolean(enrollment));
    const sanitized = filtered.map(({ student, enrollment }) => serializeStudent(student, enrollment));

    return res.json({
      success: true,
      count: sanitized.length,
      data: sanitized
    });
  } catch (err) {
    console.error('Error fetching students:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving active student roster.' });
  }
});

// 4.3 GET /api/archive-students: [Admin only] Fetch historical archived students with keyword search (?search=)
app.get('/api/archive-students', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const search = req.query.search || req.query.q || '';
    let records = [];

    if (search && search.trim() !== '') {
      records = await ArchiveStudent.find({ _search: search.trim() });
    } else {
      records = await ArchiveStudent.find();
    }

    const sanitized = records.map((r) => (r.toJSON ? r.toJSON() : r));

    // Merge soft-archived student accounts (archived via the student list
    // Archive action) so they are listed and searchable here alongside the
    // legacy archive entries, instead of disappearing from the UI entirely.
    try {
      const term = search.trim().toLowerCase();
      const archivedUsers = (await User.find({ role: 'student', status: 'Archived' })).filter((u) => {
        if (!term) return true;
        return [u.name, u.username, u.phone, u.contactNumbers, u.contactNumber, u.sport, u.parentName]
          .some((v) => String(v || '').toLowerCase().includes(term));
      });
      archivedUsers.forEach((u) => {
        const contact = u.phone || u.contactNumbers || u.contactNumber || '';
        sanitized.push({
          _id: u._id,
          id: u._id,
          username: u.username,
          studentName: u.name || '',
          sportsSelected: u.sport || 'General',
          dateOfBirth: u.dateOfBirth ? String(u.dateOfBirth).slice(0, 10) : '',
          gender: u.gender || '',
          parentName: u.parentName || '',
          contactNumber: contact,
          permanentAddress: u.address || '',
          address: u.address || '',
          enrollmentDate: u.enrollmentDate ? String(u.enrollmentDate).slice(0, 10) : '',
          archivedAt: u.updatedAt || u.createdAt || '',
          source: 'student-archive'
        });
      });
    } catch (mergeErr) {
      console.error('Error merging archived students into archive list:', mergeErr);
    }

    return res.json({
      success: true,
      count: sanitized.length,
      data: sanitized
    });
  } catch (err) {
    console.error('Error fetching archive students:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving archived student records.' });
  }
});

// 4.4 POST /api/archive-students: [Admin only] Manually archive an entry
app.post('/api/archive-students', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const {
      studentName,
      sportsSelected,
      dateOfBirth,
      gender,
      parentName,
      permanentAddress,
      contactNumber,
      enrollmentDate
    } = req.body;

    if (!studentName || studentName.trim() === '') {
      return res.status(400).json({ success: false, message: 'Student Name is required for archive records.' });
    }

    const created = await ArchiveStudent.create({
      studentName: studentName.trim(),
      sportsSelected: sportsSelected || 'General',
      dateOfBirth: dateOfBirth || null,
      gender: gender || null,
      parentName: parentName || null,
      permanentAddress: permanentAddress || null,
      contactNumber: contactNumber || null,
      enrollmentDate: enrollmentDate || null
    });

    return res.status(201).json({
      success: true,
      message: `Historical record for "${created.studentName}" successfully archived.`,
      data: created.toJSON ? created.toJSON() : created
    });
  } catch (err) {
    console.error('Error saving archive student:', err);
    return res.status(500).json({ success: false, message: 'Error creating archive entry.' });
  }
});

// 5. PUT /api/students/:id/fees: [Admin, Head Coach, Coach] Update both Tuition Fees and Kit Fees
app.put('/api/students/:id/fees', authenticate, authorize(['admin', 'head_coach']), async (req, res) => {
  try {
    const { id } = req.params;
    const { total, paid, kitTotal, kitPaid, fees, kitFees, paymentMethod, tuitionPaymentMethod, kitPaymentMethod, monthlyFee, batch } = req.body;

    let student = await User.findById(id);
    if (!student) {
      student = await User.findOne({ username: id });
    }
    if (!student || student.role !== 'student') {
      return res.status(404).json({ success: false, message: 'Student record not found.' });
    }

    // Support flat body or nested body
    const tuitionTotal = Number(total !== undefined ? total : fees?.total !== undefined ? fees.total : student.fees?.total || 0);
    const tuitionPaid = Number(paid !== undefined ? paid : fees?.paid !== undefined ? fees.paid : student.fees?.paid || 0);
    const tuitionDue = Math.max(0, tuitionTotal - tuitionPaid);

    const uniformTotal = Number(kitTotal !== undefined ? kitTotal : kitFees?.total !== undefined ? kitFees.total : student.kitFees?.total || 0);
    const uniformPaid = Number(kitPaid !== undefined ? kitPaid : kitFees?.paid !== undefined ? kitFees.paid : student.kitFees?.paid || 0);
    const uniformDue = Math.max(0, uniformTotal - uniformPaid);

     const tuitionPayment = tuitionPaymentMethod || paymentMethod || fees?.paymentMethod || student.fees?.paymentMethod || '';
     const kitPayment = kitPaymentMethod || paymentMethod || kitFees?.paymentMethod || student.kitFees?.paymentMethod || '';

     const feeUpdate = {
       fees: {
         total: tuitionTotal,
         paid: tuitionPaid,
         due: tuitionDue,
         paymentMethod: tuitionPayment
       },
       kitFees: {
         total: uniformTotal,
         paid: uniformPaid,
         due: uniformDue,
         paymentMethod: kitPayment
       }
     };
     if (monthlyFee !== undefined && Number(monthlyFee) >= 0) feeUpdate.monthlyFee = Number(monthlyFee) || 0;
     if (batch !== undefined) feeUpdate.batch = normalizeBatch(batch);

     const updatedStudent = await User.findByIdAndUpdate(
       student._id,
       feeUpdate,
       { new: true }
     );

    return res.json({
      success: true,
      message: 'Student tuition and kit fee records updated successfully.',
      data: updatedStudent.toJSON ? updatedStudent.toJSON() : updatedStudent
    });
  } catch (err) {
    console.error('Error updating student fees:', err);
    return res.status(500).json({ success: false, message: 'Error updating student fees.' });
  }
});

// 6. PUT /api/coaches/:id/salary: [Admin] Update coach salary amount and status
app.put('/api/coaches/:id/salary', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, status } = req.body;

    let coach = await User.findById(id);
    if (!coach) {
      coach = await User.findOne({ username: id });
    }
    if (!coach || (coach.role !== 'coach' && coach.role !== 'head_coach')) {
      return res.status(404).json({ success: false, message: 'Coach record not found.' });
    }

    if (status && !['Paid', 'Pending'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Salary status must be either Paid or Pending.' });
    }

    const updatedCoach = await User.findByIdAndUpdate(
      coach._id,
      {
        coachSalary: {
          amount: amount !== undefined ? Number(amount) : coach.coachSalary?.amount || 0,
          status: status || coach.coachSalary?.status || 'Pending'
        }
      },
      { new: true }
    );

    return res.json({
      success: true,
      message: 'Coach salary status updated successfully.',
      data: updatedCoach.toJSON ? updatedCoach.toJSON() : updatedCoach
    });
  } catch (err) {
    console.error('Error updating coach salary:', err);
    return res.status(500).json({ success: false, message: 'Error updating coach salary.' });
  }
});

// 7. POST /api/attendance/student: [Admin, Head Coach, Coach] Mark student daily attendance for a specific sport
app.post('/api/attendance/student', authenticate, authorize(['admin', 'head_coach', 'coach']), async (req, res) => {
  try {
    const target = req.body.targetUserId || req.body.studentId || req.body.studentUsername;
    const { date, status, sport, batch } = req.body;
    const reqGroup = normalizeTrainingGroup(req.body.group || req.body.trainingGroup);
    if ((req.body.group || req.body.trainingGroup) && !reqGroup) {
      return res.status(400).json({ success: false, message: 'Unknown training group. Use one of: archery, skating-juniors, silambam, skating-seniors.' });
    }

    if (!target || !date || !status) {
      return res.status(400).json({ success: false, message: 'targetUserId, date, and status are required.' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      return res.status(400).json({ success: false, message: 'A valid date (YYYY-MM-DD) is required.' });
    }
    if (String(date) > todayISODate()) {
      return res.status(400).json({ success: false, message: 'Attendance cannot be marked for a future date.' });
    }

    let student = await User.findById(target);
    if (!student) {
      student = await User.findOne({ username: target });
    }
    if (!student || student.role !== 'student' || !isCurrentStudent(student)) {
      return res.status(404).json({ success: false, message: 'Target user is not an active registered student.' });
    }

    const coachUser = req.user.role === 'coach' ? req.user : null;
    if (reqGroup && !coachCanAccessGroup(req.user, reqGroup)) {
      return res.status(403).json({ success: false, message: 'Coaches can only mark attendance for their assigned training group.' });
    }
    const matchedEnrollment = findStudentEnrollment(student, sport, reqGroup, coachUser);
    if (!matchedEnrollment) {
      if (coachUser && !studentEnrollments(student).some((e) => coachCanAccessSport(coachUser, e.sport))) {
        return res.status(403).json({ success: false, message: 'Coaches can only mark attendance for their assigned sport.' });
      }
      return res.status(400).json({ success: false, message: `${student.name} is not enrolled in the selected sport or training group.` });
    }

    if (!['Present', 'Absent', 'Leave'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Student attendance status must be Present, Absent, or Leave.' });
    }

    const assignedSport = canonicalSport(sport || matchedEnrollment.sport || student.sport || 'General');
    const assignedBatch = normalizeBatch(batch) || student.batch || '';
    const sessionGroup = reqGroup || matchedEnrollment.trainingGroup || '';
    const upsertFilter = sessionGroup
      ? { targetUserId: student._id, date, trainingGroup: sessionGroup }
      : { targetUserId: student._id, date, sport: assignedSport, trainingGroup: '' };

    const record = await Attendance.findOneAndUpdate(
      upsertFilter,
      {
        targetRole: 'student',
        sport: assignedSport,
        batch: assignedBatch,
        trainingGroup: sessionGroup,
        date,
        status,
        markedBy: req.user._id
      },
      { upsert: true, new: true }
    );

    const phone = student.phone || student.contactNumbers || student.contactNumber || '';
    if (phone && aiSensyService.isConfigured()) {
      const templateValidation = validateTemplateParams('attendance', {
        student_name: student.name,
        sport_name: assignedSport,
        attendance_date: date,
        attendance_status: status
      });
      
      if (templateValidation.valid) {
        const notificationId = 'attendance_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        
        await Notification.create({
          notificationId,
          type: 'attendance',
          title: `Attendance ${status} - ${student.name}`,
          message: renderTemplate('attendance', {
            student_name: student.name,
            sport_name: assignedSport,
            attendance_date: date,
            attendance_status: status
          }),
          templateName: TEMPLATE_NAMES.attendance,
          templateParams: {
            student_name: student.name,
            sport_name: assignedSport,
            attendance_date: date,
            attendance_status: status
          },
          recipients: [{
            userId: student._id,
            username: student.username,
            name: student.name,
            phone,
            contactNumbers: student.contactNumbers,
            contactNumber: student.contactNumber,
            parentName: student.parentName || '',
            sport: student.sport,
            batch: student.batch || '',
            trainingGroup: student.trainingGroup || '',
            status: 'pending'
          }],
          targetFilter: {},
          sentBy: req.user._id,
          sentByName: req.user.name,
          sentByRole: req.user.role,
          status: 'pending',
          totalRecipients: 1
        });
      }
    }

    return res.json({
      success: true,
      message: `Marked ${student.name} (${assignedSport}) as ${status} on ${date}.`,
      data: record
    });
  } catch (err) {
    console.error('Error recording student attendance:', err);
    return res.status(500).json({ success: false, message: 'Error recording student attendance.' });
  }
});

// 8. POST /api/attendance/coach: [Admin, Head Coach] Mark coach daily attendance
app.post('/api/attendance/coach', authenticate, authorize(['admin', 'head_coach']), async (req, res) => {
  try {
    const target = req.body.targetUserId || req.body.coachId || req.body.coachUsername;
    const { date, status, sport, batch } = req.body;

    if (!target || !date || !status) {
      return res.status(400).json({ success: false, message: 'targetUserId, date, and status are required.' });
    }

    let coach = await User.findById(target);
    if (!coach) {
      coach = await User.findOne({ username: target });
    }
    if (!coach || (coach.role !== 'coach' && coach.role !== 'head_coach')) {
      return res.status(404).json({ success: false, message: 'Target user is not a valid registered coach.' });
    }

    if (!['Present', 'Absent', 'Leave'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be Present, Absent, or Leave.' });
    }

    // Upsert by coach + date (unique index): one record per coach per day,
    // re-marking updates the existing record instead of duplicating it.
    const record = await Attendance.findOneAndUpdate(
      { targetUserId: coach._id, date },
      {
        targetRole: 'coach',
        sport: sport || coach.sport || 'Physical Fitness',
        batch: normalizeBatch(batch) || coach.batch || '',
        date,
        status,
        markedBy: req.user._id
      },
      { upsert: true, new: true }
    );

    return res.json({
      success: true,
      message: `Marked coach ${coach.name} as ${status} on ${date}.`,
      data: record
    });
  } catch (err) {
    console.error('Error recording coach attendance:', err);
    return res.status(500).json({ success: false, message: 'Error recording coach attendance.' });
  }
});

// 8b. POST /api/attendance/coach/bulk: [Admin, Head Coach] Save a full
// coach attendance list for one date in a single request (upsert per
// coach, mirroring POST /api/attendance/bulk for students). Re-saving
// a coach for the same date updates the existing record instead of
// creating a duplicate (unique coach+date index).
app.post('/api/attendance/coach/bulk', authenticate, authorize(['admin', 'head_coach']), async (req, res) => {
  try {
    const { date } = req.body;
    let entries = [];
    if (Array.isArray(req.body.records)) entries = req.body.records;
    else if (req.body.marks && typeof req.body.marks === 'object') {
      entries = Object.entries(req.body.marks).map(([coachId, status]) => ({ coachId, status }));
    }

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      return res.status(400).json({ success: false, message: 'A valid date (YYYY-MM-DD) is required.' });
    }
    if (!entries.length) {
      return res.status(400).json({ success: false, message: 'No attendance records were provided.' });
    }

    const resolved = [];
    const seen = new Set();
    for (const entry of entries) {
      const target = entry.coachId || entry.targetUserId || entry.coachUsername;
      const status = entry.status;
      if (!target || !['Present', 'Absent', 'Leave'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Each record needs a coachId and a status of Present, Absent, or Leave.' });
      }
      let coach = await User.findById(target);
      if (!coach) coach = await User.findOne({ username: target });
      if (!coach || (coach.role !== 'coach' && coach.role !== 'head_coach')) {
        return res.status(404).json({ success: false, message: `Coach "${target}" was not found.` });
      }
      const key = String(coach._id);
      if (seen.has(key)) {
        // Same coach listed twice for one date: keep the last mark.
        const existing = resolved.find((r) => String(r.coach._id) === key);
        if (existing) existing.status = status;
        continue;
      }
      seen.add(key);
      resolved.push({ coach, status });
    }

    const saved = [];
    for (const { coach, status } of resolved) {
      const record = await Attendance.findOneAndUpdate(
        { targetUserId: coach._id, date },
        {
          targetRole: 'coach',
          sport: coach.sport || 'Physical Fitness',
          batch: coach.batch || '',
          date,
          status,
          markedBy: req.user._id
        },
        { upsert: true, new: true }
      );
      saved.push(record);
    }

    return res.json({
      success: true,
      message: `Saved attendance for ${saved.length} coach${saved.length === 1 ? '' : 'es'} on ${date}.`,
      count: saved.length,
      data: saved
    });
  } catch (err) {
    console.error('Error saving bulk coach attendance:', err);
    return res.status(500).json({ success: false, message: 'Error saving coach attendance.' });
  }
});

// 9. GET /api/attendance: Filter attendance by role, sport, batch, date/month/year, or user ID
app.get('/api/attendance', authenticate, async (req, res) => {
  try {
    const { role, targetUserId, date, sport, batch, month, year, search } = req.query;
    const wantGroup = normalizeTrainingGroup(req.query.group);
    if (req.query.group && !wantGroup) {
      return res.status(400).json({ success: false, message: 'Unknown training group. Use one of: archery, skating-juniors, silambam, skating-seniors.' });
    }
    if (wantGroup && req.user.role === 'coach' && !coachCanAccessGroup(req.user, wantGroup)) {
      return res.status(403).json({ success: false, message: 'Coaches can only view attendance for their assigned training group.' });
    }
    const query = {};

    // Role-based authorization rules on attendance logs
    if (req.user.role === 'student') {
      // Students can ONLY view their own records
      query.targetUserId = req.user._id;
    } else if (req.user.role === 'coach') {
      // Coaches can view student attendance
      query.targetRole = 'student';
      if (targetUserId) query.targetUserId = targetUserId;
    } else if (req.user.role === 'head_coach') {
      // Head coach can view coach attendance OR student attendance lists
      query.targetRole = role || 'coach';
      if (targetUserId) query.targetUserId = targetUserId;
    } else if (req.user.role === 'admin') {
      if (role) query.targetRole = role;
      if (targetUserId) query.targetUserId = targetUserId;
    }

    if (date) {
      query.date = date;
    }

    let records = await Attendance.find(query);

    const wantBatch = normalizeBatch(batch);
    records = records.filter((record) => {
      const plain = typeof record.toObject === 'function' ? record.toObject() : record;
      const recSport = plain.sport || plain.targetUserId?.sport || '';
      const recGroup = plain.trainingGroup || deriveTrainingGroup({ sport: recSport, sportLevel: plain.targetUserId?.sportLevel, trainingGroup: plain.trainingGroup || (!plain.sport ? plain.targetUserId?.trainingGroup : '') });
      if (req.user.role === 'coach') {
        if (!coachCanAccessSport(req.user, recSport)) return false;
        const coachGroups = accessibleGroups(req.user);
        if (coachGroups.length && !coachGroups.includes(recGroup)) return false;
      }
      if (sport && sport !== 'All' && !sportVariants(sport).includes(recSport) && canonicalSport(recSport) !== canonicalSport(sport)) return false;

      const recBatch = plain.batch || plain.targetUserId?.batch || '';
      if ((wantBatch === 'Batch 1' || wantBatch === 'Batch 2') && recBatch !== wantBatch) return false;

      if (wantGroup) {
        if (recGroup !== wantGroup) return false;
      }

      if (month && !String(plain.date || '').startsWith(String(month))) return false;
      if (year && !String(plain.date || '').startsWith(String(year))) return false;

      if (search) {
        const q = String(search).toLowerCase();
        const haystack = `${plain.targetUserId?.name || ''} ${plain.targetUserId?.username || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    }).map((record) => {
      const plain = typeof record.toObject === 'function' ? record.toObject() : { ...record };
      if (!plain.batch) plain.batch = plain.targetUserId?.batch || '';
      return plain;
    });

    return res.json({ success: true, count: records.length, data: records });
  } catch (err) {
    console.error('Error fetching attendance records:', err);
    return res.status(500).json({ success: false, message: 'Error fetching attendance records.' });
  }
});

// 9b. POST /api/attendance/bulk: [Admin, Head Coach, Coach] Save a full
// batch attendance list for one date in a single request (upsert per student).
app.post('/api/attendance/bulk', authenticate, authorize(['admin', 'head_coach', 'coach']), async (req, res) => {
  try {
    const { date, sport, batch } = req.body;
    const reqGroup = normalizeTrainingGroup(req.body.group || req.body.trainingGroup);
    if ((req.body.group || req.body.trainingGroup) && !reqGroup) {
      return res.status(400).json({ success: false, message: 'Unknown training group. Use one of: archery, skating-juniors, silambam, skating-seniors.' });
    }
    let entries = [];
    if (Array.isArray(req.body.records)) entries = req.body.records;
    else if (req.body.marks && typeof req.body.marks === 'object') {
      entries = Object.entries(req.body.marks).map(([studentId, status]) => ({ studentId, status }));
    }

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) {
      return res.status(400).json({ success: false, message: 'A valid date (YYYY-MM-DD) is required.' });
    }
    if (String(date) > todayISODate()) {
      return res.status(400).json({ success: false, message: 'Attendance cannot be marked for a future date.' });
    }
    if (!entries.length) {
      return res.status(400).json({ success: false, message: 'No attendance records were provided.' });
    }

    let scheduleNote = null;
    if (reqGroup) {
      if (!coachCanAccessGroup(req.user, reqGroup)) {
        return res.status(403).json({ success: false, message: 'Coaches can only mark attendance for their assigned training group.' });
      }
      scheduleNote = await trainingSessionError(reqGroup, date);
    }

    const wantBatch = normalizeBatch(batch);
    const coachUser = req.user.role === 'coach' ? req.user : null;
    const resolved = [];
    const seen = new Set();
    for (const entry of entries) {
      const target = entry.studentId || entry.targetUserId || entry.studentUsername;
      const status = entry.status;
      if (!target || !['Present', 'Absent', 'Leave'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Each record needs a studentId and a status of Present, Absent, or Leave.' });
      }
      let student = await User.findById(target);
      if (!student) student = await User.findOne({ username: target });
      if (!student || student.role !== 'student' || !isCurrentStudent(student)) {
        return res.status(400).json({ success: false, message: `Active student "${target}" was not found.` });
      }
      const matchedEnrollment = findStudentEnrollment(student, sport, reqGroup, coachUser);
      if (!matchedEnrollment) {
        if (coachUser && !studentEnrollments(student).some((e) => coachCanAccessSport(coachUser, e.sport))) {
          return res.status(403).json({ success: false, message: 'Coaches can only mark attendance for their assigned sport.' });
        }
        return res.status(400).json({ success: false, message: `${student.name} does not belong to the selected sport or training group.` });
      }
      if ((wantBatch === 'Batch 1' || wantBatch === 'Batch 2') && (student.batch || '') !== wantBatch) {
        return res.status(400).json({ success: false, message: `${student.name} does not belong to ${wantBatch}.` });
      }
      const sessionGroup = reqGroup || matchedEnrollment.trainingGroup || '';
      const assignedSport = canonicalSport(sport && sport !== 'All' ? sport : matchedEnrollment.sport || student.sport || 'General');
      const dedupeKey = `${String(student._id)}|${sessionGroup || assignedSport}`;
      if (seen.has(dedupeKey)) {
        const existing = resolved.find((r) => r.dedupeKey === dedupeKey);
        if (existing) existing.status = status;
        continue;
      }
      seen.add(dedupeKey);
      resolved.push({ student, status, sessionGroup, assignedSport, dedupeKey });
    }

    const saved = [];
    const notificationRecipients = [];
    for (const { student, status, sessionGroup, assignedSport } of resolved) {
      const upsertFilter = sessionGroup
        ? { targetUserId: student._id, date, trainingGroup: sessionGroup }
        : { targetUserId: student._id, date, sport: assignedSport, trainingGroup: '' };
      const record = await Attendance.findOneAndUpdate(
        upsertFilter,
        {
          targetRole: 'student',
          sport: assignedSport,
          batch: student.batch || wantBatch || '',
          trainingGroup: sessionGroup,
          date,
          status,
          markedBy: req.user._id
        },
        { upsert: true, new: true }
      );
      saved.push(record);

      const phone = student.phone || student.contactNumbers || student.contactNumber || '';
      if (phone) {
        notificationRecipients.push({ student, status, assignedSport, phone });
      }
    }

    if (notificationRecipients.length > 0 && aiSensyService.isConfigured()) {
      const notificationId = 'attendance_bulk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
      
      const recipients = notificationRecipients.map(({ student, status, assignedSport, phone }) => ({
        userId: student._id,
        username: student.username,
        name: student.name,
        phone,
        contactNumbers: student.contactNumbers,
        contactNumber: student.contactNumber,
        parentName: student.parentName || '',
        sport: student.sport,
        batch: student.batch || '',
        trainingGroup: student.trainingGroup || '',
        status: 'pending'
      }));

      await Notification.create({
        notificationId,
        type: 'attendance',
        title: `Bulk Attendance - ${date}`,
        message: `Bulk attendance marked for ${recipients.length} students on ${date}`,
        templateName: TEMPLATE_NAMES.attendance,
        templateParams: {},
        recipients,
        targetFilter: { sport, batch: wantBatch, trainingGroup: reqGroup },
        sentBy: req.user._id,
        sentByName: req.user.name,
        sentByRole: req.user.role,
        status: 'pending',
        totalRecipients: recipients.length
      });
    }

    return res.json({
      success: true,
      message: `Saved attendance for ${saved.length} student(s) on ${date}.`,
      scheduleNote,
      count: saved.length,
      data: saved
    });
  } catch (err) {
    console.error('Error saving bulk attendance:', err);
    return res.status(500).json({ success: false, message: 'Error saving attendance.' });
  }
});

// 9c. GET /api/management/meta: sports + batch counts visible to the caller
// (a regular coach only sees their assigned sport).
app.get('/api/management/meta', authenticate, authorize(['admin', 'head_coach', 'coach']), async (req, res) => {
  try {
    const info = await AcademyInfo.findOne();
    const coachScoped = req.user.role === 'coach' && req.user.sport && req.user.sport !== 'All';
    const students = (await User.find({ role: 'student' }))
      .filter(isCurrentStudent);

    const names = new Set((info?.sportsAvailable || []).map(canonicalSport));
    students.forEach((student) => studentEnrollments(student).forEach((enrollment) => {
      if (!coachScoped || coachCanAccessSport(req.user, enrollment.sport)) {
        names.add(canonicalSport(enrollment.sport || 'Physical Fitness'));
      }
    }));
    if (coachScoped) {
      names.clear();
      names.add(canonicalSport(req.user.sport));
    }

    const sports = [...names].filter(Boolean).map((name) => {
      const scoped = students.filter((student) => studentEnrollments(student).some((enrollment) =>
        canonicalSport(enrollment.sport || '') === name && (!coachScoped || coachCanAccessSport(req.user, enrollment.sport))
      ));
      return {
        name,
        total: scoped.length,
        batch1: scoped.filter((s) => s.batch === 'Batch 1').length,
        batch2: scoped.filter((s) => s.batch === 'Batch 2').length,
        unassigned: scoped.filter((s) => !normalizeBatch(s.batch)).length
      };
    }).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

    const schedules = await Schedule.findAll();
    const scheduleByGroup = new Map(schedules.map((sc) => [sc.group, sc]));
    const myGroups = accessibleGroups(req.user);
    const groups = TRAINING_GROUPS.map((meta) => ({
      ...describeSchedule(meta.group, scheduleByGroup.get(meta.group)),
      count: students.filter((student) => studentEnrollments(student).some((enrollment) =>
        enrollment.trainingGroup === meta.group && (!coachScoped || coachCanAccessSport(req.user, enrollment.sport))
      )).length,
      accessible: myGroups.includes(meta.group)
    }));

    return res.json({
      success: true,
      data: {
        sports,
        batches: BATCHES,
        groups,
        yourGroups: myGroups,
        role: req.user.role,
        coachSport: coachScoped ? canonicalSport(req.user.sport) : null
      }
    });
  } catch (err) {
    console.error('Error fetching management meta:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving management options.' });
  }
});

// 9c2. Training schedules: the four schedule-based training groups.
// GET is available to every signed-in user (the UI needs days/times to show
// session hints); updating the configuration is Admin-only and enforced here.
app.get('/api/schedules', authenticate, async (req, res) => {
  try {
    const schedules = await Schedule.findAll();
    const byGroup = new Map(schedules.map((sc) => [sc.group, sc]));
    return res.json({
      success: true,
      data: TRAINING_GROUPS.map((meta) => describeSchedule(meta.group, byGroup.get(meta.group))),
      yourGroups: accessibleGroups(req.user),
      role: req.user.role
    });
  } catch (err) {
    console.error('Error fetching training schedules:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving training schedules.' });
  }
});

app.put('/api/schedules', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const list = Array.isArray(req.body?.schedules) ? req.body.schedules : [];
    const updated = await Schedule.replaceAll(list);
    const byGroup = new Map(updated.map((sc) => [sc.group, sc]));
    return res.json({
      success: true,
      message: 'Training schedules updated.',
      data: TRAINING_GROUPS.map((meta) => describeSchedule(meta.group, byGroup.get(meta.group)))
    });
  } catch (err) {
    console.error('Error updating training schedules:', err);
    return res.status(err.status || 500).json({ success: false, message: err.message || 'Error updating training schedules.' });
  }
});

// 9d. GET /api/management/students: complete roster for Attendance/Fees pages.
// Filters: ?sport=&batch=&search=&status= (default: current students only;
// status=Archived lists archived, status=All lists everyone).
// Regular coaches are scoped to their sport.
app.get('/api/management/students', authenticate, authorize(['admin', 'head_coach', 'coach']), async (req, res) => {
  try {
    const { sport, batch, search, status } = req.query;
    const wantBatch = normalizeBatch(batch);
    const wantGroup = normalizeTrainingGroup(req.query.group);
    if (req.query.group && !wantGroup) {
      return res.status(400).json({ success: false, message: 'Unknown training group. Use one of: archery, skating-juniors, silambam, skating-seniors.' });
    }
    if (wantGroup && req.user.role === 'coach' && !coachCanAccessGroup(req.user, wantGroup)) {
      return res.status(403).json({ success: false, message: 'Coaches can only view students in their assigned training group.' });
    }

    let students = (await User.find({ role: 'student' })).filter(isNotDeleted);
    const selectedEnrollments = new Map();
    students = students.filter((student) => {
      const enrollment = findStudentEnrollment(
        student,
        sport,
        wantGroup,
        req.user.role === 'coach' ? req.user : null
      );
      if (!enrollment) return false;
      selectedEnrollments.set(String(student._id || student.id), enrollment);
      if (status === 'Archived') { if (student.status !== 'Archived') return false; }
      else if (status !== 'All' && !isCurrentStudent(student)) return false;
      if ((wantBatch === 'Batch 1' || wantBatch === 'Batch 2') && (student.batch || '') !== wantBatch) return false;
      return studentMatchesSearch(student, search);
    }).sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

    const latestPaymentDateByStudent = new Map();
    if (['admin', 'head_coach'].includes(req.user.role)) {
      const studentIds = new Set(students.map((student) => String(student._id || student.id)));
      const payments = await Payment.find();
      payments.forEach((payment) => {
        const plain = typeof payment.toObject === 'function' ? payment.toObject() : payment;
        const studentId = String(plain.studentId?._id || plain.studentId || '');
        if (!studentIds.has(studentId)) return;
        const paymentDate = String(plain.paymentDate || '').slice(0, 10);
        if (paymentDate && (!latestPaymentDateByStudent.has(studentId) || paymentDate > latestPaymentDateByStudent.get(studentId))) {
          latestPaymentDateByStudent.set(studentId, paymentDate);
        }
      });
    }

    return res.json({
      success: true,
      count: students.length,
      data: students.map((student) => {
        const studentId = String(student._id || student.id);
        const serialized = serializeStudent(student, selectedEnrollments.get(studentId));
        if (latestPaymentDateByStudent.has(studentId)) {
          serialized.latestPaymentDate = latestPaymentDateByStudent.get(studentId);
        }
        return serialized;
      })
    });
  } catch (err) {
    console.error('Error fetching management roster:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving student roster.' });
  }
});

// 9e. GET /api/fees/monthly: per-student row for one month of one year.
// Amount Paid is the sum of append-only payment transactions for that month.
app.get('/api/fees/monthly', authenticate, authorize(['admin', 'head_coach']), async (req, res) => {
  try {
    const now = new Date();
    const year = Number(req.query.year) || now.getFullYear();
    const month = Number(req.query.month) || now.getMonth() + 1;
    const { sport, batch, search } = req.query;
    const wantBatch = normalizeBatch(batch);
    const wantGroup = normalizeTrainingGroup(req.query.group);
    if (req.query.group && !wantGroup) {
      return res.status(400).json({ success: false, message: 'Unknown training group. Use one of: archery, skating-juniors, silambam, skating-seniors.' });
    }

    let students = (await User.find({ role: 'student' })).filter(isCurrentStudent);
    const selectedEnrollments = new Map();
    students = students.filter((s) => {
      const enrollment = findStudentEnrollment(s, sport, wantGroup, req.user.role === 'coach' ? req.user : null);
      if (!enrollment) return false;
      selectedEnrollments.set(String(s._id || s.id), enrollment);
      if ((wantBatch === 'Batch 1' || wantBatch === 'Batch 2') && (s.batch || '') !== wantBatch) return false;
      return studentMatchesSearch(s, search);
    }).sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

    const payments = await Payment.find({ year });
    const paidByStudentMonth = {};
    const latestPaymentDateByStudentMonth = {};
    payments.forEach((p) => {
      const plain = typeof p.toObject === 'function' ? p.toObject() : p;
      const sid = String(plain.studentId?._id || plain.studentId || '');
      const key = `${sid}|${Number(plain.month)}`;
      const category = plain.category || 'tuition';
      if (category === 'tuition') {
        paidByStudentMonth[key] = (paidByStudentMonth[key] || 0) + Number(plain.amount || 0);
      }
      const paymentDate = String(plain.paymentDate || '').slice(0, 10);
      if (paymentDate && (!latestPaymentDateByStudentMonth[key] || paymentDate > latestPaymentDateByStudentMonth[key])) {
        latestPaymentDateByStudentMonth[key] = paymentDate;
      }
    });

    const rows = students.map((s) => {
      const student = serializeStudent(s, selectedEnrollments.get(String(s._id || s.id)));
      const monthFee = effectiveMonthlyFee(student);
      const amountPaid = paidByStudentMonth[`${String(student._id || student.id)}|${month}`] || 0;
      const pending = Math.max(0, monthFee - amountPaid);
      return {
        studentId: student._id || student.id,
        username: student.username,
        name: student.name,
        sport: student.sport,
        batch: student.batch || '',
        trainingGroup: student.trainingGroup || '',
        kitType: student.kitType || 'No Kit',
        phone: student.phone || '',
        month,
        year,
        latestPaymentDate: latestPaymentDateByStudentMonth[`${String(student._id || student.id)}|${month}`] || '',
        monthFee,
        totalFee: monthFee,
        amountPaid,
        pendingAmount: pending,
        pending,
        status: monthPaymentStatus(monthFee, amountPaid),
        fees: student.fees,
        kitFees: student.kitFees || { total: 0, paid: 0, due: 0 },
        monthlyFee: monthFee
      };
    });

    return res.json({ success: true, count: rows.length, year, month, data: rows });
  } catch (err) {
    console.error('Error fetching monthly fees:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving monthly fee list.' });
  }
});

// 9f. POST /api/fees/payments: [Admin, Head Coach] record an actual payment.
// Appends an immutable transaction, updates the student's aggregate paid/due,
// and never rewrites earlier transactions. Regular coaches have view-only fee
// access and cannot record or modify payments.
app.post('/api/fees/payments', authenticate, authorize(['admin', 'head_coach']), async (req, res) => {
  try {
    const { studentId, year, month, amount, method, reference, note, paymentDate, monthlyFee, category, kitType, kitTotal } = req.body;
    const target = studentId || req.body.id;
    const feeCategory = category === 'kit' ? 'kit' : 'tuition';

    const parsedYear = Number(year);
    const parsedMonth = Number(month);
    const parsedAmount = Number(amount);
    if (!target || !Number.isInteger(parsedYear) || parsedYear < 2000 || parsedYear > 2100 || !Number.isInteger(parsedMonth) || parsedMonth < 1 || parsedMonth > 12 || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ success: false, message: 'studentId, a valid year/month, and an amount greater than zero are required.' });
    }

    let student = await User.findById(target);
    if (!student) student = await User.findOne({ username: target });
    if (!student || student.role !== 'student' || student.status === 'Deleted') {
      return res.status(404).json({ success: false, message: 'Student record not found.' });
    }
    if (!coachCanAccessSport(req.user, student.sport)) {
      return res.status(403).json({ success: false, message: 'Coaches can only record payments for students in their assigned sport.' });
    }

    const payment = await Payment.create({
      studentId: student._id,
      sport: student.sport || '',
      batch: student.batch || '',
      year: parsedYear,
      month: parsedMonth,
      amount: parsedAmount,
      method: method || 'Cash',
      category: feeCategory,
      kitType: feeCategory === 'kit' ? (kitType || student.kitType || '') : '',
      reference: reference || '',
      note: note || '',
      paymentDate: paymentDate || todayISODate(),
      recordedBy: req.user._id
    });

    const update = {};
    if (feeCategory === 'kit') {
      const kTotal = kitTotal !== undefined && Number(kitTotal) >= 0 ? Number(kitTotal) : Number(student.kitFees?.total || 0);
      const kPaid = Number(student.kitFees?.paid || 0) + parsedAmount;
      update.kitFees = {
        total: kTotal,
        paid: kPaid,
        due: Math.max(0, kTotal - kPaid),
        paymentMethod: method || student.kitFees?.paymentMethod || ''
      };
      if (kitType) update.kitType = kitType;
    } else {
      const total = Number(student.fees?.total || 0);
      const paidSoFar = Number(student.fees?.paid || 0);
      const newPaid = paidSoFar + parsedAmount;
      update.fees = {
        total,
        paid: newPaid,
        due: Math.max(0, total - newPaid),
        paymentMethod: method || student.fees?.paymentMethod || ''
      };
      if (monthlyFee !== undefined && Number(monthlyFee) > 0) update.monthlyFee = Number(monthlyFee);
    }

    const updatedStudent = await User.findByIdAndUpdate(student._id, update, { new: true });

    const monthFee = effectiveMonthlyFee(updatedStudent);
    const yearPayments = await Payment.find({ studentId: String(updatedStudent._id || updatedStudent.id), year: parsedYear });
    const monthPaid = yearPayments
      .map((p) => (typeof p.toObject === 'function' ? p.toObject() : p))
      .filter((p) => Number(p.month) === parsedMonth && (!p.category || p.category === 'tuition'))
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const phone = updatedStudent.phone || updatedStudent.contactNumbers || updatedStudent.contactNumber || '';
    if (phone && aiSensyService.isConfigured()) {
      const paymentType = feeCategory === 'kit' ? 'Kit Fee' : 'Tuition Fee';
      const balance = feeCategory === 'kit' 
        ? Math.max(0, Number(updatedStudent.kitFees?.total || 0) - Number(updatedStudent.kitFees?.paid || 0))
        : Math.max(0, Number(updatedStudent.fees?.total || 0) - Number(updatedStudent.fees?.paid || 0));
      
      const templateValidation = validateTemplateParams('payment', {
        student_name: updatedStudent.name,
        payment_type: paymentType,
        amount: parsedAmount.toLocaleString('en-IN'),
        payment_date: paymentDate || todayISODate(),
        balance: balance.toLocaleString('en-IN')
      });
      
      if (templateValidation.valid) {
        const notificationId = 'payment_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        
        await Notification.create({
          notificationId,
          type: 'payment',
          title: `${paymentType} Payment - ${updatedStudent.name}`,
          message: renderTemplate('payment', {
            student_name: updatedStudent.name,
            payment_type: paymentType,
            amount: parsedAmount.toLocaleString('en-IN'),
            payment_date: paymentDate || todayISODate(),
            balance: balance.toLocaleString('en-IN')
          }),
          templateName: TEMPLATE_NAMES.payment,
          templateParams: {
            student_name: updatedStudent.name,
            payment_type: paymentType,
            amount: parsedAmount.toLocaleString('en-IN'),
            payment_date: paymentDate || todayISODate(),
            balance: balance.toLocaleString('en-IN')
          },
          recipients: [{
            userId: updatedStudent._id,
            username: updatedStudent.username,
            name: updatedStudent.name,
            phone,
            contactNumbers: updatedStudent.contactNumbers,
            contactNumber: updatedStudent.contactNumber,
            parentName: updatedStudent.parentName || '',
            sport: updatedStudent.sport,
            batch: updatedStudent.batch || '',
            trainingGroup: updatedStudent.trainingGroup || '',
            status: 'pending'
          }],
          targetFilter: {},
          sentBy: req.user._id,
          sentByName: req.user.name,
          sentByRole: req.user.role,
          status: 'pending',
          totalRecipients: 1
        });
      }
    }

    return res.status(201).json({
      success: true,
      message: `${feeCategory === 'kit' ? 'Kit payment' : 'Payment'} of ₹${parsedAmount.toLocaleString('en-IN')} recorded for ${updatedStudent.name}.`,
      data: {
        payment,
        student: serializeStudent(updatedStudent),
        month: {
          year: parsedYear,
          month: parsedMonth,
          monthFee,
          amountPaid: monthPaid,
          pendingAmount: Math.max(0, monthFee - monthPaid),
          status: monthPaymentStatus(monthFee, monthPaid)
        }
      }
    });
  } catch (err) {
    console.error('Error recording fee payment:', err);
    return res.status(500).json({ success: false, message: 'Error recording payment.' });
  }
});

// 9g. GET /api/fees/students/:id/history?year=: full year-wise payment history
// for one student. Previous months/years remain available via ?year=.
app.get('/api/fees/students/:id/history', authenticate, authorize(['admin', 'head_coach', 'coach', 'student']), async (req, res) => {
  try {
    if (!['admin', 'head_coach', 'coach', 'student'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    let student = await User.findById(req.params.id);
    if (!student) student = await User.findOne({ username: req.params.id });
    if (!student || student.role !== 'student' || student.status === 'Deleted') {
      return res.status(404).json({ success: false, message: 'Student record not found.' });
    }

    if (req.user.role === 'student' && String(req.user._id || req.user.id) !== String(student._id || student.id)) {
      return res.status(403).json({ success: false, message: 'Access denied to other student fee records.' });
    }
    if (!studentEnrollments(student).some((enrollment) => coachCanAccessSport(req.user, enrollment.sport))) {
      return res.status(403).json({ success: false, message: 'Coaches can only view fee records for their assigned sport.' });
    }

    const year = Number(req.query.year) || new Date().getFullYear();
    const monthFee = effectiveMonthlyFee(student);
    const allPayments = (await Payment.find({ studentId: String(student._id || student.id) }))
      .map((p) => (typeof p.toObject === 'function' ? p.toObject() : p));

    const availableYears = [...new Set(allPayments.map((p) => Number(p.year)).filter(Boolean))].sort((a, b) => b - a);
    if (!availableYears.includes(year)) availableYears.unshift(year);

    const months = [];
    let totalPaidYear = 0;
    let outstandingYear = 0;
    for (let m = 1; m <= 12; m += 1) {
      const txns = allPayments.filter((p) => Number(p.year) === year && Number(p.month) === m && (!p.category || p.category === 'tuition'));
      const amountPaid = txns.reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const pending = Math.max(0, monthFee - amountPaid);
      totalPaidYear += amountPaid;
      outstandingYear += pending;
      months.push({
        month: m,
        monthFee,
        amountPaid,
        pendingAmount: pending,
        status: monthPaymentStatus(monthFee, amountPaid),
        transactions: txns
      });
    }

    const yearTransactions = allPayments.filter((p) => Number(p.year) === year);

    return res.json({
      success: true,
      data: {
        student: serializeStudent(student),
        year,
        availableYears,
        monthlyFee: monthFee,
        kitType: student.kitType || 'No Kit',
        kitFees: student.kitFees || { total: 0, paid: 0, due: 0 },
        months,
        transactions: yearTransactions,
        allTransactions: allPayments,
        totals: {
          year,
          totalFeeYear: monthFee > 0 ? monthFee * 12 : Number(student.fees?.total || 0),
          totalPaidYear,
          outstandingYear
        }
      }
    });
  } catch (err) {
    console.error('Error fetching student fee history:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving fee history.' });
  }
});

// 10. GET /api/student/me: [Student] Fetch authenticated student's profile, kit fees, and attendance
app.get('/api/student/me', authenticate, authorize(['student']), async (req, res) => {
  try {
    const student = await User.findById(req.user._id);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student profile not found.' });
    }

    // Find assigned coach for student's sport
    let assignedCoach = null;
    if (student.sport) {
      const coach = await User.findOne({ role: 'coach', sport: student.sport });
      if (coach) {
        assignedCoach = {
          name: coach.name,
          phone: coach.phone,
          sport: coach.sport
        };
      }
    }

    // Fetch student's attendance records to calculate stats
    const attendances = await Attendance.find({ targetUserId: student._id });
    const markedAttendances = attendances.filter((a) => ['Present', 'Absent', 'Leave', 'Late'].includes(a.status));
    const totalSessions = markedAttendances.length;
    const presentCount = markedAttendances.filter((a) => a.status === 'Present').length;
    const lateCount = markedAttendances.filter((a) => a.status === 'Late').length;
    const leaveCount = markedAttendances.filter((a) => a.status === 'Leave').length;
    const absentCount = markedAttendances.filter((a) => a.status === 'Absent').length;

    const attendanceRate = totalSessions > 0
      ? Math.round(((presentCount + lateCount * 0.5) / totalSessions) * 100)
      : 100;

    return res.json({
      success: true,
      profile: {
        id: student._id,
        username: student.username,
        name: student.name,
        sport: student.sport,
        enrollments: studentEnrollments(student),
        batch: student.batch || '',
        kitType: student.kitType || 'No Kit',
        phone: student.phone,
        createdAt: student.createdAt,
        assignedCoach: assignedCoach || { name: 'Master Rajesh Kumar (Head of Coaching)', phone: '+91 98765 11001', sport: student.sport }
      },
      student: serializeStudent(student),
      fees: student.fees || { total: 0, paid: 0, due: 0 },
      kitFees: student.kitFees || { total: 0, paid: 0, due: 0 },
      attendanceStats: {
        totalSessions,
        presentCount,
        lateCount,
        leaveCount,
        absentCount,
        attendanceRate,
        percentage: attendanceRate
      },
      recentAttendance: attendances.slice(0, 15)
    });
  } catch (err) {
    console.error('Error fetching student profile:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving student profile.' });
  }
});

// -------------------------------------------------------------
// NOTIFICATION API ENDPOINTS (Admin Only)
// -------------------------------------------------------------

// GET /api/notifications/templates - Get available notification templates
app.get('/api/notifications/templates', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const templates = Object.entries(NOTIFICATION_TEMPLATES).map(([key, value]) => ({
      type: key,
      ...value
    }));
    return res.json({ success: true, data: templates });
  } catch (err) {
    console.error('Error fetching notification templates:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving notification templates.' });
  }
});

// GET /api/notifications/aisensy/test - Test AiSensy API connection
app.get('/api/notifications/aisensy/test', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const result = await aiSensyService.testConnection();
    return res.json(result);
  } catch (err) {
    console.error('Error testing AiSensy connection:', err);
    return res.status(500).json({ success: false, message: 'Error testing AiSensy connection.' });
  }
});

// GET /api/notifications/aisensy/templates - Fetch templates from AiSensy
app.get('/api/notifications/aisensy/templates', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const result = await aiSensyService.getTemplates(true);
    return res.json(result);
  } catch (err) {
    console.error('Error fetching AiSensy templates:', err);
    return res.status(500).json({ success: false, message: 'Error fetching AiSensy templates.' });
  }
});

// POST /api/notifications/emergency - Send emergency notification
app.post('/api/notifications/emergency', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { title, message, sport, batch, trainingGroup, studentIds, allActiveStudents, confirmSend } = req.body;

    if (!title || !message) {
      return res.status(400).json({ success: false, message: 'Title and message are required.' });
    }

    if (!confirmSend) {
      return res.status(400).json({ success: false, message: 'Confirmation required. Set confirmSend: true to send.' });
    }

    let students = (await User.find({ role: 'student' })).filter(isCurrentStudent);

    if (allActiveStudents) {
    } else if (sport) {
      students = students.filter(s => studentEnrollments(s).some(e => canonicalSport(e.sport) === canonicalSport(sport)));
    } else if (batch) {
      const wantBatch = normalizeBatch(batch);
      students = students.filter(s => s.batch === wantBatch);
    } else if (trainingGroup) {
      students = students.filter(s => studentEnrollments(s).some(e => e.trainingGroup === trainingGroup));
    } else if (studentIds && Array.isArray(studentIds) && studentIds.length > 0) {
      students = students.filter(s => studentIds.includes(String(s._id || s.id)));
    } else {
      return res.status(400).json({ success: false, message: 'At least one target filter is required (sport, batch, trainingGroup, studentIds, or allActiveStudents).' });
    }

    const recipients = students.map(student => {
      const phone = student.phone || student.contactNumbers || student.contactNumber || '';
      return {
        userId: student._id,
        username: student.username,
        name: student.name,
        phone,
        contactNumbers: student.contactNumbers,
        contactNumber: student.contactNumber,
        parentName: student.parentName || '',
        sport: student.sport,
        batch: student.batch || '',
        trainingGroup: student.trainingGroup || '',
        status: 'pending'
      };
    }).filter(r => r.phone);

    if (recipients.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid recipients with phone numbers found.' });
    }

    const templateValidation = validateTemplateParams('emergency', { message });
    if (!templateValidation.valid) {
      return res.status(400).json({ success: false, message: templateValidation.error });
    }

    const notificationId = 'emergency_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);

    const notification = await Notification.create({
      notificationId,
      type: 'emergency',
      title,
      message: renderTemplate('emergency', { message }),
      templateName: TEMPLATE_NAMES.emergency,
      templateParams: { message },
      recipients,
      targetFilter: { sport, batch, trainingGroup, studentIds, allActiveStudents },
      sentBy: req.user._id,
      sentByName: req.user.name,
      sentByRole: req.user.role,
      status: 'pending',
      totalRecipients: recipients.length
    });

    return res.json({
      success: true,
      message: `Emergency notification queued for ${recipients.length} recipients.`,
      data: {
        notificationId: notification.notificationId,
        totalRecipients: recipients.length,
        status: 'pending'
      }
    });
  } catch (err) {
    console.error('Error creating emergency notification:', err);
    return res.status(500).json({ success: false, message: 'Error creating emergency notification.' });
  }
});

// POST /api/notifications/event - Send event announcement
app.post('/api/notifications/event', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { 
      title, eventName, eventDate, eventTime, venue, eventDescription, 
      sport, batch, trainingGroup, studentIds, allActiveStudents, confirmSend 
    } = req.body;

    if (!title || !eventName || !eventDate || !eventTime || !venue || !eventDescription) {
      return res.status(400).json({ 
        success: false, 
        message: 'All fields are required: title, eventName, eventDate, eventTime, venue, eventDescription.' 
      });
    }

    if (!confirmSend) {
      return res.status(400).json({ success: false, message: 'Confirmation required. Set confirmSend: true to send.' });
    }

    let students = (await User.find({ role: 'student' })).filter(isCurrentStudent);

    if (allActiveStudents) {
    } else if (sport) {
      students = students.filter(s => studentEnrollments(s).some(e => canonicalSport(e.sport) === canonicalSport(sport)));
    } else if (batch) {
      const wantBatch = normalizeBatch(batch);
      students = students.filter(s => s.batch === wantBatch);
    } else if (trainingGroup) {
      students = students.filter(s => studentEnrollments(s).some(e => e.trainingGroup === trainingGroup));
    } else if (studentIds && Array.isArray(studentIds) && studentIds.length > 0) {
      students = students.filter(s => studentIds.includes(String(s._id || s.id)));
    } else {
      return res.status(400).json({ success: false, message: 'At least one target filter is required.' });
    }

    const recipients = students.map(student => {
      const phone = student.phone || student.contactNumbers || student.contactNumber || '';
      return {
        userId: student._id,
        username: student.username,
        name: student.name,
        phone,
        contactNumbers: student.contactNumbers,
        contactNumber: student.contactNumber,
        parentName: student.parentName || '',
        sport: student.sport,
        batch: student.batch || '',
        trainingGroup: student.trainingGroup || '',
        status: 'pending'
      };
    }).filter(r => r.phone);

    if (recipients.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid recipients with phone numbers found.' });
    }

    const templateValidation = validateTemplateParams('event', { 
      event_name: eventName, 
      event_date: eventDate, 
      event_time: eventTime, 
      venue, 
      event_description: eventDescription 
    });
    if (!templateValidation.valid) {
      return res.status(400).json({ success: false, message: templateValidation.error });
    }

    const notificationId = 'event_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);

    const notification = await Notification.create({
      notificationId,
      type: 'event',
      title,
      message: renderTemplate('event', { event_name: eventName, event_date: eventDate, event_time: eventTime, venue, event_description: eventDescription }),
      templateName: TEMPLATE_NAMES.event,
      templateParams: { event_name: eventName, event_date: eventDate, event_time: eventTime, venue, event_description: eventDescription },
      recipients,
      targetFilter: { sport, batch, trainingGroup, studentIds, allActiveStudents },
      sentBy: req.user._id,
      sentByName: req.user.name,
      sentByRole: req.user.role,
      status: 'pending',
      totalRecipients: recipients.length
    });

    return res.json({
      success: true,
      message: `Event announcement queued for ${recipients.length} recipients.`,
      data: {
        notificationId: notification.notificationId,
        totalRecipients: recipients.length,
        status: 'pending'
      }
    });
  } catch (err) {
    console.error('Error creating event notification:', err);
    return res.status(500).json({ success: false, message: 'Error creating event notification.' });
  }
});

// POST /api/notifications/preview-recipients - Preview recipients for a notification
app.post('/api/notifications/preview-recipients', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { sport, batch, trainingGroup, studentIds, allActiveStudents } = req.body;

    let students = (await User.find({ role: 'student' })).filter(isCurrentStudent);

    if (allActiveStudents) {
    } else if (sport) {
      students = students.filter(s => studentEnrollments(s).some(e => canonicalSport(e.sport) === canonicalSport(sport)));
    } else if (batch) {
      const wantBatch = normalizeBatch(batch);
      students = students.filter(s => s.batch === wantBatch);
    } else if (trainingGroup) {
      students = students.filter(s => studentEnrollments(s).some(e => e.trainingGroup === trainingGroup));
    } else if (studentIds && Array.isArray(studentIds) && studentIds.length > 0) {
      students = students.filter(s => studentIds.includes(String(s._id || s.id)));
    } else {
      return res.status(400).json({ success: false, message: 'At least one target filter is required.' });
    }

    const recipients = students.map(student => ({
      userId: student._id,
      username: student.username,
      name: student.name,
      phone: student.phone || student.contactNumbers || student.contactNumber || '',
      contactNumbers: student.contactNumbers,
      contactNumber: student.contactNumber,
      parentName: student.parentName || '',
      sport: student.sport,
      batch: student.batch || '',
      trainingGroup: student.trainingGroup || '',
      hasPhone: Boolean(student.phone || student.contactNumbers || student.contactNumber)
    }));

    const withPhone = recipients.filter(r => r.hasPhone);
    const withoutPhone = recipients.filter(r => !r.hasPhone);

    return res.json({
      success: true,
      totalStudents: students.length,
      recipientsWithPhone: withPhone.length,
      recipientsWithoutPhone: withoutPhone.length,
      recipients: withPhone
    });
  } catch (err) {
    console.error('Error previewing recipients:', err);
    return res.status(500).json({ success: false, message: 'Error previewing recipients.' });
  }
});

// GET /api/notifications - List all notifications (Admin)
app.get('/api/notifications', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const { type, status, limit = 50, page = 1 } = req.query;
    const query = {};
    if (type) query.type = type;
    if (status) query.status = status;

    const notifications = await Notification.find(query);
    const total = await Notification.countDocuments(query);
    const skip = (Number(page) - 1) * Number(limit);
    const paginated = notifications.slice(skip, skip + Number(limit));

    return res.json({
      success: true,
      total,
      page: Number(page),
      limit: Number(limit),
      data: paginated
    });
  } catch (err) {
    console.error('Error fetching notifications:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving notifications.' });
  }
});

// GET /api/notifications/:id - Get notification details
app.get('/api/notifications/:id', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const notification = await Notification.findOne({ notificationId: req.params.id });
    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    return res.json({ success: true, data: notification });
  } catch (err) {
    console.error('Error fetching notification:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving notification.' });
  }
});

// POST /api/notifications/:id/retry - Retry failed notifications
app.post('/api/notifications/:id/retry', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const notification = await Notification.findOne({ notificationId: req.params.id });
    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }

    const failedRecipients = notification.recipients.filter(r => r.status === 'failed');
    if (failedRecipients.length === 0) {
      return res.json({ success: true, message: 'No failed recipients to retry.', data: { retried: 0 } });
    }

    for (const recipient of failedRecipients) {
      const index = notification.recipients.findIndex(r => r.userId === recipient.userId);
      if (index !== -1) {
        await Notification.updateRecipientStatus(notification._id, index, {
          status: 'retrying',
          error: undefined,
          retryCount: (recipient.retryCount || 0)
        });
      }
    }

    await Notification.findByIdAndUpdate(notification._id, { status: 'partial_failed' });

    return res.json({ success: true, message: `Queued ${failedRecipients.length} failed notifications for retry.`, data: { retried: failedRecipients.length } });
  } catch (err) {
    console.error('Error retrying notifications:', err);
    return res.status(500).json({ success: false, message: 'Error retrying notifications.' });
  }
});

// GET /api/notifications/stats - Get notification statistics
app.get('/api/notifications/stats', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const notifications = await Notification.find({});
    
    const total = notifications.length;
    const completed = notifications.filter(n => n.status === 'completed').length;
    const pending = notifications.filter(n => ['pending', 'sending'].includes(n.status)).length;
    const failed = notifications.filter(n => n.status === 'failed').length;
    const partialFailed = notifications.filter(n => n.status === 'partial_failed').length;

    const totalSent = notifications.reduce((sum, n) => sum + (n.sentCount || 0), 0);
    const totalDelivered = notifications.reduce((sum, n) => sum + (n.deliveredCount || 0), 0);
    const totalFailed = notifications.reduce((sum, n) => sum + (n.failedCount || 0), 0);

    return res.json({
      success: true,
      data: {
        totalNotifications: total,
        completed,
        pending,
        failed,
        partialFailed,
        totalSent,
        totalDelivered,
        totalFailed,
        deliveryRate: totalSent > 0 ? Math.round((totalDelivered / totalSent) * 100) : 0
      }
    });
  } catch (err) {
    console.error('Error fetching notification stats:', err);
    return res.status(500).json({ success: false, message: 'Error retrieving notification statistics.' });
  }
});

// POST /api/notifications/aisensy/webhook - AiSensy delivery status webhook
app.post('/api/notifications/aisensy/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const payload = JSON.parse(req.body.toString());
    
    if (payload.messageId && payload.status) {
      await notificationQueue.handleDeliveryCallback(payload.messageId, payload.status, payload.timestamp || Date.now());
    }

    return res.json({ success: true });
  } catch (err) {
    console.error('Error processing webhook:', err);
    return res.status(500).json({ success: false, message: 'Error processing webhook.' });
  }
});

// Public health check: reports application availability independently of
// database connectivity, plus the current MongoDB connection status.
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'Vendhan Sports Academy API Server (6 Core Disciplines & Dual Fee Engine)',
    database: {
      connected: getIsMongoConnected(),
      mode: IS_PRODUCTION_MODE ? 'production (MongoDB Atlas)' : 'local development'
    }
  });
});

app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: 'API endpoint not found.' });
});

// SPA Fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Server and Seed Database
async function startServer() {
  await connectDB();
  await seedInitialData();
  
  notificationQueue.start();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n======================================================`);
    console.log(`  🏆 Vendhan Sports Academy Platform is LIVE (6 Sports)`);
    console.log(`  🚀 Server listening on http://0.0.0.0:${PORT}`);
        console.log(`======================================================\n`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
