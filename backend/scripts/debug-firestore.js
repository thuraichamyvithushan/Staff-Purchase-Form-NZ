require('dotenv').config();
const { auth, db } = require('../config/firebase');

async function debugFirestore() {
    console.log('--- Debugging Firestore ---');
    try {
        console.log('Project ID:', db._path && db._path.projectId ? db._path.projectId : 'Unknown');
        const collections = await db.listCollections();
        console.log('Collections:', collections.map(c => c.id).join(', ') || 'None found');

        process.exit(0);
    } catch (error) {
        console.error('Firestore Debug Error:', error);
        process.exit(1);
    }
}

debugFirestore();
