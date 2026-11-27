'use strict';

const path = require('path');
const cacheManager = require('./cacheManager');

const PLUGIN_ID = 'com.resolvestill.livedrop';
const POLL_INTERVAL_MS = 800;

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizePrefixPart(str) {
    if (!str || typeof str !== 'string') return 'still';
    const cleaned = str.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 24);
    return cleaned || 'still';
}

class ResolveStillEngine {
    constructor({ onStatus, onStillCaptured, onResolveQuit, onLog } = {}) {
        this.onStatus = onStatus || (() => {});
        this.onStillCaptured = onStillCaptured || (() => {});
        this.onResolveQuit = onResolveQuit || (() => {});
        this.onLog = onLog || (() => {});

        this.WorkflowIntegration = null;
        this.resolveObj = null;
        this.initialized = false;

        this.paused = false;
        this.isRendering = false;
        this.stopped = false;
        this.pollTimer = null;
        this.exportSeq = 0;

        // Baseline tracking: records state when plugin opens or project/album changes
        // Ensures only stills grabbed AFTER opening the plugin are exported and displayed
        this.baseline = null; // { projectName, albumName, stillCount }
        this.lastStatusSignature = '';
    }

    emitStatus(status) {
        const sig = JSON.stringify(status);
        if (sig !== this.lastStatusSignature) {
            this.lastStatusSignature = sig;
            this.onStatus(status);
        }
    }

    loadNativeModule() {
        if (this.WorkflowIntegration) return this.WorkflowIntegration;

        const modulePath = path.join(__dirname, '..', 'WorkflowIntegration.node');
        try {
            this.WorkflowIntegration = require(modulePath);
            return this.WorkflowIntegration;
        } catch (err) {
            this.onLog(`Failed to load WorkflowIntegration.node: ${err.message}`);
            this.emitStatus({
                state: 'error',
                message: `无法加载 WorkflowIntegration.node: ${err.message}`
            });
            return null;
        }
    }

    init() {
        if (this.initialized && this.resolveObj) {
            return true;
        }

        const wi = this.loadNativeModule();
        if (!wi) return false;

        try {
            // Use the official synchronous Initialize + GetResolve pattern from BMD SamplePlugin
            const isSuccess = wi.Initialize(PLUGIN_ID);
            if (!isSuccess) {
                this.emitStatus({
                    state: 'disconnected',
                    message: 'Initialize 失败：请确认 Resolve Studio 且开启 External scripting = Local'
                });
                return false;
            }

            const resolveObj = wi.GetResolve();
            if (!resolveObj) {
                this.emitStatus({
                    state: 'disconnected',
                    message: 'GetResolve 返回空对象，正在重试连接...'
                });
                return false;
            }

            this.resolveObj = resolveObj;
            this.initialized = true;

            // Configure API timeout AFTER Initialize succeeds
            try {
                if (typeof wi.SetAPITimeout === 'function') {
                    wi.SetAPITimeout(5);
                }
            } catch (timeoutErr) {
                this.onLog(`SetAPITimeout skipped: ${timeoutErr.message}`);
            }

            // Register official host lifecycle callbacks
            if (typeof wi.RegisterCallback === 'function') {
                try {
                    wi.RegisterCallback('RenderStart', () => {
                        this.isRendering = true;
                        this.emitStatus({
                            state: 'rendering',
                            projectName: this.baseline ? this.baseline.projectName : '',
                            albumName: this.baseline ? this.baseline.albumName : '',
                            message: '渲染队列运行中，已自动静默暂停'
                        });
                    });
                    wi.RegisterCallback('RenderStop', () => {
                        this.isRendering = false;
                    });
                    wi.RegisterCallback('ResolveQuit', () => {
                        this.stop();
                        this.onResolveQuit();
                    });
                } catch (cbErr) {
                    this.onLog(`Callback registration note: ${cbErr.message}`);
                }
            }

            return true;
        } catch (err) {
            this.onLog(`Resolve init error: ${err && err.message ? err.message : String(err)}`);
            this.emitStatus({
                state: 'disconnected',
                message: `连接异常: ${err && err.message ? err.message : String(err)}`
            });
            return false;
        }
    }

