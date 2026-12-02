# テストの見本

ティラノスクリプトと WOLF RPG エディターは、どちらも規約で本体の再配布が禁止されているので、このリポジトリには入れていません。
見本が無い間は、`npm test`（`scripts/run-tests.mjs`）がそれを使うテストのファイルを飛ばして、残りを回します。

見本は、手元にあるコピーから次の一行で作れます。

```
node scripts/setup-fixtures.mjs --tyrano <ティラノスクリプト v6.00 のフォルダ> --wolf <WOLF RPG エディター 3.736 のフォルダ>
```

- ティラノ: フォルダを `test/fixtures/game` へ写し、`setup/fio_smoke.ks`（このリポジトリの確かめ用の一場面）を足して、`first.ks` に `?smoke` の時だけその場面へ飛ぶ一行を入れます。
- ウディタ: 付属のサンプルゲームごと `projects/wolf-sample` へ写し、`Editor.exe -txtoutput` で TXT に書き出して、`test/fixtures/wolf` と `docs/ウディタ見本`（文章と選択肢の一覧）を作ります。

作った見本は `.gitignore` で外してあるので、コミットには入りません。
テストは確かめた版（ティラノスクリプト v6.00・WOLF RPG エディター 3.736 無料版）を前提にしています。別の版では数が合わないことがあります。
