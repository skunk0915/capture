const puppeteer = require('puppeteer');
const cheerio = require('cheerio');
const fs = require('fs').promises;
const path = require('path');
const { URL } = require('url');

class Semaphore {
    constructor(max) {
        this.max = max;
        this.current = 0;
        this.queue = [];
    }

    async acquire() {
        if (this.current < this.max) {
            this.current++;
            return Promise.resolve();
        }

        return new Promise((resolve) => {
            this.queue.push(resolve);
        });
    }

    release() {
        this.current--;
        if (this.queue.length > 0) {
            this.current++;
            const resolve = this.queue.shift();
            resolve();
        }
    }
}

class WebsiteCapturer {
    constructor(baseUrl, maxConcurrency = 10) {
        this.baseUrl = baseUrl;
        this.baseUrlObj = new URL(baseUrl);
        this.visitedUrls = new Set();
        this.allUrls = new Set();
        this.browser = null;
        this.maxConcurrency = maxConcurrency;
        this.semaphore = new Semaphore(maxConcurrency);
    }

    async init() {
        this.browser = await puppeteer.launch({
            headless: 'new',
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-web-security',
                '--disable-images',
                '--disable-javascript'
            ]
        });
    }

    async close() {
        if (this.browser) {
            await this.browser.close();
        }
    }

    normalizeUrl(url) {
        try {
            const urlObj = new URL(url, this.baseUrl);
            return urlObj.protocol + '//' + urlObj.host + urlObj.pathname;
        } catch (error) {
            return null;
        }
    }

    isValidUrl(url) {
        try {
            const urlObj = new URL(url, this.baseUrl);
            return urlObj.hostname === this.baseUrlObj.hostname;
        } catch (error) {
            return false;
        }
    }

    async crawlUrls(startUrl) {
        const queue = [startUrl];
        const processing = new Set();
        const promises = [];

        while (queue.length > 0 || processing.size > 0) {
            while (queue.length > 0 && processing.size < this.maxConcurrency) {
                const currentUrl = queue.shift();
                const normalizedUrl = this.normalizeUrl(currentUrl);

                if (!normalizedUrl || this.visitedUrls.has(normalizedUrl) || processing.has(normalizedUrl)) {
                    continue;
                }

                this.visitedUrls.add(normalizedUrl);
                this.allUrls.add(currentUrl);
                processing.add(normalizedUrl);

                const promise = this.crawlSingleUrl(currentUrl)
                    .then(newUrls => {
                        newUrls.forEach(url => {
                            const normalizedNew = this.normalizeUrl(url);
                            if (normalizedNew && !this.visitedUrls.has(normalizedNew) && !processing.has(normalizedNew)) {
                                queue.push(url);
                            }
                        });
                    })
                    .finally(() => {
                        processing.delete(normalizedUrl);
                    });

                promises.push(promise);
            }

            if (processing.size > 0) {
                await Promise.race(promises.filter(p => p));
            }
        }

        await Promise.all(promises);
        return Array.from(this.allUrls);
    }

    async crawlSingleUrl(url) {
        await this.semaphore.acquire();
        try {
            console.log(`クロール中: ${url}`);
            const page = await this.browser.newPage();

            await page.setRequestInterception(true);
            page.on('request', (req) => {
                if (req.resourceType() === 'stylesheet' || req.resourceType() === 'image' || req.resourceType() === 'font') {
                    req.abort();
                } else {
                    req.continue();
                }
            });

            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 10000 });

            const content = await page.content();
            const $ = cheerio.load(content);

            const newUrls = [];
            $('a[href]').each((_, element) => {
                const href = $(element).attr('href');
                if (href) {
                    try {
                        const absoluteUrl = new URL(href, url).href;
                        if (this.isValidUrl(absoluteUrl)) {
                            newUrls.push(absoluteUrl);
                        }
                    } catch (error) {
                        // Invalid URL, skip
                    }
                }
            });

            await page.close();
            return newUrls;
        } catch (error) {
            console.error(`エラー (URL: ${url}):`, error.message);
            return [];
        } finally {
            this.semaphore.release();
        }
    }

    generateFileName(url) {
        try {
            const urlObj = new URL(url);
            let fileName = urlObj.pathname;

            if (fileName === '/' || fileName === '') {
                fileName = 'index';
            } else {
                fileName = fileName.replace(/^\/+/, '').replace(/\/+$/, '');
                fileName = fileName.replace(/\//g, '-');
            }

            if (fileName === '') {
                fileName = 'index';
            }

            return fileName + '.png';
        } catch (error) {
            return 'unknown.png';
        }
    }

    async ensureDirectoryExists(dirPath) {
        try {
            await fs.access(dirPath);
        } catch (error) {
            await fs.mkdir(dirPath, { recursive: true });
        }
    }

    async captureFullPageScreenshot(url) {
        await this.semaphore.acquire();
        try {
            const page = await this.browser.newPage();

            try {
                await page.setViewport({ width: 1920, height: 1080 });
                await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });

                const urlObj = new URL(url);
                const domain = urlObj.hostname;
                const fileName = this.generateFileName(url);

                const captureDir = path.join(process.cwd(), 'capture', domain);
                await this.ensureDirectoryExists(captureDir);

                const filePath = path.join(captureDir, fileName);

                await page.screenshot({
                    path: filePath,
                    fullPage: true
                });

                console.log(`スクリーンショット保存: ${filePath}`);
                return filePath;

            } finally {
                await page.close();
            }
        } catch (error) {
            console.error(`スクリーンショットエラー (URL: ${url}):`, error.message);
            return null;
        } finally {
            this.semaphore.release();
        }
    }

    async captureAllPages() {
        console.log(`URLクロール開始: ${this.baseUrl}`);
        const urls = await this.crawlUrls(this.baseUrl);

        console.log(`\n発見されたURL数: ${urls.length}`);
        console.log('スクリーンショット開始...\n');

        const screenshotPromises = urls.map(async (url) => {
            const filePath = await this.captureFullPageScreenshot(url);
            return { url, filePath };
        });

        const results = await Promise.all(screenshotPromises);
        return results;
    }
}

async function main() {
    const args = process.argv.slice(2);

    if (args.length === 0) {
        console.error('使用方法: node capture.js <URL>');
        process.exit(1);
    }

    const targetUrl = args[0];

    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
        console.error('エラー: URLはhttp://またはhttps://で始まる必要があります');
        process.exit(1);
    }

    const capturer = new WebsiteCapturer(targetUrl);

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

module.exports = WebsiteCapturer;