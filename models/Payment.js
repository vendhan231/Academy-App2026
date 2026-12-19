import mongoose from 'mongoose';
import crypto from 'crypto';
import { getIsMongoConnected, getLocalStore, persistLocalStore } from './dbAdapter.js';

// Append-only fee payment ledger. A recorded payment is never edited or
// deleted by the application; corrections are new transactions, so monthly
// and yearly history always remains intact.
const PaymentSchema = new mongoose.Schema({
  studentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  sport: { type: String, default: '' },
  batch: { type: String, default: '' },
  year: { type: Number, required: true },
  month: { type: Number, required: true },
  amount: { type: Number, required: true },
  method: { type: String, default: 'Cash' },
  category: { type: String, enum: ['tuition', 'kit'], default: 'tuition' },
  kitType: { type: String, default: '' },
  reference: { type: String, default: '' },
  note: { type: String, default: '' },
  paymentDate: { type: String, default: '' },
  recordedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  createdAt: { type: Date, default: Date.now }
});

const MongoPaymentModel = mongoose.models.PaymentTransaction || mongoose.model('PaymentTransaction', PaymentSchema);

class PaymentModelWrapper {
  static schema = PaymentSchema;

  static matches(record, query) {
    for (const key of Object.keys(query)) {
      if (query[key] !== undefined && String(record[key]) !== String(query[key])) return false;
    }
    return true;
  }

  static async find(query = {}) {
    if (getIsMongoConnected()) {
      return await MongoPaymentModel.find(query)
        .populate('studentId', 'name username role sport batch phone monthlyFee fees')
        .populate('recordedBy', 'name username role')
        .sort({ paymentDate: -1, createdAt: -1 });
    }

    const store = getLocalStore();
    if (!Array.isArray(store.payments)) store.payments = [];
    const records = store.payments.filter((p) => PaymentModelWrapper.matches(p, query));

    const enriched = records.map((record) => {
      const doc = { ...record };
      const student = store.users.find((u) => u._id === record.studentId);
      if (student) {
        doc.studentId = {
          _id: student._id,
          name: student.name,
          username: student.username,
          role: student.role,
          sport: student.sport,
          batch: student.batch || '',
          phone: student.phone,
          monthlyFee: student.monthlyFee || 0,
          fees: student.fees
        };
        if (!doc.sport) doc.sport = student.sport;
        if (!doc.batch && student.batch) doc.batch = student.batch;
      }
      const recorder = store.users.find((u) => u._id === record.recordedBy);
      if (recorder) {
        doc.recordedBy = {
          _id: recorder._id,
          name: recorder.name,
          username: recorder.username,
          role: recorder.role
        };
      }
      return doc;
    });

    return enriched.sort((a, b) => {
      const ka = `${a.paymentDate || ''}${a.createdAt || ''}`;
      const kb = `${b.paymentDate || ''}${b.createdAt || ''}`;
      return kb > ka ? 1 : -1;
    });
  }

  static async create(data) {
    if (getIsMongoConnected()) {
      return await MongoPaymentModel.create(data);
    }
    const store = getLocalStore();
    if (!Array.isArray(store.payments)) store.payments = [];
    const newDoc = {
      _id: 'pay_' + crypto.randomUUID().slice(0, 12),
      ...data,
      createdAt: new Date().toISOString()
    };
    store.payments.push(newDoc);
    persistLocalStore();
    return { ...newDoc };
  }

  static async countDocuments(query = {}) {
    if (getIsMongoConnected()) {
      return await MongoPaymentModel.countDocuments(query);
    }
    const store = getLocalStore();
    if (!Array.isArray(store.payments)) store.payments = [];
    return store.payments.filter((p) => PaymentModelWrapper.matches(p, query)).length;
  }
}

export default PaymentModelWrapper;
export { MongoPaymentModel, PaymentSchema };
