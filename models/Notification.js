import mongoose from 'mongoose';
import crypto from 'crypto';
import { getIsMongoConnected, getLocalStore, persistLocalStore } from './dbAdapter.js';

const NotificationSchema = new mongoose.Schema({
  notificationId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  type: {
    type: String,
    enum: ['emergency', 'event', 'attendance', 'payment'],
    required: true
  },
  title: {
    type: String,
    required: true
  },
  message: {
    type: String,
    required: true
  },
  templateName: {
    type: String,
    required: true
  },
  templateParams: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  recipients: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    username: String,
    name: String,
    phone: String,
    contactNumbers: String,
    contactNumber: String,
    parentName: String,
    sport: String,
    batch: String,
    trainingGroup: String,
    status: {
      type: String,
      enum: ['pending', 'sent', 'delivered', 'failed', 'retrying'],
      default: 'pending'
    },
    messageId: String,
    error: String,
    sentAt: Date,
    deliveredAt: Date,
    retryCount: { type: Number, default: 0 }
  }],
  targetFilter: {
    sport: String,
    batch: String,
    trainingGroup: String,
    studentIds: [String],
    allActiveStudents: Boolean
  },
  sentBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  sentByName: String,
  sentByRole: String,
  status: {
    type: String,
    enum: ['draft', 'pending', 'sending', 'completed', 'partial_failed', 'failed'],
    default: 'draft'
  },
  totalRecipients: { type: Number, default: 0 },
  sentCount: { type: Number, default: 0 },
  deliveredCount: { type: Number, default: 0 },
  failedCount: { type: Number, default: 0 },
  pendingCount: { type: Number, default: 0 },
  scheduledAt: Date,
  sentAt: Date,
  completedAt: Date,
  aisensyResponse: mongoose.Schema.Types.Mixed,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

NotificationSchema.index({ type: 1, status: 1, createdAt: -1 });
NotificationSchema.index({ sentBy: 1, createdAt: -1 });
NotificationSchema.index({ 'recipients.userId': 1, createdAt: -1 });
NotificationSchema.index({ notificationId: 1 }, { unique: true });

const MongoNotificationModel = mongoose.models.Notification || mongoose.model('Notification', NotificationSchema);

class NotificationModelWrapper {
  static schema = NotificationSchema;

  static async find(query = {}) {
    if (getIsMongoConnected()) {
      return await MongoNotificationModel.find(query)
        .populate('sentBy', 'name username role')
        .populate('recipients.userId', 'name username sport batch')
        .sort({ createdAt: -1 });
    }

    const store = getLocalStore();
    if (!Array.isArray(store.notifications)) store.notifications = [];
    const records = store.notifications.filter((n) => {
      for (const key of Object.keys(query)) {
        if (query[key] !== undefined && String(n[key]) !== String(query[key])) return false;
      }
      return true;
    });
    return records.map((r) => ({ ...r })).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  static async findOne(query) {
    if (getIsMongoConnected()) {
      return await MongoNotificationModel.findOne(query);
    }
    const store = getLocalStore();
    if (!Array.isArray(store.notifications)) store.notifications = [];
    const match = store.notifications.find((n) => {
      for (const key of Object.keys(query)) {
        if (query[key] !== undefined && n[key] !== query[key]) return false;
      }
      return true;
    });
    return match ? { ...match } : null;
  }

  static async findById(id) {
    if (getIsMongoConnected()) {
      return await MongoNotificationModel.findById(id);
    }
    const store = getLocalStore();
    if (!Array.isArray(store.notifications)) store.notifications = [];
    const match = store.notifications.find((n) => n._id === id || n.id === id);
    return match ? { ...match } : null;
  }

  static async findOneAndUpdate(query, update, options = { upsert: true, new: true }) {
    if (getIsMongoConnected()) {
      return await MongoNotificationModel.findOneAndUpdate(query, update, { new: true, ...options });
    }
    const store = getLocalStore();
    if (!Array.isArray(store.notifications)) store.notifications = [];
    const index = store.notifications.findIndex((n) => {
      for (const key of Object.keys(query)) {
        if (n[key] !== query[key]) return false;
      }
      return true;
    });

    const updateObj = update.$set || update;
    if (index !== -1) {
      store.notifications[index] = {
        ...store.notifications[index],
        ...updateObj,
        updatedAt: new Date().toISOString()
      };
      persistLocalStore();
      return { ...store.notifications[index] };
    } else if (options.upsert) {
      const newDoc = {
        _id: 'notif_' + crypto.randomUUID().slice(0, 12),
        ...query,
        ...updateObj,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      store.notifications.push(newDoc);
      persistLocalStore();
      return { ...newDoc };
    }
    return null;
  }

  static async findByIdAndUpdate(id, update, options = {}) {
    if (getIsMongoConnected()) {
      return await MongoNotificationModel.findByIdAndUpdate(id, update, { new: true, ...options });
    }
    const store = getLocalStore();
    if (!Array.isArray(store.notifications)) store.notifications = [];
    const index = store.notifications.findIndex((n) => n._id === id || n.id === id);
    if (index === -1) return null;

    const updateObj = update.$set || update;
    Object.assign(store.notifications[index], updateObj);
    store.notifications[index].updatedAt = new Date().toISOString();
    persistLocalStore();
    return { ...store.notifications[index] };
  }

  static async create(data) {
    if (getIsMongoConnected()) {
      return await MongoNotificationModel.create(data);
    }
    const store = getLocalStore();
    if (!Array.isArray(store.notifications)) store.notifications = [];
    const newDoc = {
      _id: 'notif_' + crypto.randomUUID().slice(0, 12),
      ...data,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    store.notifications.push(newDoc);
    persistLocalStore();
    return { ...newDoc };
  }

  static async countDocuments(query = {}) {
    if (getIsMongoConnected()) {
      return await MongoNotificationModel.countDocuments(query);
    }
    const store = getLocalStore();
    if (!Array.isArray(store.notifications)) store.notifications = [];
    return store.notifications.filter((n) => {
      for (const key of Object.keys(query)) {
        if (query[key] !== undefined && String(n[key]) !== String(query[key])) return false;
      }
      return true;
    }).length;
  }

  static async updateRecipientStatus(notificationId, recipientIndex, update) {
    if (getIsMongoConnected()) {
      const notification = await MongoNotificationModel.findById(notificationId);
      if (!notification) return null;
      if (notification.recipients[recipientIndex]) {
        Object.assign(notification.recipients[recipientIndex], update);
        return await notification.save();
      }
      return null;
    }
    const store = getLocalStore();
    if (!Array.isArray(store.notifications)) store.notifications = [];
    const index = store.notifications.findIndex((n) => n._id === notificationId || n.id === notificationId);
    if (index === -1 || !store.notifications[index].recipients[recipientIndex]) return null;
    Object.assign(store.notifications[index].recipients[recipientIndex], update);
    store.notifications[index].updatedAt = new Date().toISOString();
    persistLocalStore();
    return { ...store.notifications[index] };
  }
}

export default NotificationModelWrapper;
export { MongoNotificationModel, NotificationSchema };