import fetch from 'node-fetch';

const AISENSY_API_BASE = 'https://backend.aisensy.com/campaign/t1/api';
const AISENSY_TEMPLATE_API = 'https://backend.aisensy.com/template/t1/api';

class AiSensyService {
  constructor() {
    this.apiKey = process.env.AISENSY_API_KEY || '';
    this.apiSecret = process.env.AISENSY_API_SECRET || '';
    this.templateCache = new Map();
    this.cacheExpiry = 0;
  }

  isConfigured() {
    return Boolean(this.apiKey && this.apiSecret);
  }

  getAuthHeaders() {
    return {
      'Content-Type': 'application/json',
      'apiKey': this.apiKey,
      'apiSecret': this.apiSecret
    };
  }

  async testConnection() {
    if (!this.isConfigured()) {
      return { success: false, message: 'AiSensy API credentials not configured. Please set AISENSY_API_KEY and AISENSY_API_SECRET in environment variables.' };
    }

    try {
      const response = await fetch(`${AISENSY_API_BASE}/templates`, {
        method: 'GET',
        headers: this.getAuthHeaders(),
        timeout: 10000
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        return {
          success: false,
          message: `AiSensy API connection failed: ${response.status} ${response.statusText}`,
          details: errorData
        };
      }

      const data = await response.json();
      return {
        success: true,
        message: 'AiSensy API connection successful',
        templatesCount: Array.isArray(data) ? data.length : (data?.templates?.length || 0)
      };
    } catch (error) {
      return {
        success: false,
        message: `AiSensy API connection error: ${error.message}`,
        error: error.stack
      };
    }
  }

  async getTemplates(forceRefresh = false) {
    if (!forceRefresh && this.templateCache.size > 0 && Date.now() < this.cacheExpiry) {
      return { success: true, templates: Array.from(this.templateCache.values()) };
    }

    if (!this.isConfigured()) {
      return { success: false, message: 'AiSensy API credentials not configured' };
    }

    try {
      const response = await fetch(`${AISENSY_TEMPLATE_API}/templates`, {
        method: 'GET',
        headers: this.getAuthHeaders(),
        timeout: 10000
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        return {
          success: false,
          message: `Failed to fetch templates: ${response.status} ${response.statusText}`,
          details: errorData
        };
      }

      const data = await response.json();
      const templates = Array.isArray(data) ? data : (data?.templates || []);
      
      this.templateCache.clear();
      templates.forEach(t => this.templateCache.set(t.name, t));
      this.cacheExpiry = Date.now() + 5 * 60 * 1000;

      return { success: true, templates };
    } catch (error) {
      return { success: false, message: `Error fetching templates: ${error.message}`, error: error.stack };
    }
  }

  async getTemplateByName(templateName) {
    const cached = this.templateCache.get(templateName);
    if (cached) return { success: true, template: cached };

    const result = await this.getTemplates(true);
    if (!result.success) return result;

    const template = result.templates.find(t => t.name === templateName);
    if (!template) {
      return { success: false, message: `Template "${templateName}" not found in AiSensy account` };
    }
    return { success: true, template };
  }

  async sendTemplateMessage(params) {
    const {
      templateName,
      phoneNumber,
      variables = [],
      mediaUrl,
      mediaType,
      fallbackMessage
    } = params;

    if (!this.isConfigured()) {
      return { success: false, message: 'AiSensy API credentials not configured' };
    }

    if (!templateName || !phoneNumber) {
      return { success: false, message: 'templateName and phoneNumber are required' };
    }

    const normalizedPhone = this.normalizePhoneNumber(phoneNumber);
    if (!normalizedPhone) {
      return { success: false, message: 'Invalid phone number format' };
    }

    const payload = {
      templateName,
      phoneNumber: normalizedPhone,
      variables
    };

    if (mediaUrl) {
      payload.media = { url: mediaUrl, type: mediaType || 'image' };
    }

    try {
      const response = await fetch(`${AISENSY_API_BASE}/send`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(payload),
        timeout: 15000
      });

      const responseData = await response.json().catch(() => ({}));

      if (!response.ok) {
        return {
          success: false,
          message: `AiSensy API error: ${response.status} ${response.statusText}`,
          details: responseData,
          statusCode: response.status
        };
      }

      return {
        success: true,
        messageId: responseData.messageId || responseData.id || responseData.data?.messageId,
        data: responseData
      };
    } catch (error) {
      return { success: false, message: `Network error: ${error.message}`, error: error.stack };
    }
  }

  async sendBulkTemplateMessages(params) {
    const { templateName, recipients, variables = [], mediaUrl, mediaType } = params;

    if (!this.isConfigured()) {
      return { success: false, message: 'AiSensy API credentials not configured' };
    }

    if (!templateName || !recipients || !Array.isArray(recipients) || recipients.length === 0) {
      return { success: false, message: 'templateName and recipients array are required' };
    }

    const results = [];
    const errors = [];

    for (const recipient of recipients) {
      const phoneNumber = recipient.phone || recipient.contactNumbers || recipient.contactNumber;
      if (!phoneNumber) {
        errors.push({ recipient, error: 'No phone number available' });
        results.push({ success: false, recipient, error: 'No phone number' });
        continue;
      }

      const recipientVars = recipient.variables || variables;
      const result = await this.sendTemplateMessage({
        templateName,
        phoneNumber,
        variables: recipientVars,
        mediaUrl,
        mediaType
      });

      results.push({ success: result.success, recipient, ...result });
      if (!result.success) {
        errors.push({ recipient, error: result.message });
      }

      await new Promise(resolve => setTimeout(resolve, 100));
    }

    return {
      success: errors.length === 0,
      total: recipients.length,
      sent: results.filter(r => r.success).length,
      failed: errors.length,
      results,
      errors
    };
  }

  normalizePhoneNumber(phone) {
    if (!phone) return null;
    const digits = String(phone).replace(/\D/g, '');
    if (digits.length === 10) return `91${digits}`;
    if (digits.length === 12 && digits.startsWith('91')) return digits;
    if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
    if (digits.length > 10) return digits.slice(-12).startsWith('91') ? digits.slice(-12) : `91${digits.slice(-10)}`;
    return null;
  }

  async validateTemplate(templateName) {
    const result = await this.getTemplateByName(templateName);
    if (!result.success) return result;
    if (result.template.status !== 'APPROVED') {
      return { success: false, message: `Template "${templateName}" is not approved. Current status: ${result.template.status}` };
    }
    return { success: true, template: result.template };
  }
}

export const aiSensyService = new AiSensyService();
export default aiSensyService;