// 別フォルダで作った日本語の作品を public/ に写す。元のファイルは読むだけで、書き換えない。
//   npm run copy-works
// 「うつしの海」は、サイトに載せないタブを1つ取り除いてから置く。
import { readFileSync, writeFileSync } from 'node:fs';
import { Script } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

/** 1か所だけにある部分を置きかえる。見つからない、または2か所以上なら止まる。 */
function swap(text, name, pattern, replacement) {
  const count = [...text.matchAll(new RegExp(pattern, 'g'))].length;
  if (count !== 1) throw new Error(`「${name}」が${count}か所あります（1か所のはず）。元の作品の作りが変わったようです。`);
  return text.replace(new RegExp(pattern), () => replacement);
}

let sea = read('../alife/index.html');
sea = swap(sea, 'タブ', '<button role="tab" data-t="res">[^<]*</button>', '');
sea = swap(sea, 'パネル', '<div role="tabpanel" id="res" hidden></div>\\r?\\n', '');
sea = swap(sea, 'データ', 'Utsushi\\.RESULTS=.*?;(?=Utsushi\\.SPECIMENS=)', '');
sea = swap(sea, '文', 'Utsushi\\.FINDINGS=.*;(?=\\r?\\n)', '');
sea = swap(sea, '描画', '// 「調べてわかったこと」。[\\s\\S]*?U\\.Results = \\{ render \\};\\s*\\}\\)\\(globalThis\\.Utsushi\\);', '');
sea = swap(sea, '呼び出し', " if \\(tab === 'res'\\) U\\.Results\\.render\\(\\$\\('res'\\), el\\);", '');

for (const word of ['RESULTS', 'FINDINGS', 'U.Results', '調べてわかったこと', '18,000回']) {
  if (sea.includes(word)) throw new Error(`「${word}」が残っています。`);
}
new Script(sea.match(/<script>([\s\S]*)<\/script>/)[1]); // 構文の誤りがあれば、ここで止まる

writeFileSync(new URL('public/utsushi/sea.html', root), sea);
writeFileSync(new URL('public/ool/tablets.html', root), readFileSync(new URL('../o-ol/index.html', root)));
console.log('public/utsushi/sea.html と public/ool/tablets.html を写しました。');
