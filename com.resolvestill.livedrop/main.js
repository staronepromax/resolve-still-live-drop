'use strict';

// DaVinci Resolve Workflow Integration Plugin - Main Process
// Follows Electron security guidelines (sandbox + contextIsolation enabled by default in Resolve 19.0.2+ / 20).

const { app, BrowserWindow, ipcMain, clipboard, nativeImage, shell, dialog, screen } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const cacheManager = require('./js/cacheManager');
const clipboardHelper = require('./js/clipboardHelper');
const { ResolveStillEngine } = require('./js/resolveEngine');

const MAX_SESSION_HISTORY = 60;
const HOURLY_CLEANUP_MS = 60 * 60 * 1000;

const EXPANDED_MIN_W = 350;
const EXPANDED_MIN_H = 470;
const MINI_W = 124;
const MINI_H = 42;

const ALLOWED_EXTERNAL_URLS = new Set([
    'https://space.bilibili.com/266903728',
    'https://xhslink.cn/o/2f60vrvqXfY',
    'https://github.com/staronepromax/resolve-still-live-drop'
]);

// 1x1 transparent PNG fallback for startDrag icon if thumbnail creation ever fails
const FALLBACK_DRAG_ICON_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAQ0lEQVR4nO3BMQEAAADCoPVPbQ0PoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAeAMBYgAB2f4Q2QAAAABJRU5ErkJggg==';

let mainWindow = null;
let engine = null;
let hourlyCleanupTimer = null;

// Remember expanded bounds when toggling Mini "still" Pill Mode
let savedExpandedBounds = { width: 480, height: 720 };

// Track all files captured during this session so switching cache dir mid-session won't break drag/copy
const sessionFilePaths = new Set();

const appState = {
    autoCopy: true,
    theme: 'dark', // 'dark' | 'light'
    miniMode: false,
    status: {
        state: 'connecting',
        projectName: '',
        albumName: '',
        message: '正在连接 DaVinci Resolve...'
    },
    history: [] // newest first, capped at MAX_SESSION_HISTORY
};

function getSettingsPath() {
    return path.join(app.getPath('userData'), 'still_live_drop_settings.json');
}

function loadSettings() {
    try {
        const p = getSettingsPath();
        if (!fs.existsSync(p)) return;
        const raw = fs.readFileSync(p, 'utf8');
        const data = JSON.parse(raw);
        if (typeof data.customCacheDir === 'string' && data.customCacheDir.trim()) {
            cacheManager.setCustomCacheDir(data.customCacheDir);
        }
        if (typeof data.autoCopy === 'boolean') {
            appState.autoCopy = data.autoCopy;
        }
        if (data.theme === 'dark' || data.theme === 'light') {
            appState.theme = data.theme;
        }
    } catch {
        // Ignore corrupted or missing settings file
    }
}

function saveSettings() {
    try {
        const p = getSettingsPath();
        const dir = path.dirname(p);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        const payload = {
            customCacheDir: cacheManager.isUsingCustomCacheDir() ? cacheManager.getCacheDir() : '',
            autoCopy: appState.autoCopy,
            theme: appState.theme
        };
        fs.writeFileSync(p, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
        // Ignore write error
    }
}

function isAllowedStillPath(filePath) {
    if (!filePath || typeof filePath !== 'string') return false;
    return sessionFilePaths.has(filePath) || cacheManager.isPathInsideCacheDir(filePath);
}

function sendToRenderer(channel, payload) {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
        mainWindow.webContents.send(channel, payload);
    }
}

function buildDragIcon(filePath) {
    try {
        const img = nativeImage.createFromPath(filePath);
        if (!img.isEmpty()) {
            const size = img.getSize();
            const targetWidth = 140;
            const targetHeight = size.width > 0
                ? Math.max(40, Math.round((size.height / size.width) * targetWidth))
                : 79;
            return img.resize({ width: targetWidth, height: targetHeight, quality: 'good' });
        }
    } catch {
        // Fallback below
    }
    return nativeImage.createFromDataURL(FALLBACK_DRAG_ICON_DATA_URL);
}

function copyImageFileToClipboard(filePath) {
    if (!filePath || !fs.existsSync(filePath)) {
        return { ok: false, error: '文件不存在' };
    }
    try {
        const img = nativeImage.createFromPath(filePath);
        if (img.isEmpty()) {
            return { ok: false, error: '无法解码 JPG 图像' };
        }
        clipboard.writeImage(img);
        return { ok: true, count: 1 };
    } catch (err) {
        return { ok: false, error: err.message };
    }
}

/**
 * Copies multiple local files to the OS clipboard as native file objects:
 * - macOS: NSPasteboard NSURL objects via JXA (osascript -l JavaScript)
 * - Windows: CF_HDROP FileDropList via PowerShell (-STA)
 */
