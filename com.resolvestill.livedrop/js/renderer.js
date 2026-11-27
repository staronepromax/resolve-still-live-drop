'use strict';

(function () {
    const api = window.stillDropAPI;
    if (!api) return;

    const MAX_GRID_ITEMS = 60;

    // Mini Pill Elements
    const miniPill = document.getElementById('miniPill');
    const miniStatusDot = document.getElementById('miniStatusDot');
    const miniCountBadge = document.getElementById('miniCountBadge');
    const btnExpandFromMini = document.getElementById('btnExpandFromMini');

    // Main Shell Elements
    const appShell = document.getElementById('appShell');
    const btnMiniMode = document.getElementById('btnMiniMode');
    const btnWinClose = document.getElementById('btnWinClose');

    const statusDot = document.getElementById('statusDot');
    const projectTitle = document.getElementById('projectTitle');
    const albumSubtitle = document.getElementById('albumSubtitle');
    const footerMessage = document.getElementById('footerMessage');

    const cachePathLabel = document.getElementById('cachePathLabel');
    const btnChooseCache = document.getElementById('btnChooseCache');
    const btnResetCache = document.getElementById('btnResetCache');
    const btnOpenCache = document.getElementById('btnOpenCache');

    const btnAutoCopy = document.getElementById('btnAutoCopy');
    const btnDensity = document.getElementById('btnDensity');
    const btnClear = document.getElementById('btnClear');

    const gridWorkspace = document.getElementById('gridWorkspace');
    const emptyState = document.getElementById('emptyState');
    const emptyShortcut = document.getElementById('emptyShortcut');
    const gridCount = document.getElementById('gridCount');
    const stillGrid = document.getElementById('stillGrid');
    const selectionBox = document.getElementById('selectionBox');

    // Theme & Author Controls
    const btnThemeToggle = document.getElementById('btnThemeToggle');
    const iconSun = document.getElementById('iconSun');
    const iconMoon = document.getElementById('iconMoon');
    const btnAuthorHome = document.getElementById('btnAuthorHome');
    const authorModal = document.getElementById('authorModal');
    const btnAuthorClose = document.getElementById('btnAuthorClose');
    const btnLinkBili = document.getElementById('btnLinkBili');
    const btnLinkXhs = document.getElementById('btnLinkXhs');
    const btnCopyWechat = document.getElementById('btnCopyWechat');
    const btnLinkGithub = document.getElementById('btnLinkGithub');

    // Context Menu & Confirm Delete Modal
    const contextMenu = document.getElementById('contextMenu');
    const ctxCopySelected = document.getElementById('ctxCopySelected');
    const ctxCopyCount = document.getElementById('ctxCopyCount');
    const ctxDivider = document.getElementById('ctxDivider');
    const ctxDeleteAll = document.getElementById('ctxDeleteAll');

    const confirmDeleteModal = document.getElementById('confirmDeleteModal');
    const btnCancelDelete = document.getElementById('btnCancelDelete');
    const btnConfirmDelete = document.getElementById('btnConfirmDelete');

    // Lightbox Elements
    const lightbox = document.getElementById('lightbox');
    const lightboxTitle = document.getElementById('lightboxTitle');
    const lightboxImg = document.getElementById('lightboxImg');
    const lightboxBody = document.getElementById('lightboxBody');
    const btnLightboxCopy = document.getElementById('btnLightboxCopy');
    const btnLightboxReveal = document.getElementById('btnLightboxReveal');
    const btnLightboxClose = document.getElementById('btnLightboxClose');
    const toastEl = document.getElementById('toast');

    // State
    let stillItems = []; // newest first
    const selectedIds = new Set();
    let compactGrid = false;
    let isMiniMode = false;
    let currentTheme = 'dark';
    let lightboxItem = null;
    let toastTimer = null;
    let flashTimer = null;

    // Marquee Box Selection State
    let isMarqueeActive = false;
    let marqueeStartX = 0;
    let marqueeStartY = 0;
    let marqueeMoved = false;

    function showToast(text, durationMs = 2000) {
        if (isMiniMode) return;
        toastEl.textContent = text;
        toastEl.classList.remove('hidden');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toastEl.classList.add('hidden');
        }, durationMs);
    }

    function flashMiniPill() {
        miniPill.classList.add('flash');
        if (flashTimer) clearTimeout(flashTimer);
        flashTimer = setTimeout(() => {
            miniPill.classList.remove('flash');
        }, 700);
    }

    function applyTheme(theme) {
        currentTheme = theme === 'light' ? 'light' : 'dark';
        document.body.classList.toggle('theme-light', currentTheme === 'light');
        document.body.classList.toggle('theme-dark', currentTheme === 'dark');
        iconSun.classList.toggle('hidden', currentTheme === 'light');
        iconMoon.classList.toggle('hidden', currentTheme === 'dark');
    }

    function formatTime(isoStr) {
        try {
            const d = new Date(isoStr);
            return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
        } catch {
            return '—';
        }
    }

    function formatBytes(bytes) {
        if (!bytes || bytes <= 0) return '';
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    function shortenPath(dirPath) {
        if (!dirPath) return '默认临时目录';
        const parts = dirPath.split(/[\\/]/).filter(Boolean);
        if (parts.length <= 2) return dirPath;
        return `.../${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
    }

    function renderCacheDir(cacheDir, isCustom) {
        cachePathLabel.textContent = isCustom
            ? `缓存: ${shortenPath(cacheDir)}`
            : `缓存(默认): ${shortenPath(cacheDir)}`;
        cachePathLabel.title = `当前缓存目录: ${cacheDir || ''}`;
        btnResetCache.classList.toggle('hidden', !isCustom);
    }

    function renderMiniMode(mini, animate = false) {
        isMiniMode = Boolean(mini);
        miniPill.classList.remove('leaving', 'entering');
        appShell.classList.remove('leaving', 'entering');

        miniPill.classList.toggle('hidden', !isMiniMode);
        appShell.classList.toggle('hidden', isMiniMode);

        if (animate) {
            const targetEl = isMiniMode ? miniPill : appShell;
            void targetEl.offsetWidth;
            targetEl.classList.add('entering');
        }

        if (isMiniMode) {
            closeLightbox();
            closeAuthorModal();
            closeConfirmDeleteModal();
            hideContextMenu();
            toastEl.classList.add('hidden');
        }
    }

    function renderMiniBadge() {
        if (stillItems.length > 0) {
            miniCountBadge.textContent = stillItems.length > 99 ? '99+' : String(stillItems.length);
            miniCountBadge.classList.remove('hidden');
        } else {
            miniCountBadge.classList.add('hidden');
        }
    }

    function updateSelectionClasses() {
        const cards = stillGrid.querySelectorAll('.still-card');
        cards.forEach((card) => {
            const id = card.getAttribute('data-id');
            card.classList.toggle('selected', selectedIds.has(id));
        });

        if (selectedIds.size > 0) {
            gridCount.textContent = `已选 ${selectedIds.size} / ${stillItems.length} 张 · 可直接粘贴或拖出`;
        } else {
            gridCount.textContent = `${stillItems.length} 张 · 空白处框选多选复制 · 右键菜单`;
        }
    }

    function getSelectedFilePaths() {
        return stillItems
            .filter((item) => selectedIds.has(item.id))
            .map((item) => item.filePath);
    }

    async function copySelectedStills() {
        const paths = getSelectedFilePaths();
        if (!paths.length) return;
        const res = await api.copyMultipleToClipboard(paths);
        if (window.stillClipboardHelper && typeof window.stillClipboardHelper.formatCopyResultToast === 'function') {
            showToast(window.stillClipboardHelper.formatCopyResultToast(res, paths.length));
            return;
        }
        if (!res || !res.ok || !res.count) {
            showToast('复制所选内容失败');
        } else if (res.degraded || res.status === 'partial' || (paths.length > 1 && res.count < paths.length)) {
            showToast(res.count === 1
                ? `多选复制降级：仅复制了第 1 张（共 ${paths.length} 张）`
                : `部分复制成功：已复制 ${res.count} / ${paths.length} 张`);
        } else {
            const countText = res.count > 1 ? `（${res.count} 张）` : '';
            showToast(`已经复制所选内容${countText}`);
        }
    }

    function renderStatus(status) {
        if (!status) return;
        const state = status.state || 'connecting';

        statusDot.className = `status-dot ${state}`;
        miniStatusDot.className = `status-dot ${state}`;

        if (status.projectName) {
            projectTitle.textContent = status.projectName;
            projectTitle.title = `工程: ${status.projectName}`;
        } else if (state === 'no_project') {
            projectTitle.textContent = '未打开工程';
        } else if (state === 'disconnected' || state === 'error') {
            projectTitle.textContent = '未连接 DaVinci Resolve';
        }

        if (status.albumName) {
            const countText = typeof status.stillCount === 'number' ? ` (${status.stillCount})` : '';
            albumSubtitle.textContent = `相册: ${status.albumName}${countText}`;
            albumSubtitle.title = `静帧相册: ${status.albumName}`;
        } else if (status.message) {
            albumSubtitle.textContent = status.message;
        }

        if (state === 'watching') {
            footerMessage.textContent = '已连接 · 后台实时抓取就绪';
            footerMessage.title = footerMessage.textContent;
        } else if (status.message) {
            footerMessage.textContent = status.message;
            footerMessage.title = status.message;
        }
    }

    function renderControls({ autoCopy }) {
        if (typeof autoCopy === 'boolean') {
            btnAutoCopy.classList.toggle('active', autoCopy);
        }
    }

    function renderGrid() {
        stillGrid.classList.toggle('compact', compactGrid);
        renderMiniBadge();

        // Remove stale selected IDs
        const validIds = new Set(stillItems.map((i) => i.id));
        for (const id of Array.from(selectedIds)) {
            if (!validIds.has(id)) selectedIds.delete(id);
        }

        if (!stillItems.length) {
            emptyState.classList.remove('hidden');
            stillGrid.classList.add('hidden');
            stillGrid.innerHTML = '';
            updateSelectionClasses();
            return;
        }

        emptyState.classList.add('hidden');
        stillGrid.classList.remove('hidden');
        stillGrid.innerHTML = '';

        stillItems.forEach((item, index) => {
            const card = document.createElement('div');
            card.className = 'still-card' + (index === 0 ? ' is-latest' : '') + (selectedIds.has(item.id) ? ' selected' : '');
            card.setAttribute('data-id', item.id);
            card.draggable = true;
            card.title = '按住直接拖出 · Cmd/Ctrl+点击多选 · 空白处框选自动复制 · 单击放大';

            // Native OS Drag & Drop (supports multi-file drag when multiple items are selected)
            card.addEventListener('dragstart', (e) => {
                e.preventDefault();
                if (selectedIds.has(item.id) && selectedIds.size > 1) {
                    api.startDrag(getSelectedFilePaths());
                } else {
                    api.startDrag(item.filePath);
                }
            });

            card.addEventListener('click', (e) => {
                hideContextMenu();
                if (e.metaKey || e.ctrlKey) {
                    if (selectedIds.has(item.id)) {
                        selectedIds.delete(item.id);
                    } else {
                        selectedIds.add(item.id);
                    }
                    updateSelectionClasses();
                    if (selectedIds.size > 0) {
                        copySelectedStills();
                    }
                    return;
                }
                openLightbox(item);
            });

            const media = document.createElement('div');
            media.className = 'still-media';

            const img = document.createElement('img');
            img.src = item.fileUrl;
            img.alt = item.label || item.fileName;
            img.draggable = false;
            media.appendChild(img);

            if (index === 0) {
                const badge = document.createElement('span');
                badge.className = 'latest-badge';
                badge.textContent = '最新';
                media.appendChild(badge);
            }

            const checkBadge = document.createElement('span');
            checkBadge.className = 'select-check';
            checkBadge.textContent = '✓';
            media.appendChild(checkBadge);

            const hoverActions = document.createElement('div');
            hoverActions.className = 'card-hover-actions';

            const copyBtn = document.createElement('button');
            copyBtn.className = 'mini-btn';
            copyBtn.textContent = '复制';
            copyBtn.title = '复制图片到剪贴板';
            copyBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const res = await api.copyToClipboard(item.filePath);
                showToast(res && res.ok ? '已经复制所选内容' : '复制失败');
            });

            const revealBtn = document.createElement('button');
            revealBtn.className = 'mini-btn';
            revealBtn.textContent = '定位';
            revealBtn.title = '在系统文件夹中显示';
            revealBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                api.revealInFolder(item.filePath);
            });

            hoverActions.appendChild(copyBtn);
            hoverActions.appendChild(revealBtn);
            media.appendChild(hoverActions);

            const meta = document.createElement('div');
            meta.className = 'still-meta';

            const timeEl = document.createElement('span');
            timeEl.className = 'still-time';
            timeEl.textContent = formatTime(item.capturedAt);

            const infoEl = document.createElement('span');
            infoEl.className = 'still-info';
            const resText = item.width && item.height ? `${item.width}×${item.height}` : 'JPG';
            const sizeText = formatBytes(item.fileSize);
            infoEl.textContent = sizeText ? `${resText} · ${sizeText}` : resText;

            meta.appendChild(timeEl);
            meta.appendChild(infoEl);

            card.appendChild(media);
            card.appendChild(meta);
            stillGrid.appendChild(card);
        });

        updateSelectionClasses();
    }

    // =========================================================
    // Marquee Box Selection (框选多选 -> 松手自动复制并弹提示)
    // =========================================================
    function rectsIntersect(a, b) {
        return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
    }

    gridWorkspace.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return; // left click only
        hideContextMenu();

        // Don't start marquee if user clicked on a card, button, or empty state
        if (e.target.closest('.still-card') || e.target.closest('button')) return;

        isMarqueeActive = true;
        marqueeMoved = false;
        marqueeStartX = e.clientX;
        marqueeStartY = e.clientY;

        if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
            selectedIds.clear();
            updateSelectionClasses();
        }
    });

    window.addEventListener('mousemove', (e) => {
        if (!isMarqueeActive) return;

        const dx = Math.abs(e.clientX - marqueeStartX);
        const dy = Math.abs(e.clientY - marqueeStartY);
        if (!marqueeMoved && dx < 6 && dy < 6) return;

        marqueeMoved = true;

        const left = Math.min(marqueeStartX, e.clientX);
        const top = Math.min(marqueeStartY, e.clientY);
        const width = Math.abs(e.clientX - marqueeStartX);
        const height = Math.abs(e.clientY - marqueeStartY);

        selectionBox.style.left = `${left}px`;
        selectionBox.style.top = `${top}px`;
        selectionBox.style.width = `${width}px`;
        selectionBox.style.height = `${height}px`;
        selectionBox.classList.remove('hidden');

        const boxRect = { left, top, right: left + width, bottom: top + height };
        const cards = stillGrid.querySelectorAll('.still-card');
        selectedIds.clear();
        cards.forEach((card) => {
            const rect = card.getBoundingClientRect();
            if (rectsIntersect(boxRect, rect)) {
                selectedIds.add(card.getAttribute('data-id'));
            }
        });
        updateSelectionClasses();
    });

    window.addEventListener('mouseup', () => {
        if (!isMarqueeActive) return;
        isMarqueeActive = false;
        selectionBox.classList.add('hidden');

        if (marqueeMoved && selectedIds.size > 0) {
            copySelectedStills();
        }
    });

    // =========================================================
    // Right-Click Context Menu -> "删除所有" -> Confirm Modal
    // =========================================================
    function showContextMenu(clientX, clientY) {
        const hasSelection = selectedIds.size > 0;
        ctxCopySelected.classList.toggle('hidden', !hasSelection);
        ctxDivider.classList.toggle('hidden', !hasSelection);
        if (hasSelection) {
            ctxCopyCount.textContent = `${selectedIds.size} 张`;
        }

        contextMenu.classList.remove('hidden');
        const menuW = contextMenu.offsetWidth || 160;
        const menuH = contextMenu.offsetHeight || 80;
        const x = Math.min(clientX, window.innerWidth - menuW - 8);
        const y = Math.min(clientY, window.innerHeight - menuH - 8);
        contextMenu.style.left = `${Math.max(8, x)}px`;
        contextMenu.style.top = `${Math.max(8, y)}px`;
    }

    function hideContextMenu() {
        contextMenu.classList.add('hidden');
    }

    gridWorkspace.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        showContextMenu(e.clientX, e.clientY);
    });

    window.addEventListener('click', (e) => {
        if (!e.target.closest('#contextMenu')) {
            hideContextMenu();
        }
    });

    ctxCopySelected.addEventListener('click', () => {
        hideContextMenu();
        copySelectedStills();
    });

    ctxDeleteAll.addEventListener('click', () => {
        hideContextMenu();
        openConfirmDeleteModal();
    });

    function openConfirmDeleteModal() {
        confirmDeleteModal.classList.remove('hidden');
    }

    function closeConfirmDeleteModal() {
        confirmDeleteModal.classList.add('hidden');
    }

    btnCancelDelete.addEventListener('click', closeConfirmDeleteModal);
    confirmDeleteModal.querySelector('.modal-backdrop').addEventListener('click', closeConfirmDeleteModal);

    btnConfirmDelete.addEventListener('click', async () => {
        closeConfirmDeleteModal();
        const res = await api.clearCache();
        stillItems = [];
        selectedIds.clear();
        renderGrid();
        showToast(`已删除所有静帧 (${res.removed || 0} 个文件)`);
    });

    // =========================================================
    // Modals & Toolbar Actions
    // =========================================================
    function openAuthorModal() {
        authorModal.classList.remove('hidden');
    }

    function closeAuthorModal() {
        authorModal.classList.add('hidden');
    }

    function openLightbox(item) {
        if (!item) return;
        lightboxItem = item;
        lightboxTitle.textContent = `${item.label || item.fileName} (${item.width || '?'}×${item.height || '?'})`;
        lightboxImg.src = item.fileUrl;
        lightbox.classList.remove('hidden');
    }

    function closeLightbox() {
        lightbox.classList.add('hidden');
        lightboxItem = null;
    }

    let isSwitchingMode = false;

    async function switchMiniModeWithAnimation(toMini) {
        if (isSwitchingMode || toMini === isMiniMode) return;
        isSwitchingMode = true;

        try {
            if (toMini) {
                // Swap to mini pill immediately (0ms latency), then shrink window bounds
                renderMiniMode(true, true);
                await api.toggleMiniMode(true);
            } else {
                // Expand window bounds first, then reveal expanded panel cleanly
                await api.toggleMiniMode(false);
                renderMiniMode(false, true);
            }
        } finally {
            isSwitchingMode = false;
        }
    }

    btnMiniMode.addEventListener('click', () => {
        switchMiniModeWithAnimation(true);
    });

    btnExpandFromMini.addEventListener('click', () => {
        switchMiniModeWithAnimation(false);
    });

    btnWinClose.addEventListener('click', () => {
        api.closeWindow();
    });

    btnThemeToggle.addEventListener('click', async () => {
        const res = await api.toggleTheme();
        if (res && res.theme) {
            applyTheme(res.theme);
        }
    });

    btnAuthorHome.addEventListener('click', openAuthorModal);
    btnAuthorClose.addEventListener('click', closeAuthorModal);
    authorModal.querySelector('.modal-backdrop').addEventListener('click', closeAuthorModal);

    btnLinkBili.addEventListener('click', async () => {
        await api.openExternal(btnLinkBili.getAttribute('data-url'));
    });

    btnLinkXhs.addEventListener('click', async () => {
        await api.openExternal(btnLinkXhs.getAttribute('data-url'));
    });

    btnCopyWechat.addEventListener('click', async () => {
        const wx = btnCopyWechat.getAttribute('data-wechat');
        const res = await api.copyText(wx);
        showToast(res && res.ok ? `已复制微信号：${wx}` : '复制失败');
    });

    if (btnLinkGithub) {
        btnLinkGithub.addEventListener('click', async () => {
            await api.openExternal(btnLinkGithub.getAttribute('data-url'));
        });
    }

    lightboxBody.addEventListener('dragstart', (e) => {
        if (!lightboxItem) return;
        e.preventDefault();
        api.startDrag(lightboxItem.filePath);
    });

    btnLightboxCopy.addEventListener('click', async () => {
        if (!lightboxItem) return;
        const res = await api.copyToClipboard(lightboxItem.filePath);
        showToast(res && res.ok ? '已经复制所选内容' : '复制失败');
    });

    btnLightboxReveal.addEventListener('click', () => {
        if (!lightboxItem) return;
        api.revealInFolder(lightboxItem.filePath);
    });

    btnLightboxClose.addEventListener('click', closeLightbox);
    lightbox.querySelector('.modal-backdrop').addEventListener('click', closeLightbox);

    // Keyboard shortcuts: Esc, Cmd/Ctrl+A (select all), Cmd/Ctrl+C (copy selected)
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            hideContextMenu();
            if (!lightbox.classList.contains('hidden')) closeLightbox();
            if (!authorModal.classList.contains('hidden')) closeAuthorModal();
            if (!confirmDeleteModal.classList.contains('hidden')) closeConfirmDeleteModal();
            if (selectedIds.size > 0) {
                selectedIds.clear();
                updateSelectionClasses();
            }
            return;
        }

        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && stillItems.length > 0) {
            e.preventDefault();
            stillItems.forEach((item) => selectedIds.add(item.id));
            updateSelectionClasses();
            copySelectedStills();
            return;
        }

        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && selectedIds.size > 0) {
            e.preventDefault();
            copySelectedStills();
        }
    });

    // Toolbar buttons
    btnAutoCopy.addEventListener('click', async () => {
        const res = await api.toggleAutoCopy();
        renderControls({ autoCopy: res.autoCopy });
        showToast(res.autoCopy ? '已开启自动复制剪贴板' : '已关闭自动复制');
    });

    btnDensity.addEventListener('click', () => {
        compactGrid = !compactGrid;
        btnDensity.classList.toggle('active', compactGrid);
        renderGrid();
        showToast(compactGrid ? '已切换为紧凑网格' : '已切换为标准网格');
    });

    btnClear.addEventListener('click', () => {
        openConfirmDeleteModal();
    });

    // Custom Cache Directory buttons
    btnChooseCache.addEventListener('click', async () => {
        const res = await api.chooseCacheDir();
        if (res && !res.canceled && res.cacheDir) {
            renderCacheDir(res.cacheDir, res.isCustomCacheDir);
            showToast('已更新自定义缓存目录');
        }
    });

    btnResetCache.addEventListener('click', async () => {
        const res = await api.resetCacheDir();
        if (res && res.cacheDir) {
            renderCacheDir(res.cacheDir, false);
            showToast('已恢复默认临时缓存目录');
        }
    });

    btnOpenCache.addEventListener('click', () => {
        api.openCacheDir();
    });

    // Main Process push updates
    api.onStatusUpdate((status) => {
        renderStatus(status);
    });

    api.onMiniModeChange(({ miniMode }) => {
        if (!isSwitchingMode) {
            renderMiniMode(miniMode, true);
        }
    });

    api.onNewStill((stillItem) => {
        stillItems.unshift(stillItem);
        if (stillItems.length > MAX_GRID_ITEMS) {
            stillItems.length = MAX_GRID_ITEMS;
        }
        renderGrid();

        if (isMiniMode) {
            flashMiniPill();
        } else if (stillItem.copiedToClipboard) {
            showToast('新静帧已加入网格并自动复制到剪贴板');
        } else {
            showToast('新静帧已加入网格，可直接拖出');
        }
    });

    // Hydrate initial state
    api.getInitialState().then((state) => {
        if (!state) return;
        const shortcut = state.platform === 'darwin' ? 'Option + Command + G' : 'Ctrl + Alt + G';
        emptyShortcut.textContent = `在 Color 页面按 ${shortcut} 抓取静帧，打开插件后新抓取的画面将按最新顺序排列在网格中，支持空白处框选多选复制`;

        applyTheme(state.theme || 'dark');
        renderMiniMode(state.miniMode);
        renderControls(state);
        renderStatus(state.status);
        renderCacheDir(state.cacheDir, state.isCustomCacheDir);
        stillItems = Array.isArray(state.history) ? state.history : [];
        renderGrid();
    });
})();
