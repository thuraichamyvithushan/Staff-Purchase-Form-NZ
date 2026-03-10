require('dotenv').config();
const { auth, db } = require('../config/firebase');

const adminData = {
    email: 'test-admin@huntsmanoptics.com.au',
    name: 'Test Admin',
    role: 'admin'
};

async function createAdminUser() {
    console.log('--- Retrying Create Admin User ---');
    try {
        // 1. Get User UID from Auth (since we already created it)
        const userRecord = await auth.getUserByEmail(adminData.email);
        const uid = userRecord.uid;
        console.log(`Found user in Auth: ${uid}`);

        // 2. Try simple write to Firestore
        console.log('Attempting to write to Firestore...');
        const userRef = db.collection('users').doc(uid);

        await userRef.set({
            email: adminData.email,
            name: adminData.name,
            role: adminData.role,
            lastLogin: new Date(),
        }, { merge: true });

        console.log(`✅ SUCCESS: Firestore document created for: ${uid}`);
        console.log(`Role: ${adminData.role}`);

        process.exit(0);
    } catch (error) {
        console.error('❌ ERROR:', error.code, error.message);
        if (error.stack) console.error(error.stack);
        process.exit(1);
    }
}

createAdminUser();
