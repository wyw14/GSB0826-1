<template>
  <div class="items-page">
    <div class="page-header">
      <h2 class="page-title">物品相册</h2>
      <div class="header-actions">
        <el-select v-model="filterCategory" placeholder="分类筛选" clearable style="width: 150px; margin-right: 10px;">
          <el-option v-for="cat in categories" :key="cat" :label="cat" :value="cat" />
        </el-select>
        <el-select v-model="filterEmotional" placeholder="情感价值" clearable style="width: 150px; margin-right: 10px;">
          <el-option label="5星" :value="5" />
          <el-option label="4星" :value="4" />
          <el-option label="3星" :value="3" />
          <el-option label="2星" :value="2" />
          <el-option label="1星" :value="1" />
        </el-select>
        <el-button type="primary" @click="showAddDialog">
          <el-icon><Plus /></el-icon>
          <span>录入物品</span>
        </el-button>
      </div>
    </div>

    <div v-if="filteredItems.length === 0" class="empty-state">
      <el-empty description="暂无物品，点击右上角录入您的第一件传家宝" />
    </div>

    <el-row :gutter="20" v-else class="items-grid">
      <el-col :span="6" v-for="item in filteredItems" :key="item.id">
        <el-card shadow="hover" class="item-card" @click="viewItem(item.id)">
          <div class="card-photo">
            <img v-if="item.photos && item.photos[0]" :src="item.photos[0]" :alt="item.name" />
            <el-icon v-else :size="64" color="#ccc"><Picture /></el-icon>
            <div class="card-badge" :class="'status-' + item.status">{{ getStatusText(item.status) }}</div>
            <div class="card-category">{{ item.category }}</div>
          </div>
          <div class="card-body">
            <h3 class="item-title">{{ item.name }}</h3>
            <p class="item-desc">{{ item.description || '暂无描述' }}</p>
            <div class="item-meta">
              <span class="meta-item" v-if="item.purchaseDate">
                <el-icon><Calendar /></el-icon>
                {{ item.purchaseDate }}
              </span>
              <span class="meta-item" v-if="item.price">
                <el-icon><Money /></el-icon>
                ¥{{ item.price }}
              </span>
            </div>
            <div class="item-footer">
              <el-rate v-model="item.emotionalValue" disabled size="small" />
              <div class="item-relations">
                <span v-if="item.giver" class="relation-tag">来自: {{ item.giver.name }}</span>
                <span v-if="item.receiver" class="relation-tag">传承: {{ item.receiver.name }}</span>
              </div>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-dialog v-model="dialogVisible" :title="editMode ? '编辑物品' : '录入物品'" width="700px" destroy-on-close>
      <el-form :model="form" :rules="rules" ref="formRef" label-width="100px">
        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="物品名称" prop="name">
              <el-input v-model="form.name" placeholder="请输入物品名称" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="分类" prop="category">
              <el-select v-model="form.category" placeholder="请选择分类">
                <el-option label="家具" value="家具" />
                <el-option label="电器" value="电器" />
                <el-option label="珠宝首饰" value="珠宝首饰" />
                <el-option label="书画古董" value="书画古董" />
                <el-option label="衣物配饰" value="衣物配饰" />
                <el-option label="书籍文具" value="书籍文具" />
                <el-option label="日用百货" value="日用百货" />
                <el-option label="其他" value="其他" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="照片">
          <el-upload
            :action="uploadUrl"
            list-type="picture-card"
            :file-list="photoList"
            :on-success="handleUploadSuccess"
            :before-upload="beforeUpload"
            multiple
          >
            <el-icon><Plus /></el-icon>
          </el-upload>
        </el-form-item>

        <el-form-item label="描述">
          <el-input v-model="form.description" type="textarea" :rows="2" placeholder="请输入物品描述" />
        </el-form-item>

        <el-form-item label="来源故事">
          <el-input v-model="form.sourceStory" type="textarea" :rows="3" placeholder="请讲述这件物品的来历和故事..." />
        </el-form-item>

        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="购买时间">
              <el-date-picker v-model="form.purchaseDate" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" style="width: 100%;" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="价格">
              <el-input-number v-model="form.price" :min="0" style="width: 100%;" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="情感价值">
          <el-rate v-model="form.emotionalValue" show-text :texts="['无', '一般', '重要', '珍贵', '传家之宝']" />
        </el-form-item>

        <el-row :gutter="20">
          <el-col :span="8">
            <el-form-item label="赠送者">
              <el-select v-model="form.giverId" placeholder="选择家庭成员" clearable>
                <el-option v-for="m in familyMembers" :key="m.id" :label="`${m.name} (${m.relation})`" :value="m.id" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="当前保管人">
              <el-select v-model="form.receiverId" placeholder="选择家庭成员" clearable :disabled="editMode">
                <el-option v-for="m in familyMembers" :key="m.id" :label="`${m.name} (${m.relation})`" :value="m.id" />
              </el-select>
              <div v-if="editMode" class="receiver-hint">保管人需在物品详情页通过转移流程变更</div>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="传承给谁">
              <el-select v-model="form.inheritorId" placeholder="选择继承人" clearable>
                <el-option v-for="m in familyMembers" :key="m.id" :label="`${m.name} (${m.relation})`" :value="m.id" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="传承说明">
          <el-input v-model="form.inheritanceNote" type="textarea" :rows="2" placeholder="关于传承的说明..." />
        </el-form-item>

        <el-row :gutter="20">
          <el-col :span="12">
            <el-form-item label="物品状态">
              <el-select v-model="form.status">
                <el-option label="正常" value="正常" />
                <el-option label="使用中" value="使用中" />
                <el-option label="存放中" value="存放中" />
                <el-option label="已借出" value="已借出" />
                <el-option label="已损坏" value="已损坏" />
                <el-option label="已丢失" value="已丢失" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="存放位置">
              <el-input v-model="form.location" placeholder="如: 主卧室衣柜" />
            </el-form-item>
          </el-col>
        </el-row>

        <el-form-item label="标签">
          <el-input v-model="form.tags" placeholder="用逗号分隔，如: 奶奶, 民国, 玉石" />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveItem">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { itemsApi, familyApi } from '@/api';

