import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 10000
});

export const itemsApi = {
  getAll: () => api.get('/items'),
  getById: (id) => api.get(`/items/${id}`),
  create: (data) => api.post('/items', data),
  update: (id, data) => api.put(`/items/${id}`, data),
  delete: (id) => api.delete(`/items/${id}`),
  upload: (formData) => api.post('/items/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
};

export const transfersApi = {
  initiate: (itemId, fromUserId, toUserId) =>
    api.post(`/items/${itemId}/transfers`, { fromUserId, toUserId }),
  listForItem: (itemId) => api.get(`/items/${itemId}/transfers`),
  custodyHistory: (itemId) => api.get(`/items/${itemId}/custody-history`),
  pendingForItem: (itemId) => api.get(`/items/${itemId}/pending-transfer`),
  accept: (transferId, userId) => api.post(`/transfers/${transferId}/accept`, { userId }),
  reject: (transferId, userId) => api.post(`/transfers/${transferId}/reject`, { userId }),
  cancel: (transferId, userId) => api.post(`/transfers/${transferId}/cancel`, { userId })
};

export const familyApi = {
  getAll: () => api.get('/family'),
  getById: (id) => api.get(`/family/${id}`),
  create: (data) => api.post('/family', data),
  update: (id, data) => api.put(`/family/${id}`, data),
  delete: (id) => api.delete(`/family/${id}`)
};

export const logsApi = {
  getAll: (params) => api.get('/logs', { params }),
  create: (data) => api.post('/logs', data),
  update: (id, data) => api.put(`/logs/${id}`, data),
  delete: (id) => api.delete(`/logs/${id}`)
};

export const valuationsApi = {
  getAll: (params) => api.get('/valuations', { params }),
  create: (data) => api.post('/valuations', data),
  update: (id, data) => api.put(`/valuations/${id}`, data),
  delete: (id) => api.delete(`/valuations/${id}`)
};

export const remindersApi = {
  getAll: (params) => api.get('/reminders', { params }),
  create: (data) => api.post('/reminders', data),
  update: (id, data) => api.put(`/reminders/${id}`, data),
  delete: (id) => api.delete(`/reminders/${id}`),
  generateYearly: () => api.post('/reminders/generate-yearly')
};

export const timelineApi = {
  getAll: () => api.get('/timeline')
};

export const statsApi = {
  get: () => api.get('/stats')
};

export default api;
