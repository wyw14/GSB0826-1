<template>
  <div class="item-detail" v-if="item">
    <div class="detail-header">
      <el-button @click="$router.back()">
        <el-icon><ArrowLeft /></el-icon>
        返回
      </el-button>
      <div class="header-actions">
        <el-button type="primary" @click="editItem">
          <el-icon><Edit /></el-icon>
          编辑
        </el-button>
        <el-button type="danger" @click="deleteItem">
          <el-icon><Delete /></el-icon>
          删除
        </el-button>
      </div>
    </div>

    <el-row :gutter="20">
      <el-col :span="10">
        <el-card shadow="hover">
          <div class="photo-gallery">
            <div class="main-photo">
              <img v-if="item.photos && item.photos[0]" :src="item.photos[0]" :alt="item.name" />
              <el-icon v-else :size="120" color="#ddd"><Picture /></el-icon>
            </div>
            <div class="thumbnails" v-if="item.photos && item.photos.length > 1">
              <div
                v-for="(photo, index) in item.photos"
                :key="index"
                class="thumbnail"
                :class="{ active: activePhoto === index }"
                @click="activePhoto = index"
              >
                <img :src="photo" />
              </div>
            </div>
          </div>
        </el-card>

        <el-card shadow="hover" style="margin-top: 20px;">
          <template #header>
            <div class="card-title">
              <el-icon><InfoFilled /></el-icon>
              基本信息
            </div>
          </template>
          <el-descriptions :column="1" border>
            <el-descriptions-item label="名称">{{ item.name }}</el-descriptions-item>
            <el-descriptions-item label="分类">{{ item.category }}</el-descriptions-item>
            <el-descriptions-item label="状态">
              <el-tag :type="getStatusType(item.status)">{{ item.status }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="存放位置">{{ item.location || '未设置' }}</el-descriptions-item>
            <el-descriptions-item label="购买时间">{{ item.purchaseDate || '未知' }}</el-descriptions-item>
            <el-descriptions-item label="购买价格">{{ item.price ? '¥' + item.price : '未知' }}</el-descriptions-item>
            <el-descriptions-item label="情感价值">
              <el-rate v-model="item.emotionalValue" disabled show-text :texts="['无', '一般', '重要', '珍贵', '传家之宝']" />
            </el-descriptions-item>
            <el-descriptions-item label="标签">
              <el-tag v-for="tag in item.tags" :key="tag" style="margin-right: 5px;">{{ tag }}</el-tag>
            </el-descriptions-item>
          </el-descriptions>
        </el-card>
      </el-col>

      <el-col :span="14">
        <el-card shadow="hover">
          <h1 class="item-title">{{ item.name }}</h1>
          <div class="item-subtitle">
            <el-tag style="margin-right: 10px;">{{ item.category }}</el-tag>
            <el-tag :type="getStatusType(item.status)" style="margin-right: 10px;">{{ item.status }}</el-tag>
            <el-rate v-model="item.emotionalValue" disabled size="small" />
          </div>

          <div class="section">
            <h3><el-icon><Document /></el-icon> 物品描述</h3>
            <p>{{ item.description || '暂无描述' }}</p>
          </div>

          <div class="section">
            <h3><el-icon><Reading /></el-icon> 来源故事</h3>
            <p>{{ item.sourceStory || '暂无故事记录' }}</p>
          </div>

          <el-row :gutter="20" class="relations-row">
            <el-col :span="8">
              <div class="relation-card">
                <div class="relation-label">赠送者</div>
                <div class="relation-value" v-if="item.giver">
                  <el-avatar :size="40" style="background: #667eea;">{{ item.giver.name.charAt(0) }}</el-avatar>
                  <div>
                    <div class="name">{{ item.giver.name }}</div>
                    <div class="relation">{{ item.giver.relation }}</div>
                  </div>
                </div>
                <div class="relation-value no-data" v-else>未设置</div>
              </div>
            </el-col>
            <el-col :span="8">
              <div class="relation-card custodian-card">
                <div class="relation-label">
                  当前保管人
                  <el-tag v-if="item.pendingTransfer && item.pendingTransfer.status === 'pending'" type="warning" size="small">转移中</el-tag>
                </div>
                <div class="relation-value" v-if="item.receiver">
                  <el-avatar :size="40" style="background: #409eff;">{{ item.receiver.name.charAt(0) }}</el-avatar>
                  <div>
                    <div class="name">{{ item.receiver.name }}</div>
                    <div class="relation">{{ item.receiver.relation }}</div>
                  </div>
                </div>
                <div class="relation-value no-data" v-else>未设置</div>
              </div>
            </el-col>
            <el-col :span="8">
              <div class="relation-card">
                <div class="relation-label">传承继承人</div>
                <div class="relation-value" v-if="item.inheritor">
                  <el-avatar :size="40" style="background: #e6a23c;">{{ item.inheritor.name.charAt(0) }}</el-avatar>
                  <div>
                    <div class="name">{{ item.inheritor.name }}</div>
                    <div class="relation">{{ item.inheritor.relation }}</div>
                  </div>
                </div>
                <div class="relation-value no-data" v-else>未设置</div>
              </div>
            </el-col>
          </el-row>

          <div class="section" v-if="item.inheritanceNote">
            <h3><el-icon><EditPen /></el-icon> 传承说明</h3>
            <p>{{ item.inheritanceNote }}</p>
          </div>
        </el-card>

        <el-card shadow="hover" style="margin-top: 20px;">
          <template #header>
            <div class="card-header">
              <span><el-icon><Switch /></el-icon> 保管权转移</span>
            </div>
          </template>

          <div class="transfer-section">
            <div class="current-user-row">
              <span class="label">当前操作身份：</span>
              <el-select v-model="currentUserId" placeholder="选择您的身份" size="small" style="width: 200px;">
                <el-option
                  v-for="m in aliveFamilyMembers"
                  :key="m.id"
                  :label="`${m.name} (${m.relation})`"
                  :value="m.id"
                />
              </el-select>
            </div>

            <div v-if="item.pendingTransfer && item.pendingTransfer.status === 'pending'" class="pending-transfer">
              <el-alert type="warning" :closable="false" show-icon>
                <template #title>
                  <div class="pending-info">
                    <span>
                      <strong>{{ item.pendingTransfer.fromUser?.name }}</strong>
                      发起向
                      <strong>{{ item.pendingTransfer.toUser?.name }}</strong>
                      的保管权转移申请
                    </span>
                    <span class="pending-time">{{ formatTime(item.pendingTransfer.createdAt) }}</span>
                  </div>
                </template>
              </el-alert>
              <div class="pending-actions" v-if="currentUserId">
                <el-button
                  v-if="currentUserId === item.pendingTransfer.toUserId"
                  type="success"
                  size="small"
                  @click="handleAccept"
                >
                  接受
                </el-button>
                <el-button
                  v-if="currentUserId === item.pendingTransfer.toUserId"
                  type="danger"
                  size="small"
                  @click="handleReject"
                >
                  拒绝
                </el-button>
                <el-button
                  v-if="currentUserId === item.pendingTransfer.fromUserId"
                  size="small"
                  @click="handleCancel"
                >
                  撤销申请
                </el-button>
              </div>
            </div>

            <div v-else class="initiate-transfer">
              <el-button
                type="primary"
                size="small"
                :disabled="!currentUserId || !item.receiver || currentUserId !== item.receiverId"
                @click="showTransferDialog"
              >
                发起保管权转移
              </el-button>
              <span v-if="!currentUserId" class="hint">请先选择操作身份</span>
              <span v-else-if="!item.receiver" class="hint">物品暂无保管人</span>
              <span v-else-if="currentUserId !== item.receiverId" class="hint">只有当前保管人可以发起转移</span>
            </div>
          </div>
        </el-card>

        <el-card shadow="hover" style="margin-top: 20px;">
          <template #header>
            <div class="card-header">
              <span><el-icon><Sort /></el-icon> 保管权流转记录</span>
            </div>
          </template>
          <el-timeline v-if="item.custodyHistory && item.custodyHistory.length > 0">
            <el-timeline-item
              v-for="record in item.custodyHistory"
              :key="record.id"
              :timestamp="formatTime(record.date)"
              placement="top"
              type="primary"
            >
              <div class="custody-record">
                <el-avatar :size="28" style="background: #667eea; margin-right: 8px;">
                  {{ record.fromUser?.name?.charAt(0) || '?' }}
                </el-avatar>
                <span class="arrow">→</span>
                <el-avatar :size="28" style="background: #409eff; margin: 0 8px;">
                  {{ record.toUser?.name?.charAt(0) || '?' }}
                </el-avatar>
                <span class="record-text">
                  <strong>{{ record.fromUser?.name || '未知' }}</strong>
                  转交
                  <strong>{{ record.toUser?.name || '未知' }}</strong>
                </span>
              </div>
            </el-timeline-item>
          </el-timeline>
          <el-empty v-else description="暂无流转记录" :image-size="60" />
        </el-card>

        <el-card shadow="hover" style="margin-top: 20px;">
          <template #header>
            <div class="card-header">
              <span><el-icon><Money /></el-icon> 保险与估值记录</span>
              <el-button size="small" type="primary" @click="showValuationDialog">添加记录</el-button>
            </div>
          </template>
          <el-table :data="item.valuations" empty-text="暂无估值记录">
            <el-table-column prop="date" label="日期" width="120" />
            <el-table-column prop="type" label="类型" width="120" />
            <el-table-column label="估值" width="120">
              <template #default="{ row }">{{ row.currency }} {{ row.value }}</template>
            </el-table-column>
            <el-table-column prop="appraiser" label="评估方" width="120" />
            <el-table-column label="保险状态" width="100">
              <template #default="{ row }">
                <el-tag :type="row.insured ? 'success' : 'info'" size="small">{{ row.insured ? '已投保' : '未投保' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="notes" label="备注" />
          </el-table>
        </el-card>

        <el-card shadow="hover" style="margin-top: 20px;">
          <template #header>
            <div class="card-header">
              <span><el-icon><Warning /></el-icon> 丢失/损坏日志</span>
              <el-button size="small" type="primary" @click="showLogDialog">记录事件</el-button>
            </div>
          </template>
          <el-table :data="item.logs" empty-text="暂无事件记录">
            <el-table-column prop="date" label="日期" width="120" />
            <el-table-column prop="type" label="类型" width="120">
              <template #default="{ row }">
                <el-tag :type="getLogType(row.type)" size="small">{{ row.type }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="严重程度" width="100">
              <template #default="{ row }">
                <el-tag :type="getSeverityType(row.severity)" size="small">{{ row.severity }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="description" label="描述" />
            <el-table-column prop="reportedBy" label="记录人" width="100" />
            <el-table-column label="状态" width="80">
              <template #default="{ row }">
                <el-tag :type="row.resolved ? 'success' : 'warning'" size="small">{{ row.resolved ? '已解决' : '待处理' }}</el-tag>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>
    </el-row>

    <el-dialog v-model="transferDialogVisible" title="发起保管权转移" width="450px">
      <el-form label-width="100px">
        <el-form-item label="当前保管人">
          <span v-if="item.receiver">{{ item.receiver.name }} ({{ item.receiver.relation }})</span>
          <span v-else>未设置</span>
        </el-form-item>
        <el-form-item label="转移给">
          <el-select v-model="transferToUserId" placeholder="选择接收家庭成员" style="width: 100%;">
            <el-option
              v-for="m in transferableMembers"
              :key="m.id"
              :label="`${m.name} (${m.relation})`"
              :value="m.id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="transferDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleInitiate" :loading="transferLoading">确认发起</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="valuationDialogVisible" title="添加估值记录" width="500px">
      <el-form :model="valuationForm" label-width="100px">
        <el-form-item label="估值日期">
          <el-date-picker v-model="valuationForm.date" type="date" value-format="YYYY-MM-DD" style="width: 100%;" />
        </el-form-item>
        <el-form-item label="估值类型">
          <el-select v-model="valuationForm.type" style="width: 100%;">
            <el-option label="市场估值" value="市场估值" />
            <el-option label="保险估值" value="保险估值" />
            <el-option label="专家鉴定" value="专家鉴定" />
            <el-option label="购买原价" value="购买原价" />
          </el-select>
        </el-form-item>
        <el-form-item label="估值金额">
          <el-input-number v-model="valuationForm.value" :min="0" style="width: 100%;" />
        </el-form-item>
        <el-form-item label="币种">
          <el-select v-model="valuationForm.currency" style="width: 100%;">
            <el-option label="人民币 CNY" value="CNY" />
            <el-option label="美元 USD" value="USD" />
            <el-option label="欧元 EUR" value="EUR" />
          </el-select>
        </el-form-item>
        <el-form-item label="评估方">
          <el-input v-model="valuationForm.appraiser" />
        </el-form-item>
        <el-form-item label="是否投保">
          <el-switch v-model="valuationForm.insured" />
        </el-form-item>
        <el-form-item label="保险公司" v-if="valuationForm.insured">
          <el-input v-model="valuationForm.insuranceCompany" />
        </el-form-item>
        <el-form-item label="保单号" v-if="valuationForm.insured">
          <el-input v-model="valuationForm.policyNumber" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="valuationForm.notes" type="textarea" :rows="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="valuationDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveValuation">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="logDialogVisible" title="记录事件" width="500px">
      <el-form :model="logForm" label-width="100px">
        <el-form-item label="事件类型">
          <el-select v-model="logForm.type" style="width: 100%;">
            <el-option label="丢失" value="丢失" />
            <el-option label="损坏" value="损坏" />
            <el-option label="维修" value="维修" />
            <el-option label="借出" value="借出" />
            <el-option label="归还" value="归还" />
            <el-option label="其他" value="其他" />
          </el-select>
        </el-form-item>
        <el-form-item label="日期">
          <el-date-picker v-model="logForm.date" type="date" value-format="YYYY-MM-DD" style="width: 100%;" />
        </el-form-item>
        <el-form-item label="严重程度">
          <el-select v-model="logForm.severity" style="width: 100%;">
            <el-option label="轻微" value="轻微" />
            <el-option label="一般" value="一般" />
            <el-option label="严重" value="严重" />
            <el-option label="致命" value="致命" />
          </el-select>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="logForm.description" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="记录人">
          <el-input v-model="logForm.reportedBy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="logDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveLog">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { itemsApi, valuationsApi, logsApi, familyApi, transfersApi } from '@/api';

const route = useRoute();
const router = useRouter();
const itemId = route.params.id;
const item = ref(null);
const familyMembers = ref([]);
const activePhoto = ref(0);
const valuationDialogVisible = ref(false);
const logDialogVisible = ref(false);
const transferDialogVisible = ref(false);
const transferToUserId = ref(null);
const transferLoading = ref(false);
const currentUserId = ref(null);

const valuationForm = ref({
  itemId: itemId,
  date: new Date().toISOString().split('T')[0],
  type: '市场估值',
  value: 0,
  currency: 'CNY',
  appraiser: '',
  insured: false,
  insuranceCompany: '',
  policyNumber: '',
  premium: 0,
  notes: ''
});

const logForm = ref({
  itemId: itemId,
  type: '其他',
  date: new Date().toISOString().split('T')[0],
  description: '',
  reportedBy: '',
  severity: '一般',
  resolved: false
});

const aliveFamilyMembers = computed(() => {
  return familyMembers.value.filter(m => m.isAlive !== false);
});

const transferableMembers = computed(() => {
  if (!item.value || !item.value.receiverId) return [];
  return aliveFamilyMembers.value.filter(m => m.id !== item.value.receiverId);
});

function getStatusType(status) {
  const map = { '正常': 'success', '使用中': 'primary', '存放中': 'info', '已借出': 'warning', '已损坏': 'danger', '已丢失': 'info' };
  return map[status] || '';
}

function getLogType(type) {
  const map = { '丢失': 'danger', '损坏': 'danger', '维修': 'warning', '借出': 'warning', '归还': 'success', '其他': 'info' };
  return map[type] || '';
}

function getSeverityType(severity) {
  const map = { '轻微': 'info', '一般': 'warning', '严重': 'danger', '致命': 'danger' };
  return map[severity] || '';
}

function formatTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function editItem() {
  ElMessage.info('请返回物品列表页进行编辑');
  router.push('/items');
}

async function deleteItem() {
  try {
    await ElMessageBox.confirm('确定要删除这件物品吗？相关的日志和估值记录也会被删除。', '确认删除', { type: 'warning' });
    await itemsApi.delete(itemId);
    ElMessage.success('删除成功');
    router.push('/items');
  } catch (e) {
    if (e !== 'cancel') ElMessage.error('删除失败');
  }
}

function showValuationDialog() {
  valuationDialogVisible.value = true;
}

async function saveValuation() {
  try {
    await valuationsApi.create({ ...valuationForm.value });
    ElMessage.success('保存成功');
    valuationDialogVisible.value = false;
    loadItem();
  } catch (e) {
    ElMessage.error('保存失败');
  }
}

function showLogDialog() {
  logDialogVisible.value = true;
}

async function saveLog() {
  try {
    await logsApi.create({ ...logForm.value });
    ElMessage.success('保存成功');
    logDialogVisible.value = false;
    loadItem();
  } catch (e) {
    ElMessage.error('保存失败');
  }
}

function showTransferDialog() {
  transferToUserId.value = null;
  transferDialogVisible.value = true;
}

async function handleInitiate() {
  if (!transferToUserId.value) {
    ElMessage.warning('请选择接收成员');
    return;
  }
  if (!currentUserId.value) {
    ElMessage.warning('请先选择操作身份');
    return;
  }
  transferLoading.value = true;
  try {
    await transfersApi.initiate(itemId, currentUserId.value, transferToUserId.value);
    ElMessage.success('转移申请已发起');
    transferDialogVisible.value = false;
    await loadItem();
  } catch (e) {
    const msg = e.response?.data?.error || '发起转移失败';
    ElMessage.error(msg);
  } finally {
    transferLoading.value = false;
  }
}

async function handleAccept() {
  try {
    await ElMessageBox.confirm('确定接受该保管权转移吗？接受后物品保管人将更新。', '确认接受', { type: 'info' });
    await transfersApi.accept(item.value.pendingTransfer.id, currentUserId.value);
    ElMessage.success('已接受转移，保管人已更新');
    await loadItem();
  } catch (e) {
    if (e !== 'cancel') {
      const msg = e.response?.data?.error || '操作失败';
      ElMessage.error(msg);
    }
  }
}

async function handleReject() {
  try {
    await ElMessageBox.confirm('确定拒绝该保管权转移吗？', '确认拒绝', { type: 'warning' });
    await transfersApi.reject(item.value.pendingTransfer.id, currentUserId.value);
    ElMessage.success('已拒绝转移申请');
    await loadItem();
  } catch (e) {
    if (e !== 'cancel') {
      const msg = e.response?.data?.error || '操作失败';
      ElMessage.error(msg);
    }
  }
}

async function handleCancel() {
  try {
    await ElMessageBox.confirm('确定撤销该转移申请吗？', '确认撤销', { type: 'warning' });
    await transfersApi.cancel(item.value.pendingTransfer.id, currentUserId.value);
    ElMessage.success('已撤销转移申请');
    await loadItem();
  } catch (e) {
    if (e !== 'cancel') {
      const msg = e.response?.data?.error || '操作失败';
      ElMessage.error(msg);
    }
  }
}

async function loadItem() {
  try {
    const res = await itemsApi.getById(itemId);
    item.value = res.data;
  } catch (e) {
    ElMessage.error('加载物品详情失败');
  }
}

async function loadFamily() {
  try {
    const res = await familyApi.getAll();
    familyMembers.value = res.data;
  } catch (e) {
    ElMessage.error('加载家庭成员失败');
  }
}

onMounted(() => {
  loadItem();
  loadFamily();
});
</script>

<style scoped>
.item-detail {
  padding: 20px;
}
.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}
.header-actions {
  display: flex;
  gap: 10px;
}
.photo-gallery {
  text-align: center;
}
.main-photo {
  width: 100%;
  height: 300px;
  border-radius: 8px;
  overflow: hidden;
  background: #f5f7fa;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 15px;
}
.main-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.thumbnails {
  display: flex;
  gap: 10px;
  justify-content: center;
  flex-wrap: wrap;
}
.thumbnail {
  width: 60px;
  height: 60px;
  border-radius: 6px;
  overflow: hidden;
  border: 2px solid transparent;
  cursor: pointer;
}
.thumbnail.active {
  border-color: #667eea;
}
.thumbnail img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.card-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
}
.item-title {
  margin: 0 0 10px 0;
  font-size: 28px;
  color: #303133;
}
.item-subtitle {
  margin-bottom: 20px;
  display: flex;
  align-items: center;
}
.section {
  margin-top: 25px;
}
.section h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px 0;
  font-size: 16px;
  color: #303133;
}
.section p {
  margin: 0;
  color: #606266;
  line-height: 1.8;
  white-space: pre-wrap;
}
.relations-row {
  margin-top: 25px;
}
.relation-card {
  background: #f5f7fa;
  border-radius: 8px;
  padding: 15px;
}
.relation-card.custodian-card {
  border: 2px solid #409eff;
  background: #ecf5ff;
}
.relation-label {
  font-size: 13px;
  color: #909399;
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.relation-value {
  display: flex;
  align-items: center;
  gap: 12px;
}
.relation-value.no-data {
  color: #c0c4cc;
  justify-content: center;
  padding: 10px 0;
}
.relation-value .name {
  font-weight: 600;
  color: #303133;
}
.relation-value .relation {
  font-size: 12px;
  color: #909399;
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
}
.transfer-section {
  padding: 5px 0;
}
.current-user-row {
  display: flex;
  align-items: center;
  margin-bottom: 15px;
}
.current-user-row .label {
  font-size: 14px;
  color: #606266;
  margin-right: 10px;
}
.pending-transfer {
  background: #fdf6ec;
  border-radius: 8px;
  padding: 15px;
}
.pending-info {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
}
.pending-time {
  font-size: 12px;
  color: #909399;
}
.pending-actions {
  margin-top: 12px;
  display: flex;
  gap: 10px;
}
.initiate-transfer {
  display: flex;
  align-items: center;
  gap: 12px;
}
.hint {
  font-size: 12px;
  color: #909399;
}
.custody-record {
  display: flex;
  align-items: center;
}
.custody-record .arrow {
  font-size: 18px;
  color: #409eff;
  font-weight: bold;
}
.custody-record .record-text {
  font-size: 14px;
  color: #303133;
}
</style>
