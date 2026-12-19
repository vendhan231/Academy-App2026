export const NOTIFICATION_TEMPLATES = {
  emergency: {
    name: 'emergency_alert',
    displayName: 'Emergency Alert',
    description: 'For urgent academy-wide notifications',
    template: `URGENT NOTICE – Vendhan Sports Academy

Dear Parent/Guardian,

{{message}}

For further information, please contact Vendhan Sports Academy.`,
    variables: ['message'],
    requiredVariables: ['message']
  },
  event: {
    name: 'event_announcement',
    displayName: 'Event Announcement',
    description: 'For sports competitions, academy events, and announcements',
    template: `EVENT ANNOUNCEMENT – Vendhan Sports Academy

Dear Parent/Guardian,

Event: {{event_name}}
Date: {{event_date}}
Time: {{event_time}}
Venue: {{venue}}

Details: {{event_description}}

We look forward to your participation.`,
    variables: ['event_name', 'event_date', 'event_time', 'venue', 'event_description'],
    requiredVariables: ['event_name', 'event_date', 'event_time', 'venue', 'event_description']
  },
  attendance: {
    name: 'attendance_update',
    displayName: 'Attendance Update',
    description: 'For student attendance confirmations and absences',
    template: `ATTENDANCE UPDATE – Vendhan Sports Academy

Dear Parent/Guardian,

Student: {{student_name}}
Sport: {{sport_name}}
Date: {{attendance_date}}
Status: {{attendance_status}}

Thank you.`,
    variables: ['student_name', 'sport_name', 'attendance_date', 'attendance_status'],
    requiredVariables: ['student_name', 'sport_name', 'attendance_date', 'attendance_status']
  },
  payment: {
    name: 'payment_confirmation',
    displayName: 'Payment Confirmation',
    description: 'For tuition and kit fee payment confirmations',
    template: `PAYMENT CONFIRMATION – Vendhan Sports Academy

Dear Parent/Guardian,

Student: {{student_name}}
Payment Type: {{payment_type}}
Amount Received: {{amount}}
Payment Date: {{payment_date}}
Remaining Balance: {{balance}}

Thank you.`,
    variables: ['student_name', 'payment_type', 'amount', 'payment_date', 'balance'],
    requiredVariables: ['student_name', 'payment_type', 'amount', 'payment_date', 'balance']
  }
};

export const TEMPLATE_NAMES = {
  emergency: 'emergency_alert',
  event: 'event_announcement',
  attendance: 'attendance_update',
  payment: 'payment_confirmation'
};

export function getTemplate(type) {
  return NOTIFICATION_TEMPLATES[type];
}

export function getAllTemplates() {
  return Object.entries(NOTIFICATION_TEMPLATES).map(([key, value]) => ({
    type: key,
    ...value
  }));
}

export function renderTemplate(type, params) {
  const template = NOTIFICATION_TEMPLATES[type];
  if (!template) throw new Error(`Unknown template type: ${type}`);
  
  let message = template.template;
  for (const [key, value] of Object.entries(params)) {
    const placeholder = `{{${key}}}`;
    message = message.replace(new RegExp(placeholder, 'g'), String(value || ''));
  }
  return message;
}

export function validateTemplateParams(type, params) {
  const template = NOTIFICATION_TEMPLATES[type];
  if (!template) return { valid: false, error: `Unknown template type: ${type}` };
  
  const missing = template.requiredVariables.filter(v => !params[v]);
  if (missing.length > 0) {
    return { valid: false, error: `Missing required variables: ${missing.join(', ')}` };
  }
  return { valid: true };
}