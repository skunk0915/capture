const fs = require('fs').promises;
const path = require('path');

class SitemapGenerator {
    constructor(captureDir) {
        this.captureDir = captureDir;
    }

    async scanCaptureDirectory(dirPath) {
        const items = [];

        try {
            const entries = await fs.readdir(dirPath, { withFileTypes: true });

            for (const entry of entries) {
                const fullPath = path.join(dirPath, entry.name);

                if (entry.isDirectory()) {
                    const children = await this.scanCaptureDirectory(fullPath);
                    const counts = this.calculateCounts(children);
                    items.push({
                        name: entry.name,
                        type: 'directory',
                        path: fullPath,
                        children: children,
                        childCount: children.length,
                        directoryCount: counts.directories,
                        pageCount: counts.pages
                    });
                } else if (entry.isFile() && entry.name.endsWith('.png')) {
                    const name = entry.name.replace('.png', '');
                    items.push({
                        name: name,
                        type: 'file',
                        path: fullPath,
                        children: [],
                        childCount: 0,
                        directoryCount: 0,
                        pageCount: 0
                    });
                }
            }
        } catch (error) {
            console.error(`ディレクトリスキャンエラー: ${dirPath}`, error.message);
        }

        return items.sort((a, b) => {
            if (a.type === 'directory' && b.type === 'file') return -1;
            if (a.type === 'file' && b.type === 'directory') return 1;
            return a.name.localeCompare(b.name);
        });
    }

    calculateCounts(items) {
        let directories = 0;
        let pages = 0;

        for (const item of items) {
            if (item.type === 'directory') {
                directories++;
                const subCounts = this.calculateCounts(item.children);
                directories += subCounts.directories;
                pages += subCounts.pages;
            } else if (item.type === 'file') {
                pages++;
            }
        }

        return { directories, pages };
    }

    formatCountText(directoryCount, pageCount) {
        const parts = [];
        if (directoryCount > 0) parts.push(`d${directoryCount}`);
        if (pageCount > 0) parts.push(`p${pageCount}`);
        return parts.length > 0 ? `（${parts.join('、')}）` : '';
    }

    generateHtmlItem(item, level = 0, basePath = '') {
        const indent = '  '.repeat(level);

        if (item.type === 'directory') {
            const countText = this.formatCountText(item.directoryCount, item.pageCount);
            let html = `${indent}<li>\n`;
            html += `${indent}  <div class="sitemap-item directory" onclick="toggleAccordion(this)">\n`;
            html += `${indent}    <span class="toggle">▶</span>\n`;
            html += `${indent}    <span class="name">${item.name}${countText}</span>\n`;
            html += `${indent}  </div>\n`;

            if (item.children.length > 0) {
                html += `${indent}  <ul class="children" style="display: none;">\n`;
                for (const child of item.children) {
                    const childPath = basePath ? `${basePath}/${item.name}` : item.name;
                    html += this.generateHtmlItem(child, level + 2, childPath);
                }
                html += `${indent}  </ul>\n`;
            }
            html += `${indent}</li>\n`;
            return html;
        } else {
            const imagePath = basePath ? `${basePath}/${item.name}.png` : `${item.name}.png`;
            return `${indent}<li>\n${indent}  <div class="sitemap-item file" onclick="showImage('${imagePath}')">\n${indent}    <span class="name">${item.name}</span>\n${indent}  </div>\n${indent}</li>\n`;
        }
    }

