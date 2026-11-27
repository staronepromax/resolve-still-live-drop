'use strict';

(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.stillClipboardHelper = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    /**
     * Copies one or more local image files to the OS clipboard with explicit
     * full-success / degraded-partial / failure status reporting.
     */
    function copyMultipleFilesWithFallback(filePaths, deps) {
        return new Promise((resolve) => {
            const list = Array.isArray(filePaths) ? filePaths : [];
            const requestedCount = list.length;
            const validPaths = list.filter((p) => deps.isAllowedPath(p) && deps.existsSync(p));

            if (!validPaths.length) {
                resolve({
                    ok: false,
                    status: 'error',
                    count: 0,
                    requestedCount,
                    degraded: false,
                    error: '没有可复制的有效文件'
                });
                return;
            }

            if (validPaths.length === 1) {
                const singleRes = deps.copySingleImage(validPaths[0]);
                if (singleRes && singleRes.ok) {
                    const isPartial = requestedCount > 1;
                    resolve({
                        ok: true,
                        status: isPartial ? 'partial' : 'ok',
                        count: 1,
                        requestedCount,
                        degraded: isPartial
                    });
                } else {
                    resolve({
                        ok: false,
                        status: 'error',
                        count: 0,
                        requestedCount,
                        degraded: false,
                        error: (singleRes && singleRes.error) || '复制失败'
                    });
                }
                return;
            }

            const handleMultiOutcome = (err) => {
                if (!err) {
                    const isPartial = validPaths.length < requestedCount;
                    resolve({
                        ok: true,
                        status: isPartial ? 'partial' : 'ok',
                        count: validPaths.length,
                        requestedCount,
                        degraded: isPartial
                    });
                    return;
                }

                // Multi-file clipboard failed: fallback to copying the first image bitmap only
                const fb = deps.copySingleImage(validPaths[0]);
                if (fb && fb.ok) {
                    resolve({
                        ok: true,
                        status: 'partial',
                        count: 1,
                        requestedCount,
                        degraded: true,
                        error: err && err.message ? err.message : String(err)
                    });
                } else {
                    resolve({
                        ok: false,
                        status: 'error',
                        count: 0,
                        requestedCount,
                        degraded: false,
                        error: (fb && fb.error) || (err && err.message) || '复制失败'
                    });
                }
            };

            if (deps.platform === 'darwin') {
                const jxa = [
                    'ObjC.import("AppKit");',
                    'function run(argv) {',
                    '  const pb = $.NSPasteboard.generalPasteboard;',
                    '  pb.clearContents;',
                    '  const arr = $.NSMutableArray.alloc.init;',
                    '  for (let i = 0; i < argv.length; i++) {',
                    '    arr.addObject($.NSURL.fileURLWithPath(argv[i]));',
                    '  }',
                    '  pb.writeObjects(arr);',
                    '}'
                ].join('\n');

                deps.execFile('osascript', ['-l', 'JavaScript', '-e', jxa, ...validPaths], handleMultiOutcome);
                return;
            }

            if (deps.platform === 'win32') {
                const psScript = [
                    'Add-Type -AssemblyName System.Windows.Forms;',
                    '$paths = $env:STILL_COPY_PATHS | ConvertFrom-Json;',
                    '$col = New-Object System.Collections.Specialized.StringCollection;',
                    'foreach ($p in $paths) { [void]$col.Add($p) }',
                    '[System.Windows.Forms.Clipboard]::SetFileDropList($col);'
                ].join(' ');

                deps.execFile(
                    'powershell.exe',
                    ['-NoProfile', '-STA', '-Command', psScript],
                    { env: Object.assign({}, deps.env || {}, { STILL_COPY_PATHS: JSON.stringify(validPaths) }) },
                    handleMultiOutcome
                );
                return;
            }

            // Other platforms: fall back to single-image copy and mark as degraded
            handleMultiOutcome(new Error('unsupported_multi_file_platform'));
        });
    }

    /**
     * Formats the user-facing toast message according to actual copied count and degradation status.
     */
    function formatCopyResultToast(res, requestedCount) {
        const total = res && typeof res.requestedCount === 'number'
            ? res.requestedCount
            : (typeof requestedCount === 'number' ? requestedCount : 0);
        const copied = res && typeof res.count === 'number' ? res.count : 0;

        if (!res || !res.ok || copied <= 0) {
            return '复制所选内容失败';
        }

        const isDegraded = Boolean(res.degraded) || res.status === 'partial' || (total > 1 && copied < total);
        if (isDegraded) {
            if (copied === 1) {
                return `多选复制降级：仅复制了第 1 张（共 ${total || 1} 张）`;
            }
            return `部分复制成功：已复制 ${copied} / ${total} 张`;
        }

        if (copied === 1) {
            return '已经复制所选内容';
        }

        return `已经复制所选内容（${copied} 张）`;
    }

    return {
        copyMultipleFilesWithFallback,
        formatCopyResultToast
    };
});
