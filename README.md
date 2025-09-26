# Webサイトキャプチャツール

指定したURL以下の全ページをクロールし、各ページのスクリーンショットを取得するツールです。

## 機能

- 指定URLサイト下の全ページURLを自動収集
- 各ページのフルページスクリーンショット（スクロール含む）
- URL引数の正規化（引数なしページと引数ありページを同一扱い）
- ドメイン別のディレクトリ構造で画像保存

## インストール

```bash
npm install
```

## 使用方法

```bash
node capture.js <URL>
```

### 例
```bash
node capture.js https://example.com
```

## 出力

- 保存先: `capture/ドメイン名/`
- ファイル名: URLのパス部分（`/`を`-`に置換）
- ファイル形式: PNG

### ファイル名変換例
- `https://example.com/` → `index.png`
- `https://example.com/about` → `about.png`
- `https://example.com/blog/article` → `blog-article.png`

## 要件

- Node.js 16.0.0以上
- Chromium（Puppeteerが自動ダウンロード）

## 依存関係

- `puppeteer`: ヘッドレスブラウザ制御
- `cheerio`: HTMLパース・リンク抽出