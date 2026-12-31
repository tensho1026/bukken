# すまい帳

Next.js App Router / TypeScript / Tailwind CSS / Zod。認証・DB・Cron・必須環境変数なし。

**SUUMO、LIFULL HOME’S、アットホームはすべて manual です。最新の掲載情報の自動取得や掲載終了の検知はできません。** [調査結果と公式通知](docs/site-support.md)

1. 「物件を登録」で公式の物件詳細URLと、掲載元で確認した内容を入力。対象ホストは suumo.jp、www.homes.co.jp、www.athome.co.jp の HTTPS のみ。URLのクエリ・フラグメントは除去するためパスだけで識別できる物件を使用。リンク先の存在や公開状態は検証しません。
2. 「検索する」でサイトの対応状況を取得し、登録物件を端末内で絞り込みます。エリア・駅沿線は各欄内で部分一致のOR、間取りはOR、設備はAND。条件に必要な値が不明なら対象外。管理費なしと確認した場合は0円を入力。
3. 編集後に再検索して直前の同条件の結果と比較。初回取得・新着・賃料変更・結果からの消失は手動記録の変化です。手動記録日時は保存時刻です。異なる条件・取得失敗時に消失とは判定しません。

localStorage の sumai:v1 に登録一覧、直近2回の検索条件・応答・該当物件を保存。登録を削除しても比較用の履歴には残ります。「保存データを消す」で一括削除。共有ブラウザでは別の利用者も閲覧できるため個人用プロファイルで利用してください。別端末同期はありません。

## 起動と検証

Node.js 24、npm を使用。

```sh
npm ci
npm run dev
# http://localhost:3000
```

```sh
npm test
npm run build
npm start -- -H 127.0.0.1
# 別ターミナルで実行
npm run test:api
# UIテストのみ Chromium 系ブラウザの実行ファイルを指定
CHROME_PATH=/path/to/chrome npm run test:ui
```

## API

```sh
curl -i http://127.0.0.1:3000/api/search -H 'Content-Type: application/json' -d '{"areas":["馬込","西馬込"],"city":"大田区","stations":["都営浅草線"],"min":50000,"max":90000,"fees":true,"layouts":["1K","1DK"],"size":20,"walk":10,"age":30,"kind":"マンション","features":["楽器相談可"]}'
```

全条件任意。円、㎡、分、年。上限64 KiB。400 入力不正、413 サイズ超過、415 JSON以外。200でも results 各要素の status を確認してください。sourceUrl はサイトのトップ、applied は外部適用条件、properties は外部取得分のみ。manual ではどちらも空配列で取得日時 at も付けません。登録物件はAPIに送信しません。検索条件は自アプリのサーバーで検証し、永続化しません。

## Vercel

GitHub の tensho1026/bukken を Add New → Project から Import。ルートはリポジトリ直下、Next.js、Node.js 24.x、ビルド設定は既定のまま Deploy。環境変数不要。Route Handler を使うため静的エクスポート不可。サイトごと6秒（追加アダプターは fetch に渡された signal を指定）、クライアント12秒、Function の maxDuration は15秒。プランの実行時間・ペイロード制限が適用されます。ブラウザ自動操作はテスト専用です。将来外部取得を有効化する際は公開APIのアクセス管理・頻度制御も必要です。
