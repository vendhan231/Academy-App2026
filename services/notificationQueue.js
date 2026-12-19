import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { aiSensyService } from './aiSensy.js';

class NotificationQueue {
  constructor() {
    this.processing = false;
    this.interval = null;
    this.pollInterval = 30000;
    this.maxRetries = 3;
    this.retryDelay = 60000;
  }

  start() {
    if (this.interval) return;
    this.interval = setInterval(() => this.processQueue(), this.pollInterval);
    this.processQueue();
    console.log('[NotificationQueue] Started background processing');
  }

  stop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
    console.log('[NotificationQueue] Stopped background processing');
  }

  async processQueue() {
    if (this.processing) return;
    this.processing = true;

    try {
      const pendingNotifications = await Notification.find({
        status: { $in: ['pending', 'sending', 'partial_failed'] }
      });
      
      // Sort and limit in memory for local store compatibility
      const sortedPending = pendingNotifications
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        .slice(0, 10);

      for (const notification of sortedPending) {
        await this.processNotification(notification);
      }

      const retryNotifications = await Notification.find({
        status: 'partial_failed',
        'recipients.status': 'retrying'
      });
      
      const sortedRetry = retryNotifications
        .sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt))
        .slice(0, 5);

      for (const notification of sortedRetry) {
        await this.retryFailedRecipients(notification);
      }
    } catch (error) {
      console.error('[NotificationQueue] Error processing queue:', error);
    } finally {
      this.processing = false;
    }
  }

  async processNotification(notification) {
    if (notification.status === 'sending') return;

    try {
      await Notification.findByIdAndUpdate(notification._id, { 
        status: 'sending',
        sentAt: new Date()
      });

      const templateValidation = await aiSensyService.validateTemplate(notification.templateName);
      if (!templateValidation.success) {
        await Notification.findByIdAndUpdate(notification._id, { 
          status: 'failed',
          aisensyResponse: { error: templateValidation.message }
        });
        return;
      }

      const recipients = notification.recipients.filter(r => r.status === 'pending' || r.status === 'retrying');
      if (recipients.length === 0) {
        await this.updateNotificationSummary(notification._id);
        return;
      }

      let sentCount = 0;
      let failedCount = 0;

      for (let i = 0; i < recipients.length; i++) {
        const recipient = recipients[i];
        const phoneNumber = recipient.phone || recipient.contactNumbers || recipient.contactNumber;
        
        if (!phoneNumber) {
          await Notification.updateRecipientStatus(notification._id, i, {
            status: 'failed',
            error: 'No phone number available',
            retryCount: recipient.retryCount + 1
          });
          failedCount++;
          continue;
        }

        const result = await aiSensyService.sendTemplateMessage({
          templateName: notification.templateName,
          phoneNumber,
          variables: notification.templateParams
        });

        if (result.success) {
          await Notification.updateRecipientStatus(notification._id, i, {
            status: 'sent',
            messageId: result.messageId,
            sentAt: new Date()
          });
          sentCount++;
        } else {
          const retryCount = (recipient.retryCount || 0) + 1;
          const newStatus = retryCount >= this.maxRetries ? 'failed' : 'retrying';
          
          await Notification.updateRecipientStatus(notification._id, i, {
            status: newStatus,
            error: result.message,
            retryCount
          });
          
          if (newStatus === 'failed') failedCount++;
        }

        await new Promise(resolve => setTimeout(resolve, 200));
      }

      await this.updateNotificationSummary(notification._id);
    } catch (error) {
      console.error(`[NotificationQueue] Error processing notification ${notification._id}:`, error);
      await Notification.findByIdAndUpdate(notification._id, { 
        status: 'failed',
        aisensyResponse: { error: error.message }
      });
    }
  }

  async retryFailedRecipients(notification) {
    const retryRecipients = notification.recipients
      .map((r, i) => ({ ...r, index: i }))
      .filter(r => r.status === 'retrying' && r.retryCount < this.maxRetries);

    if (retryRecipients.length === 0) return;

    for (const recipient of retryRecipients) {
      const phoneNumber = recipient.phone || recipient.contactNumbers || recipient.contactNumber;
      if (!phoneNumber) continue;

      const result = await aiSensyService.sendTemplateMessage({
        templateName: notification.templateName,
        phoneNumber,
        variables: notification.templateParams
      });

      if (result.success) {
        await Notification.updateRecipientStatus(notification._id, recipient.index, {
          status: 'sent',
          messageId: result.messageId,
          sentAt: new Date()
        });
      } else {
        const retryCount = recipient.retryCount + 1;
        const newStatus = retryCount >= this.maxRetries ? 'failed' : 'retrying';
        await Notification.updateRecipientStatus(notification._id, recipient.index, {
          status: newStatus,
          error: result.message,
          retryCount
        });
      }

      await new Promise(resolve => setTimeout(resolve, 200));
    }

    await this.updateNotificationSummary(notification._id);
  }

  async updateNotificationSummary(notificationId) {
    const notification = await Notification.findById(notificationId);
    if (!notification) return;

    const recipients = notification.recipients || [];
    const total = recipients.length;
    const sent = recipients.filter(r => r.status === 'sent').length;
    const delivered = recipients.filter(r => r.status === 'delivered').length;
    const failed = recipients.filter(r => r.status === 'failed').length;
    const pending = recipients.filter(r => ['pending', 'retrying'].includes(r.status)).length;

    let newStatus = 'completed';
    if (pending > 0) newStatus = 'sending';
    else if (failed > 0 && sent > 0) newStatus = 'partial_failed';
    else if (failed > 0 && sent === 0) newStatus = 'failed';

    await Notification.findByIdAndUpdate(notificationId, {
      status: newStatus,
      totalRecipients: total,
      sentCount: sent,
      deliveredCount: delivered,
      failedCount: failed,
      pendingCount: pending,
      completedAt: newStatus === 'completed' || newStatus === 'partial_failed' || newStatus === 'failed' ? new Date() : undefined
    });
  }

  async handleDeliveryCallback(messageId, status, timestamp) {
    try {
      const notifications = await Notification.find({
        'recipients.messageId': messageId
      });

      for (const notification of notifications) {
        const recipientIndex = notification.recipients.findIndex(r => r.messageId === messageId);
        if (recipientIndex !== -1) {
          const update = { 
            status: status === 'delivered' ? 'delivered' : 'failed',
            deliveredAt: status === 'delivered' ? new Date(timestamp) : undefined
          };
          if (status === 'failed') update.error = 'Delivery failed per webhook';
          
          await Notification.updateRecipientStatus(notification._id, recipientIndex, update);
        }
      }

      for (const notification of notifications) {
        await this.updateNotificationSummary(notification._id);
      }
    } catch (error) {
      console.error('[NotificationQueue] Error handling delivery callback:', error);
    }
  }
}

export const notificationQueue = new NotificationQueue();
export default notificationQueue;