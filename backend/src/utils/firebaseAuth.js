const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

async function verifyGoogleIdentity(idToken) {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error('FIREBASE_PROJECT_ID is required');
    const app = getApps()[0] || initializeApp({ projectId });
    const identity = await getAuth(app).verifyIdToken(idToken);
    if (identity.firebase.sign_in_provider !== 'google.com' ||
        identity.email_verified !== true || !identity.email) {
        throw new Error('A verified Google identity is required');
    }
    return identity;
}

module.exports = { verifyGoogleIdentity };