const router = useRouter();
const items = ref([]);
const familyMembers = ref([]);
const filterCategory = ref('');
const filterEmotional = ref(null);
const dialogVisible = ref(false);
const editMode = ref(false);
const editId = ref(null);
const formRef = ref(null);
const photoList = ref([]);
const uploadUrl = '/api/items/upload';

const form = ref({
  name: '',
  category: '其他',
  description: '',
  sourceStory: '',
  purchaseDate: '',
  price: 0,
  emotionalValue: 3,
  giverId: null,
  receiverId: null,
  inheritorId: null,
  inheritanceNote: '',
  status: '正常',
  location: '',
  tags: '',
  photos: []
});

const rules = {
  name: [{ required: true, message: '请输入物品名称', trigger: 'blur' }],
  category: [{ required: true, message: '请选择分类', trigger: 'change' }]
};

const categories = computed(() => {
  const cats = new Set(items.value.map(i => i.category));
  return Array.from(cats);
});

const filteredItems = computed(() => {
  return items.value.filter(item => {
    if (filterCategory.value && item.category !== filterCategory.value) return false;
    if (filterEmotional.value && item.emotionalValue !== filterEmotional.value) return false;
    return true;
  });
});

function getStatusText(status) {
  const map = { '正常': '正常', '使用中': '使用中', '存放中': '存放', '已借出': '借出', '已损坏': '损坏', '已丢失': '丢失' };
  return map[status] || status;
}

function viewItem(id) {
  router.push(`/items/${id}`);
}

function showAddDialog() {
  editMode.value = false;
  editId.value = null;
  resetForm();
  dialogVisible.value = true;
}

function resetForm() {
  form.value = {
    name: '',
    category: '其他',
    description: '',
    sourceStory: '',
    purchaseDate: '',
    price: 0,
    emotionalValue: 3,
    giverId: null,
    receiverId: null,
    inheritorId: null,
    inheritanceNote: '',
    status: '正常',
    location: '',
    tags: '',
    photos: []
  };
  photoList.value = [];
}

function beforeUpload(file) {
  const isImage = file.type.startsWith('image/');
  if (!isImage) {
    ElMessage.error('只能上传图片!');
    return false;
  }
  return true;
}

function handleUploadSuccess(response) {
  if (response.files && response.files.length > 0) {
    form.value.photos = [...form.value.photos, ...response.files];
    photoList.value = form.value.photos.map((url, index) => ({
      name: `photo_${index}`,
      url: url
    }));
    ElMessage.success('上传成功');
  }
}

async function saveItem() {
  await formRef.value.validate();
  const data = {
    ...form.value,
    tags: form.value.tags ? form.value.tags.split(/[,，]/).map(t => t.trim()).filter(Boolean) : []
  };

  try {
    if (editMode.value) {
      // 保管人只能通过转移流程变更，编辑不提交 receiverId
      const { receiverId, ...updateData } = data;
      await itemsApi.update(editId.value, updateData);
      ElMessage.success('更新成功');
    } else {
      await itemsApi.create(data);
      ElMessage.success('录入成功');
    }
    dialogVisible.value = false;
    loadItems();
  } catch (e) {
    ElMessage.error('保存失败');
  }
}

async function loadItems() {
  try {
    const res = await itemsApi.getAll();
    items.value = res.data;
  } catch (e) {
    ElMessage.error('加载物品列表失败');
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
  loadItems();
  loadFamily();
});
</script>

<style scoped>
.items-page {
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
  align-items: center;
}
.items-grid {
  margin-top: 20px;
}
.item-card {
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
  margin-bottom: 20px;
}
.item-card:hover {
  transform: translateY(-4px);
}
.card-photo {
  position: relative;
  width: 100%;
  height: 200px;
  border-radius: 8px;
  overflow: hidden;
  background: #f5f7fa;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 12px;
}
.card-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.card-badge {
  position: absolute;
  top: 10px;
  right: 10px;
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 12px;
  color: #fff;
  background: #67c23a;
}
.card-badge.status-正常 { background: #67c23a; }
.card-badge.status-使用中 { background: #409eff; }
.card-badge.status-存放中 { background: #909399; }
.card-badge.status-已借出 { background: #e6a23c; }
.card-badge.status-已损坏 { background: #f56c6c; }
.card-badge.status-已丢失 { background: #909399; }
.card-category {
  position: absolute;
  top: 10px;
  left: 10px;
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 12px;
  color: #fff;
  background: rgba(102, 126, 234, 0.9);
}
.item-title {
  margin: 0 0 6px 0;
  font-size: 16px;
  color: #303133;
}
.item-desc {
  margin: 0 0 10px 0;
  font-size: 13px;
  color: #606266;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 36px;
}
.item-meta {
  display: flex;
  gap: 15px;
  margin-bottom: 10px;
  font-size: 12px;
  color: #909399;
}
.meta-item {
  display: flex;
  align-items: center;
  gap: 4px;
}
.item-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.item-relations {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.relation-tag {
  font-size: 11px;
  color: #667eea;
}
.empty-state {
  padding: 60px 0;
}
.receiver-hint {
  font-size: 12px;
  color: #909399;
  line-height: 1.4;
}
</style>
