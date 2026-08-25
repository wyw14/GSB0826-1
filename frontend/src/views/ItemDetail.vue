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
                <div class="relation-label">
                  当前保管人
                  <el-button
                    v-if="item.receiver && !item.pendingTransfer"
                    type="primary"
                    link
                    size="small"
                    style="float: right;"
                    @click="showTransferDialog"
                  >发起转移</el-button>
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
              <span><el-icon><Switch /></el-icon> 保管权流转</span>
              <el-button
                v-if="!item.pendingTransfer"
                size="small"
                type="primary"
                :disabled="!item.receiver"
                @click="showTransferDialog"
              >{{ item.receiver ? '发起转移' : '暂无保管人' }}</el-button>
            </div>
          </template>

          <el-alert
            v-if="item.pendingTransfer"
            type="warning"
            :closable="false"
            show-icon
            style="margin-bottom: 16px;"
          >
            <template #title>
              <div class="pending-transfer">
                <span>
                  待处理：{{ memberName(item.pendingTransfer.fromMemberId) }}
                  申请将物品转移给
                  <strong>{{ memberName(item.pendingTransfer.toMemberId) }}</strong>
                  （{{ formatTime(item.pendingTransfer.createdAt) }} 发起）
                </span>
                <div class="pending-actions">
                  <el-button type="success" size="small" :loading="acting" @click="acceptTransfer">接受</el-button>
                  <el-button type="danger" size="small" :loading="acting" @click="rejectTransfer">拒绝</el-button>
                  <el-button size="small" :loading="acting" @click="cancelTransfer">撤销</el-button>
                </div>
              </div>
            </template>
          </el-alert>

          <el-timeline v-if="chainList.length > 0">
            <el-timeline-item
              v-for="record in chainList"
              :key="record.id"
              :type="record.action === 'transfer' ? 'primary' : 'info'"
              :timestamp="formatTime(record.date)"
            >
              <div class="chain-item">
                <el-tag size="small" :type="record.action === 'transfer' ? 'primary' : 'info'">
                  {{ record.action === 'transfer' ? '转移' : '建档' }}
                </el-tag>
                <span class="chain-text">
                  <template v-if="record.action === 'transfer'">
                    {{ memberName(record.fromMemberId) }}
                    <el-icon><Right /></el-icon>
                    <strong>{{ memberName(record.toMemberId) }}</strong>
                  </template>
                  <template v-else>
                    初始保管人：<strong>{{ memberName(record.toMemberId) }}</strong>
                  </template>
                </span>
              </div>
              <div class="chain-note" v-if="record.note">{{ record.note }}</div>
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

    <el-dialog v-model="transferDialogVisible" title="发起保管权转移" width="500px">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        style="margin-bottom: 16px;"
        :title="`当前保管人：${item && item.receiver ? item.receiver.name : '未设置'}。接收方接受后保管权才会变更，并追加不可修改的流转记录。`"
      />
      <el-form :model="transferForm" label-width="100px">
        <el-form-item label="转移给" required>
          <el-select v-model="transferForm.toMemberId" placeholder="选择家庭成员" style="width: 100%;">
            <el-option
              v-for="m in transferTargets"
              :key="m.id"
              :label="`${m.name} (${m.relation})${m.isAlive === false ? ' · 已故' : ''}`"
              :value="m.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="transferForm.note" type="textarea" :rows="2" placeholder="如：搬家后交由妈妈保管" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="transferDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="acting" @click="submitTransfer">提交申请</el-button>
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
const acting = ref(false);

const transferForm = ref({
  toMemberId: null,
  note: ''
});

const chainList = computed(() => {
  if (!item.value || !Array.isArray(item.value.custodyChain)) return [];
  return item.value.custodyChain.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
});

const transferTargets = computed(() => {
  if (!item.value || !item.value.receiver) return familyMembers.value;
  return familyMembers.value.filter(m => m.id !== item.value.receiver.id);
});

