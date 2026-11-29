# 今後の作業の一覧

docs/plans/ に置く、まだ片付いていない作業の一覧である。片付いた項目は、この文書から行を消す。

完了した plan は docs/plans/ から消してある。内容は、次の形で読める。名前は `plan-release-automation.md` のような plan のファイル名である。

```bash
git show f4700b92957075f4763eadc5ccbfd467d157c866:docs/plans/<名前>
```

履歴を引く操作なので、全履歴の clone が要る。浅い clone では先に `git fetch --unshallow` を実行する。

各項目には、内容、出典、規模を書く。出典は、消した plan なら `plan-release-automation.md L80` のように plan 名と行番号で書く。ADR は番号と節の名前、Issue は番号で書く。規模は、小 (1 つのファイルの修正か 1 回の確認)、中 (複数のファイル、または ADR 1 本)、大 (複数のパッケージにまたがる設計) の目安である。「未確認」は、現行のコードや実機で確かめていないことを示す。

## リリース運用

- **reject 後の再 stage の確認 (R1)**: reject した版を同じ版で stage し直せるかは、npm の docs に書かれておらず、0.2.0 でも試していない (未確認)。F2 は「再 stage できなければ F3」の分岐を持つ。再 stage できないと分かったら、ADR-029 と ADR-031 を Accepted に戻して F2 の手順を見直す。出典: ADR-029「未確認の事項」と「結果」、ADR-031「未確認の事項」。規模: 中。
- **巻き戻しをコマンド 1 回で行う (`--rollback`)**: 公開が 0 件の未完了のリリースを、stage の reject、GitHub Release と origin の tag の削除、local の tag の削除までコマンド 1 回で戻す。reject した版を同じ版で stage し直せるか (R1) が分からないと、巻き戻した後に同じ版を出し直せるかが決まらないので、R1 を確かめてから設計する。origin の tag の削除は ruleset の admin bypass が要る。ADR-031 は自動の復旧を見送っている (「どれも取り消せない操作で…人が見て決める」)。出典: 利用者の依頼 (2026-11-25)。規模: 中。
- **approve の窓の上限の確認**: stage から公開までの間、0.2.0 では約 10 分、0.3.0 では約 89 分 (stage 07:33、公開 09:02、2026-11-25) たっても失効しなかった。窓の上限は調べていない (未確認)。出典: ADR-029「結果」、v0.3.0 のリリース。規模: 小。
- **attestation の bundle の署名の検証**: 段 11 は SLSA provenance の subject の sha512 を log の integrity と照合するが、bundle の署名 (sigstore の証明書の連鎖と透明性ログ) と、署名した workflow の identity は検証しない。registry か通信の途中が同じ digest の偽の bundle を返すと区別できない。検証には `sigstore` などの依存と、identity の期待値 (workflow のパス、ref) の設計が要る。出典: 束 C の 3。規模: 中。
- **npm stage view の出力の確認**: 手作業の手順は、integrity の照合に `npm stage view <stage-id>` を使う。0.2.0 では使っておらず、出力の書式は未確認である。`npm stage list` の書式は確かめた。releasing.md の冒頭の注記も、確かめた範囲に合わせて直す。出典: ADR-029「未確認の事項」と「結果」。規模: 小。
- **E409 の実際の stderr の確認**: `automated review hasn't finished` の E409 は、shiori の手順書の記録しかなく、実物を見ていない (未確認)。出典: ADR-031「未確認の事項」。規模: 小。
- **scope の registry 設定・artifact 名の衝突・log の保持期間の確認**: 次の 3 つは未確認である。`npm stage` が scope の registry 設定を参照するか。validate を re-run したときに artifact が同名で衝突するか。job の log の保持期間 (R7)。出典: ADR-031「未確認の事項」。規模: 小。
- **2 つの端末で後半を同時に流す場合の検査**: `docs/formal/release/Release.tla` は 1 プロセスだけを表し、同時実行は確かめていない。approve の直前の読み直し (`recheckBeforeApprove`) と、失敗後の状態の読み直し (`afterApproveFailure`) が頼りで、ロックはない。モデルに 2 つ目のプロセスを足し、PublishedVerified と PublishedPrefix が保たれるかを確かめる。出典: 2026-11-26 のリリース手順の形式検査。規模: 中。
- **release.yml の npm の版のコメント**: release.yml は npm を 12.1.0 に固定し、そばのコメントは「11.15.0 以上」と書く。入口は手元の npm に 12.2.0 以上を求める。CI と手元は別の環境なので食い違いではないが、コメントが古い。出典: 同上。規模: 小。

