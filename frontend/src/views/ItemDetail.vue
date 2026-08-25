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
              <div class="relation-card">
                <div class="relation-label">接收者</div>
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

        <el-card shadow="hover" style="margin-top: 20px;" class="custody-card">
          <template #header>
            <div class="card-header">
              <span><el-icon><Switch /></el-icon> 保管权流转</span>
              <el-button
                size="small"
                type="primary"
                :disabled="!currentCustodian || !!pendingTransfer"
                @click="showTransferDialog"
              >发起转移</el-button>
            </div>
          </template>

          <div class="custodian-line">
            <span class="custodian-label">当前保管人：</span>
            <template v-if="currentCustodian">
              <el-avatar :size="32" style="background: #409eff;">{{ currentCustodian.name.charAt(0) }}</el-avatar>
              <span class="custodian-name">{{ currentCustodian.name }}</span>
              <span class="custodian-relation">{{ currentCustodian.relation }}</span>
            </template>
            <span v-else class="no-data">未设置（请先在录入时指定接收者）</span>
          </div>

          <el-alert
            v-if="pendingTransfer"
            class="pending-alert"
            type="warning"
            :closable="false"
            show-icon
          >
            <template #title>
              待处理申请：{{ memberName(pendingTransfer.fromId) }} → {{ memberName(pendingTransfer.toId) }}
            </template>
            <div class="pending-actions">
              <el-button size="small" type="success" @click="handleAccept(pendingTransfer)">接受</el-button>
              <el-button size="small" type="danger" @click="handleReject(pendingTransfer)">拒绝</el-button>
              <el-button size="small" @click="handleCancel(pendingTransfer)">撤销</el-button>
            </div>
          </el-alert>

          <h4 class="history-title">流转记录</h4>
          <el-timeline v-if="custodyRecords.length" class="custody-timeline">
            <el-timeline-item
              v-for="rec in custodyRecords"
              :key="rec.id"
              :timestamp="formatTime(rec.transferredAt)"
              placement="top"
              type="primary"
            >
              {{ memberName(rec.fromId) }} 将物品交给了 {{ memberName(rec.toId) }}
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

    <el-dialog v-model="transferDialogVisible" title="发起保管权转移" width="460px">
      <el-form label-width="100px">
        <el-form-item label="当前保管人">
          <span v-if="currentCustodian">{{ currentCustodian.name }}（{{ currentCustodian.relation }}）</span>
          <span v-else class="no-data">未设置</span>
        </el-form-item>
        <el-form-item label="转移给">
          <el-select v-model="transferTargetId" placeholder="选择家庭成员" style="width: 100%;">
            <el-option
              v-for="m in transferCandidates"
              :key="m.id"
              :label="`${m.name} (${m.relation})`"
              :value="m.id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="transferDialogVisible = false">取消</el-button>
        <el-button type="primary" :disabled="!transferTargetId" @click="submitTransfer">发起申请</el-button>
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
const activePhoto = ref(0);
const valuationDialogVisible = ref(false);
const logDialogVisible = ref(false);

const familyMembers = ref([]);
const transferDialogVisible = ref(false);
const transferTargetId = ref(null);

const currentCustodian = computed(() => item.value?.receiver || null);
const transfers = computed(() => item.value?.transfers || []);
const custodyRecords = computed(() => item.value?.custodyRecords || []);
const pendingTransfer = computed(() => transfers.value.find(t => t.status === 'pending') || null);

// Eligible targets: existing, living members other than the current custodian.
const transferCandidates = computed(() => {
  const custodianId = item.value?.receiverId;
  return familyMembers.value.filter(m => m.id !== custodianId && m.isAlive !== false);
});

function memberName(id) {
  const m = familyMembers.value.find(f => f.id === id);
  return m ? m.name : '未知成员';
}

function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString();
}

function showTransferDialog() {
  if (!currentCustodian.value) {
    ElMessage.warning('该物品还没有保管人，无法发起转移');
    return;
  }
  transferTargetId.value = null;
  transferDialogVisible.value = true;
}

async function submitTransfer() {
  try {
    await transfersApi.request(itemId, {
      fromId: item.value.receiverId,
      toId: transferTargetId.value
    });
    ElMessage.success('转移申请已发起');
    transferDialogVisible.value = false;
    loadItem();
  } catch (e) {
    ElMessage.error(e.response?.data?.error || '发起转移失败');
  }
}

async function handleAccept(transfer) {
  try {
    // Only the receiver may accept — operate as the transfer's target.
    await transfersApi.accept(transfer.id, transfer.toId);
    ElMessage.success('已接受，保管权已转移');
    loadItem();
  } catch (e) {
    ElMessage.error(e.response?.data?.error || '操作失败');
    loadItem();
  }
}

async function handleReject(transfer) {
  try {
    // Only the receiver may reject.
    await transfersApi.reject(transfer.id, transfer.toId);
    ElMessage.success('已拒绝该申请');
    loadItem();
  } catch (e) {
    ElMessage.error(e.response?.data?.error || '操作失败');
    loadItem();
  }
}

async function handleCancel(transfer) {
  try {
    // Only the initiator may cancel.
    await transfersApi.cancel(transfer.id, transfer.fromId);
    ElMessage.success('已撤销该申请');
    loadItem();
  } catch (e) {
    ElMessage.error(e.response?.data?.error || '操作失败');
    loadItem();
  }
}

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
.relation-label {
  font-size: 13px;
  color: #909399;
  margin-bottom: 10px;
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
.custodian-line {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 15px;
}
.custodian-label {
  color: #909399;
  font-size: 14px;
}
.custodian-name {
  font-weight: 600;
  color: #303133;
}
.custodian-relation {
  font-size: 12px;
  color: #909399;
}
.custodian-line .no-data {
  color: #c0c4cc;
}
.pending-alert {
  margin-bottom: 15px;
}
.pending-actions {
  margin-top: 8px;
  display: flex;
  gap: 8px;
}
.history-title {
  margin: 10px 0;
  font-size: 15px;
  color: #303133;
}
.custody-timeline {
  padding-left: 5px;
}
</style>
