const crypto = require('crypto');

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const GOOGLE_SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const SHEET_HEADERS = [
    'S/N',
    'Request ID',
    'Store Name',
    'Employee Name',
    'Product Model',
    'Serial Number',
    'Contact Email',
    'Sight App Email',
    'FOB Price',
    'Discount',
    'Rebate Type',
    'Status',
    'Response Type',
    'Response Note',
    'Admin Name',
    'Admin Email',
    'Archived',
    'Token Used',
    'Reminder Count',
    'Created At',
    'Updated At',
    'Order Date',
    'Invoice Date',
    'Response Timestamp'
];

const getFirebaseServiceAccount = () => {
    const serviceAccountStr = process.env.FIREBASE_SERVICE_ACCOUNT;

    if (!serviceAccountStr) {
        return null;
    }

    try {
        const serviceAccount = JSON.parse(serviceAccountStr);

        if (serviceAccount.private_key?.includes('\\n')) {
            serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
        }

        return serviceAccount;
    } catch (error) {
        throw new Error('Failed to parse FIREBASE_SERVICE_ACCOUNT for Google Sheets access.');
    }
};

const getSheetConfig = () => {
    const firebaseServiceAccount = getFirebaseServiceAccount();
    const clientEmail = process.env.GOOGLE_SHEETS_CLIENT_EMAIL || firebaseServiceAccount?.client_email;
    const privateKey = process.env.GOOGLE_SHEETS_PRIVATE_KEY?.replace(/\\n/g, '\n') || firebaseServiceAccount?.private_key;
    const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
    const sheetName = process.env.GOOGLE_SHEETS_SHEET_NAME || 'Responses';

    if (!clientEmail || !privateKey || !spreadsheetId) {
        throw new Error(
            'Google Sheets is not configured. Set GOOGLE_SHEETS_SPREADSHEET_ID and either GOOGLE_SHEETS_CLIENT_EMAIL/GOOGLE_SHEETS_PRIVATE_KEY or FIREBASE_SERVICE_ACCOUNT.'
        );
    }

    return { clientEmail, privateKey, spreadsheetId, sheetName };
};

const toBase64Url = (value) =>
    Buffer.from(value)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');

const createSignedJwt = ({ clientEmail, privateKey }) => {
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: 'RS256', typ: 'JWT' };
    const payload = {
        iss: clientEmail,
        scope: GOOGLE_SHEETS_SCOPE,
        aud: GOOGLE_TOKEN_URL,
        exp: now + 3600,
        iat: now
    };

    const encodedHeader = toBase64Url(JSON.stringify(header));
    const encodedPayload = toBase64Url(JSON.stringify(payload));
    const unsignedToken = `${encodedHeader}.${encodedPayload}`;

    const signer = crypto.createSign('RSA-SHA256');
    signer.update(unsignedToken);
    signer.end();

    const signature = signer.sign(privateKey, 'base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');

    return `${unsignedToken}.${signature}`;
};

const getAccessToken = async () => {
    const config = getSheetConfig();
    const assertion = createSignedJwt(config);

    const response = await fetch(GOOGLE_TOKEN_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion
        })
    });

    const data = await response.json();

    if (!response.ok || !data.access_token) {
        throw new Error(data.error_description || data.error || 'Failed to get Google access token');
    }

    return data.access_token;
};

const getSheetRange = (sheetName) => `'${sheetName.replace(/'/g, "''")}'!A:Z`;

const callSheetsApi = async (url, options = {}) => {
    const accessToken = await getAccessToken();
    const response = await fetch(url, {
        ...options,
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            ...(options.headers || {})
        }
    });

    if (response.status === 204) {
        return null;
    }

    const data = await response.json();

    if (!response.ok) {
        const message = data?.error?.message || 'Google Sheets request failed';
        throw new Error(message);
    }

    return data;
};

const formatDate = (value) => {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString();
};

const buildSheetRow = (request, serialNumber) => ([
    serialNumber,
    request.id || '',
    request.storeName || '',
    request.employeeName || '',
    request.productModel || '',
    request.serialNumber || '',
    request.publicEmail || '',
    request.email || '',
    request.fob || '',
    request.discount || '',
    request.rebate || '',
    request.status || '',
    request.responseType || '',
    request.responseNote || '',
    request.adminName || '',
    request.adminEmail || '',
    request.isArchived ? 'Yes' : 'No',
    request.tokenUsed ? 'Yes' : 'No',
    request.reminderCount ?? 0,
    formatDate(request.createdAt),
    formatDate(request.updatedAt),
    formatDate(request.orderDate),
    formatDate(request.invoiceDate),
    formatDate(request.responseTimestamp)
]);

