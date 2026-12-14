import { createApp } from 'vue'
import App from './App.vue'
import './styles.css'

// 预览/调试钩子：?theme=dark|light 可强制主题（exe 正常启动没有该参数）
const forcedTheme = new URLSearchParams(location.search).get('theme')
if (forcedTheme === 'dark' || forcedTheme === 'light') {
  document.documentElement.dataset.theme = forcedTheme
}

createApp(App).mount('#app')
