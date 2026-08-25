<template>
  <div class="family-page">
    <div class="page-header">
      <h2 class="page-title">家族树</h2>
      <el-button type="primary" @click="showAddDialog">
        <el-icon><Plus /></el-icon>
        添加成员
      </el-button>
    </div>

    <el-row :gutter="20">
      <el-col :span="16">
        <el-card shadow="hover">
          <template #header>
            <div class="card-header">
              <span>家族关系图谱</span>
              <el-radio-group v-model="viewMode" size="small">
                <el-radio-button value="tree">树状视图</el-radio-button>
                <el-radio-button value="list">列表视图</el-radio-button>
              </el-radio-group>
            </div>
          </template>

          <div v-if="viewMode === 'tree'" class="family-tree">
            <div class="tree-container">
              <div v-for="(generation, genIndex) in generations" :key="genIndex" class="generation">
                <div class="generation-label">第 {{ genIndex + 1 }} 代</div>
                <div class="generation-members">
                  <div
                    v-for="member in generation"
                    :key="member.id"
                    class="member-node"
                    :class="{ selected: selectedMember?.id === member.id, deceased: !member.isAlive }"
                    @click="selectMember(member)"
                  >
                    <el-avatar :size="56" :style="{ background: getAvatarColor(member) }">
                      {{ member.name.charAt(0) }}
                    </el-avatar>
                    <div class="member-name">{{ member.name }}</div>
                    <div class="member-relation">{{ member.relation }}</div>
                    <div class="member-years" v-if="member.birthYear">
                      {{ member.birthYear }}{{ member.deathYear ? ' - ' + member.deathYear : ' - 至今' }}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div v-else class="family-list">
            <el-table :data="familyMembers" @row-click="selectMember">
              <el-table-column label="成员" width="200">
                <template #default="{ row }">
                  <div class="list-member">
                    <el-avatar :size="40" :style="{ background: getAvatarColor(row) }">
                      {{ row.name.charAt(0) }}
                    </el-avatar>
                    <div>
                      <div class="name">{{ row.name }}</div>
                      <div class="relation">{{ row.relation }}</div>
                    </div>
                  </div>
                </template>
              </el-table-column>
              <el-table-column prop="birthYear" label="出生年" width="100" />
              <el-table-column label="状态" width="100">
                <template #default="{ row }">
                  <el-tag :type="row.isAlive ? 'success' : 'info'" size="small">
                    {{ row.isAlive ? '在世' : '已故' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="赠与物品">
                <template #default="{ row }">
                  <el-tag type="primary" size="small" v-if="row.itemsGiven && row.itemsGiven.length">
                    {{ row.itemsGiven.length }} 件
                  </el-tag>
                  <span v-else class="muted">-</span>
                </template>
              </el-table-column>
              <el-table-column label="传承物品">
                <template #default="{ row }">
                  <el-tag type="warning" size="small" v-if="row.itemsInherited && row.itemsInherited.length">
                    {{ row.itemsInherited.length }} 件
                  </el-tag>
                  <span v-else class="muted">-</span>
                </template>
              </el-table-column>
              <el-table-column label="操作" width="100">
                <template #default="{ row }">
                  <el-button size="small" type="danger" text @click.stop="deleteMember(row)">
                    删除
                  </el-button>
                </template>
              </el-table-column>
            </el-table>
          </div>
        </el-card>
      </el-col>

      <el-col :span="8">
        <el-card shadow="hover" v-if="selectedMember">
          <template #header>
            <div class="card-header">
              <span>成员详情</span>
            </div>
          </template>
          <div class="member-detail">
            <div class="detail-header">
              <el-avatar :size="80" :style="{ background: getAvatarColor(selectedMember) }">
                {{ selectedMember.name.charAt(0) }}
              </el-avatar>
              <div class="detail-info">
                <h3>{{ selectedMember.name }}</h3>
                <p class="relation">{{ selectedMember.relation }}</p>
                <el-tag :type="selectedMember.isAlive ? 'success' : 'info'">
                  {{ selectedMember.isAlive ? '在世' : '已故' }}
                </el-tag>
              </div>
            </div>

            <el-descriptions :column="1" border style="margin-top: 20px;">
              <el-descriptions-item label="出生年份">{{ selectedMember.birthYear || '未知' }}</el-descriptions-item>
              <el-descriptions-item label="逝世年份" v-if="selectedMember.deathYear">{{ selectedMember.deathYear }}</el-descriptions-item>
            </el-descriptions>

            <div class="section" v-if="selectedMember.bio">
              <h4>个人简介</h4>
              <p>{{ selectedMember.bio }}</p>
            </div>

            <div class="section" v-if="selectedMember.itemsGiven && selectedMember.itemsGiven.length">
              <h4>赠与的物品 ({{ selectedMember.itemsGiven.length }})</h4>
              <div class="related-items">
                <div
                  v-for="item in selectedMember.itemsGiven"
                  :key="item.id"
                  class="related-item"
                  @click="goToItem(item.id)"
                >
                  <div class="item-photo">
                    <img v-if="item.photos && item.photos[0]" :src="item.photos[0]" />
                    <el-icon v-else :size="24" color="#ccc"><Picture /></el-icon>
                  </div>
                  <span>{{ item.name }}</span>
                </div>
              </div>
            </div>

            <div class="section" v-if="selectedMember.itemsReceived && selectedMember.itemsReceived.length">
              <h4>接收的物品 ({{ selectedMember.itemsReceived.length }})</h4>
              <div class="related-items">
                <div
                  v-for="item in selectedMember.itemsReceived"
                  :key="item.id"
                  class="related-item"
                  @click="goToItem(item.id)"
                >
                  <div class="item-photo">
                    <img v-if="item.photos && item.photos[0]" :src="item.photos[0]" />
                    <el-icon v-else :size="24" color="#ccc"><Picture /></el-icon>
                  </div>
                  <span>{{ item.name }}</span>
                </div>
              </div>
            </div>

            <div class="section" v-if="selectedMember.itemsInherited && selectedMember.itemsInherited.length">
              <h4>将继承的物品 ({{ selectedMember.itemsInherited.length }})</h4>
              <div class="related-items">
                <div
                  v-for="item in selectedMember.itemsInherited"
                  :key="item.id"
                  class="related-item"
                  @click="goToItem(item.id)"
                >
                  <div class="item-photo">
                    <img v-if="item.photos && item.photos[0]" :src="item.photos[0]" />
                    <el-icon v-else :size="24" color="#ccc"><Picture /></el-icon>
                  </div>
                  <span>{{ item.name }}</span>
                </div>
              </div>
            </div>
          </div>
        </el-card>

        <el-card shadow="hover" v-else class="empty-detail">
          <el-empty description="点击左侧成员查看详情" />
        </el-card>
      </el-col>
    </el-row>

    <el-dialog v-model="dialogVisible" title="添加家庭成员" width="500px">
      <el-form :model="form" :rules="rules" ref="formRef" label-width="100px">
        <el-form-item label="姓名" prop="name">
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item label="关系" prop="relation">
          <el-select v-model="form.relation" style="width: 100%;">
            <el-option label="祖父" value="祖父" />
            <el-option label="祖母" value="祖母" />
            <el-option label="父亲" value="父亲" />
            <el-option label="母亲" value="母亲" />
            <el-option label="配偶" value="配偶" />
            <el-option label="兄弟" value="兄弟" />
            <el-option label="姐妹" value="姐妹" />
            <el-option label="子女" value="子女" />
            <el-option label="本人" value="本人" />
            <el-option label="其他" value="其他" />
          </el-select>
        </el-form-item>
        <el-form-item label="出生年份">
          <el-input-number v-model="form.birthYear" :min="1900" :max="2100" style="width: 100%;" />
        </el-form-item>
        <el-form-item label="是否在世">
          <el-switch v-model="form.isAlive" />
        </el-form-item>
        <el-form-item label="逝世年份" v-if="!form.isAlive">
          <el-input-number v-model="form.deathYear" :min="1900" :max="2100" style="width: 100%;" />
        </el-form-item>
        <el-form-item label="个人简介">
          <el-input v-model="form.bio" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveMember">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { familyApi } from '@/api';

const router = useRouter();
const familyMembers = ref([]);
const selectedMember = ref(null);
const viewMode = ref('tree');
const dialogVisible = ref(false);
const formRef = ref(null);

const colors = ['#667eea', '#764ba2', '#4facfe', '#43e97b', '#fa709a', '#feca57', '#ee5a6f', '#1dd1a1'];

const form = ref({
  name: '',
  relation: '',
  birthYear: null,
  deathYear: null,
  isAlive: true,
  bio: ''
});

const rules = {
  name: [{ required: true, message: '请输入姓名', trigger: 'blur' }],
  relation: [{ required: true, message: '请选择关系', trigger: 'change' }]
};

const generations = computed(() => {
  const genOrder = ['祖父', '祖母', '外祖父', '外祖母', '父亲', '母亲', '伯父', '叔父', '姑姑', '舅舅', '姨妈', '配偶', '本人', '兄弟', '姐妹', '堂兄', '堂弟', '表兄', '表弟', '子女', '侄子', '侄女', '其他'];
  const gens = [];
  const usedIds = new Set();

  const generationLevels = {
    1: ['祖父', '祖母', '外祖父', '外祖母'],
    2: ['父亲', '母亲', '伯父', '叔父', '姑姑', '舅舅', '姨妈'],
    3: ['配偶', '本人', '兄弟', '姐妹', '堂兄', '堂弟', '表兄', '表弟'],
    4: ['子女', '侄子', '侄女']
  };

  for (let i = 1; i <= 4; i++) {
    const levelMembers = familyMembers.value.filter(m => {
      if (usedIds.has(m.id)) return false;
      const levelRels = generationLevels[i] || [];
      const matches = levelRels.includes(m.relation);
      if (matches) usedIds.add(m.id);
      return matches;
    });

    if (levelMembers.length > 0 || i === 1) {
      gens.push(levelMembers);
    }
  }

  const remaining = familyMembers.value.filter(m => !usedIds.has(m.id));
  if (remaining.length > 0) {
    gens.push(remaining);
  }

  return gens;
});

function getAvatarColor(member) {
  const index = familyMembers.value.findIndex(m => m.id === member.id);
  return colors[index % colors.length];
}

async function selectMember(member) {
  selectedMember.value = member;
  try {
    const res = await familyApi.getById(member.id);
    selectedMember.value = res.data;
  } catch (e) {
    ElMessage.error('加载成员详情失败');
  }
}

function goToItem(id) {
  router.push(`/items/${id}`);
}

function showAddDialog() {
  form.value = {
    name: '',
    relation: '',
    birthYear: null,
    deathYear: null,
    isAlive: true,
    bio: ''
  };
  dialogVisible.value = true;
}

async function saveMember() {
  await formRef.value.validate();
  try {
    await familyApi.create(form.value);
    ElMessage.success('添加成功');
    dialogVisible.value = false;
    loadFamily();
  } catch (e) {
    ElMessage.error('保存失败');
  }
}

async function deleteMember(member) {
  try {
    await ElMessageBox.confirm(`确定要删除成员 "${member.name}" 吗？`, '确认删除', { type: 'warning' });
    await familyApi.delete(member.id);
    ElMessage.success('删除成功');
    if (selectedMember.value?.id === member.id) {
      selectedMember.value = null;
    }
    loadFamily();
  } catch (e) {
    if (e !== 'cancel') ElMessage.error('删除失败');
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

onMounted(loadFamily);
</script>

<style scoped>
.family-page {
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
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
}
.family-tree {
  padding: 20px;
  min-height: 400px;
}
.tree-container {
  display: flex;
  flex-direction: column;
  gap: 40px;
}
.generation {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 15px;
}
.generation-label {
  font-size: 13px;
  color: #909399;
  font-weight: 600;
}
.generation-members {
  display: flex;
  gap: 30px;
  flex-wrap: wrap;
  justify-content: center;
}
.member-node {
  text-align: center;
  cursor: pointer;
  padding: 15px;
  border-radius: 12px;
  border: 2px solid transparent;
  transition: all 0.2s;
  background: #f5f7fa;
}
.member-node:hover {
  transform: translateY(-4px);
  border-color: #667eea;
}
.member-node.selected {
  border-color: #667eea;
  background: rgba(102, 126, 234, 0.1);
}
.member-node.deceased {
  opacity: 0.7;
}
.member-name {
  margin-top: 10px;
  font-weight: 600;
  color: #303133;
}
.member-relation {
  font-size: 12px;
  color: #909399;
  margin-top: 2px;
}
.member-years {
  font-size: 11px;
  color: #c0c4cc;
  margin-top: 4px;
}
.list-member {
  display: flex;
  align-items: center;
  gap: 12px;
}
.list-member .name {
  font-weight: 600;
  color: #303133;
}
.list-member .relation {
  font-size: 12px;
  color: #909399;
}
.muted {
  color: #c0c4cc;
}
.empty-detail {
  min-height: 400px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.member-detail {
  padding: 10px;
}
.detail-header {
  display: flex;
  align-items: center;
  gap: 20px;
}
.detail-info h3 {
  margin: 0 0 5px 0;
  font-size: 22px;
  color: #303133;
}
.detail-info .relation {
  margin: 0 0 10px 0;
  color: #909399;
}
.section {
  margin-top: 20px;
}
.section h4 {
  margin: 0 0 10px 0;
  font-size: 14px;
  color: #303133;
}
.section p {
  margin: 0;
  color: #606266;
  line-height: 1.8;
}
.related-items {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.related-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  background: #f5f7fa;
  border-radius: 20px;
  cursor: pointer;
  transition: background 0.2s;
  font-size: 13px;
}
.related-item:hover {
  background: #e4e7ed;
}
.related-item .item-photo {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  overflow: hidden;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
}
.related-item .item-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
