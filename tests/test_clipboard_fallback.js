'use strict';

/**
 * Zero-dependency unit tests for multi-file clipboard fallback & UI toast formatting.
 * Runs in both macOS built-in JavaScriptCore (`jsc`) and Node.js (`node`).
 */
let helper;
if (typeof require === 'function') {
    helper = require('../com.resolvestill.livedrop/js/clipboardHelper.js');
} else if (typeof load === 'function') {
    load('com.resolvestill.livedrop/js/clipboardHelper.js');
    helper = globalThis.stillClipboardHelper;
}

const log = typeof print === 'function' ? print : console.log;

function assertEqual(actual, expected, label) {
    if (actual !== expected) {
        throw new Error(`[FAIL] ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
}

function assertIncludes(text, substr, label) {
    if (typeof text !== 'string' || !text.includes(substr)) {
        throw new Error(`[FAIL] ${label}: expected ${JSON.stringify(text)} to include ${JSON.stringify(substr)}`);
    }
}

function assertNotIncludes(text, substr, label) {
    if (typeof text === 'string' && text.includes(substr)) {
        throw new Error(`[FAIL] ${label}: expected ${JSON.stringify(text)} NOT to include ${JSON.stringify(substr)}`);
    }
}

async function runTests() {
    const baseDeps = {
        platform: 'darwin',
        env: {},
        isAllowedPath: (p) => typeof p === 'string' && p.startsWith('/cache/'),
        existsSync: (p) => p !== '/cache/missing.jpg',
        copySingleImage: (p) => ({ ok: true, count: 1, file: p }),
        execFile: (_cmd, _args, cbOrOpts, maybeCb) => {
            const cb = typeof cbOrOpts === 'function' ? cbOrOpts : maybeCb;
            cb(null);
        }
    };

    // 1. Single file success
    {
        const res = await helper.copyMultipleFilesWithFallback(['/cache/still_1.jpg'], baseDeps);
        assertEqual(res.ok, true, 'single.ok');
        assertEqual(res.status, 'ok', 'single.status');
        assertEqual(res.count, 1, 'single.count');
        assertEqual(res.requestedCount, 1, 'single.requestedCount');
        assertEqual(res.degraded, false, 'single.degraded');
        const toast = helper.formatCopyResultToast(res, 1);
        assertEqual(toast, '已经复制所选内容', 'single.toast');
    }

    // 2. Multi-file full success (macOS & Windows)
    for (const platform of ['darwin', 'win32']) {
        const res = await helper.copyMultipleFilesWithFallback(
            ['/cache/still_1.jpg', '/cache/still_2.jpg', '/cache/still_3.jpg'],
            Object.assign({}, baseDeps, { platform })
        );
        assertEqual(res.ok, true, `${platform}.multi.ok`);
        assertEqual(res.status, 'ok', `${platform}.multi.status`);
        assertEqual(res.count, 3, `${platform}.multi.count`);
        assertEqual(res.requestedCount, 3, `${platform}.multi.requestedCount`);
        assertEqual(res.degraded, false, `${platform}.multi.degraded`);
        const toast = helper.formatCopyResultToast(res, 3);
        assertEqual(toast, '已经复制所选内容（3 张）', `${platform}.multi.toast`);
    }

    // 3. Multi-file failed -> degraded fallback to first image only (macOS & Windows)
    for (const platform of ['darwin', 'win32']) {
        const failingExec = (_cmd, _args, cbOrOpts, maybeCb) => {
            const cb = typeof cbOrOpts === 'function' ? cbOrOpts : maybeCb;
            cb(new Error('os clipboard failed'));
        };
        const res = await helper.copyMultipleFilesWithFallback(
            ['/cache/still_1.jpg', '/cache/still_2.jpg', '/cache/still_3.jpg'],
            Object.assign({}, baseDeps, { platform, execFile: failingExec })
        );
        assertEqual(res.ok, true, `${platform}.degraded.ok`);
        assertEqual(res.status, 'partial', `${platform}.degraded.status`);
        assertEqual(res.count, 1, `${platform}.degraded.count`);
        assertEqual(res.requestedCount, 3, `${platform}.degraded.requestedCount`);
        assertEqual(res.degraded, true, `${platform}.degraded.flag`);
        const toast = helper.formatCopyResultToast(res, 3);
        assertIncludes(toast, '仅复制了第 1 张', `${platform}.degraded.toast_mentions_only_1`);
        assertNotIncludes(toast, '已经复制所选内容（3 张）', `${platform}.degraded.toast_not_all_copied`);
    }

    // 4. Complete failure: multi-file fails AND single-image fallback fails
    {
        const res = await helper.copyMultipleFilesWithFallback(
            ['/cache/still_1.jpg', '/cache/still_2.jpg'],
            Object.assign({}, baseDeps, {
                execFile: (_c, _a, cb) => cb(new Error('exec failed')),
                copySingleImage: () => ({ ok: false, error: 'decode failed' })
            })
        );
        assertEqual(res.ok, false, 'total_fail.ok');
        assertEqual(res.status, 'error', 'total_fail.status');
        assertEqual(res.count, 0, 'total_fail.count');
        assertEqual(res.degraded, false, 'total_fail.degraded');
        const toast = helper.formatCopyResultToast(res, 2);
        assertEqual(toast, '复制所选内容失败', 'total_fail.toast');
    }

    // 5. Complete failure: no valid files
    {
        const res = await helper.copyMultipleFilesWithFallback(['/cache/missing.jpg', '/etc/passwd'], baseDeps);
        assertEqual(res.ok, false, 'no_valid.ok');
        assertEqual(res.status, 'error', 'no_valid.status');
        assertEqual(res.count, 0, 'no_valid.count');
        const toast = helper.formatCopyResultToast(res, 2);
        assertEqual(toast, '复制所选内容失败', 'no_valid.toast');
    }

    log('ALL_CLIPBOARD_FALLBACK_TESTS_PASSED (7 assertions groups)');
}

runTests().catch((err) => {
    log(err && err.stack ? err.stack : String(err));
    if (typeof process !== 'undefined' && process.exit) {
        process.exit(1);
    } else if (typeof quit === 'function') {
        quit(1);
    }
});
