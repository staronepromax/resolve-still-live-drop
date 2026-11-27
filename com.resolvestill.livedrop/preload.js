'use strict';

// Sandboxed Preload Script (Resolve 19.0.2+ / 20 Context Isolation compatible)
const { contextBridge, ipcRenderer } = require('electron/renderer');

contextBridge.exposeInMainWorld('stillDropAPI', {
    getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),

    // Controls
    toggleAutoCopy: () => ipcRenderer.invoke('control:toggle-autocopy'),
    toggleTheme: () => ipcRenderer.invoke('control:toggle-theme'),
    clearCache: () => ipcRenderer.invoke('control:clear-cache'),
    chooseCacheDir: () => ipcRenderer.invoke('control:choose-cache-dir'),
    resetCacheDir: () => ipcRenderer.invoke('control:reset-cache-dir'),

    // Window controls (Mini "still" floating pill & close)
    toggleMiniMode: (forceState) => ipcRenderer.invoke('window:toggle-mini-mode', forceState),
    closeWindow: () => ipcRenderer.invoke('window:close'),

    // Still actions
    copyToClipboard: (filePath) => ipcRenderer.invoke('still:copy-clipboard', filePath),
    copyMultipleToClipboard: (filePaths) => ipcRenderer.invoke('still:copy-multiple', filePaths),
    revealInFolder: (filePath) => ipcRenderer.invoke('still:reveal-in-folder', filePath),
    openCacheDir: () => ipcRenderer.invoke('still:open-cache-dir'),

    // Author links & text copy
    openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
    copyText: (text) => ipcRenderer.invoke('app:copy-text', text),

    // Native OS Drag & Drop out of Resolve (single filePath or array of filePaths)
    startDrag: (filePathOrPaths) => ipcRenderer.send('still:start-drag', filePathOrPaths),

    // Main -> Renderer push events
    onStatusUpdate: (callback) => {
        const listener = (_event, status) => callback(status);
        ipcRenderer.on('resolve:status', listener);
        return () => ipcRenderer.removeListener('resolve:status', listener);
    },
    onNewStill: (callback) => {
        const listener = (_event, stillItem) => callback(stillItem);
        ipcRenderer.on('still:new', listener);
        return () => ipcRenderer.removeListener('still:new', listener);
    },
    onMiniModeChange: (callback) => {
        const listener = (_event, payload) => callback(payload);
        ipcRenderer.on('window:mini-mode', listener);
        return () => ipcRenderer.removeListener('window:mini-mode', listener);
    }
});
