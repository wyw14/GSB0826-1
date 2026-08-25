<template>
  <div class="reminders-page">
    <div class="page-header">
      <h2 class="page-title">提醒事项</h2>
      <div class="header-actions">
        <el-button @click="generateYearly">
          <el-icon><Calendar /></el-icon>
          生成年度盘点
        </el-button>
        <el-button type="primary" @click="showAddDialog">
          <el-icon><Plus /></el-icon>
          添加提醒
        </el-button>
      </div>
    </div>

    <el-row :gutter="20">
      <el-col :span="8">
        <el-card shadow="hover" class="stat-card pending">
          <div class="stat-icon">
            <el-icon :size="32"><Clock /></el-icon>
          </div>
          <div class="stat-info">
            <div class="stat-label">待处理</div>
            <div class="stat-value">{{ pendingCount }}</div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="8">
        <el-card shadow="hover" class="stat-card today">
          <div class="stat-icon">
            <el-icon :size="32"><Calendar /></el-icon>
          </div>
          <div class="stat-info">
            <div class="stat-label">今日到期</div>
            <div class="stat-value">{{ todayCount }}</div>
          </div>
        </el-card>
      </el-col>
      <el-col :span="8">
        <el-card shadow="hover" class="stat-card completed">
          <div class="stat-icon">
            <el-icon :size="32"><CircleCheck /></el-icon>
          </div>
          <div class="stat-info">
            <div class="stat-label">已完成</div>
            <div class="stat-value">{{ completedCount }}</div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-card shadow="hover" style="margin-top: 20px;">
      <template #header>
        <div class="card-header">
          <span>所有提醒</span>
          <el-radio-group v-model="filterStatus" size="small">
            <el-radio-button value="all">全部</el-radio-button>
            <el-radio-button value="pending">待处理</el-radio-button>
            <el-radio-button value="completed">已完成</el-radio-button>
          </el-radio-group>
        </div>
      </template>

      <el-table :data="filteredReminders" empty-text="暂无提醒事项">
        <el-table-column label="类型" width="100">
          <template #default="{ row }">
            <el-tag :type="getTypeColor(row.type)" size="small">{{ row.type }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="title" label="标题" min-width="200" />
        <el-table-column prop="description" label="描述" min-width="300" show-overflow-tooltip />
        <el-table-column label="到期日期" width="120">
          <template #default="{ row }">
            <span :class="{ overdue: isOverdue(row) }">{{ row.dueDate || '-' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="重复" width="100">
          <template #default="{ row }">
            <el-tag type="info" size="small" v-if="row.repeatInterval">{{ getRepeatText(row.repeatInterval) }}</el-tag>
            <span v-else class="muted">-</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.completed ? 'success' : 'warning'" size="small">
              {{ row.completed ? '已完成' : '待处理' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="180">
          <template #default="{ row }">
            <el-button
              v-if="!row.completed"
              size="small"
              type="success"
              text
              @click="markComplete(row)"
            >
              标记完成
            </el-button>
            <el-button size="small" type="danger" text @click="deleteReminder(row)">
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-dialog v-model="dialogVisible" title="添加提醒" width="500px">
      <el-form :model="form" :rules="rules" ref="formRef" label-width="100px">
        <el-form-item label="类型" prop="type">
          <el-select v-model="form.type" style="width: 100%;">
            <el-option label="盘点" value="盘点" />
            <el-option label="保养" value="保养" />
            <el-option label="保险续保" value="保险续保" />
            <el-option label="维修" value="维修" />
            <el-option label="检查" value="检查" />
            <el-option label="其他" value="其他" />
          </el-select>
        </el-form-item>
        <el-form-item label="标题" prop="title">
          <el-input v-model="form.title" placeholder="提醒标题" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="到期日期" prop="dueDate">
          <el-date-picker v-model="form.dueDate" type="date" value-format="YYYY-MM-DD" style="width: 100%;" />
        </el-form-item>
        <el-form-item label="重复">
          <el-select v-model="form.repeatInterval" placeholder="不重复" clearable style="width: 100%;">
            <el-option label="每天" value="daily" />
            <el-option label="每周" value="weekly" />
            <el-option label="每月" value="monthly" />
            <el-option label="每年" value="yearly" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveReminder">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { remindersApi } from '@/api';

const reminders = ref([]);
const filterStatus = ref('all');
const dialogVisible = ref(false);
const formRef = ref(null);

const form = ref({
  type: '盘点',
  title: '',
  description: '',
  dueDate: '',
  repeatInterval: 'yearly'
});

const rules = {
  type: [{ required: true, message: '请选择类型', trigger: 'change' }],
  title: [{ required: true, message: '请输入标题', trigger: 'blur' }],
  dueDate: [{ required: true, message: '请选择日期', trigger: 'change' }]
};

const pendingCount = computed(() => reminders.value.filter(r => !r.completed).length);
const completedCount = computed(() => reminders.value.filter(r => r.completed).length);
const todayCount = computed(() => {
  const today = new Date().toISOString().split('T')[0];
  return reminders.value.filter(r => r.dueDate === today && !r.completed).length;
});

const filteredReminders = computed(() => {
  let result = [...reminders.value];
  if (filterStatus.value === 'pending') {
    result = result.filter(r => !r.completed);
  } else if (filterStatus.value === 'completed') {
    result = result.filter(r => r.completed);
  }
  return result.sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    return new Date(a.dueDate) - new Date(b.dueDate);
  });
});

function getTypeColor(type) {
  const map = { '盘点': 'primary', '保养': 'success', '保险续保': 'warning', '维修': 'danger', '检查': 'info', '其他': 'info' };
  return map[type] || '';
}

function getRepeatText(interval) {
  const map = { daily: '每天', weekly: '每周', monthly: '每月', yearly: '每年' };
  return map[interval] || interval;
}

function isOverdue(row) {
  if (row.completed || !row.dueDate) return false;
  return new Date(row.dueDate) < new Date(new Date().toDateString());
}

function showAddDialog() {
  form.value = {
    type: '盘点',
    title: '',
    description: '',
    dueDate: '',
    repeatInterval: 'yearly'
  };
  dialogVisible.value = true;
}

async function saveReminder() {
  await formRef.value.validate();
  try {
    await remindersApi.create(form.value);
    ElMessage.success('添加成功');
    dialogVisible.value = false;
    loadReminders();
  } catch (e) {
    ElMessage.error('保存失败');
  }
}

async function markComplete(row) {
  try {
    await remindersApi.update(row.id, { completed: true });
    ElMessage.success('已标记完成');
    loadReminders();
  } catch (e) {
    ElMessage.error('操作失败');
  }
}

async function deleteReminder(row) {
  try {
    await ElMessageBox.confirm(`确定要删除提醒 "${row.title}" 吗？`, '确认删除', { type: 'warning' });
    await remindersApi.delete(row.id);
    ElMessage.success('删除成功');
    loadReminders();
  } catch (e) {
    if (e !== 'cancel') ElMessage.error('删除失败');
  }
}

async function generateYearly() {
  try {
    const res = await remindersApi.generateYearly();
    ElMessage.success(res.data.message);
    loadReminders();
  } catch (e) {
    ElMessage.error(res.data?.message || '生成失败');
  }
}

async function loadReminders() {
  try {
    const res = await remindersApi.getAll();
    reminders.value = res.data;
  } catch (e) {
    ElMessage.error('加载提醒失败');
  }
}

onMounted(loadReminders);
</script>

<style scoped>
.reminders-page {
  padding: 20px;
}
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}
.page-title {
  margin: 0;
  color: #303133;
}
.header-actions {
  display: flex;
  gap: 10px;
}
.stat-card {
  display: flex;
  align-items: center;
  gap: 20px;
  border-left: 4px solid;
}
.stat-card.pending {
  border-left-color: #e6a23c;
}
.stat-card.today {
  border-left-color: #f56c6c;
}
.stat-card.completed {
  border-left-color: #67c23a;
}
.stat-icon {
  width: 56px;
  height: 56px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.pending .stat-icon { background: linear-gradient(135deg, #f6d365, #fda085); }
.today .stat-icon { background: linear-gradient(135deg, #fa709a, #fee140); }
.completed .stat-icon { background: linear-gradient(135deg, #43e97b, #38f9d7); }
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
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
}
.overdue {
  color: #f56c6c;
  font-weight: 600;
}
.muted {
  color: #c0c4cc;
}
</style>