    start() {
        this.stopped = false;
        this.scheduleNextPoll(200);
    }

    setPaused(paused) {
        this.paused = Boolean(paused);
        if (this.paused) {
            this.emitStatus({
                state: 'paused',
                projectName: this.baseline ? this.baseline.projectName : '',
                albumName: this.baseline ? this.baseline.albumName : '',
                message: '监听已暂停'
            });
        } else {
            // Reset baseline on resume so stills grabbed while paused won't flood export
            this.baseline = null;
            this.lastStatusSignature = '';
        }
    }

    scheduleNextPoll(delayMs = POLL_INTERVAL_MS) {
        if (this.stopped) return;
        if (this.pollTimer) {
            clearTimeout(this.pollTimer);
        }
        this.pollTimer = setTimeout(() => {
            this.pollOnce().finally(() => {
                this.scheduleNextPoll(POLL_INTERVAL_MS);
            });
        }, delayMs);
    }

    async pollOnce() {
        if (this.stopped || this.paused || this.isRendering) {
            return;
        }

        const ready = this.init();
        if (!ready || !this.resolveObj) {
            return;
        }

        const resolve = this.resolveObj;

        try {
            const projectManager = resolve.GetProjectManager();
            if (!projectManager) {
                this.baseline = null;
                this.emitStatus({ state: 'no_project', message: '未检测到工程管理器' });
                return;
            }

            const project = projectManager.GetCurrentProject();
            if (!project) {
                this.baseline = null;
                this.emitStatus({ state: 'no_project', message: '未打开工程' });
                return;
            }

            const projectName = project.GetName() || 'Untitled Project';

            // Skip silently while render queue is running
            if (typeof project.IsRenderingInProgress === 'function' && project.IsRenderingInProgress()) {
                this.emitStatus({
                    state: 'rendering',
                    projectName,
                    albumName: this.baseline ? this.baseline.albumName : '',
                    message: '渲染中，已静默暂停'
                });
                return;
            }

            // Skip silently when not in Color page
            const currentPage = resolve.GetCurrentPage();
            if (currentPage !== 'color') {
                this.emitStatus({
                    state: 'idle_page',
                    projectName,
                    albumName: this.baseline ? this.baseline.albumName : '',
                    page: currentPage || '',
                    message: `当前位于 ${currentPage || '非调色'} 页面，切到 Color 页面即可自动抓取`
                });
                return;
            }

            // Query Gallery -> CurrentStillAlbum -> GetStills()
            const gallery = project.GetGallery();
            if (!gallery) {
                this.emitStatus({
                    state: 'no_album',
                    projectName,
                    message: '无法访问 Gallery 静帧库'
                });
                return;
            }

            const album = gallery.GetCurrentStillAlbum();
            if (!album) {
                this.baseline = null;
                this.emitStatus({
                    state: 'no_album',
                    projectName,
                    message: '未选中静帧相册'
                });
                return;
            }

            const albumName = gallery.GetAlbumName(album) || 'Stills';
            const stills = album.GetStills();
            const stillList = Array.isArray(stills) ? stills : [];
            const currentCount = stillList.length;

            // Baseline state check: (projectName, albumName, stillCount)
            if (
                !this.baseline ||
                this.baseline.projectName !== projectName ||
                this.baseline.albumName !== albumName
            ) {
                this.baseline = {
                    projectName,
                    albumName,
                    stillCount: currentCount
                };
                this.emitStatus({
                    state: 'watching',
                    projectName,
                    albumName,
                    stillCount: currentCount,
                    message: '已连接 · 正在监听新增静帧'
                });
                return;
            }

            // User deleted stills in Resolve: silently lower baseline
            if (currentCount < this.baseline.stillCount) {
                this.baseline.stillCount = currentCount;
                this.emitStatus({
                    state: 'watching',
                    projectName,
                    albumName,
                    stillCount: currentCount,
                    message: '已连接 · 正在监听新增静帧'
                });
                return;
            }

            // Same project & same album, new stills detected!
            if (currentCount > this.baseline.stillCount) {
                const newStills = stillList.slice(this.baseline.stillCount);
                this.baseline.stillCount = currentCount;

                this.emitStatus({
                    state: 'exporting',
                    projectName,
                    albumName,
                    stillCount: currentCount,
                    message: `正在导出 ${newStills.length} 张新静帧...`
                });

                for (const still of newStills) {
                    if (this.stopped || this.paused) break;
                    await this.exportSingleStill(album, still, projectName, albumName);
                }
            }

            this.emitStatus({
                state: 'watching',
                projectName,
                albumName,
                stillCount: this.baseline.stillCount,
                message: '已连接 · 正在监听新增静帧'
            });
        } catch (err) {
            const msg = err && err.message ? err.message : String(err);
            this.onLog(`Poll error: ${msg}`);
            // If we haven't connected yet, surface the error rather than staying stuck on "连接中"
            if (!this.baseline) {
                this.emitStatus({
                    state: 'disconnected',
                    message: `等待 Resolve 响应 (${msg})`
                });
            }
        }
    }

