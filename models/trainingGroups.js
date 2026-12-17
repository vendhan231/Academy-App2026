// Shared training-group definitions and derivation helpers.
// A student's training group is stored on the user record (`trainingGroup`).
// When it is not set, it is derived from the student's sport (and sportLevel
// for Roller Skating) so legacy records keep working without migration.

export const TRAINING_GROUPS = [
  { group: 'archery', label: 'Archery', sport: 'Archery' },
  { group: 'skating-juniors', label: 'Skating Juniors', sport: 'Roller Skating' },
  { group: 'silambam', label: 'Silambam', sport: 'Silambam' },
  { group: 'skating-seniors', label: 'Skating Seniors', sport: 'Roller Skating' }
];

export const TRAINING_GROUP_KEYS = TRAINING_GROUPS.map((g) => g.group);

// Weekday numbers follow Date#getDay(): 0=Sunday .. 6=Saturday.
export const DEFAULT_SCHEDULES = [
  { group: 'archery', days: [5, 6], startTime: '17:30', endTime: '19:00', allowMakeup: false },
  { group: 'skating-juniors', days: [1, 2], startTime: '17:30', endTime: '19:00', allowMakeup: false },
  { group: 'silambam', days: [5, 6], startTime: '17:30', endTime: '19:00', allowMakeup: false },
  { group: 'skating-seniors', days: [3, 4], startTime: '17:30', endTime: '19:30', allowMakeup: false }
];

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function isValidTrainingGroup(value) {
  return TRAINING_GROUP_KEYS.includes(String(value || ''));
}

export function normalizeTrainingGroup(value) {
  const v = String(value || '').trim().toLowerCase();
  return isValidTrainingGroup(v) ? v : '';
}

export function groupMeta(group) {
  return TRAINING_GROUPS.find((g) => g.group === group) || null;
}

// Effective training group for a user: stored assignment wins, otherwise
// derive from sport. Roller Skating splits on sportLevel (senior markers go
// to Skating Seniors; everyone else defaults to Skating Juniors and can be
// reassigned by an admin in the student record).
export function deriveTrainingGroup(user) {
  if (!user) return '';
  const stored = normalizeTrainingGroup(user.trainingGroup);
  if (stored) return stored;
  const sport = String(user.sport || '').trim();
  if (sport === 'Archery') return 'archery';
  if (sport === 'Silambam') return 'silambam';
  if (sport === 'Roller Skating') {
    return /senior/i.test(String(user.sportLevel || '')) ? 'skating-seniors' : 'skating-juniors';
  }
  return '';
}

// Training groups a user may access. Admins and head coaches may access all
// groups. A coach is limited to the groups matching their assigned sport
// (all groups for an "All Sports" coach; none for sports that have no
// training group, e.g. Football, whose access stays sport-scoped).
export function accessibleGroups(user) {
  if (!user) return [];
  if (user.role === 'admin' || user.role === 'head_coach') return [...TRAINING_GROUP_KEYS];
  if (user.role !== 'coach') return [];
  const sport = String(user.sport || '').trim();
  if (!sport || sport === 'All' || sport === 'All Sports') return [...TRAINING_GROUP_KEYS];
  if (sport === 'Archery') return ['archery'];
  if (sport === 'Silambam') return ['silambam'];
  if (sport === 'Roller Skating') return ['skating-juniors', 'skating-seniors'];
  return [];
}

export function formatTime12h(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return String(hhmm || '');
  let h = Number(m[1]);
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 === 0 ? 12 : h % 12;
  return `${h}:${m[2]} ${suffix}`;
}

export function scheduleDaysLabel(days) {
  const names = (Array.isArray(days) ? days : [])
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    .map((d) => WEEKDAY_NAMES[d]);
  if (!names.length) return 'No training days';
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

export function scheduleTimeLabel(schedule) {
  if (!schedule) return '';
  return `${formatTime12h(schedule.startTime)} – ${formatTime12h(schedule.endTime)}`;
}

export function describeSchedule(group, schedule) {
  const meta = groupMeta(group);
  return {
    group,
    label: meta ? meta.label : group,
    sport: meta ? meta.sport : '',
    days: schedule && Array.isArray(schedule.days) ? schedule.days : [],
    daysLabel: schedule ? scheduleDaysLabel(schedule.days) : 'No training days',
    startTime: schedule ? schedule.startTime : '',
    endTime: schedule ? schedule.endTime : '',
    timeLabel: schedule ? scheduleTimeLabel(schedule) : '',
    allowMakeup: schedule ? Boolean(schedule.allowMakeup) : false
  };
}