function copyMultipleFilesToClipboard(filePaths) {
    return clipboardHelper.copyMultipleFilesWithFallback(filePaths, {
        platform: process.platform,
        env: process.env,
        isAllowedPath: isAllowedStillPath,
        existsSync: fs.existsSync,
        copySingleImage: copyImageFileToClipboard,
        execFile
    });
}

function setMiniMode(enable) {
    if (!mainWindow || mainWindow.isDestroyed()) return appState.miniMode;
    const next = Boolean(enable);
    if (next === appState.miniMode) return appState.miniMode;

    if (next) {
        savedExpandedBounds = mainWindow.getBounds();

        const targetBounds = {
            x: Math.round(savedExpandedBounds.x),
            y: Math.round(savedExpandedBounds.y),
            width: MINI_W,
            height: MINI_H
        };

        appState.miniMode = true;
        mainWindow.setMinimumSize(MINI_W, MINI_H);
        mainWindow.setBounds(targetBounds, false);
        mainWindow.setResizable(false);
    } else {
        const pillBounds = mainWindow.getBounds();
        const display = screen.getDisplayMatching(pillBounds);
        const work = display.workArea;

        const targetW = Math.max(EXPANDED_MIN_W, savedExpandedBounds.width || 480);
        const targetH = Math.max(EXPANDED_MIN_H, savedExpandedBounds.height || 720);

        const targetBounds = {
            x: Math.round(Math.max(work.x, Math.min(pillBounds.x, work.x + work.width - targetW))),
            y: Math.round(Math.max(work.y, Math.min(pillBounds.y, work.y + work.height - targetH))),
            width: Math.round(targetW),
            height: Math.round(targetH)
        };

        appState.miniMode = false;
        mainWindow.setResizable(true);
        mainWindow.setBounds(targetBounds, false);
        mainWindow.setMinimumSize(EXPANDED_MIN_W, EXPANDED_MIN_H);
    }

    return appState.miniMode;
}

function handleStillCaptured(stillMeta) {
    let width = 0;
    let height = 0;
    let fileSize = 0;

    sessionFilePaths.add(stillMeta.filePath);

    try {
        const stat = fs.statSync(stillMeta.filePath);
        fileSize = stat.size;
    } catch {
        // Ignore
    }

    try {
        const img = nativeImage.createFromPath(stillMeta.filePath);
        if (!img.isEmpty()) {
            const size = img.getSize();
            width = size.width;
            height = size.height;

            // Auto-copy to OS clipboard (macOS NSPasteboard / Windows CF_DIB)
            if (appState.autoCopy) {
                clipboard.writeImage(img);
            }
        }
    } catch {
        // Ignore
    }

    const enrichedItem = {
        ...stillMeta,
        fileUrl: pathToFileURL(stillMeta.filePath).href,
        width,
        height,
        fileSize,
        copiedToClipboard: appState.autoCopy
    };

    appState.history.unshift(enrichedItem);
    if (appState.history.length > MAX_SESSION_HISTORY) {
        appState.history.length = MAX_SESSION_HISTORY;
    }

    sendToRenderer('still:new', enrichedItem);
}

