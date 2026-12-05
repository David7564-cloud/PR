import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRegistry } from '@shared/registry/build';
import { renderDocs } from './lib/docs';

// production 레지스트리(공개 빌드에 실릴 항목)로 산출물 문서를 만든다. 사라진 프로젝트의 명세는 지운다.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { file, errors } = buildRegistry({ roots: [join(root, 'projects')], mode: 'production', cwd: root });
if (errors.length > 0) {
  console.error('[docs] manifest 오류:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const docs = renderDocs(file, pkg);
mkdirSync(join(root, 'docs', 'specs'), { recursive: true });
mkdirSync(join(root, 'docs', 'career'), { recursive: true });
for (const f of readdirSync(join(root, 'docs', 'specs'))) {
  if (f.endsWith('.md') && !docs.has(`docs/specs/${f}`)) rmSync(join(root, 'docs', 'specs', f));
}
for (const [path, content] of docs) writeFileSync(join(root, path), content);
console.log(`[docs] ${docs.size}개 문서 생성 (production 레지스트리 ${file.entries.length}개 항목)`);