## Web Component

- **attribute-validation.test.ts の flaky なテスト**: 2026-10-15 に `pnpm test` で 1 回だけ落ちた。落ちたのは `renders vertically and reports writing-mode once` である。2026-10-19 に 120 回流したが、再現しなかった。内訳は、8 コアすべてに CPU 負荷をかけた `attribute-validation.test.ts` が 100 回、`turbo run test:run --force` が 20 回である。vitest 4.0.18、happy-dom 20.3.9。失敗率が 2.5% (3/120) 以上なら 95% の確からしさで検出できたので、それ未満の失敗率は否定できない。候補だった happy-dom の MutationObserver の件 (GC で通知を落とす) は 20.14.6 で直っている (#24)。再発しなければ、この行を消す。出典: plan-release-automation.md L77。規模: 小。

## データモデルと仕様

- **竪点のグループからはみ出す読みの範囲 (#16)**: はみ出す読みの範囲は、先頭の字の読みとして出る。2 回目の読みが無い再読文字は、読み仮名として読まれる (`lintSKAMDocument` の `SAIDOKU_SINGLE_READING` で見つけられる)。実際の訓点資料にこの形があるかを、一次資料で確かめてから扱いを決める。調べる資料: 訓点資料の研究 (訓点語学会の『訓点語と訓点資料』など)、国立国語研究所の訓点資料のデータ、高校の漢文の教科書と指導書。それまでの扱いは ADR-030 の「既知の制約」のまま。出典: plan-consumer-feedback.md L64、ADR-030「既知の制約」、#16、spec K14 (2026-10-21)。規模: 小。
- **注記の範囲を操作するエディタ**: JSON を編集し、保存のときに stringify で SKAM-ML を書くエディタを作る。手で書いた XML のコメントと改行は残らない。SKAM-ML を保存の形として集めて再利用する前提で、ADR-047 の決定はこのエディタがあることを前提にしている。出典: ADR-047「利用者の決定」の 6。規模: 大。
- **傍線のラベルの表示位置を文書ごとに選ぶ**: 傍線の ref のラベルは決まった位置 (最後の断片) に出る。傍線の始まりと終わりのどちらに出すかを、文書ごとに選べるようにする (利用者の選択)。出典: ADR-047 の検討 (2026-10-22)。規模: 中。
- **'display' の読み上げ層の実機確認**: NVDA (Windows、日本語) と VoiceOver (macOS) で確かめる (未確認)。合格の条件は 2 つある。`習、送り仮名 フ、レ点。` の各語が言葉として発話されること。表示層のルビや返り点が、読み上げ層と重ねて読まれないこと。確かめたら、experimental を外すかを決める。あわせて、注記の無い字が `學。而。時。` のように 1 字ごとに区切られる読み上げが聞きにくくないかを聞き、続く字をつなげる形にするかを決める (利用者の提案、未検証)。出典: plan-consumer-feedback.md L61、ADR-030「リスク R1〜R8 の結果」の R1、利用者のフィードバック 2 回目 (2026-10-20) の 8。規模: 中。

- **読み上げ用テキストの括弧**: 読み上げ用テキスト (`describeAnnotationIR`) は、`bracket` を言葉にしない。画面の括弧は見えるが、読み上げでは引用や書名の範囲が伝わらない。範囲の始まりと終わりを、傍線と同じく 1 回ずつ出すかを決める。出典: ADR-049 の実装 (2026-11-29)。規模: 小。
- **片括弧と段落ごとの開き**: `bracket` は `open` と `close` の両方を要り、段落ごとの開きは全段落共通の `reopen` の 1 値で持つ。片側だけの括弧 (公用文の項目番号の `1)` など) や、一部の段落だけに開きを付ける紙面は表せない。漢文の資料ではまだ見つかっていない。必要になったら `open`/`close` を任意にするか、別のフィールドを足す (`reopen` の型は変えない)。出典: ADR-049「決定しないこと」。規模: 中。

## パーサー

- **未知の span の type を黙って落とす**: SKAM-ML parser は、`skam:span` の `type` が既知 (emphasis、highlight、bracket) でなければ、誤りも警告も出さずに注記を作らない (2026-11-29 に `type="futuretype"` で再現)。新しい型を足した版の文書を古い版で読むと、注記が気づかれずに消える。誤りか警告にするかを決める。出典: ADR-049「決定しないこと」。規模: 小。
- **lossy の stringify が XML で書けない字を出す**: `lossy: true` で stringify すると、XML で書けない字 (U+0001 など) を含む注記の文字列欄が、そのまま出力に入り、整形式でない XML になる (2026-11-29 に emphasis の style で再現。既定の `lossy: false` では `XML_UNWRITABLE_CHAR` の誤り)。損失として落とすか置き換えるかを決める。出典: ADR-049「決定しないこと」。規模: 小。

- **playground の選択と書記素**: playground は選択を token の添字で保つ。IVS や結合文字を含む入力で、編集の前後に選択がずれるかを確かめる。出典: ADR-042 (2026-10-21)。規模: 小。

- **誤りの種類を構造で持つ**: parser の誤り (`SKAMXMLParseError`) に種類 (`kind`) を足し、利用者がメッセージの文言に頼らずに誤りを判別できるようにするかを決める。メッセージの文言は互換の対象外 (2026-10-21 に README に書いた)。parser の公開 API の追加になる。出典: fix/backlog-batch-a (2026-10-21)。規模: 中。
- **WebKit の parsererror の文の確認**: ブラウザ版は、Chromium と Firefox の報告の形から構文の誤りの位置を読む。WebKit (Safari) の形は、手元の WSL で WebKit が起動せず確かめていない (未確認)。Chromium と同じ形でなければ、Safari では構文の誤りに位置が付かない。出典: feat/browser-parser-positions の調査 (2026-10-20)。規模: 小。

## 簡易記法

- **括弧の種別と形の記法**: 簡易記法では、括弧の `role` を書けず、`「」『』` 以外の括弧 (`〔〕` `《》` など) も書けない。JSON か SKAM-ML でなら書ける。教科書や問題集の資料で種別やほかの括弧が要る場面が出たら、記法を足す。`（）` は読み仮名の記号なので使えない。出典: ADR-049「決定しないこと」。規模: 中。
- **IME の出力の確認**: JIS 配列の ATOK では、既定の記号がすべて変換なしに打てた (2026-11-28、利用者の実機。`-` は全角のハイフン `－` になり、既定の竪点の記号に入っている)。US 配列と、Microsoft IME・Google 日本語入力はまだ実機で確かめていない (未確認)。違えば既定の記号を差し替える。出典: ADR-048「受け入れた限界」。規模: 小。
- **npm への公開**: `@kanbun-skam/skam-text-parser` は private で、changesets の ignore に入っている。公開するときは、API の semver の扱い、診断の code を互換の対象にするか、廃止の予告の期間を決め、`.changeset/config.json` の `fixed` に移す。出典: ADR-048「決定しないこと」。規模: 中。

## レンダラー

- **grid baseline 補正の構造的課題 (#2)**: Chromium の補正に構造的な課題がある。補正は `--skam-grid-baseline-fix` と `calibrateGridBaseline()` が担う。Issue は open。出典: #2。規模: 大。
- **ルビや傍点つきの字が highlight の中で傍線とずれる**: `spacing: 'half'` の VRT (`highlight-spacing-*.png`) で、ルビつきの字と傍点つきの字が、横書きでは傍線より下に、縦書きでは傍線から離れて左に描かれる。spacing の無い `emphasis-highlight.png` でも字の位置がずれている。原因は調べていない。#2 (grid baseline の補正) と関係するかも未確認。出典: 束 C の 1 の T1。規模: 中。
- **canvas で傍線の中の範囲の読みがはみ出す**: canvas で、傍線の中にある範囲の読み仮名が長いと、傍線の外にはみ出して描かれる。html では起きない。出典: ADR-047「受け入れた限界」。規模: 中。
- **傍点と重なる傍線が同じ字にある html の見た目**: 同じ字に傍点と傍線があるとき、html で両方が読み取れる位置に描かれるかを確かめていない (未確認)。出典: PR #73 (2026-10-22)。規模: 小。
- **AIR の組み立ての速さ**: KanbunKundoku の描画が c34e924 の 1.55〜1.69 倍になり、増えた分の大半は AIR の組み立てだった。原因は調べていない (未確認)。出典: PR #73 の計測、ADR-047「受け入れた限界」。規模: 中。
- **描画のメモリ使用量の追跡**: 描画の時間は CI のテスト (10 s の上限) で見ているが、メモリは見ていない。`createMarkLookup` の索引は範囲の注記が覆う字の数に比例し、5000 字の block 全体を覆う highlight 200 個の文書で、html の描画で増える RSS が 22 MB から 70 MB になった (索引のヒープは 10.4 MB)。普通の文書 (5000 字、10 字ごとに 4 字の highlight) では 20 MB と 22 MB で変わらない。メモリの使用量をどう測って追うかを決める。出典: 束 C の 2。規模: 中。

## テストと CI

- **書き下し文を作る機能と、KanbunKundoku との照合のテスト**: SKAM の文書から書き下し文 (返り点で読む順を組み、送り仮名と添え仮名をつないだ文) を作る機能が無い。作ったら、KanbunKundoku の `japanese_translation` と突き合わせ、当てはめの規則と renderer の訓読の正しさを確かめる。出典: feat/kundoku-samples の調査 (2026-10-21)。規模: 大。
- **古事記の bench で master と索引化の後を比べる**: `pnpm bench` の古事記の文書は、索引化 (`createMarkLookup`) の後の時間しか測っていない。master の html は 5000 字で 70 秒かかり、全巻 (42,387 字) では数時間かかる見込み (外挿、未確認) なので、上巻の先頭 2000 字で両方を比べる。出典: perf/kojiki-bench の plan の T4。規模: 小。
- **全巻を 1 文書にすると字あたりの時間が増える**: 古事記の bench で、合成の注記つきの全巻 (42,387 字) の AIR は 632〜699 ms で、同じ字と注記を 3 巻に分けた文書の和 (約 250 ms) の約 2.6 倍だった。html と canvas も同じ傾向。全巻だけを単独で流しても変わらなかったので、実行の順や warmup の影響ではないとみている。原因は調べていない (未確認)。出典: perf/kojiki-bench の計測 (2026-10-21)。規模: 中。
- **「侣」が下線の範囲の後ろにずれて見える**: 古事記の上巻の「臣安萬侣言」で、「侣」(U+4FA3、「侶」の簡体字形) が下線の範囲の後ろにずれて描かれた (Docker の Chromium と Noto Serif JP で確かめた)。token の順と html の字の並びは正しい。Noto Serif JP に字形が無く、別の字体で描かれている可能性がある (推測、未確認)。出典: feat/kojiki-pages の調査 (2026-10-21)。規模: 小。
- **CI の VRT の tateten-kaeri-split が揺れる**: PR #37 の CI で、`visual-regression.spec.ts` の `tateten-kaeri-split` が 2 回続けて落ち (354 pixels、ratio 0.03。許容は `maxDiffPixelRatio: 0.01`)、3 回目の再実行で通った。PR #37 は描画を変えていない。同じ時間帯に master の VRT を 2 回流すと、どちらも通った。手元の Playwright 1.58.0 の Docker イメージでは、network ありで master と PR #37 のどちらも通った。network なし (Google Fonts を読めない) では、字が重なりルビが消えた画像になって落ちた。原因は確かめていない (フォントの読み込みの時間の揺れと推測)。2026-10-20 から、`visual-test` が落ちると expected / actual / diff の画像が artifact `vrt-test-results` に 7 日残る。次に落ちたら画像で原因を確かめ、フォントを同梱するかを決める。artifact が実際に上がるかも、そのときに確かめる。2026-11-25 から、CI の VRT は手元と同じ Playwright の Docker イメージ (digest で固定) で動く。同じイメージにした後も揺れるかを見る。出典: PR #37 の CI (2026-10-20)。規模: 小。
- **html-renderer の残りの文字列一致のテストの置き換え**: renderer.test.ts (171 行)、operation-rendering.test.ts (147 行)、compound-marks.test.ts (84 行)、ruby-grid.test.ts (66 行) の `toContain` を、comprehensive-rendering.test.ts と同じく `helpers/dom-contract.ts` で字の単位の部品を引く検査に置き換える (規則は ADR-046)。ファイルごとに PR を分ける。出典: ADR-046 の利用者の決定 2 (2026-10-21)。規模: 大。
- **ソースとテストの型の環境を分ける**: TypeScript 7 では `types` の既定が `[]` だが、ブラウザ向けのパッケージのソースにも node の型が入る (html-renderer と playground は vitest の型を経由した推移的な `@types/node`、skam、xml-parser、xml-stringify はテストのファイルの `/// <reference types="node" />`)。テスト用の tsconfig を分けて、ソースで node の API を使うと型の誤りになるようにする。出典: ADR-037 の段 4。規模: 中。
- **fallow の試用**: 未使用の検出の fallow (Rust、Oxc。TypeScript も Node も要らない) を knip と並べて走らせ、設定を詰める。`knip.config.ts` は自動で移せず、設定なしでは Web Component のライフサイクルの関数や canvas-renderer のテストを未使用と判定した。出典: ADR-037 の却下した案。規模: 中。
- **stylelint の代わり**: TS の中の CSS の構文と Baseline を、TypeScript の JS API なしで検査する方法を探す。今の stylelint の `postcss-styled-syntax` は TypeScript の JS API で TS を読み、ADR-037 の例外になっている。出典: ADR-037 の例外。規模: 中。

## Playground

次の 2 件は、直すかどうかを「戻せないか・気づけないか」「深刻か」「通常の使い方で頻繁に起きるか」の 3 条件で判断し、記録にとどめた。subagent には観察と位置だけを渡し、独立に判定させた。

- **ドラッグ中の再描画でドラッグ選択が失われる**: `renderDocument` は handler を付け直し (`packages/playground/src/main.ts` の `cleanupInteractiveHandlers`)、新しい closure は `isDragging=false` で始まる (`packages/skam-html-renderer/src/interactive.ts` の `handleMouseUp`)。エディタへの入力から 300ms 以内にプレビューでドラッグを始め、mouseup の前に debounce の再描画が入ると、選択が付かない。GUI 操作後の 300ms 後の再描画は 2026-11-26 の修正 (GUI 操作の即時 parse) でなくなった。
  - 自身の見立て: 最悪でも選択をやり直すだけで済む。通常の使い方で 100 回に 1 回未満
  - subagent の見立て: データ損失はない。ドラッグ 1 回あたり 1% 未満 (推定 0.1% 前後)
  - 3 条件: 戻せない・気づけない → 両者とも いいえ。深刻 → 両者とも いいえ。頻繁 → 両者とも いいえ
  - 出典: 2026-11-26 の playground の形式検査 (docs/formal/playground-sync/ledger.md)。規模: 中 (`interactive.ts` の公開 API に状態の引き継ぎが要る)
- **再描画で Shift+クリックの起点が消える**: Shift+クリックの起点 `lastSelectedTokenId` は `attachInteractiveHandlers` ごとの closure にあり、再描画のたびに null で始まる。注記ボタンを押した直後に Shift+クリックで範囲を広げると、単独の選択になる。
  - 自身の見立て: その場で気づけて、やり直せる。Shift+クリックを使う人の操作の 10 回に 1 回程度
  - subagent の見立て: その場で気づけて、やり直せる。Shift+クリックを使うセッションの 10〜30% (推定)
  - 3 条件: 戻せない・気づけない → 両者とも いいえ。深刻 → 両者とも いいえ。頻繁 → 自身 いいえ、subagent は「いいえ寄りだが判定は割れうる」
  - 判断が割れうるので、2026-11-26 の完了報告でユーザーに判断を委ねた。直すと決まったら別の計画で扱う
  - 出典: 同上。規模: 中 (同上)

## 外部利用

外部利用のロードマップ (1.0 安定化、CJS 対応、CDN、CLI) は #6 で追う。
