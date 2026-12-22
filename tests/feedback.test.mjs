import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { filterFeedbackItems, isShuttleReportMasked } from '../src/utils/feedbackUtils.js';

const require = createRequire(import.meta.url);
const { validateCreatePayload } = require('../netlify/functions/messagesValidation.cjs');

test('validateCreatePayload accepts valid ShuttleSocial feedback and rejects forged/invalid input', () => {
  const valid = validateCreatePayload({
    app: 'ShuttleSocial',
    type: 'venue_approval',
    title: 'Approve test venue',
    message: 'Please review the submitted venue details for Perth.',
    email: 'player@example.com',
    user: 'Player One',
    submitterId: 'uid-1',
    context: { page: 'Venues', venue: 'NBC Silverwater', appVersion: '0.1.0' },
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.doc.app, 'ShuttleSocial');
  assert.equal(valid.doc.type, 'venue_approval');
  assert.equal(valid.doc.status, 'unresolved');
  assert.equal(valid.doc.context.venue, 'NBC Silverwater');

  const badCat = validateCreatePayload({
    app: 'ShuttleSocial',
    type: 'arbitrary_category',
    title: 'Valid title',
    message: 'Valid message body of sufficient length.',
  });
  assert.equal(badCat.ok, false);

  const scriptInject = validateCreatePayload({
    app: 'ShuttleSocial',
    type: 'bug',
    title: 'XSS',
    message: '<script>alert(1)</script> broken button',
  });
  assert.equal(scriptInject.ok, false);

  const oversized = validateCreatePayload({
    app: 'ShuttleSocial',
    type: 'general',
    title: 'Too long',
    message: 'a'.repeat(2001),
  });
  assert.equal(oversized.ok, false);
});

test('filterFeedbackItems filters by ShuttleSocial app, status, category, and masks non-admin access', () => {
  const items = [
    {
      id: 'ref-1',
      app: 'ShuttleSocial',
      type: 'venue_approval',
      status: 'unresolved',
      title: 'TEST Venue check',
      message: 'Secret contact details inside message',
      email: 'private@example.com',
      user: 'Nathan',
    },
    {
      id: 'ref-2',
      app: 'ShuttleSocial',
      type: 'general',
      status: 'closed',
      title: 'General note',
      message: 'Great app for badminton nights',
      email: 'friend@example.com',
      user: 'Alex',
    },
    {
      id: 'ref-3',
      app: 'PlexMePlease',
      type: 'bug',
      status: 'unresolved',
      message: 'Playback issue',
    },
  ];

  // Admin unlocked can filter by app, status, category, and search
  const adminFiltered = filterFeedbackItems(items, {
    activeTab: 'ShuttleSocial',
    activeFilter: 'unresolved',
    typeFilter: 'venue_approval',
    searchQuery: 'private@example.com',
    isAdminAuthenticated: true,
  });
  assert.equal(adminFiltered.length, 1);
  assert.equal(adminFiltered[0].id, 'ref-1');
  assert.equal(isShuttleReportMasked(adminFiltered[0], true), false);

  // Non-admin cannot search masked ShuttleSocial message/email and sees masked state
  const nonAdminSearch = filterFeedbackItems(items, {
    activeTab: 'ShuttleSocial',
    activeFilter: 'all',
    typeFilter: 'all',
    searchQuery: 'private@example.com',
    isAdminAuthenticated: false,
  });
  assert.equal(nonAdminSearch.length, 0);
  assert.equal(isShuttleReportMasked(items[0], false), true);

  // Closed status filter works
  const closedOnly = filterFeedbackItems(items, {
    activeTab: 'ShuttleSocial',
    activeFilter: 'closed',
    typeFilter: 'all',
    searchQuery: '',
    isAdminAuthenticated: true,
  });
  assert.equal(closedOnly.length, 1);
  assert.equal(closedOnly[0].id, 'ref-2');
});