function memberName(memberId) {
  if (!memberId) return '—';
  const member = familyMembers.value.find(m => m.id === memberId);
  return member ? member.name : '已删除成员';
}

function formatTime(date) {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return date;
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function apiError(e, fallback) {
  return (e && e.response && e.response.data && e.response.data.error) || fallback;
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

function showTransferDialog() {
  if (!item.value || !item.value.receiver) {
    ElMessage.warning('物品当前没有保管人，无法发起转移');
    return;
  }
  transferForm.value = { toMemberId: null, note: '' };
  transferDialogVisible.value = true;
}

async function submitTransfer() {
  if (!transferForm.value.toMemberId) {
    ElMessage.warning('请选择转移给哪位家庭成员');
    return;
  }
  acting.value = true;
  try {
    await transfersApi.create(itemId, {
      fromMemberId: item.value.receiver.id,
      toMemberId: transferForm.value.toMemberId,
      note: transferForm.value.note
    });
    ElMessage.success('转移申请已提交，等待对方接受');
    transferDialogVisible.value = false;
    await loadItem();
  } catch (e) {
    ElMessage.error(apiError(e, '提交转移申请失败'));
  } finally {
    acting.value = false;
  }
}

async function acceptTransfer() {
  const pending = item.value.pendingTransfer;
  try {
    await ElMessageBox.confirm(
      `确定接受 ${memberName(pending.fromMemberId)} 发起的转移申请吗？接受后物品保管人将变更为 ${memberName(pending.toMemberId)}，并追加流转记录。`,
      '确认接受转移',
      { type: 'warning', confirmButtonText: '接受', cancelButtonText: '取消' }
    );
  } catch (e) {
    return;
  }
  acting.value = true;
  try {
    await transfersApi.accept(pending.id, pending.toMemberId);
    ElMessage.success('已接受转移，保管人已变更');
    await loadItem();
  } catch (e) {
    ElMessage.error(apiError(e, '操作失败'));
    await loadItem();
  } finally {
    acting.value = false;
  }
}

async function rejectTransfer() {
  const pending = item.value.pendingTransfer;
  try {
    await ElMessageBox.confirm(
      `确定拒绝 ${memberName(pending.fromMemberId)} 发起的转移申请吗？拒绝后保管权不变。`,
      '确认拒绝转移',
      { type: 'warning', confirmButtonText: '拒绝', cancelButtonText: '取消' }
    );
  } catch (e) {
    return;
  }
  acting.value = true;
  try {
    await transfersApi.reject(pending.id, pending.toMemberId);
    ElMessage.success('已拒绝转移申请，保管人未变更');
    await loadItem();
  } catch (e) {
    ElMessage.error(apiError(e, '操作失败'));
    await loadItem();
  } finally {
    acting.value = false;
  }
}

async function cancelTransfer() {
  const pending = item.value.pendingTransfer;
  try {
    await ElMessageBox.confirm(
      '确定撤销这笔转移申请吗？撤销后保管权不变。',
      '确认撤销申请',
      { type: 'warning', confirmButtonText: '撤销', cancelButtonText: '取消' }
    );
  } catch (e) {
    return;
  }
  acting.value = true;
  try {
    await transfersApi.cancel(pending.id, pending.fromMemberId);
    ElMessage.success('转移申请已撤销');
    await loadItem();
  } catch (e) {
    ElMessage.error(apiError(e, '操作失败'));
    await loadItem();
  } finally {
    acting.value = false;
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
  loadFamily();
  loadItem();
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
.pending-transfer {
  display: flex;
  flex-direction: column;
  gap: 10px;
  line-height: 1.6;
}
.pending-actions {
  display: flex;
  gap: 8px;
}
.chain-item {
  display: flex;
  align-items: center;
  gap: 8px;
}
.chain-text {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #303133;
}
.chain-note {
  margin-top: 4px;
  font-size: 12px;
  color: #909399;
}
</style>
