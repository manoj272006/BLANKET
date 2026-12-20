import apiClient from './client';

const unwrap = (res) => res.data?.data;
const unwrapWithMeta = (res) => ({ data: res.data?.data ?? [], meta: res.data?.meta ?? {} });

// Public
export const getHealth = () => apiClient.get('/health').then(unwrap);
export const getPublicStats = () => apiClient.get('/public/stats').then(unwrap);

// Auth
export const registerUser = (payload) => apiClient.post('/auth/register', payload).then(unwrap);
export const loginUser = (payload) => apiClient.post('/auth/login', payload).then(unwrap);
export const getMe = () => apiClient.get('/auth/me').then(unwrap);
export const updateMe = (payload) => apiClient.patch('/auth/me', payload).then(unwrap);

// Donations
export const createDonationUploadUrl = (payload) => apiClient.post('/donations/upload-url', payload).then(unwrap);
export const createDonation = (payload) => apiClient.post('/donations', payload).then(unwrap);
export const listDonations = (params = {}) => apiClient.get('/donations', { params }).then(unwrapWithMeta);
export const getDonation = (id) => apiClient.get(`/donations/${id}`).then(unwrap);
export const updateDonationStatus = (id, payload) => apiClient.patch(`/donations/${id}/status`, payload).then(unwrap);

// Shelters
export const createShelter = (payload) => apiClient.post('/shelters', payload).then(unwrap);
export const listShelters = (params = {}) => apiClient.get('/shelters', { params }).then(unwrapWithMeta);
export const getShelter = (id) => apiClient.get(`/shelters/${id}`).then(unwrap);
export const updateShelter = (id, payload) => apiClient.patch(`/shelters/${id}`, payload).then(unwrap);

// Supply Requests
export const createSupplyRequest = (payload) => apiClient.post('/requests', payload).then(unwrap);
export const listSupplyRequests = (params = {}) => apiClient.get('/requests', { params }).then(unwrapWithMeta);
export const getSupplyRequest = (id) => apiClient.get(`/requests/${id}`).then(unwrap);
export const updateSupplyRequest = (id, payload) => apiClient.patch(`/requests/${id}`, payload).then(unwrap);
export const updateSupplyRequestStatus = (id, payload) => apiClient.patch(`/requests/${id}/status`, payload).then(unwrap);
export const allocateSupplyRequest = (id, payload) => apiClient.post(`/requests/${id}/allocate`, payload).then(unwrap);

// Inventory
export const listInventory = (params = {}) => apiClient.get('/inventory', { params }).then(unwrapWithMeta);
export const createInventory = (payload) => apiClient.post('/inventory', payload).then(unwrap);
export const updateInventory = (id, payload) => apiClient.patch(`/inventory/${id}`, payload).then(unwrap);

// Volunteer Tasks
export const listTasks = (params = {}) => apiClient.get('/tasks', { params }).then(unwrapWithMeta);
export const getTask = (id) => apiClient.get(`/tasks/${id}`).then(unwrap);
export const createTask = (payload) => apiClient.post('/tasks', payload).then(unwrap);
export const createTaskProofUploadUrl = (id, payload) => apiClient.post(`/tasks/${id}/upload-url`, payload).then(unwrap);
export const claimTask = (id) => apiClient.post(`/tasks/${id}/claim`).then(unwrap);
export const updateTaskStatus = (id, payload) => apiClient.patch(`/tasks/${id}/status`, payload).then(unwrap);

// Deliveries
export const listDeliveries = (params = {}) => apiClient.get('/deliveries', { params }).then(unwrapWithMeta);
export const getDelivery = (id) => apiClient.get(`/deliveries/${id}`).then(unwrap);
export const updateDeliveryStatus = (id, payload) => apiClient.patch(`/deliveries/${id}/status`, payload).then(unwrap);
export const sendThankYouMessage = (id, payload) => apiClient.post(`/deliveries/${id}/thank-you`, payload).then(unwrap);

// Notifications & Messages
export const listNotifications = () => apiClient.get('/notifications').then(unwrap);
export const markNotificationsRead = () => apiClient.post('/notifications/read').then(unwrap);
export const replyToShelter = (donationId, payload) => apiClient.post(`/donations/${donationId}/reply`, payload).then(unwrap);

// Admin
export const getAdminDashboard = () => apiClient.get('/admin/dashboard').then(unwrap);
export const getAdminAnalytics = () => apiClient.get('/admin/analytics').then(unwrap);
export const getAdminUsers = (params = {}) => apiClient.get('/admin/users', { params }).then(unwrapWithMeta);
export const updateAdminUser = (id, payload) => apiClient.patch(`/admin/users/${id}`, payload).then(unwrap);
export const getAdminActivity = (params = {}) => apiClient.get('/admin/activity', { params }).then(unwrapWithMeta);
