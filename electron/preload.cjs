const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // 用户数据（项目、画板文件夹、卡片等）
  loadUserData: () => ipcRenderer.invoke('load-user-data'),
  saveUserData: (data) => ipcRenderer.invoke('save-user-data', data),
  saveUserDataSync: (data) => ipcRenderer.sendSync('save-user-data-sync', data),

  // 备份、恢复与回收站
  listBackups: () => ipcRenderer.invoke('list-backups'),
  restoreBackup: (name) => ipcRenderer.invoke('restore-backup', name),
  startFresh: () => ipcRenderer.invoke('start-fresh'),
  openDataFolder: () => ipcRenderer.invoke('open-data-folder'),
  loadTrash: () => ipcRenderer.sendSync('load-trash'),
  saveTrash: (entries) => ipcRenderer.sendSync('save-trash', entries),

  // 本地图片资产外置存储
  saveImageAsset: (dataUrl) => ipcRenderer.invoke('save-image-asset', dataUrl),

  // 应用设置（主题、静音、撤回步数等）
  loadSettings: () => ipcRenderer.invoke('load-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),

  // 获取数据存储路径
  getDataPath: () => ipcRenderer.invoke('get-data-path'),

  // 打开外部链接
  openExternal: (url) => ipcRenderer.invoke('open-external', url),

  // 本地抓取链接预览元数据
  fetchLinkMetadata: (url) => ipcRenderer.invoke('fetch-link-metadata', url),

  // 网址预览与预览图（本机缓存）
  getLinkPreview: (url, force) => ipcRenderer.invoke('get-link-preview', url, force),
  getPreviewImage: (imageUrl, pageUrl, force) => ipcRenderer.invoke('get-preview-image', imageUrl, pageUrl, force),

  // 网站图标（本机缓存）
  getSiteIcon: (url) => ipcRenderer.invoke('get-site-icon', url),

  // 本地无头 Harness 桥接（供外部 AI / Harness 工具调用）
  onHarnessRequest: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('harness-request', listener);
    return () => ipcRenderer.removeListener('harness-request', listener);
  },
  sendHarnessResponse: (payload) => ipcRenderer.send('harness-response', payload),

  // 新版本提示；只在由桌面版自己启动界面服务时可用
  getUpdateStatus: () => ipcRenderer.invoke('get-update-status').catch(() => null),
  applyUpdate: () => ipcRenderer.invoke('apply-update'),
  onUpdateStatus: (handler) => {
    const listener = (_event, status) => handler(status);
    ipcRenderer.on('update-status', listener);
    return () => ipcRenderer.removeListener('update-status', listener);
  },

  // 标识 Electron 环境
  isElectron: true,
});
