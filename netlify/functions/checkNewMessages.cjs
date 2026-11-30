/**
 * checkNewMessages.cjs
 * Scheduled Netlify Function: watches the Firestore `feedback` collection for
 * new messages and sends Nathan a phone push via ntfy.sh.
 *
 * Why this exists: the dashboard used to send the ntfy alert from the
 * browser, so it only fired when the dashboard happened to be open. This
 * runs on Netlify's schedule (every 10 minutes) whether or not anyone has
 * the dashboard open.
 *
 * How it avoids repeat alerts: it keeps a watermark (lastCheckedAt) in the
 * Firestore doc `meta/ntfyAlerts`. Each run only alerts for docs created
 * after the watermark, then advances the watermark to the newest doc seen.
 * The first run seeds the watermark to the newest existing message and
 * sends nothing, so old messages never trigger a flood.
 *
 * Manual runs: a plain GET to /.netlify/functions/checkNewMessages runs the
 * same check once (handy for verifying it works after deploy). It never
 * alerts for anything older than the watermark.
 */

const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

// Initialize Firebase Admin (same credentials as messages.cjs)
let app;
function getDb() {
  if (getApps().length === 0) {
    let privateKey = process.env.GOOGLE_PRIVATE_KEY || '';
    let clientEmail = process.env.GOOGLE_CLIENT_EMAIL || '';
    const projectId = process.env.GOOGLE_PROJECT_ID || 'your-journey-your-tools';

    // Sanitize clientEmail
    clientEmail = clientEmail.replace(/^"|"$/g, '').replace(/^'|'$/g, '').trim();
    if (!clientEmail || clientEmail.length > 80 || !clientEmail.includes('@')) {
      clientEmail = 'firebase-adminsdk-fbsvc@your-journey-your-tools.iam.gserviceaccount.com';
    }

    // Sanitize privateKey
    privateKey = privateKey.replace(/^"|"$/g, '').replace(/^'|'$/g, '').trim();
    privateKey = privateKey.replace(/\\n/g, '\n');

    if (!privateKey.includes('\n') && privateKey.includes('-----BEGIN PRIVATE KEY-----')) {
      privateKey = privateKey.replace('-----BEGIN PRIVATE KEY-----', '-----BEGIN PRIVATE KEY-----\n');
      privateKey = privateKey.replace('-----END PRIVATE KEY-----', '\n-----END PRIVATE KEY-----');
      const parts = privateKey.split('\n');
      if (parts.length === 3) {
        parts[1] = parts[1].replace(/\s+/g, '\n');
        privateKey = parts.join('\n');
      }
    }

    app = initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey
      })
    });
  } else {
    app = getApps()[0];
  }
  return getFirestore(app);
}

function formatTimestamp(val) {
  if (!val) return null;
  if (typeof val.toDate === 'function') {
    return val.toDate().toISOString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof val === 'number') {
    return new Date(val).toISOString();
  }
  if (typeof val === 'string') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? val : d.toISOString();
  }
  return null;
}

function ntfyPriority(priority) {
  const p = (priority || 'normal').toLowerCase();
  if (p === 'urgent') return 'urgent';
  if (p === 'high') return 'high';
  return 'default';
}

const META_DOC_PATH = 'meta/ntfyAlerts';
const DASHBOARD_URL = 'https://controlroomnazzydee.netlify.app';

exports.handler = async () => {
  const headers = { 'Content-Type': 'application/json' };

  try {
    const db = getDb();
    const metaRef = db.doc(META_DOC_PATH);
    const metaSnap = await metaRef.get();
    const meta = metaSnap.exists ? metaSnap.data() : {};
    const lastCheckedRaw = meta.lastCheckedAt;

    const feedbackRef = db.collection('feedback');

    // First run: seed the watermark to the newest existing message and
    // alert nothing, so old messages never trigger a flood.
    if (!lastCheckedRaw) {
      const newestSnap = await feedbackRef.orderBy('createdAt', 'desc').limit(1).get();
      let seed = new Date();
      if (!newestSnap.empty) {
        const newestTime = formatTimestamp(newestSnap.docs[0].data().createdAt);
        if (newestTime) seed = new Date(newestTime);
      }
      await metaRef.set({ lastCheckedAt: seed, updatedAt: new Date() }, { merge: true });
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ seeded: true, lastCheckedAt: seed.toISOString(), alertsSent: 0 })
      };
    }

    const lastChecked = lastCheckedRaw.toDate ? lastCheckedRaw.toDate() : new Date(lastCheckedRaw);
    const snap = await feedbackRef
      .where('createdAt', '>', lastChecked)
      .orderBy('createdAt', 'asc')
      .limit(50)
      .get();

    const ntfyTopic = process.env.NTFY_TOPIC || 'cr-admin-nathan-alerts';
    const ntfyServer = (process.env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/+$/, '');

    let alertsSent = 0;
    let newestSeen = lastChecked;
    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const createdRaw = formatTimestamp(data.createdAt);
      if (createdRaw) {
        const created = new Date(createdRaw);
        if (created > newestSeen) newestSeen = created;
      }

      const sender = data.user || data.sender || data.email || 'Anonymous';
      const appName = data.app || 'Control Room';
      const snippet = (data.message || data.title || data.subject || 'New message').slice(0, 200);

      try {
        await fetch(`${ntfyServer}/${ntfyTopic}`, {
          method: 'POST',
          headers: {
            Title: `New message: ${appName}`,
            Priority: ntfyPriority(data.priority),
            Tags: 'envelope,bell',
            Click: DASHBOARD_URL
          },
          body: `From: ${sender}\n\n${snippet}`
        });
        alertsSent++;
      } catch (pushErr) {
        console.warn('Failed to send ntfy alert for', docSnap.id, pushErr.message);
      }
    }

    // Advance the watermark only to the newest message actually seen, so
    // nothing is skipped if a run is interrupted halfway.
    await metaRef.set({ lastCheckedAt: newestSeen, updatedAt: new Date() }, { merge: true });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        checkedAt: new Date().toISOString(),
        newCount: snap.size,
        alertsSent,
        lastCheckedAt: newestSeen.toISOString()
      })
    };
  } catch (error) {
    console.error('Error in checkNewMessages:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: error.message || 'Internal Server Error' })
    };
  }
};

// Runs every 10 minutes on Netlify. A manual GET to the function URL runs
// the same check once (used to verify it works after deploy).
module.exports.config = { schedule: '*/10 * * * *' };
