import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scaffoldProject } from '@shared/registry/scaffold';
import { CATEGORIES, PROJECT_TYPES, type Category, type ProjectType } from '@shared/registry/schema';

const cwd = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const id = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const category = opt('--category') as Category | undefined;
const type = (opt('--type') ?? 'live-demo') as ProjectType;

if (!id || !category || !CATEGORIES.includes(category) || !PROJECT_TYPES.includes(type)) {
  console.error(`사용법: npm run new:project -- <id> --category <category> [--type ${PROJECT_TYPES.join('|')}]`);
  console.error(`category: ${CATEGORIES.join(', ')}`);
  process.exit(1);
}
try {
  const dir = scaffoldProject({ cwd, id, category, type });
  console.log(`[new-project] 생성: ${relative(cwd, dir)} — CHECKLIST.md 순서대로 진행하세요.`);
} catch (e) {
  console.error(`[new-project] ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