    generateSitemapHtml(siteStructure, domainName) {
        const html = `<!DOCTYPE html>
<html lang="ja">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>サイトマップ - ${domainName}</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background-color: #f5f5f5;
            padding: 20px;
            line-height: 1.6;
        }

        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: white;
            border-radius: 8px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
            padding: 30px;
        }

        h1 {
            color: #333;
            margin-bottom: 30px;
            border-bottom: 3px solid #007bff;
            padding-bottom: 10px;
        }

        .sitemap {
            margin: 0;
            padding: 0;
            list-style: none;
        }

        .sitemap ul {
            margin: 0;
            padding: 0;
            list-style: none;
            margin-left: 20px;
        }

        .sitemap-item {
            display: flex;
            align-items: center;
            padding: 8px 12px;
            margin: 2px 0;
            border-radius: 4px;
            transition: background-color 0.2s ease;
        }

        .sitemap-item:hover {
            background-color: #f8f9fa;
        }

        .sitemap-item.directory {
            font-weight: bold;
            color: #007bff;
        }

        .sitemap-item.file {
            color: #495057;
            margin-left: 20px;
            cursor: pointer;
        }

        .sitemap-item.file:hover {
            background-color: #e3f2fd;
            color: #1976d2;
        }

        .toggle {
            cursor: pointer;
            margin-right: 8px;
            font-family: monospace;
            font-size: 14px;
            user-select: none;
            width: 16px;
            text-align: center;
            transition: transform 0.2s ease;
        }

        .toggle.expanded {
            transform: rotate(90deg);
        }

        .name {
            flex: 1;
        }

        .children {
            margin-top: 5px;
        }

        .stats {
            margin-top: 30px;
            padding: 20px;
            background-color: #e9ecef;
            border-radius: 6px;
            color: #6c757d;
        }

        .stats h3 {
            margin-bottom: 10px;
            color: #495057;
        }

        .expand-all-btn {
            background: #007bff;
            color: white;
            border: none;
            padding: 10px 20px;
            border-radius: 4px;
            cursor: pointer;
            margin-bottom: 20px;
            font-size: 14px;
        }

        .expand-all-btn:hover {
            background: #0056b3;
        }
    </style>
</head>
<body>
    <div class="container">
        <div>サイトマップ - ${domainName}</div>

        <button class="expand-all-btn" onclick="toggleAllAccordions()">全て展開/折りたたみ</button>

        <ul class="sitemap">
${siteStructure.map(item => this.generateHtmlItem(item, 0, '')).join('')}        </ul>

        <div class="stats">
            <h3>統計情報</h3>
            <p>生成日時: ${new Date().toLocaleString('ja-JP')}</p>
            <p>総ページ数: ${this.countTotalPages(siteStructure)}ページ</p>
            <p>総ディレクトリ数: ${this.countTotalDirectories(siteStructure)}ディレクトリ</p>
        </div>
    </div>

    <script>
        function toggleAccordion(element) {
            const parent = element.closest('li');
            const children = parent.querySelector('.children');
            const toggle = element.querySelector('.toggle');

            if (children && toggle) {
                const isVisible = children.style.display !== 'none';
                children.style.display = isVisible ? 'none' : 'block';
                toggle.textContent = isVisible ? '▶' : '▼';
                toggle.classList.toggle('expanded', !isVisible);
            }
        }

        let allExpanded = false;

        function toggleAllAccordions() {
            const toggles = document.querySelectorAll('.toggle');
            const children = document.querySelectorAll('.children');

            allExpanded = !allExpanded;

            toggles.forEach(toggle => {
                toggle.textContent = allExpanded ? '▼' : '▶';
                toggle.classList.toggle('expanded', allExpanded);
            });

            children.forEach(child => {
                child.style.display = allExpanded ? 'block' : 'none';
            });
        }

        function showImage(imagePath) {
            // 画像の存在チェック
            const img = new Image();

            img.onload = function() {
                // 画像が存在する場合、新しいウィンドウで表示
                const newWindow = window.open('', '_blank', 'width=800,height=600,scrollbars=yes,resizable=yes');
                const htmlContent = '<!DOCTYPE html>' +
                    '<html lang="ja">' +
                    '<head>' +
                    '<meta charset="UTF-8">' +
                    '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
                    '<title>キャプチャ画像 - ' + imagePath + '</title>' +
                    '<style>' +
                    'body { margin: 0; padding: 20px; font-family: "Segoe UI", sans-serif; background-color: #f5f5f5; text-align: center; }' +
                    '.container { max-width: 100%; background: white; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); padding: 20px; margin: 0 auto; }' +
                    'h1 { color: #333; margin-bottom: 20px; font-size: 18px; }' +
                    'img { max-width: 100%; height: auto; border: 1px solid #ddd; border-radius: 4px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }' +
                    '.close-btn { position: fixed; top: 10px; right: 10px; background: #dc3545; color: white; border: none; border-radius: 50%; width: 40px; height: 40px; cursor: pointer; font-size: 20px; z-index: 1000; }' +
                    '.close-btn:hover { background: #c82333; }' +
                    '</style>' +
                    '</head>' +
                    '<body>' +
                    '<button class="close-btn" onclick="window.close()" title="閉じる">×</button>' +
                    '<div class="container">' +
                    '<h1>キャプチャ画像: ' + imagePath + '</h1>' +
                    '<img src="' + imagePath + '" alt="キャプチャ画像" />' +
                    '</div>' +
                    '</body>' +
                    '</html>';
                newWindow.document.write(htmlContent);
                newWindow.document.close();
            };

            img.onerror = function() {
                // 画像が存在しない場合、アラート表示
                alert('画像ファイルが見つかりません\\n\\nファイル: ' + imagePath + '\\n\\nスクリーンショットが取得されていない可能性があります。');
            };

            // 画像パスを設定して読み込み開始
            img.src = imagePath;
        }
    </script>
</body>
</html>`;

        return html;
    }

    countTotalPages(items) {
        let count = 0;
        for (const item of items) {
            if (item.type === 'file') {
                count++;
            } else if (item.children) {
                count += this.countTotalPages(item.children);
            }
        }
        return count;
    }

    countTotalDirectories(items) {
        let count = 0;
        for (const item of items) {
            if (item.type === 'directory') {
                count++;
                if (item.children) {
                    count += this.countTotalDirectories(item.children);
                }
            }
        }
        return count;
    }

    async generateSitemap(domainName) {
        const domainPath = path.join(this.captureDir, domainName);

        try {
            await fs.access(domainPath);
        } catch (error) {
            throw new Error(`ドメインディレクトリが見つかりません: ${domainPath}`);
        }

        console.log(`サイトマップ生成開始: ${domainName}`);

        const siteStructure = await this.scanCaptureDirectory(domainPath);
        const htmlContent = this.generateSitemapHtml(siteStructure, domainName);

        const outputPath = path.join(domainPath, 'sitemap.html');
        await fs.writeFile(outputPath, htmlContent, 'utf8');

        console.log(`サイトマップ生成完了: ${outputPath}`);
        return outputPath;
    }
}

async function main() {
    const args = process.argv.slice(2);

    if (args.length === 0) {
        console.error('使用方法: node sitemap-generator.js <ドメイン名>');
        console.error('例: node sitemap-generator.js www.example.com');
        process.exit(1);
    }

    const domainName = args[0];
    const captureDir = path.join(process.cwd(), 'capture');

    const generator = new SitemapGenerator(captureDir);

    try {
        const outputPath = await generator.generateSitemap(domainName);
        console.log(`\nサイトマップが生成されました: ${outputPath}`);
    } catch (error) {
        console.error('エラーが発生しました:', error.message);
        process.exit(1);
    }
}

if (require.main === module) {
    main();
}

module.exports = SitemapGenerator;