import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

const source = new URL('../src/', import.meta.url);
const output = new URL('../dist/', import.meta.url);
await mkdir(output, { recursive: true });
for (const filename of await readdir(source)) {
  if (filename.endsWith('.ts')) {
    const code = await readFile(new URL(filename, source), 'utf8');
    await writeFile(new URL(filename.replace(/\.ts$/, '.js'), output), stripTypeScriptTypes(code));
  } else {
    await cp(new URL(filename, source), new URL(filename, output));
  }
}
console.log('Built MONEY Mate in dist/');