    async exportSingleStill(album, still, projectName, albumName) {
        const exportDir = cacheManager.getCacheDir();
        const timestamp = Date.now();
        this.exportSeq += 1;
        const prefix = `still_${sanitizePrefixPart(albumName)}_${timestamp}_${this.exportSeq}`;

        let label = '';
        try {
            if (typeof album.GetLabel === 'function') {
                label = album.GetLabel(still) || '';
            }
        } catch {
            // Optional label
        }

        // Export through Resolve's native color pipeline (100% color-accurate)
        const exported = album.ExportStills([still], exportDir, prefix, 'jpg');
        if (!exported) {
            this.onLog(`ExportStills returned false for prefix=${prefix}`);
            return;
        }

        // Locate generated JPG and immediately purge companion .drx file
        let jpgPath = cacheManager.findExportedJpgAndCleanDrx(exportDir, prefix);
        if (!jpgPath) {
            await sleep(140);
            jpgPath = cacheManager.findExportedJpgAndCleanDrx(exportDir, prefix);
        }

        if (!jpgPath) {
            this.onLog(`Exported JPG not found for prefix=${prefix}`);
            return;
        }

        // Extra safety sweep for any delayed .drx write
        setTimeout(() => {
            cacheManager.findExportedJpgAndCleanDrx(exportDir, prefix);
        }, 250);

        this.onStillCaptured({
            id: `${timestamp}_${this.exportSeq}`,
            filePath: jpgPath,
            fileName: path.basename(jpgPath),
            projectName,
            albumName,
            label,
            capturedAt: new Date(timestamp).toISOString()
        });
    }

    stop() {
        this.stopped = true;
        if (this.pollTimer) {
            clearTimeout(this.pollTimer);
            this.pollTimer = null;
        }
    }

    cleanup() {
        this.stop();
        if (this.WorkflowIntegration && this.initialized) {
            try {
                if (typeof this.WorkflowIntegration.DeregisterCallback === 'function') {
                    this.WorkflowIntegration.DeregisterCallback('RenderStart');
                    this.WorkflowIntegration.DeregisterCallback('RenderStop');
                    this.WorkflowIntegration.DeregisterCallback('ResolveQuit');
                }
                this.WorkflowIntegration.CleanUp();
            } catch {
                // Ignore cleanup errors during shutdown
            }
        }
        this.initialized = false;
        this.resolveObj = null;
    }
}

module.exports = {
    ResolveStillEngine,
    PLUGIN_ID
};
