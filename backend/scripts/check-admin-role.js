require('dotenv').config();
const { db } = require('../config/firebase');

const UID = 'iYiPTkEMPuU5VfDyrybujNZZ30w2'; // The test admin UID

async function checkUser() {
    console.log(`Checking user: ${UID}`);
    try {
        const doc = await db.collection('users').doc(UID).get();
        if (doc.exists) {
            console.log('User Data:', doc.data());
        } else {
            console.log('User document NOT FOUND in "users" collection!');
        }
        process.exit(0);
    } catch (e) {
        console.error('Error:', e.message);
        process.exit(1);
    }
}

checkUser();
