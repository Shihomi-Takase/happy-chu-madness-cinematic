# ハッピー☆チュッ！ MADNESS EDITION — CLOSE-UP CAMERA

キモカワな青い小鳥型宇宙人「ピピ星人」が、三つ目で黄色い宇宙人「ポポ星人」にチュッ！を届ける、宇宙の狂気系ワンボタン音ゲー。原版のステージ・採点ルールを保った、ネオンカラーのMADNESS版。開始前は2人の顔アップ、カウントダウン後はピピの肩越しにポポの頬を狙うクローズアップに切り替わる。

## カメラ演出

**スタート画面：顔アップ**

![ピピ星人とポポ星人](assets/characters.png)

**プレイ画面：肩越しの頬アップ**

![プレイ中のカメラ](assets/gameplay.png)

| PERFECT | MISS |
|---|---|
| ![チュッの成功](assets/perfect.png) | ![激突](assets/miss.png) |

## あそびかた

1. 最初の画面をタップすると、音楽が鳴ってタイトルが開く（ブラウザはタップするまで音を出せないため）。
2. はじめてなら「れんしゅう」。2回お手本を見て、4回ためす（約20秒・得点なし）。
3. ピピ星人の「ハッピー！」でかまえて、「チュッ！」の声と同時にボタンをタップ（またはスペースキー）。
4. ぴったりならほっぺたにキス。4コンボごとにポポ星人が「すき」と返す。ずれると変な場所に激突！

- 全4ステージ・46回のチュッ・約65秒。「チュッ！」はすべて曲の拍に乗っている（126 → 148 → 148 → 162 BPM）。
- PERFECT：100点〜200点、GOOD：55点〜105点。連続成功でボーナス。MISS：−25点。空振り：−35点。
- ベストスコアはプレイ端末のブラウザ内だけに記録。アカウント登録は不要。
- 上部の音符ボタンでミュート、Ⅱまたは Esc で一時停止。別タブに移ると自動停止。
- 高速点滅は使用していない。端末の「視差効果を減らす」設定に応じて一部アニメーションを抑制する。

## ローカル起動

```sh
python3 -m http.server 8000
```

`http://localhost:8000` を開く。`index.html` を直接開いても遊べるが、音楽は読み込まれず声だけになる。

## GitHub Pages への公開

1. GitHubでリポジトリ `happy-chu-madness-cinematic` を作成（一般公開する場合は Public）。
2. このフォルダの中身（`index.html`、`src/`、`assets/`、`README.md`、`.nojekyll`、`tools/`、`tests/`）をリポジトリの直下に追加し、main ブランチへコミットする。
3. リポジトリの **Settings → Pages → Build and deployment** で、Source を **Deploy from a branch** に設定する。
4. Branch を **main**、フォルダを **/(root)** にして Save。
5. Pages の画面に表示される公開URLを開く。

サブディレクトリにファイルを置かず、リポジトリ直下に `index.html` があることを確認する。

## コード構成

- `index.html`: 画面の構造と操作ボタン
- `src/style.css`: ポップな配色、レスポンシブレイアウト
- `src/chart.js`: 譜面・採点処理・難易度
- `src/game.js`: 入力処理、Canvas描画、アニメーション、音声スケジューラ、進行・結果
- `src/voice.js`: 埋め込みの声（ハッピー！／チュッ！／すき）
- `assets/music/`: タイトル・練習・本番の曲
- `assets/characters.png`: キャラクター、開始前・プレイ中のカメラ、成功・失敗時のプレビュー
- `tests/`: 譜面判定およびゲーム進行の回帰テスト
- `tools/render-voice.py`、`tools/render-music.py`: 声と曲の再生成スクリプト（開発者向け）。譜面（`src/chart.js`）を変えたら曲も作り直す

## クレジット

- 声：HTS Voice "Mei" © 2009–2013 Nagoya Institute of Technology（MMDAgent Project Team）、[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)。Open JTalk で合成し、ピッチと音質を加工。
- 曲：このゲームのためのオリジナル。`tools/render-music.py` で生成。

## テスト

Node.js で外部依存なしに実行可能：

```sh
node tests/chart.test.js
node tests/game.test.js
```

ゲーム進行テストはモックDOMを使用。実機のブラウザ、音声遅延・発音の聴取は未検証。物理端末によって音声出力レイテンシが異なる場合がある。

原案・キャラクター・絵柄・ゲーム譜面はオリジナル。ライセンスの指定がないため、公開・再利用時のライセンスはリポジトリ所有者が決める。
