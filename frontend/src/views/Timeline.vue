<template>
  <div class="timeline-page">
    <div class="page-header">
      <h2 class="page-title">家族时间轴</h2>
      <div class="filter-group">
        <el-checkbox-group v-model="filterTypes">
          <el-checkbox label="item" border>物品</el-checkbox>
          <el-checkbox label="log" border>事件</el-checkbox>
          <el-checkbox label="valuation" border>估值</el-checkbox>
          <el-checkbox label="family" border>家人</el-checkbox>
        </el-checkbox-group>
        <el-select v-model="filterYear" placeholder="按年份筛选" clearable style="width: 140px; margin-left: 15px;">
          <el-option v-for="year in availableYears" :key="year" :label="year" :value="year" />
        </el-select>
      </div>
    </div>

    <div v-if="filteredEvents.length === 0" class="empty-state">
      <el-empty description="暂无时间轴事件" />
    </div>

    <el-timeline v-else class="main-timeline">
      <el-timeline-item
        v-for="event in filteredEvents"
        :key="event.id"
        :timestamp="event.date"
        :type="getEventType(event)"
        :color="getEventColor(event)"
        size="large"
      >
        <el-card shadow="hover" class="event-card" @click="handleEventClick(event)">
          <div class="event-header">
            <div class="event-type-badge" :class="'type-' + event.type">
              <el-icon :size="14">{{ getEventIcon(event) }}</el-icon>
              <span>{{ getEventTypeName(event) }}</span>
            </div>
            <div class="event-date">{{ event.date }}</div>
          </div>

          <h3 class="event-title">{{ event.title }}</h3>
          <p class="event-desc">{{ event.description }}</p>

          <div class="event-content" v-if="event.type === 'item'">
            <div class="event-photos" v-if="event.photos && event.photos.length > 0">
              <img v-for="(photo, idx) in event.photos.slice(0, 3)" :key="idx" :src="photo" />
            </div>
            <div class="event-meta" v-if="event.item">
              <el-tag size="small" style="margin-right: 8px;">{{ event.item.category }}</el-tag>
              <el-rate v-model="event.item.emotionalValue" disabled size="small" />
            </div>
          </div>

          <div class="event-content" v-else-if="event.type === 'log'">
            <div class="log-meta">
              <el-tag :type="getSeverityType(event.severity)" size="small">{{ event.severity }}</el-tag>
            </div>
          </div>

          <div class="event-content" v-else-if="event.type === 'valuation'">
            <div class="valuation-amount">
              <el-icon><Money /></el-icon>
              <span>{{ event.value }}</span>
            </div>
          </div>

          <div class="event-content" v-else-if="event.type === 'family'">
            <div class="family-event" v-if="event.member">
              <el-avatar :size="36" style="background: #667eea;">
                {{ event.member.name.charAt(0) }}
              </el-avatar>
              <div>
                <div class="name">{{ event.member.name }}</div>
                <div class="relation">{{ event.member.relation }}</div>
              </div>
            </div>
          </div>

          <div class="event-footer">
            <span class="hint">点击查看详情</span>
          </div>
        </el-card>
      </el-timeline-item>
    </el-timeline>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { timelineApi } from '@/api';

const router = useRouter();
const events = ref([]);
const filterTypes = ref(['item', 'log', 'valuation', 'family']);
const filterYear = ref('');

const availableYears = computed(() => {
  const years = new Set();
  events.value.forEach(e => {
    if (e.date) {
      const year = e.date.split('-')[0];
      years.add(year);
    }
  });
  return Array.from(years).sort((a, b) => b - a);
});

const filteredEvents = computed(() => {
  return events.value.filter(event => {
    if (!filterTypes.value.includes(event.type)) return false;
    if (filterYear.value) {
      const eventYear = event.date ? event.date.split('-')[0] : '';
      if (eventYear !== filterYear.value) return false;
    }
    return true;
  }).reverse();
});

function getEventType(event) {
  const map = { item: 'primary', log: 'danger', valuation: 'success', family: 'warning' };
  return map[event.type] || '';
}

function getEventColor(event) {
  const map = { item: '#409eff', log: '#f56c6c', valuation: '#67c23a', family: '#e6a23c' };
  return map[event.type] || '#909399';
}

function getEventIcon(event) {
  const map = { item: 'Picture', log: 'Warning', valuation: 'Money', family: 'User' };
  return map[event.type] || 'InfoFilled';
}

function getEventTypeName(event) {
  const map = { item: '物品', log: '事件', valuation: '估值', family: '家人' };
  return map[event.type] || '';
}

function getSeverityType(severity) {
  const map = { '轻微': 'info', '一般': 'warning', '严重': 'danger', '致命': 'danger' };
  return map[severity] || '';
}

function handleEventClick(event) {
  if (event.type === 'item' && event.itemId) {
    router.push(`/items/${event.itemId}`);
  } else if (event.type === 'family' && event.memberId) {
    router.push('/family');
  } else if ((event.type === 'log' || event.type === 'valuation') && event.itemId) {
    router.push(`/items/${event.itemId}`);
  }
}

async function loadEvents() {
  try {
    const res = await timelineApi.getAll();
    events.value = res.data;
  } catch (e) {
    ElMessage.error('加载时间轴失败');
  }
}

onMounted(loadEvents);
</script>

<style scoped>
.timeline-page {
  padding: 20px;
}
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 30px;
  flex-wrap: wrap;
  gap: 15px;
}
.page-title {
  margin: 0;
  color: #303133;
}
.filter-group {
  display: flex;
  align-items: center;
}
.main-timeline {
  max-width: 800px;
  margin: 0 auto;
}
.event-card {
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
  margin-bottom: 5px;
}
.event-card:hover {
  transform: translateX(8px);
}
.event-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}
.event-type-badge {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 12px;
  color: #fff;
}
.type-item { background: linear-gradient(135deg, #4facfe, #00f2fe); }
.type-log { background: linear-gradient(135deg, #fa709a, #fee140); }
.type-valuation { background: linear-gradient(135deg, #43e97b, #38f9d7); }
.type-family { background: linear-gradient(135deg, #fa8c16, #fadb14); }
.event-date {
  font-size: 13px;
  color: #909399;
}
.event-title {
  margin: 0 0 8px 0;
  font-size: 18px;
  color: #303133;
}
.event-desc {
  margin: 0 0 12px 0;
  color: #606266;
  line-height: 1.6;
}
.event-content {
  margin-bottom: 12px;
}
.event-photos {
  display: flex;
  gap: 8px;
}
.event-photos img {
  width: 80px;
  height: 80px;
  border-radius: 6px;
  object-fit: cover;
}
.event-meta {
  display: flex;
  align-items: center;
  margin-top: 8px;
}
.log-meta {
  display: flex;
  align-items: center;
}
.valuation-amount {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 20px;
  font-weight: 600;
  color: #67c23a;
}
.family-event {
  display: flex;
  align-items: center;
  gap: 12px;
}
.family-event .name {
  font-weight: 600;
  color: #303133;
}
.family-event .relation {
  font-size: 12px;
  color: #909399;
}
.event-footer {
  text-align: right;
}
.hint {
  font-size: 12px;
  color: #c0c4cc;
}
.empty-state {
  padding: 60px 0;
}
</style>
