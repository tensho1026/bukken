# 拡張版の確認（2026-12-31）

[CHINTAI 大田区](https://www.chintai.net/list/area/tokyo/13111/) と [robots.txt](https://www.chintai.net/robots.txt) を確認。公開一覧・詳細とも実取得成功。商用利用や再配布の許諾、公式の頻度制限、一般開発者用APIは未確認。

大田区、家賃9万円以下、上限2ページの実通信でSUUMO 84件、HOME’S 109件、CHINTAI 5件。アットホームは405で停止。件数は検証時点の統合前の値。SUUMOは一部行を解析できず。成功した3社では各1件の詳細を確認した。

現在の一覧取得は1〜3ページを選択可能。サイト内は1.2秒以上間隔を空け、ページ番号以外の遷移は追跡しない。上限はサイトごと300件。詳細はボタン操作時に1件ずつ。定期検索は別プロセスを利用者が起動した場合のみ。以下は開発初期の調査履歴。

# 公開一覧の実装・検証（2026-12-31）

後続の依頼で公開ページの取得を追加した。下部は変更前の調査記録。公式APIや転載・再配布の許諾を確認したものではない。supported は実行時の解析成功を示す。結果は本人の画面と端末内だけで利用する。

|対象|検証した一覧（大田区・上限9万円）|動作|
|---|---|---|
|SUUMO|[賃貸一覧](https://suumo.jp/chintai/tokyo/sc_ota/?ct=9.0)・[robots](https://suumo.jp/robots.txt)|取得成功。市区町村、対応する価格帯、管理費込み、一部設備に対応。取得後も条件で絞り込み。|
|LIFULL HOME’S|[9万円以下の一覧](https://www.homes.co.jp/chintai/theme/11156/tokyo/ota-city/list/)・[robots](https://www.homes.co.jp/robots.txt)|取得成功。市区町村、上限5・7・8・9・10万円のテーマ。その他の金額は一覧取得後に適用。|
|アットホーム|[賃貸一覧](https://www.athome.co.jp/chintai/tokyo/ota-city/list/)・[robots](https://www.athome.co.jp/robots.txt)|HTTP 405・認証要求で停止。抽出ロジックはテスト用HTMLでのみ確認。実サイト未検証。|

各 robots.txt は取得でき、検証した一覧パスについて SumaiNote に対する拒否判定なし。サイトの利用許諾とは別。アットホームの[規約](https://www.athome.co.jp/help/kiyaku.html)も認証要求で本文未確認。[第三者の調査](https://agentok.jp/services/athome)は第4条でクローラー等の取得を禁止と報告している。運用前に各社の利用条件を確認すること。

### アクセスと抽出の限界

- 手動検索時のみ、サイトごとに robots.txt（プロセス内1時間キャッシュ）と公開一覧1ページ。認証・Cookie・ブラウザ自動操作・内部APIなし。リダイレクト、アクセス拒否、CAPTCHAを追跡・回避しない。
- 1プロセスでサイト単位の同時実行を抑止し、完了後5秒、429時は60秒待機。サイト所定の許容上限は未確認。サーバーレスの別インスタンスには共有されない。
- URLに指定した条件は applied に表示。駅・沿線、間取り、面積、徒歩、築年数、種別、設備等は主に一覧の情報で照合。設備など表示がない項目は確認できない。複数候補の駅は市区町村一覧内で照合。サイトごとに掲載範囲や並びが異なる。完全な全件取得ではない。
- 取得時刻はサーバーでレスポンスを読み終えた時刻。サイト側の更新日時や空室の保証ではない。構造変更などで解析できない場合はエラー。先頭ページの一部しか読めない場合もある。

## 初期調査の記録（実装変更前）

公式ページの公開検索インデックスを調査。指定に従い、調査用クローラー・直接アクセス・ログイン・試験取得は行っていない。各 robots.txt は URL を指定して索引を検索したが、本文（対象 User-agent、Allow、Disallow、間隔）は3社とも確認できなかった。robots.txt は再利用の許諾ではない。未確認は一律禁止を意味しない。

| サイト        | 一覧・詳細の自動取得 | 自動取得の頻度・件数上限 | 実装              |
| ------------- | -------------------- | ------------------------ | ----------------- |
| SUUMO         | 許諾未確認           | 未確認                   | manual・外部要求0 |
| LIFULL HOME’S | 許諾未確認           | 未確認                   | manual・外部要求0 |
| アットホーム  | 許諾未確認           | 未確認                   | manual・外部要求0 |

いずれも一般開発者が本用途で利用できる賃貸検索API、取得結果の継続保存・アプリ内表示・詳細への公開リンク集の許諾を確認できず。公式トップへの通常の導線と本人が入力する非公開ブックマークのみ。写真や説明文の転載、第三者への配布は行わない。URLと本人が掲載元で確認した項目はその端末だけに保存。検索条件も各社に送らない。公式通知は本人が各社で設定し、本アプリにメールやアカウントを取り込まない。

## SUUMO

- [規約案内](https://suumo.jp/edit/kiyaku/index.html)・[利用規約](https://cdn.p.recruit.co.jp/terms/suu-t-1003/index.html) は個人の私的利用を超える無断複製、転載、蓄積等を制限。第三者サーバー経由の収集や再表示を許す根拠は見つからず。[サービス紹介](https://techblog.recruit.co.jp/article-5333/) からも一般公開の物件検索APIは確認できない。
- [robots.txt](https://suumo.jp/robots.txt) 未確認。[公式FAQ](https://gakunavi.suumo.jp/edit/toiawase/) に希望条件の登録・削除と賃貸の新着メールの説明あり。賃料変更通知とは限らない。

## LIFULL HOME’S

- [サービス利用規約](https://www.homes.co.jp/kiyaku/) 第16条はサービス妨害、知財侵害、営利目的の利用、利用者限定情報の第三者提供等を制限。[不動産データソリューション](https://data-solution.homes.jp/) はビジネス向け。一般開発者による最新賃貸一覧・詳細の取得、キャッシュや画面への再掲載条件は未確認。
- [robots.txt](https://www.homes.co.jp/robots.txt) 未確認。[公式解説](https://www.homes.co.jp/cont/rent/rent_01239/)・[地図検索の案内](https://www.homes.co.jp/chintai/map/) に保存条件と新着メールの説明あり。

## アットホーム

- [ポータル](https://www.athome.co.jp/) の無断転載禁止表示を確認。[企業サイトの注意事項](https://www.athome.co.jp/corporate/terms/) は複製・転載等を制限するが、賃貸ポータルの規約本文・リンクポリシーの適用詳細は一次資料で確認できず。[千葉県とのAPI連携](https://www.athome.co.jp/corporate/news/release/services/akiyabank-chiba-202604/) は空き家バンクの個別連携で、本用途の公開APIではない。
- [robots.txt](https://www.athome.co.jp/robots.txt) 未確認。[新着通知の公式発表](https://www.athome.co.jp/corporate/news/release/services/line-oshirase-tuuchi-201603/) は条件指定のメール・LINE導線を紹介。2016年の発表で現行の提供範囲は未確認。

## 今後の判断

公式の契約・利用目的、対象パス、保存期間、表示・リンク条件、件数と頻度を確認後、許可範囲内でのみ実装・実データ検証して supported に変更する。手動の代替手段もない場合は unavailable、一時障害は error。実ブラウザが必須の連携は対象外。
