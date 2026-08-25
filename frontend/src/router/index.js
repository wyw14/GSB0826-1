import { createRouter, createWebHashHistory } from 'vue-router';

const routes = [
  {
    path: '/',
    name: 'Dashboard',
    component: () => import('@/views/Dashboard.vue')
  },
  {
    path: '/items',
    name: 'Items',
    component: () => import('@/views/Items.vue')
  },
  {
    path: '/items/:id',
    name: 'ItemDetail',
    component: () => import('@/views/ItemDetail.vue')
  },
  {
    path: '/family',
    name: 'Family',
    component: () => import('@/views/Family.vue')
  },
  {
    path: '/timeline',
    name: 'Timeline',
    component: () => import('@/views/Timeline.vue')
  },
  {
    path: '/reminders',
    name: 'Reminders',
    component: () => import('@/views/Reminders.vue')
  }
];

const router = createRouter({
  history: createWebHashHistory(),
  routes
});

export default router;
