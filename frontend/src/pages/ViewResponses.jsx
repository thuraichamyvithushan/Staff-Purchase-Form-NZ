import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useAuth } from '../context/AuthContext';
import { API_BASE_URL } from '../config';

const ViewResponses = () => {
    const { user } = useAuth();
    const [searchParams] = useSearchParams();
    const [requests, setRequests] = useState([]);
    const [counts, setCounts] = useState({ active: 0, archived: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [isSyncingSheet, setIsSyncingSheet] = useState(false);
    const [sheetSyncMessage, setSheetSyncMessage] = useState(null);
    const [filters, setFilters] = useState({
        status: searchParams.get('status') || '',
        store: '',
        employee: '',
        isArchived: false
    });

    const [selectedRequest, setSelectedRequest] = useState(null);
    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [editData, setEditData] = useState({});

    const [requestToDelete, setRequestToDelete] = useState(null);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);

    useEffect(() => {
        fetchRequests();
    }, [user, filters.status, filters.isArchived]);

    const fetchRequests = async () => {
        try {
            setLoading(true);
            const token = await user.getIdToken();
            const queryParams = new URLSearchParams();
            if (filters.status) queryParams.append('status', filters.status);
            if (filters.store) queryParams.append('store', filters.store);
            if (filters.employee) queryParams.append('employee', filters.employee);
            queryParams.append('isArchived', filters.isArchived);

            const response = await fetch(
                `${API_BASE_URL}/api/admin/purchase-requests?${queryParams}`,
                {
                    headers: { 'Authorization': `Bearer ${token}` }
                }
            );

            const data = await response.json();
            if (response.ok) {
                setRequests(data.requests || []);
                setCounts({
                    active: data.activeCount || 0,
                    archived: data.archivedCount || 0
                });
            } else {
                setError(data.error || 'Failed to fetch requests');
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleUpdate = async () => {
        try {
            const token = await user.getIdToken();
            const response = await fetch(
                `${API_BASE_URL}/api/admin/purchase-requests/${selectedRequest.id}`,
                {
                    method: 'PUT',
                    headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(editData)
                }
            );

            if (response.ok) {
                setRequests(requests.map(r => r.id === selectedRequest.id ? { ...r, ...editData } : r));
                setSelectedRequest({ ...selectedRequest, ...editData });
                setIsEditing(false);
            } else {
                const data = await response.json();
                setError(data.error || 'Failed to update request');
            }
        } catch (err) {
            setError(err.message);
        }
    };

    const handleDelete = async () => {
        if (!requestToDelete) return;
        setIsDeleting(true);
        try {
            const token = await user.getIdToken();
            const response = await fetch(
                `${API_BASE_URL}/api/admin/purchase-requests/${requestToDelete}`,
                {
                    method: 'DELETE',
                    headers: { 'Authorization': `Bearer ${token}` }
                }
            );

            if (response.ok) {
                fetchRequests(); // Refetch to get updated counts
                setIsDeleteModalOpen(false);
                setRequestToDelete(null);
            } else {
                const data = await response.json();
                setError(data.error || 'Failed to delete request');
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setIsDeleting(false);
        }
    };

    const handleArchive = async (id) => {
        try {
            const token = await user.getIdToken();
            const response = await fetch(
                `${API_BASE_URL}/api/admin/purchase-requests/${id}/archive`,
                {
                    method: 'PUT',
                    headers: { 'Authorization': `Bearer ${token}` }
                }
            );

            if (response.ok) {
                fetchRequests();
            } else {
                const data = await response.json();
                setError(data.error || 'Failed to archive request');
            }
        } catch (err) {
            setError(err.message);
        }
    };

    const handleUnarchive = async (id) => {
        try {
            const token = await user.getIdToken();
            const response = await fetch(
                `${API_BASE_URL}/api/admin/purchase-requests/${id}/unarchive`,
                {
                    method: 'PUT',
                    headers: { 'Authorization': `Bearer ${token}` }
                }
            );

            if (response.ok) {
                fetchRequests();
            } else {
                const data = await response.json();
                setError(data.error || 'Failed to unarchive request');
            }
        } catch (err) {
            setError(err.message);
        }
    };

    const handleExport = () => {
        if (requests.length === 0) return;

        const headers = [
            "S/N", "Store Name", "Employee Name", "Product Model",
            "Serial Number", "Contact Email", "Sight App Email",
            "FOB Price", "Rebate Type", "Status", "Created Date"
        ];

        const csvContent = [
            headers.join(","),
            ...requests.map((request, index) => [
                index + 1,
                `"${request.storeName || ''}"`,
                `"${request.employeeName || ''}"`,
                `"${request.productModel || ''}"`,
                `"${request.serialNumber || ''}"`,
                `"${request.publicEmail || ''}"`,
                `"${request.email || ''}"`,
                `"${request.fob || ''}"`,
                `"${request.rebate || ''}"`,
                `"${request.status || ''}"`,
                `"${new Date(request.createdAt).toLocaleDateString()}"`
            ].join(","))
        ].join("\n");

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `purchase_requests_${filters.isArchived ? 'archived' : 'active'}_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleSyncGoogleSheet = async () => {
        try {
            setIsSyncingSheet(true);
            setSheetSyncMessage(null);
            setError('');

            const token = await user.getIdToken();
            const queryParams = new URLSearchParams();
            if (filters.status) queryParams.append('status', filters.status);
            if (filters.store) queryParams.append('store', filters.store);
            if (filters.employee) queryParams.append('employee', filters.employee);
            queryParams.append('isArchived', filters.isArchived);

            const response = await fetch(
                `${API_BASE_URL}/api/admin/purchase-requests/sync-google-sheet?${queryParams.toString()}`,
                {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${token}` }
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Failed to sync Google Sheet');
            }

            setSheetSyncMessage({
                type: 'success',
                text: `Synced ${data.rowsSynced} row(s) to Google Sheets.`,
                url: data.sheetUrl
            });
        } catch (err) {
            setSheetSyncMessage({
                type: 'error',
                text: err.message
            });
        } finally {
            setIsSyncingSheet(false);
        }
    };

    const handleFilterChange = (e) => {
        setFilters({ ...filters, [e.target.name]: e.target.value });
    };

    const applyFilters = () => {
        fetchRequests();
    };

    const clearFilters = () => {
        setFilters({ status: '', store: '', employee: '', isArchived: false });
        setTimeout(() => fetchRequests(), 0);
    };

    const getStatusColor = (status) => {
        switch (status) {
            case 'Pending': return 'bg-yellow-100 text-yellow-900 border border-yellow-200';
            case 'Confirmed': return 'bg-green-100 text-green-900 border border-green-200';
            case 'Rejected': return 'bg-red-100 text-red-900 border border-red-200';
            default: return 'bg-gray-100 text-gray-900 border border-gray-200';
        }
    };

    const renderModalField = (label, value, fieldName) => (
        <div className="py-4 border-b border-gray-50 last:border-0 flex flex-col sm:flex-row sm:items-start justify-between group gap-2">
            <span className="text-gray-400 font-black uppercase tracking-[0.2em] text-[10px] sm:w-1/3 flex-shrink-0 pt-1">{label}</span>
            {isEditing && fieldName ? (
                <input
                    type="text"
                    value={editData[fieldName] || ''}
                    onChange={(e) => setEditData({ ...editData, [fieldName]: e.target.value })}
                    className="flex-grow bg-gray-50 border-b border-red-600 focus:outline-none py-1 px-2 font-bold text-sm text-gray-900 rounded"
                />
            ) : (
                <span className="text-gray-900 font-bold text-sm sm:text-right leading-relaxed break-words flex-grow">{value || '---'}</span>
            )}
        </div>
    );

    const renderPortalModal = (content) => {
        if (typeof document === 'undefined') {
            return null;
        }

        return createPortal(content, document.body);
    };

    return (
        <div className="max-w-7xl mx-auto space-y-10 animate-fade-in relative z-10 py-6 px-[10px] sm:px-6 lg:px-8">
            <header className="text-center sm:text-left">
                <h1 className="text-4xl font-extrabold bg-gradient-to-r from-red-600 to-red-800 bg-clip-text text-transparent mb-2">View Responses</h1>
                <p className="text-gray-600 text-lg font-medium">Track and manage all purchase requests</p>
            </header>

            <div className="bg-white/90 backdrop-blur-xl p-8 rounded-[2.5rem] shadow-2xl border border-white/20 relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-40 h-40 bg-red-500/5 rounded-full -mr-20 -mt-20 transition-transform duration-700 group-hover:scale-150"></div>

                <h2 className="text-xl font-black text-gray-900 mb-8 tracking-tight flex items-center">
                    <svg className="w-5 h-5 mr-2 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
                    </svg>
                    Filters
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    <div className="space-y-2">
                        <label className="text-xs font-black text-gray-400 uppercase tracking-widest ml-1">Status</label>
                        <select
                            name="status"
                            value={filters.status}
                            onChange={handleFilterChange}
                            className="w-full bg-gray-50/50 border-b-2 border-gray-200 focus:border-red-600 focus:outline-none py-3 px-1 transition-all duration-300 font-bold text-gray-900 rounded-lg"
                        >
                            <option value="">All Statuses</option>
                            <option value="Pending">Pending</option>
                            <option value="Confirmed">Confirmed</option>
                            <option value="Rejected">Rejected</option>
                        </select>
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-black text-gray-400 uppercase tracking-widest ml-1">Store Name</label>
                        <input
                            type="text"
                            name="store"
                            value={filters.store}
                            onChange={handleFilterChange}
                            placeholder="e.g. Huntsman Optics Sydney"
                            className="w-full bg-gray-50/50 border-b-2 border-gray-200 focus:border-red-600 focus:outline-none py-3 px-1 transition-all duration-300 font-bold text-gray-900 placeholder-gray-400 rounded-lg"
                        />
                    </div>
                    <div className="space-y-2">
                        <label className="text-xs font-black text-gray-400 uppercase tracking-widest ml-1">Employee Name</label>
                        <input
                            type="text"
                            name="employee"
                            value={filters.employee}
                            onChange={handleFilterChange}
                            placeholder="e.g. John Doe"
                            className="w-full bg-gray-50/50 border-b-2 border-gray-200 focus:border-red-600 focus:outline-none py-3 px-1 transition-all duration-300 font-bold text-gray-900 placeholder-gray-400 rounded-lg"
                        />
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-4 mt-10">
                    <button
                        onClick={applyFilters}
                        className="flex-1 py-4 px-8 text-white font-bold rounded-2xl shadow-lg hover:shadow-2xl transition-all duration-300 transform hover:scale-[1.02] active:scale-95 flex items-center justify-center space-x-2"
                        style={{ background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)' }}
                    >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                        <span>Apply Filters</span>
                    </button>
                    <button
                        onClick={clearFilters}
                        className="py-4 px-8 bg-gray-100 text-gray-600 font-bold rounded-2xl hover:bg-gray-200 hover:text-gray-900 transition-all duration-300 shadow-sm"
                    >
                        Clear All
                    </button>
                </div>
            </div>

            {error && (
                <div className="bg-red-50 border-l-4 border-red-500 p-6 rounded-2xl shadow-lg animate-slide-in">
                    <div className="flex items-center">
                        <svg className="w-6 h-6 text-red-500 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <p className="text-red-700 font-bold uppercase tracking-tight">{error}</p>
                    </div>
                </div>
            )}

            <div className="bg-white/95 backdrop-blur-xl rounded-[2.5rem] shadow-2xl border border-white/20 overflow-hidden relative">
                <div className="px-6 sm:px-8 py-6 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between bg-gray-50/30 gap-6">
                    <h2 className="text-lg font-black text-gray-900 tracking-tight uppercase tracking-[0.1em]">
                        {filters.isArchived ? 'Archived Requests' : 'Active Requests'}
                    </h2>
                    <div className="flex items-center space-x-2 bg-gray-100/50 p-1.5 rounded-2xl">
                        <button
                            onClick={() => setFilters({ ...filters, isArchived: false })}
                            className={`px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all duration-500 ${!filters.isArchived ? 'bg-white text-red-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                        >
                            Active ({counts.active})
                        </button>
                        <button
                            onClick={() => setFilters({ ...filters, isArchived: true })}
                            className={`px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all duration-500 ${filters.isArchived ? 'bg-gray-800 text-white shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                        >
                            Archived ({counts.archived})
                        </button>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3">
                        <button
                            onClick={handleSyncGoogleSheet}
                            disabled={requests.length === 0 || isSyncingSheet}
                            className={`flex items-center justify-center space-x-2 px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all duration-300 ${requests.length === 0 || isSyncingSheet ? 'bg-gray-100 text-gray-300 cursor-not-allowed' : 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm shadow-blue-200 active:scale-95'}`}
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 6h16M4 12h16M4 18h16" />
                            </svg>
                            <span>{isSyncingSheet ? 'Syncing...' : 'Sync Google Sheet'}</span>
                        </button>
                        <button
                            onClick={handleExport}
                            disabled={requests.length === 0}
                            className={`flex items-center justify-center space-x-2 px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all duration-300 ${requests.length === 0 ? 'bg-gray-100 text-gray-300 cursor-not-allowed' : 'bg-green-600 text-white hover:bg-green-700 shadow-sm shadow-green-200 active:scale-95'}`}
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                            </svg>
                            <span>Export CSV</span>
                        </button>
                    </div>
                </div>
                {sheetSyncMessage && (
                    <div className={`mx-6 sm:mx-8 mt-6 rounded-2xl border px-5 py-4 text-sm font-semibold ${sheetSyncMessage.type === 'success' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <span>{sheetSyncMessage.text}</span>
                            {sheetSyncMessage.url && (
                                <a
                                    href={sheetSyncMessage.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-green-700 underline underline-offset-4"
                                >
                                    Open Google Sheet
                                </a>
                            )}
                        </div>
                    </div>
                )}
                {loading ? (
                    <div className="flex flex-col justify-center items-center py-20 space-y-4">
                        <div className="animate-spin rounded-full h-16 w-16 border-b-4 border-red-600 shadow-inner"></div>
                        <p className="text-gray-500 font-bold animate-pulse uppercase tracking-[0.2em] text-xs">Fetching Data...</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="min-w-full">
                            <thead>
                                <tr className="bg-gray-50/50">
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">S/N</th>
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Store</th>
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Employee</th>
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Product</th>
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Serial Number</th>
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Contact Email</th>
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Sight App Email</th>
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">FOB</th>
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Rebate</th>
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Status</th>
                                    <th className="px-8 py-6 text-left text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Created</th>
                                    <th className="px-8 py-6 text-center text-xs font-black text-gray-400 uppercase tracking-[0.2em]">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {requests.length === 0 ? (
                                    <tr>
                                        <td colSpan="12" className="px-8 py-20 text-center">
                                            <div className="flex flex-col items-center">
                                                <svg className="w-20 h-20 text-gray-100 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                </svg>
                                                <p className="text-gray-400 font-bold uppercase tracking-widest text-sm">No requests found</p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    requests.map((request, index) => (
                                        <tr key={request.id} className="hover:bg-red-50/30 transition-colors duration-200 group">
                                            <td className="px-8 py-6 whitespace-nowrap text-sm font-bold text-gray-400">
                                                {index + 1}
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap">
                                                <span className="text-sm font-bold text-gray-900">{request.storeName}</span>
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap">
                                                <div className="flex items-center">
                                                    <div className="h-8 w-8 rounded-full bg-gray-100 flex items-center justify-center text-xs font-black text-gray-500 mr-3">
                                                        {request.employeeName?.charAt(0)}
                                                    </div>
                                                    <span className="text-sm font-bold text-gray-900">{request.employeeName}</span>
                                                </div>
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap">
                                                <span className="text-sm font-bold text-red-700 bg-red-50 px-3 py-1 rounded-lg">{request.productModel}</span>
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap">
                                                <span className="text-sm font-bold text-gray-700">{request.serialNumber || '-'}</span>
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap">
                                                <span className="text-sm font-medium text-gray-600 truncate max-w-[150px]" title={request.publicEmail}>
                                                    {request.publicEmail || '-'}
                                                </span>
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap">
                                                <span className="text-sm font-medium text-gray-600 truncate max-w-[150px]" title={request.email}>
                                                    {request.email || '-'}
                                                </span>
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap">
                                                <span className="text-sm font-bold text-gray-700">{request.fob || '-'}</span>
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap">
                                                <span className="text-sm font-bold text-gray-700">{request.rebate || '-'}</span>
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap text-sm">
                                                <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest shadow-sm ${getStatusColor(request.status)}`}>
                                                    {request.status}
                                                </span>
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap text-sm font-bold text-gray-500">
                                                {new Date(request.createdAt).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })}
                                            </td>
                                            <td className="px-8 py-6 whitespace-nowrap text-center">
                                                <div className="flex items-center justify-center space-x-3">
                                                    <button
                                                        onClick={() => { setSelectedRequest(request); setEditData(request); setIsViewModalOpen(true); setIsEditing(false); }}
                                                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-xl transition-colors duration-300"
                                                        title="View Details"
                                                    >
                                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                                        </svg>
                                                    </button>
                                                    {filters.isArchived ? (
                                                        <button
                                                            onClick={() => handleUnarchive(request.id)}
                                                            className="p-2 text-green-600 hover:bg-green-50 rounded-xl transition-colors duration-300"
                                                            title="Unarchive Request"
                                                        >
                                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                                                            </svg>
                                                        </button>
                                                    ) : (
                                                        <button
                                                            onClick={() => handleArchive(request.id)}
                                                            className="p-2 text-orange-600 hover:bg-orange-50 rounded-xl transition-colors duration-300"
                                                            title="Archive Request"
                                                        >
                                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                                            </svg>
                                                        </button>
                                                    )}
                                                    <button
                                                        onClick={() => { setRequestToDelete(request.id); setIsDeleteModalOpen(true); }}
                                                        className="p-2 text-red-600 hover:bg-red-50 rounded-xl transition-colors duration-300"
                                                        title="Delete Request"
                                                    >
                                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                        </svg>
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}

                {!loading && (
                    <div className="px-8 py-6 bg-gray-50/50 border-t border-gray-100 flex items-center justify-between">
                        <span className="text-xs font-black text-gray-400 uppercase tracking-[0.2em]">
                            Total Requests: {requests.length}
                        </span>
                        <div className="flex items-center space-x-2">
                            <div className="w-2 h-2 rounded-full bg-red-600 animate-pulse"></div>
                            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Live Sync Alpha</span>
                        </div>
                    </div>
                )}
            </div>

            {isViewModalOpen && selectedRequest && renderPortalModal(
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white w-full max-w-4xl rounded-[2.5rem] shadow-2xl border border-gray-100 overflow-hidden relative animate-slide-up">
                        <div className="p-10 sm:p-14">
                            <div className="flex justify-between items-center mb-10">
                                <div>
                                    <h2 className="text-3xl font-black text-gray-900 tracking-tight">{isEditing ? 'Edit Request' : 'Request Details'}</h2>
                                    <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mt-1">{isEditing ? 'Update rebate and FOB details' : 'Full Submission Summary'}</p>
                                </div>
                                <button
                                    onClick={() => { setIsViewModalOpen(false); setIsEditing(false); }}
                                    className="p-3 bg-gray-50 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-2xl transition-all duration-300"
                                >
                                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </button>
                            </div>

                            <div className="max-h-[60vh] overflow-y-auto pr-4 custom-scrollbar">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-1">
                                    <div className="space-y-0">
                                        {renderModalField('Store Name', selectedRequest.storeName)}
                                        {renderModalField('Employee Name', selectedRequest.employeeName)}
                                        {renderModalField('Product Model', selectedRequest.productModel)}
                                        {renderModalField('Contact Email', selectedRequest.publicEmail)}
                                        {renderModalField('Sight App Email', selectedRequest.email)}
                                        {renderModalField('Status', selectedRequest.status)}
                                    </div>
                                    <div className="space-y-0">
                                        {renderModalField('Serial Number', selectedRequest.serialNumber, 'serialNumber')}
                                        {renderModalField('FOB Price', selectedRequest.fob, 'fob')}
                                        {renderModalField('Discount', selectedRequest.discount)}
                                        {renderModalField('Rebate Type', selectedRequest.rebate, 'rebate')}
                                        {renderModalField('Order Date', new Date(selectedRequest.orderDate).toLocaleDateString())}
                                        {renderModalField('Invoice Date', new Date(selectedRequest.invoiceDate).toLocaleDateString())}
                                    </div>
                                </div>
                            </div>

                            <div className="mt-12 pt-8 border-t border-gray-100 flex justify-end space-x-4">
                                {isEditing ? (
                                    <>
                                        <button
                                            onClick={() => setIsEditing(false)}
                                            className="px-8 py-3 bg-gray-100 text-gray-600 font-bold rounded-xl hover:bg-gray-200 transition-all duration-300 transform active:scale-95"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            onClick={handleUpdate}
                                            className="px-8 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-all duration-300 transform active:scale-95 shadow-lg"
                                        >
                                            Save Changes
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <button
                                            onClick={() => setIsEditing(true)}
                                            className="px-8 py-3 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition-all duration-300 transform active:scale-95 shadow-lg"
                                        >
                                            Edit Details
                                        </button>
                                        <button
                                            onClick={() => setIsViewModalOpen(false)}
                                            className="px-8 py-3 bg-gray-900 text-white font-bold rounded-xl hover:bg-gray-800 transition-all duration-300 transform active:scale-95 shadow-lg"
                                        >
                                            Close
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {isDeleteModalOpen && renderPortalModal(
                <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-gray-900/40 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white w-full max-w-sm rounded-[2rem] shadow-2xl border border-gray-100 overflow-hidden animate-slide-up">
                        <div className="p-8 text-center">
                            <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
                                <svg className="w-8 h-8 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                            </div>
                            <h3 className="text-xl font-black text-gray-900 mb-2">Delete Request?</h3>
                            <p className="text-gray-500 text-sm mb-8 font-medium">This action cannot be undone. Are you sure you want to remove this record?</p>
                            <div className="flex flex-col space-y-3">
                                <button
                                    onClick={handleDelete}
                                    disabled={isDeleting}
                                    className={`py-3 bg-red-600 text-white font-bold rounded-xl shadow-lg hover:shadow-2xl transition-all duration-300 transform active:scale-95 ${isDeleting ? 'opacity-70' : ''}`}
                                >
                                    {isDeleting ? 'Deleting...' : 'Yes, Delete'}
                                </button>
                                <button
                                    onClick={() => setIsDeleteModalOpen(false)}
                                    className="py-3 bg-gray-100 text-gray-600 font-bold rounded-xl hover:bg-gray-200 transition-all duration-300"
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ViewResponses;
