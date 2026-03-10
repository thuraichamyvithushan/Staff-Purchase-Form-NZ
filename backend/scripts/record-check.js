require('dotenv').config();
const { db } = require('../config/firebase');

const COLLECTION_NAME = 'purchaseRequests';

async function checkData() {
    console.log(`Checking collection: ${COLLECTION_NAME}`);
    try {
        const snapshot = await db.collection(COLLECTION_NAME).get();
        console.log(`Total documents found: ${snapshot.size}`);

        const statusCounts = {};
        snapshot.forEach(doc => {
            const data = doc.data();
            const status = data.status || 'No Status';
            statusCounts[status] = (statusCounts[status] || 0) + 1;
        });

        console.log('Status breakdown in Firestore:', statusCounts);
        process.exit(0);
    } catch (e) {
        console.error('Error:', e.message);
        process.exit(1);
    }
}

checkData();