function registerIpcHandlers() {
    ipcMain.handle('app:get-initial-state', () => {
        return {
            autoCopy: appState.autoCopy,
            theme: appState.theme,
            miniMode: appState.miniMode,
            status: appState.status,
            history: appState.history,
            cacheDir: cacheManager.getCacheDir(),
            isCustomCacheDir: cacheManager.isUsingCustomCacheDir(),
            platform: process.platform
        };
    });

    ipcMain.handle('control:toggle-autocopy', () => {
        appState.autoCopy = !appState.autoCopy;
        saveSettings();
        return { autoCopy: appState.autoCopy };
    });

    ipcMain.handle('control:toggle-theme', () => {
        appState.theme = appState.theme === 'dark' ? 'light' : 'dark';
        saveSettings();
        return { theme: appState.theme };
    });

    ipcMain.handle('control:clear-cache', () => {
        const removed = cacheManager.clearAllCache();
        appState.history = [];
        sessionFilePaths.clear();
        return { ok: true, removed };
    });

    ipcMain.handle('control:choose-cache-dir', async () => {
        if (!mainWindow || mainWindow.isDestroyed()) return { canceled: true };
        const result = await dialog.showOpenDialog(mainWindow, {
            title: '选择静帧缓存目录',
            defaultPath: cacheManager.getCacheDir(),
            buttonLabel: '设为缓存目录',
            properties: ['openDirectory', 'createDirectory']
        });

        if (result.canceled || !result.filePaths || !result.filePaths.length) {
            return { canceled: true };
        }

        const chosen = cacheManager.setCustomCacheDir(result.filePaths[0]);
        saveSettings();
        return {
            canceled: false,
            cacheDir: chosen,
            isCustomCacheDir: cacheManager.isUsingCustomCacheDir()
        };
    });

    ipcMain.handle('control:reset-cache-dir', () => {
        const defaultDir = cacheManager.setCustomCacheDir(null);
        saveSettings();
        return {
            cacheDir: defaultDir,
            isCustomCacheDir: false
        };
    });

    ipcMain.handle('window:toggle-mini-mode', (_event, forceState) => {
        const next = typeof forceState === 'boolean' ? forceState : !appState.miniMode;
        const miniMode = setMiniMode(next);
        return { miniMode };
    });

    ipcMain.handle('window:close', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.close();
        }
        return { ok: true };
    });

    ipcMain.handle('still:copy-clipboard', (_event, filePath) => {
        if (!isAllowedStillPath(filePath)) {
            return { ok: false, error: '非法文件路径' };
        }
        return copyImageFileToClipboard(filePath);
    });

    ipcMain.handle('still:copy-multiple', async (_event, filePaths) => {
        return await copyMultipleFilesToClipboard(filePaths);
    });

    ipcMain.handle('still:reveal-in-folder', (_event, filePath) => {
        if (!isAllowedStillPath(filePath) || !fs.existsSync(filePath)) {
            return { ok: false };
        }
        shell.showItemInFolder(filePath);
        return { ok: true };
    });

    ipcMain.handle('still:open-cache-dir', () => {
        const dir = cacheManager.getCacheDir();
        shell.openPath(dir);
        return { ok: true, dir };
    });

    // Author links & text copy (WeChat ID)
    ipcMain.handle('app:open-external', async (_event, url) => {
        if (typeof url !== 'string' || !ALLOWED_EXTERNAL_URLS.has(url)) {
            return { ok: false };
        }
        try {
            await shell.openExternal(url);
            return { ok: true };
        } catch {
            return { ok: false };
        }
    });

    ipcMain.handle('app:copy-text', (_event, text) => {
        if (typeof text !== 'string' || !text) return { ok: false };
        clipboard.writeText(text);
        return { ok: true };
    });

    // Native cross-platform OS Drag & Drop out of DaVinci Resolve (single or multi-file)
    ipcMain.on('still:start-drag', (event, payload) => {
        const rawList = Array.isArray(payload) ? payload : [payload];
        const validFiles = rawList.filter((p) => isAllowedStillPath(p) && fs.existsSync(p));
        if (!validFiles.length) return;

        const dragIcon = buildDragIcon(validFiles[0]);
        try {
            if (validFiles.length > 1) {
                event.sender.startDrag({
                    files: validFiles,
                    icon: dragIcon
                });
            } else {
                event.sender.startDrag({
                    file: validFiles[0],
                    icon: dragIcon
                });
            }
        } catch {
            // Silently ignore if drag session was cancelled by OS
        }
    });
}

function createWindow() {
    const isMac = process.platform === 'darwin';

    const winOptions = {
        width: 480,
        height: 720,
        minWidth: EXPANDED_MIN_W,
        minHeight: EXPANDED_MIN_H,
        title: 'Resolve Still Live Drop',
        frame: false,
        autoHideMenuBar: true,
        alwaysOnTop: true,
        // Disable OS vibrancy & native rectangular shadow on macOS transparent window
        // so the 999px-radius floating "still" pill has ZERO gray corner artifacts
        hasShadow: !isMac,
        roundedCorners: false,
        backgroundColor: isMac ? '#00000000' : '#17191D',
        transparent: isMac,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
            backgroundThrottling: false // Keep real-time UI updates active in background
        }
    };

    mainWindow = new BrowserWindow(winOptions);

    // Always float on top of DaVinci Resolve by default
    mainWindow.setAlwaysOnTop(true, 'floating');

    if (!isMac) {
        mainWindow.setMenuBarVisibility(false);
    }

    mainWindow.webContents.once('did-finish-load', () => {
        sendToRenderer('resolve:status', appState.status);
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
        if (engine) {
            engine.cleanup();
        }
        app.quit();
    });

    mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

function startEngine() {
    // Auto-cleanup plugin-generated JPGs older than 3 days on startup and hourly
    cacheManager.cleanupExpiredCache();
    hourlyCleanupTimer = setInterval(() => {
        cacheManager.cleanupExpiredCache();
    }, HOURLY_CLEANUP_MS);

    engine = new ResolveStillEngine({
        onStatus: (status) => {
            appState.status = status;
            sendToRenderer('resolve:status', status);
        },
        onStillCaptured: (stillMeta) => {
            handleStillCaptured(stillMeta);
        },
        onResolveQuit: () => {
            app.quit();
        },
        onLog: (msg) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents
                    .executeJavaScript(`console.debug(${JSON.stringify('[StillLiveDrop] ' + msg)});`)
                    .catch(() => {});
            }
        }
    });

    engine.start();
}

app.whenReady().then(() => {
    loadSettings();
    registerIpcHandlers();
    createWindow();
    startEngine();
});

app.on('before-quit', () => {
    if (hourlyCleanupTimer) {
        clearInterval(hourlyCleanupTimer);
        hourlyCleanupTimer = null;
    }
    if (engine) {
        engine.cleanup();
    }
});

app.on('window-all-closed', () => {
    app.quit();
});