const buildSheetValues = (requests) => [
    SHEET_HEADERS,
    ...requests.map((request, index) => buildSheetRow(request, index + 1))
];

const buildSummaryValues = (requests) => {
    const counts = requests.reduce((summary, request) => {
        const status = request.status || 'Unknown';
        summary.total += 1;
        if (request.isArchived) {
            summary.archived += 1;
        } else {
            summary.active += 1;
        }
        summary.byStatus[status] = (summary.byStatus[status] || 0) + 1;
        return summary;
    }, {
        total: 0,
        active: 0,
        archived: 0,
        byStatus: {}
    });

    return [
        ['Metric', 'Count'],
        ['Total Requests', counts.total],
        ['Active Requests', counts.active],
        ['Archived Requests', counts.archived],
        ['Pending', counts.byStatus.Pending || 0],
        ['Confirmed', counts.byStatus.Confirmed || 0],
        ['Rejected', counts.byStatus.Rejected || 0],
        ['Approved', counts.byStatus.Approved || 0],
        ['Need Info', counts.byStatus['Need Info'] || 0],
        ['Last Synced At', new Date().toISOString()]
    ];
};

const getSpreadsheetUrl = (spreadsheetId) => `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
const getSummarySheetName = (sheetName) => `${sheetName} Dashboard`;

const ensureSheetExists = async (spreadsheetId, sheetName) => {
    const spreadsheet = await callSheetsApi(`${GOOGLE_SHEETS_API_BASE}/${spreadsheetId}`);
    const hasSheet = spreadsheet.sheets?.some(
        (sheet) => sheet.properties?.title === sheetName
    );

    if (hasSheet) {
        return;
    }

    await callSheetsApi(`${GOOGLE_SHEETS_API_BASE}/${spreadsheetId}:batchUpdate`, {
        method: 'POST',
        body: JSON.stringify({
            requests: [
                {
                    addSheet: {
                        properties: { title: sheetName }
                    }
                }
            ]
        })
    });
};

const getSheetValues = async (spreadsheetId, sheetName) => {
    const range = encodeURIComponent(getSheetRange(sheetName));

    try {
        const data = await callSheetsApi(
            `${GOOGLE_SHEETS_API_BASE}/${spreadsheetId}/values/${range}`
        );
        return data.values || [];
    } catch (error) {
        if (error.message?.includes('Unable to parse range') || error.message?.includes('Range')) {
            return [];
        }
        throw error;
    }
};

const writeSheetValues = async (spreadsheetId, sheetName, values) => {
    const range = encodeURIComponent(getSheetRange(sheetName));

    await ensureSheetExists(spreadsheetId, sheetName);

    await callSheetsApi(
        `${GOOGLE_SHEETS_API_BASE}/${spreadsheetId}/values/${range}:clear`,
        { method: 'POST' }
    );

    await callSheetsApi(
        `${GOOGLE_SHEETS_API_BASE}/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`,
        {
            method: 'PUT',
            body: JSON.stringify({ values })
        }
    );
};

const syncRequestsToGoogleSheet = async (requests) => {
    const { spreadsheetId, sheetName } = getSheetConfig();
    const values = buildSheetValues(requests);
    const summaryValues = buildSummaryValues(requests);

    await writeSheetValues(spreadsheetId, sheetName, values);
    await writeSheetValues(spreadsheetId, getSummarySheetName(sheetName), summaryValues);

    return {
        rowsSynced: requests.length,
        sheetName,
        summarySheetName: getSummarySheetName(sheetName),
        sheetUrl: getSpreadsheetUrl(spreadsheetId)
    };
};

const appendRequestToGoogleSheet = async (request) => {
    const { spreadsheetId, sheetName } = getSheetConfig();
    const range = encodeURIComponent(getSheetRange(sheetName));

    await ensureSheetExists(spreadsheetId, sheetName);

    const existingValues = await getSheetValues(spreadsheetId, sheetName);
    const hasHeaders = existingValues.length > 0;

    if (!hasHeaders) {
        await callSheetsApi(
            `${GOOGLE_SHEETS_API_BASE}/${spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`,
            {
                method: 'PUT',
                body: JSON.stringify({ values: [SHEET_HEADERS] })
            }
        );
    }

    const nextSerialNumber = hasHeaders ? existingValues.length : 1;
    const row = buildSheetRow(request, nextSerialNumber);

    await callSheetsApi(
        `${GOOGLE_SHEETS_API_BASE}/${spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
        {
            method: 'POST',
            body: JSON.stringify({ values: [row] })
        }
    );

    return {
        rowNumber: nextSerialNumber + 1,
        sheetName,
        sheetUrl: getSpreadsheetUrl(spreadsheetId)
    };
};

module.exports = {
    appendRequestToGoogleSheet,
    syncRequestsToGoogleSheet
};
