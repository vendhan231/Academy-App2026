import mongoose from 'mongoose';
import crypto from 'crypto';
import { getIsMongoConnected, getLocalStore, persistLocalStore } from './dbAdapter.js';
import { DEFAULT_SCHEDULES, TRAINING_GROUP_KEYS } from './trainingGroups.js';

const TrainingScheduleSchema = new mongoose.Schema({
  group: {
    type: String,
    enum: TRAINING_GROUP_KEYS,
    required: true,
    unique: true
  },
  days: {
    type: [Number],
    default: []
  },
  startTime: {
    type: String,
    default: '17:30'
  },
  endTime: {
    type: String,
    default: '19:00'
  },
  allowMakeup: {
    type: Boolean,
    default: false
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

const MongoScheduleModel = mongoose.models.TrainingSchedule || mongoose.model('TrainingSchedule', TrainingScheduleSchema);

function normalizeSchedule(raw) {
  if (!raw || !TRAINING_GROUP_KEYS.includes(raw.group)) return null;
  const days = [...new Set((Array.isArray(raw.days) ? raw.days : [])
    .map((d) => Number(d))
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
    .sort((a, b) => a - b);
  const timeOk = (t) => /^\d{1,2}:\d{2}$/.test(String(t || ''));
  return {
    group: raw.group,
    days,
    startTime: timeOk(raw.startTime) ? raw.startTime : '17:30',
    endTime: timeOk(raw.endTime) ? raw.endTime : '19:00',
    allowMakeup: Boolean(raw.allowMakeup)
  };
}

class ScheduleModelWrapper {
  static schema = TrainingScheduleSchema;

  // Returns one schedule per training group, seeding the defaults on first
  // use so a fresh database still has the academy's training timetable.
  static async findAll() {
    if (getIsMongoConnected()) {
      let docs = await MongoScheduleModel.find({});
      if (!docs.length) {
        await MongoScheduleModel.insertMany(DEFAULT_SCHEDULES);
        docs = await MongoScheduleModel.find({});
      }
      const byGroup = new Map(docs.map((d) => [d.group, d.toObject ? d.toObject() : d]));
      return TRAINING_GROUP_KEYS
        .map((g) => normalizeSchedule(byGroup.get(g) || DEFAULT_SCHEDULES.find((s) => s.group === g)))
        .filter(Boolean);
    }

    const store = getLocalStore();
    if (!Array.isArray(store.trainingSchedules)) store.trainingSchedules = [];
    let current = store.trainingSchedules.map(normalizeSchedule).filter(Boolean);
    if (!current.length) {
      store.trainingSchedules = DEFAULT_SCHEDULES.map((s) => ({
        _id: 'sch_' + crypto.randomUUID().slice(0, 12),
        ...s,
        updatedAt: new Date().toISOString()
      }));
      persistLocalStore();
      current = store.trainingSchedules.map(normalizeSchedule).filter(Boolean);
    }
    // Backfill any group that was removed from a partial stored config.
    for (const def of DEFAULT_SCHEDULES) {
      if (!current.some((s) => s.group === def.group)) {
        store.trainingSchedules.push({ _id: 'sch_' + crypto.randomUUID().slice(0, 12), ...def, updatedAt: new Date().toISOString() });
      }
    }
    if (store.trainingSchedules.length !== current.length) persistLocalStore();
    return TRAINING_GROUP_KEYS
      .map((g) => normalizeSchedule(store.trainingSchedules.find((s) => s.group === g) || DEFAULT_SCHEDULES.find((s) => s.group === g)))
      .filter(Boolean);
  }

  static async findByGroup(group) {
    const all = await this.findAll();
    return all.find((s) => s.group === group) || null;
  }

  // Replace the whole configuration (admin-only endpoint validates input).
  static async replaceAll(list) {
    const cleaned = (Array.isArray(list) ? list : [])
      .map(normalizeSchedule)
      .filter((s) => s && s.days.length);
    if (cleaned.length !== TRAINING_GROUP_KEYS.length) {
      const err = new Error('A schedule with at least one training day is required for every training group.');
      err.status = 400;
      throw err;
    }

    if (getIsMongoConnected()) {
      for (const s of cleaned) {
        await MongoScheduleModel.findOneAndUpdate(
          { group: s.group },
          { ...s, updatedAt: new Date() },
          { upsert: true, new: true }
        );
      }
      return this.findAll();
    }

    const store = getLocalStore();
    store.trainingSchedules = cleaned.map((s) => ({
      _id: 'sch_' + crypto.randomUUID().slice(0, 12),
      ...s,
      updatedAt: new Date().toISOString()
    }));
    persistLocalStore();
    return this.findAll();
  }
}

export default ScheduleModelWrapper;
export { MongoScheduleModel, TrainingScheduleSchema };
