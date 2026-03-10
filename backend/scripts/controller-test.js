require('dotenv').config();
const { getPurchaseRequests } = require('../controllers/purchaseController');

async function testController() {
    const req = {
        query: {} // No filters
    };

    const res = {
        json: (data) => {
            console.log('Controller Response JSON:');
            console.log(JSON.stringify(data, null, 2));
        },
        status: (code) => {
            console.log('Status Code:', code);
            return res;
        }
    };

    console.log('Calling getPurchaseRequests with empty query...');
    try {
        await getPurchaseRequests(req, res);
        process.exit(0);
    } catch (e) {
        console.error('Controller error:', e.message);
        process.exit(1);
    }
}

testController();
