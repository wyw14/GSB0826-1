<template>
  <div class="dashboard">
    <h2 class="page-title">数字家族记忆库</h2>

    <el-row :gutter="20" class="stats-row">
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-icon icon-purple">
            <el-icon :size="32"><Picture /></el-icon>
          </div>
          <div class="stat-info">
            <div class="stat-label">物品总数</div>
            <div class="stat-value">{{ stats.items || 0 }}</div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-icon icon-blue">
            <el-icon :size="32"><User /></el-icon>
          </div>
          <div class="stat-info">
            <div class="stat-label">家庭成员</div>
            <div class="stat-value">{{ stats.family || 0 }}</div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-icon icon-green">
            <el-icon :size="32"><Money /></el-icon>
          </div>
          <div class="stat-info">
            <div class="stat-label">总估值</div>
            <div class="stat-value">¥{{ formatNumber(stats.totalValue || 0) }}</div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="6">
        <el-card shadow="hover" class="stat-card">
          <div class="stat-icon icon-orange">
            <el-icon :size="32"><Star /></el-icon>
          </div>
          <div class="stat-info">
            <div class="stat-label">平均情感价值</div>
            <div class="stat-value">{{ stats.avgEmotionalValue || 0 }} / 5</div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="20" class="charts-row">
      <el-col :span="12">
        <el-card shadow="hover" class="chart-card">
          <template #header>
            <div class="card-header">
              <span>物品分类统计</span>
            </div>
          </template>
          <v-chart :option="categoryOption" style="height: 300px;" />
        </el-card>
      </el-col>
      <el-col :span="12">
        <el-card shadow="hover" class="chart-card">
          <template #header>
            <div class="card-header">
              <span>近期动态</span>
            </div>
          </template>
          <el-timeline class="mini-timeline">
            <el-timeline-item
              v-for="event in recentEvents"
              :key="event.id"
              :timestamp="event.date"
              :type="getEventType(event.type)"
            >
              {{ event.title }}
            </el-timeline-item>
          </el-timeline>
        </el-card>
      </el-col>
    </el-row>

    <el-row :gutter="20" class="recent-row">
      <el-col :span="24">
        <el-card shadow="hover">
          <template #header>
            <div class="card-header">
              <span>珍贵物品展示</span>
              <el-button type="primary" link @click="$router.push('/items')">查看全部</el-button>
            </div>
          </template>
          <el-row :gutter="20">
            <el-col :span="6" v-for="item in preciousItems" :key="item.id">
              <div class="precious-item" @click="viewItem(item.id)">
                <div class="item-photo">
                  <img v-if="item.photos && item.photos[0]" :src="item.photos[0]" :alt="item.name" />
                  <el-icon v-else :size="48" color="#ccc"><Picture /></el-icon>
                </div>
                <div class="item-info">
                  <div class="item-name">{{ item.name }}</div>
                  <div class="item-category">{{ item.category }}</div>
                  <el-rate v-model="item.emotionalValue" disabled size="small" />
                </div>
              </div>
            </el-col>
          </el-row>
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import VChart from 'vue-echarts';
import { use } from 'echarts/core';
import { PieChart } from 'echarts/charts';
import { TooltipComponent, LegendComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { statsApi, timelineApi, itemsApi } from '@/api';

use([PieChart, TooltipComponent, LegendComponent, CanvasRenderer]);

const router = useRouter();
const stats = ref({});
const recentEvents = ref([]);
const preciousItems = ref([]);

const categoryOption = ref({
  tooltip: { trigger: 'item' },
  legend: { bottom: '0' },
  series: [{
    type: 'pie',
    radius: ['40%', '70%'],
    avoidLabelOverlap: false,
    itemStyle: {
      borderRadius: 10,
      borderColor: '#fff',
      borderWidth: 2
    },
    data: []
  }]
});

function formatNumber(num) {
  return num.toLocaleString();
}

function getEventType(type) {
  const map = { item: 'primary', log: 'danger', valuation: 'success', family: 'warning' };
  return map[type] || '';
}

function viewItem(id) {
  router.push(`/items/${id}`);
}

async function loadData() {
  try {
    const [statsRes, timelineRes, itemsRes] = await Promise.all([
      statsApi.get(),
      timelineApi.getAll(),
      itemsApi.getAll()
    ]);
    stats.value = statsRes.data;

    const categoryData = Object.entries(stats.value.categoryStats || {}).map(([name, value]) => ({ name, value }));
    categoryOption.value.series[0].data = categoryData;

    recentEvents.value = timelineRes.data.slice(-5).reverse();
    preciousItems.value = itemsRes.data
      .sort((a, b) => b.emotionalValue - a.emotionalValue)
      .slice(0, 4);
  } catch (e) {
    ElMessage.error('加载数据失败');
  }
}

onMounted(loadData);
</script>

<style scoped>
.dashboard {
  padding: 20px;
}
.page-title {
  margin-bottom: 20px;
  color: #303133;
}
.stats-row {
  margin-bottom: 20px;
}
.stat-card {
  display: flex;
  align-items: center;
  gap: 20px;
}
.stat-icon {
  width: 60px;
  height: 60px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.icon-purple { background: linear-gradient(135deg, #667eea, #764ba2); }
.icon-blue { background: linear-gradient(135deg, #4facfe, #00f2fe); }
.icon-green { background: linear-gradient(135deg, #43e97b, #38f9d7); }
.icon-orange { background: linear-gradient(135deg, #fa709a, #fee140); }
.stat-label {
  font-size: 14px;
  color: #909399;
  margin-bottom: 4px;
}
.stat-value {
  font-size: 24px;
  font-weight: 600;
  color: #303133;
}
.charts-row {
  margin-bottom: 20px;
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
}
.mini-timeline {
  padding: 0;
}
.precious-item {
  cursor: pointer;
  transition: transform 0.2s;
}
.precious-item:hover {
  transform: translateY(-4px);
}
.item-photo {
  width: 100%;
  height: 160px;
  border-radius: 8px;
  overflow: hidden;
  background: #f5f7fa;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 10px;
}
.item-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.item-name {
  font-weight: 600;
  color: #303133;
  margin-bottom: 4px;
}
.item-category {
  font-size: 13px;
  color: #909399;
  margin-bottom: 4px;
}
</style>
