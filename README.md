# すまい帳

Next.js App Router、TypeScript、Tailwind CSS、Zod、Cheerio。認証・DB・Cron・必須環境変数なし。

## 使い方

市区町村の候補から「大田区」を選び、家賃上限に 90000 を入力して「検索する」を押すと、SUUMO、LIFULL HOME’S、アットホームの公開一覧へ並列に取得を試みます。サイト名を押して物件を展開します。認証要求などで失敗したサイトには理由が表示されます。**実通信ではアットホームは認証要求で取得できませんでした。** [サイト別の調査・制約](docs/site-support.md)

- 東京23区と近郊10市のURLを組み立てます。全地域の到達性は未検証です。馬込・西馬込は単独指定で駅別URLにも対応。市区町村が未指定で範囲を特定できない場合は外部アクセスしません。
- 各サイトの先頭1ページのみ。URLに指定する条件はサイトごとに異なり、取得後に入力条件で絞り込みます。エリア・駅沿線は各欄内で部分一致のOR、間取りはOR、設備はAND。条件を確認できない物件は除外されます。特に設備を指定すると0件になる場合があります。詳細ページは巡回しません。
- 初回・新着・賃料変更・消失は直前の同条件の検索と比較。掲載順位の変動でも結果から消えるため掲載終了を断定しません。失敗したサイトは比較不能です。
- 「物件を登録」で物件URLと確認した項目を手動入力できます。「登録物件だけを検索」を選ぶと外部取得を行いません。
- localStorage の sumai:v1 に登録物件、直近2回の条件・応答・結果を保存。「保存データを消す」で削除。端末同期はありません。共有ブラウザでの利用や結果の再配布は避けてください。

## 起動・検証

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
# 別ターミナル。以下のテストは物件サイトにアクセスしません
npm run test:api
CHROME_PATH=/path/to/chrome npm run test:ui
```

### 実通信の確認

次のリクエストは外部サイトにアクセスします。アクセス先は固定ホストと地域の対応表から生成し、任意URLを受け付けません。

```sh
curl -i http://127.0.0.1:3000/api/search -H 'Content-Type: application/json' -d '{"city":"大田区","max":90000}'
```

円、㎡、分、年。POSTの上限64 KiB。400 入力不正、413 サイズ超過、415 JSON以外。200でも results の status、message、sourceUrl、applied、properties、at を確認。supported は今回解析に成功、manual は登録物件モード、unavailable は地域未対応や方針による停止、error は通信・解析失敗等です。localOnly:true で外部通信を抑止。手動登録物件はAPIへ送信しません。

## Vercel

GitHub の tensho1026/bukken を Add New → Project から Import。ルート直下、Next.js、Node.js 24.x、既定のビルド設定で Deploy。環境変数不要。静的エクスポート不可。サイト別20秒、クライアント25秒、Function の maxDuration は30秒。プラン制限や送信元IPによって結果が異なります。過剰アクセスを避けるため個人用に限定し、公開運用時にはインスタンスをまたぐレート制御を別途設定してください。
