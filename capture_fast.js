const puppeteer = require('puppeteer');
const cheerio = require('cheerio');
const fs = require('fs').promises;
const path = require('path');
const { URL } = require('url');
const https = require('https');
const http = require('http');

class FastWebsiteCapturer {
    constructor(baseUrl, maxUrls = 100) {
        this.baseUrl = baseUrl;
        this.baseUrlObj = new URL(baseUrl);
        this.maxUrls = maxUrls;

        // ベースパス設定（参考コード同様）
        const basePath = this.baseUrlObj.pathname.replace(/\/$/, '');
        this.baseUrlPrefix = this.baseUrlObj.protocol + '//' + this.baseUrlObj.host + basePath;

        this.foundUrls = [];
        this.visitedUrls = [];
        this.urlsToVisit = [baseUrl];
        this.browser = null;
    }

    async init() {
        this.browser = await puppeteer.launch({
            headless: 'new',
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-gpu',
                '--disable-web-security',
                '--disable-extensions',
                '--no-first-run',
                '--disable-background-timer-throttling',
                '--disable-backgrounding-occluded-windows',
                '--disable-renderer-backgrounding'
            ],
            timeout: 60000
        });

        // ブラウザプロセスの終了処理を追加
        process.on('exit', () => this.close());
        process.on('SIGINT', () => this.close());
        process.on('SIGTERM', () => this.close());
    }

    async close() {
        if (this.browser) {
            try {
                await this.browser.close();
            } catch (error) {
                console.log('ブラウザクローズエラー:', error.message);
            }
        }
    }

    // 軽量HTTP取得（参考コード参考）
    async fetchWebContent(url) {
        return new Promise((resolve) => {
            const urlObj = new URL(url);
            const client = urlObj.protocol === 'https:' ? https : http;

            const options = {
                hostname: urlObj.hostname,
                port: urlObj.port,
                path: urlObj.pathname + (urlObj.search || ''),
                method: 'GET',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                },
                timeout: 10000
            };

            const req = client.request(options, (res) => {
                if (res.statusCode !== 200) {
                    resolve(null);
                    return;
                }

                let data = '';
                res.on('data', (chunk) => {
                    data += chunk;
                });

                res.on('end', () => {
                    resolve(data);
                });
            });

            req.on('error', () => {
                resolve(null);
            });

            req.on('timeout', () => {
                req.destroy();
                resolve(null);
            });

            req.end();
        });
    }

    // リンク抽出（参考コード同様）
    extractLinksFromHtml(html, currentUrl) {
        try {
            const $ = cheerio.load(html);
            const links = [];

            $('a[href]').each((_, element) => {
                const href = $(element).attr('href');
                if (href) {
                    try {
                        const absoluteUrl = new URL(href, currentUrl).href;
                        if (this.isValidUrl(absoluteUrl)) {
                            links.push(absoluteUrl);
                        }
                    } catch (error) {
                        // Invalid URL, skip
                    }
                }
            });

            return links;
        } catch (error) {
            return [];
        }
    }

    isValidUrl(url) {
        try {
            const urlObj = new URL(url);
            return urlObj.hostname === this.baseUrlObj.hostname;
        } catch (error) {
            return false;
        }
    }

    // 高速クロール（参考コードアルゴリズム）
    async crawlUrls() {
        console.log(`高速クロール開始: ${this.baseUrl}`);

        while (this.urlsToVisit.length > 0 && this.foundUrls.length < this.maxUrls) {
            const currentUrl = this.urlsToVisit.shift();

            if (this.visitedUrls.includes(currentUrl)) {
                continue;
            }

            this.visitedUrls.push(currentUrl);
            console.log(`クロール中: ${currentUrl} (${this.foundUrls.length}/${this.maxUrls})`);

            // HTML取得（軽量HTTP）
            const html = await this.fetchWebContent(currentUrl);
            if (!html) {
                console.log(`  取得失敗: ${currentUrl}`);
                continue;
            }

            // リンク抽出
            const links = this.extractLinksFromHtml(html, currentUrl);
            console.log(`  発見リンク数: ${links.length}`);

            for (const link of links) {
                if (!this.foundUrls.includes(link) && !this.visitedUrls.includes(link)) {
                    this.foundUrls.push(link);

                    // ベースURL以下の下層のみを巡回対象に追加
                    if (link.startsWith(this.baseUrlPrefix) && this.urlsToVisit.length < 50) {
                        this.urlsToVisit.push(link);
                    }
                }
            }
        }

        console.log(`クロール完了: ${this.foundUrls.length}個のURL発見`);
        return [...new Set(this.foundUrls)]; // 重複除去
    }

    normalizeUrl(url) {
        try {
            const urlObj = new URL(url, this.baseUrl);
            return urlObj.protocol + '//' + urlObj.host + urlObj.pathname;
        } catch (error) {
            return null;
        }
    }

    generateFilePathStructure(url) {
        try {
            const urlObj = new URL(url);
            const domain = urlObj.hostname;
            let pathname = urlObj.pathname;

            // パスの末尾のスラッシュを削除
            pathname = pathname.replace(/\/+$/, '');

            if (pathname === '' || pathname === '/') {
                return {
                    dirPath: domain,
                    fileName: 'index.png'
                };
            }

            const pathParts = pathname.split('/').filter(part => part !== '');
            let fileName = 'index';
            let dirPath;

            if (pathParts.length === 0) {
                dirPath = domain;
                fileName = 'index';
            } else if (pathParts.length === 1) {
                // /news/ の場合
                dirPath = domain;
                fileName = pathParts[0];
            } else {
                // /news/136/ の場合
                const lastPart = pathParts[pathParts.length - 1];

                // 最後の部分をファイル名とする
                if (lastPart.includes('.')) {
                    fileName = path.parse(lastPart).name;
                } else {
                    fileName = lastPart;
                }

                // 最後を除いた部分をディレクトリパスとする
                const directoryParts = pathParts.slice(0, -1);
                dirPath = path.join(domain, ...directoryParts);
            }

            return {
                dirPath: dirPath,
                fileName: fileName + '.png'
            };
        } catch (error) {
            return {
                dirPath: 'unknown',
                fileName: 'unknown.png'
            };
        }
    }

    async ensureDirectoryExists(dirPath) {
        try {
            await fs.access(dirPath);
        } catch (error) {
            await fs.mkdir(dirPath, { recursive: true });
        }
    }

    async captureFullPageScreenshot(url, retryCount = 0) {
        const maxRetries = 2;
        const page = await this.browser.newPage();

        try {
            // より寛容な設定
            await page.setViewport({ width: 1920, height: 1080 });

            // リソース読み込み制限で高速化
            await page.setRequestInterception(true);
            page.on('request', (req) => {
                const resourceType = req.resourceType();
                if (['font', 'media'].includes(resourceType)) {
                    req.abort();
                } else {
                    req.continue();
                }
            });

            // ページ読み込み
            await page.goto(url, {
                waitUntil: 'domcontentloaded',
                timeout: 20000
            });

            // ページが完全に読み込まれるまで少し待機
            await new Promise(resolve => setTimeout(resolve, 2000));

            const pathStructure = this.generateFilePathStructure(url);
            const captureDir = path.join(process.cwd(), 'capture', pathStructure.dirPath);

            await this.ensureDirectoryExists(captureDir);

            const filePath = path.join(captureDir, pathStructure.fileName);

            await page.screenshot({
                path: filePath,
                fullPage: true,
                captureBeyondViewport: false
            });

            console.log(`スクリーンショット保存: ${filePath}`);
            return filePath;

        } catch (error) {
            console.error(`スクリーンショットエラー (URL: ${url}, 試行回数: ${retryCount + 1}):`, error.message);

            // リトライ機能
            if (retryCount < maxRetries) {
                console.log(`  リトライします... (${retryCount + 1}/${maxRetries})`);
                await page.close();
                await new Promise(resolve => setTimeout(resolve, 1000)); // 1秒待機
                return this.captureFullPageScreenshot(url, retryCount + 1);
            }

            return null;
        } finally {
            await page.close();
        }
    }

    async captureAllPages() {
        const startTime = Date.now();

        // 高速クロール実行
        const urls = await this.crawlUrls();

        const crawlTime = Date.now() - startTime;
        console.log(`\nクロール時間: ${(crawlTime / 1000).toFixed(1)}秒`);
        console.log(`クロール速度: ${(urls.length / (crawlTime / 1000 / 60)).toFixed(1)} URL/分`);
        console.log(`発見されたURL数: ${urls.length}`);
        console.log('スクリーンショット開始...\n');

        // スクリーンショット（逐次実行で安定化）
        const screenshotStartTime = Date.now();
        const results = [];

        for (let i = 0; i < urls.length; i++) {
            const url = urls[i];
            console.log(`進捗: ${i + 1}/${urls.length} - ${url}`);

            const filePath = await this.captureFullPageScreenshot(url);
            results.push({ url, filePath });

            // ページ間で少し間隔を空ける
            if (i < urls.length - 1) {
                await new Promise(resolve => setTimeout(resolve, 500));
            }
        }

        const totalTime = Date.now() - startTime;
        console.log(`\n総処理時間: ${(totalTime / 1000).toFixed(1)}秒`);

        return results;
    }
}

async function main() {
    const args = process.argv.slice(2);

    if (args.length === 0) {
        console.error('使用方法: node capture_fast.js <URL>');
        process.exit(1);
    }

    const targetUrl = args[0];

    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        console.error('エラー: URLはhttp://またはhttps://で始まる必要があります');
        process.exit(1);
    }

    const capturer = new FastWebsiteCapturer(targetUrl);

    try {
        await capturer.init();
        const results = await capturer.captureAllPages();

        console.log('\n完了しました！');
        console.log(`処理されたURL数: ${results.length}`);
        console.log(`保存先: ${path.join(process.cwd(), 'capture')}`);

    } catch (error) {
        console.error('エラーが発生しました:', error.message);
        process.exit(1);
    } finally {
        await capturer.close();
    }
}

if (require.main === module) {
    main();
}

module.exports = FastWebsiteCapturer;