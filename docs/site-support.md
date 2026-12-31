# 賃貸サイトの対応状況（2026-12-31）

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
