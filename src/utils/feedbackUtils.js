export const KNOWN_FEEDBACK_TYPES = [
  'bug',
  'streaming_issue',
  'feature_request',
  'venue_approval',
  'general',
  'support',
];

export function filterFeedbackItems(items, { activeTab, activeFilter, typeFilter, searchQuery, isAdminAuthenticated }) {
  let data = Array.isArray(items) ? items : [];

  if (
    activeTab !== '📦 All Messages' &&
    activeTab !== 'All Apps' &&
    activeTab !== '📢 Dispatch Center' &&
    activeTab !== 'EpisodeFeed' &&
    activeTab !== '🏁 Feeds & F1' &&
    activeTab !== '🏆 Feeds & Sports' &&
    activeTab !== 'Plex Tracker' &&
    activeTab !== '⚡ Action Center'
  ) {
    data = data.filter((item) => item.app === activeTab);
  }

  if (activeFilter !== 'all') {
    if (activeFilter === 'unresolved_bugs') {
      data = data.filter(
        (item) =>
          (item.type === 'bug' || item.type === 'streaming_issue') &&
          item.status !== 'resolved' &&
          item.status !== 'closed'
      );
    } else if (activeFilter === 'new_today') {
      const today = new Date();
      data = data.filter((i) => {
        if (!i.createdAt) return false;
        const date = i.createdAt?.toDate ? i.createdAt.toDate() : new Date(i.createdAt);
        return (
          date.getDate() === today.getDate() &&
          date.getMonth() === today.getMonth() &&
          date.getFullYear() === today.getFullYear()
        );
      });
    } else {
      data = data.filter((item) => (item.status || 'unresolved') === activeFilter);
    }
  }

  if (typeFilter !== 'all') {
    if (typeFilter === 'other') {
      data = data.filter((item) => !KNOWN_FEEDBACK_TYPES.includes((item.type || '').toLowerCase()));
    } else {
      data = data.filter((item) => (item.type || '').toLowerCase() === typeFilter);
    }
  }

  if (searchQuery && searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim();
    data = data.filter((item) => {
      const isProtectedShuttle = item.app === 'ShuttleSocial' && !isAdminAuthenticated;
      if (isProtectedShuttle) {
        return (
          (item.app && item.app.toLowerCase().includes(q)) ||
          (item.type && item.type.toLowerCase().includes(q)) ||
          (item.status && item.status.toLowerCase().includes(q)) ||
          (item.id && item.id.toLowerCase().includes(q))
        );
      }
      return (
        (item.app && item.app.toLowerCase().includes(q)) ||
        (item.title && item.title.toLowerCase().includes(q)) ||
        (item.subject && item.subject.toLowerCase().includes(q)) ||
        (item.message && item.message.toLowerCase().includes(q)) ||
        (item.user && item.user.toLowerCase().includes(q)) ||
        (item.email && item.email.toLowerCase().includes(q)) ||
        (item.type && item.type.toLowerCase().includes(q)) ||
        (item.status && item.status.toLowerCase().includes(q)) ||
        (item.priority && item.priority.toLowerCase().includes(q)) ||
        (item.id && item.id.toLowerCase().includes(q)) ||
        (item.context?.venue && item.context.venue.toLowerCase().includes(q)) ||
        (item.context?.page && item.context.page.toLowerCase().includes(q))
      );
    });
  }

  return data;
}

export function isShuttleReportMasked(item, isAdminAuthenticated) {
  return Boolean(item && item.app === 'ShuttleSocial' && !isAdminAuthenticated);
}

export function formatCategoryLabel(type) {
  switch ((type || '').toLowerCase()) {
    case 'venue_approval':
      return 'Venue Approval';
    case 'feature_request':
      return 'Feature Request';
    case 'streaming_issue':
      return 'Streaming Issue';
    case 'general':
      return 'General';
    case 'bug':
      return 'Bug';
    case 'support':
      return 'Support';
    default:
      return type || 'Feedback';
  }
}
