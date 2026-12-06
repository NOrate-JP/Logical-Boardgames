# TAGIRON ONLINE（ローポリ3D版）

ブラウザで遊べる TAGIRON。CPU対戦（2人）とオンライン対戦（2〜4人）に対応しています。

## ファイル構成
```
index.html
css/style.css
js/main.js            画面・入力・進行
js/rules.js           ルールエンジン（質問カード定義・回答計算・候補の列挙）
js/cpu.js             CPU思考（候補を最も絞れる質問を選ぶ）
js/scene3d.js         Three.js のローポリ3Dテーブル
js/online.js          Firebase（匿名ログイン + Realtime Database）
js/firebase-config.js Firebase設定（ここを書き換える）
database.rules.json   Realtime Database のルール例
```

## ローカルで試す
ES Modules を使うので、ファイルを直接開くのではなく簡易サーバーで開いてください。
```
npx serve .      または   python -m http.server 8000
```
CPU対戦は Firebase 設定なしで遊べます。

## オンライン対戦の準備
1. Firebase コンソールでプロジェクトを開く（既存の統合プロジェクトでOK）
2. Authentication → ログイン方法 → **匿名** を有効化
3. Realtime Database を作成し、`database.rules.json` の内容をルールに追加
   （既存のルールがある場合は `"tagiron"` の部分だけを足してください）
4. `js/firebase-config.js` にウェブアプリの設定値を貼り付け
5. Authentication → 設定 → 承認済みドメイン に `ユーザー名.github.io` を追加

## GitHub Pages で公開
リポジトリにこのフォルダの中身をそのまま置き、Settings → Pages で
ブランチ（main / root）を指定するだけです。
`https://…/?room=ABCD` のURLを送ると参加欄にコードが入った状態で開きます。

## メモ
- データは `tagiron/rooms/{ルームコード}` 以下だけを使います。
  YOMEN・モアイロンリを追加するときは `yomen/` などに分ける想定です。
- ゲーム状態は JSON 文字列1つで保存し、トランザクションで更新しています。
- 手札データはDB上では全員から読めます（友だち同士で遊ぶ前提の簡易実装）。
