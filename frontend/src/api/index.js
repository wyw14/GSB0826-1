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

export const transfersApi = {
  create: (itemId, data) => api.post(`/items/${itemId}/transfers`, data),
  listForItem: (itemId) => api.get(`/items/${itemId}/transfers`),
  custodyRecords: (itemId) => api.get(`/items/${itemId}/custody-records`),
  accept: (id, data) => api.post(`/transfers/${id}/accept`, data),
  reject: (id, data) => api.post(`/transfers/${id}/reject`, data),
  cancel: (id, data) => api.post(`/transfers/${id}/cancel`, data)
};

export const timelineApi = {
  getAll: () => api.get('/timeline')
};

export const statsApi = {
  get: () => api.get('/stats')
};

export default api;
