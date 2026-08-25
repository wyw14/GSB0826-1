<template>
  <el-container class="app-container">
    <el-header class="app-header">
      <div class="header-content">
        <div class="logo">
          <el-icon :size="28" color="#fff"><House /></el-icon>
          <span class="title">家庭物品流转档案</span>
        </div>
        <el-menu
          :default-active="activeMenu"
          mode="horizontal"
          background-color="transparent"
          text-color="#fff"
          active-text-color="#ffd04b"
          router
          class="nav-menu"
        >
          <el-menu-item index="/">
            <el-icon><DataAnalysis /></el-icon>
            <span>概览</span>
          </el-menu-item>
          <el-menu-item index="/items">
            <el-icon><Picture /></el-icon>
            <span>物品相册</span>
          </el-menu-item>
          <el-menu-item index="/family">
            <el-icon><User /></el-icon>
            <span>家族树</span>
          </el-menu-item>
          <el-menu-item index="/timeline">
            <el-icon><TimeLine /></el-icon>
            <span>时间轴</span>
          </el-menu-item>
          <el-menu-item index="/reminders">
            <el-icon><Bell /></el-icon>
            <span>提醒事项</span>
          </el-menu-item>
        </el-menu>
      </div>
    </el-header>
    <el-main class="app-main">
      <router-view />
    </el-main>
  </el-container>
</template>

<script setup>
import { computed } from 'vue';
import { useRoute } from 'vue-router';

const route = useRoute();
const activeMenu = computed(() => route.path);
</script>

<style scoped>
.app-container {
  min-height: 100vh;
}
.app-header {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  padding: 0;
  height: auto;
}
.header-content {
  max-width: 1400px;
  margin: 0 auto;
  padding: 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.logo {
  display: flex;
  align-items: center;
  gap: 10px;
}
.title {
  color: #fff;
  font-size: 20px;
  font-weight: 600;
}
.nav-menu {
  border-bottom: none;
}
.app-main {
  max-width: 1400px;
  margin: 0 auto;
  width: 100%;
  padding: 20px;
}
</style>
