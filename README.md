# personal-website

個人サイト（自己紹介・ブログ・プロジェクト）の管理フォルダ。Astro の静的サイトを GitHub Pages で公開する予定。
**サイトの中身は全編英語**。設計書・作業メモは日本語。

## フォルダ構成
```
personal-website/
├─ README.md              このファイル
├─ CLAUDE.md              Claude 向けの作業ルール
├─ docs/SKELETON.md       サイトの骨組み・設計（正本）
├─ handoff/gemini/
│  ├─ PROMPT.md           Gemini ウェブ版に貼るプロンプトと手順
│  ├─ FRONTEND_SPEC.md    Gemini に渡すフロントエンド仕様
│  ├─ INTEGRATION.md      Gemini 出力の組み込み記録（直した点）
│  └─ returned/           Gemini の回答の原文
├─ src/
│  ├─ content/            ★ 普段触るのはここ
│  │  ├─ about.md         自己紹介
│  │  ├─ blog/<slug>/index.md
│  │  └─ projects/<slug>/index.md（画像は同じフォルダに）
│  ├─ site.config.ts      名前・肩書き・SNS・サイト URL
│  ├─ pages/ layouts/ components/ styles/ lib/
├─ public/                favicon・robots.txt・OGP 画像
└─ .github/workflows/deploy.yml  GitHub Pages への自動公開
```

## よく使うコマンド
```powershell
npm run dev      # 開発サーバー（http://localhost:4321、下書きも表示）
npm run build    # dist/ に書き出し（下書きは出ない）
npm run preview  # 書き出した dist/ を確認
```

## 記事の足し方
`src/content/blog/<slug>/index.md` を作り、フロントマターに `title`、`description`、`pubDate`（必須）と `tags` を書く。下書きにするなら `draft: true`。

## 役割分担
| 担当 | 範囲 |
|---|---|
| Gemini（ウェブ版） | 見た目：CSS、レイアウト、コンポーネントのマークアップ |
| Claude Code | 土台：スキーマ、データ処理、ページのルーティング、Gemini 出力の組み込み、ビルド・公開 |

## 進め方
1. Gemini に `handoff/gemini/PROMPT.md` の手順でデザインを作ってもらう
2. 回答を `handoff/gemini/returned/` に保存する
3. Claude Code が土台を作り、Gemini の出力を組み込んでビルドを確認する
4. GitHub Pages へ公開する

## 未決事項
`docs/SKELETON.md` の「9. 未決事項」を参照（GitHub アカウント名と独自ドメイン、サイト名とアクセントカラー）。

## 写真の足し方
位置情報などのメタデータを消してから取り込む専用コマンドを使う（元の写真はそのまま残る）。
```powershell
npm run add-photo -- "C:\path\to\photo.jpg" --alt "What is in the photo" --caption "A short caption" --date 2026-12-17 --place "Kyoto"
```
`--alt`（写っているものの説明、英語）は必須。ほかは任意。`src/content/photos/<日付>-<名前>/` ができる。
