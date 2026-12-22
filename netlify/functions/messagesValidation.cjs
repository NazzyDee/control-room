const SHUTTLESOCIAL_CATEGORIES = new Set([
  'venue_approval',
  'general',
  'bug',
  'feature_request',
]);

const ALLOWED_STATUSES = new Set([
  'unresolved',
  'in_progress',
  'resolved',
  'closed',
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UNSAFE_HTML_RE = /<\s*\/?\s*script|javascript:|on\w+\s*=|<\s*iframe|<\s*object/i;

function sanitizeText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
}

function validateCreatePayload(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid JSON payload in request body' };
  }

  const sourceApp = sanitizeText(body.app || 'Control Room') || 'Control Room';
  const rawMessage = typeof body.message === 'string' ? body.message : '';
  const rawTitle = typeof body.title === 'string' ? body.title : (typeof body.subject === 'string' ? body.subject : '');
  const rawEmail = typeof body.email === 'string' ? body.email : '';
  const rawType = typeof body.type === 'string' ? body.type.trim().toLowerCase() : 'feedback';

  if (UNSAFE_HTML_RE.test(rawMessage) || UNSAFE_HTML_RE.test(rawTitle)) {
    return { ok: false, error: 'HTML or script content is not allowed' };
  }

  const message = sanitizeText(rawMessage);
  if (!message) {
    return { ok: false, error: 'Missing or empty "message" content' };
  }
  if (message.length > 2000) {
    return { ok: false, error: 'Message must be 2000 characters or fewer' };
  }

  if (sourceApp.toLowerCase() === 'shuttlesocial') {
    if (!SHUTTLESOCIAL_CATEGORIES.has(rawType)) {
      return { ok: false, error: 'Invalid ShuttleSocial feedback category' };
    }
    if (message.length < 10) {
      return { ok: false, error: 'Message must be at least 10 characters' };
    }
    const cleanTitle = sanitizeText(rawTitle);
    if (cleanTitle.length < 3 || cleanTitle.length > 120) {
      return { ok: false, error: 'Subject must be between 3 and 120 characters' };
    }
  }

  const email = sanitizeText(rawEmail);
  if (email && (email.length > 160 || !EMAIL_RE.test(email))) {
    return { ok: false, error: 'Invalid contact email format' };
  }

  const title = sanitizeText(rawTitle).slice(0, 120) || (message.length > 60 ? message.slice(0, 57) + '...' : message);
  const senderDisplayName =
    sanitizeText(body.sender || body.user || email) || 'Anonymous';
  const submitterId = sanitizeText(body.submitterId).slice(0, 128) || null;

  let context = null;
  if (body.context && typeof body.context === 'object') {
    context = {
      page: sanitizeText(body.context.page).slice(0, 160) || null,
      venue: sanitizeText(body.context.venue).slice(0, 160) || null,
      appVersion: sanitizeText(body.context.appVersion).slice(0, 32) || null,
    };
  }

  const msgPriority = ['low', 'normal', 'high', 'urgent'].includes(String(body.priority || 'normal').toLowerCase())
    ? String(body.priority || 'normal').toLowerCase()
    : 'normal';

  return {
    ok: true,
    doc: {
      app: sourceApp,
      user: senderDisplayName,
      email: email || '',
      title,
      message,
      priority: msgPriority,
      status: 'unresolved',
      type: rawType || 'feedback',
      submitterId,
      context,
      createdAt: new Date(),
      thread: [],
    },
  };
}

module.exports = {
  SHUTTLESOCIAL_CATEGORIES,
  ALLOWED_STATUSES,
  sanitizeText,
  validateCreatePayload,
};
