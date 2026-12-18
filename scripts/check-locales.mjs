import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const resourcesPath = new URL('../src/i18n/resources.ts', import.meta.url);
const source = readFileSync(resourcesPath, 'utf8');
const expected = ['en-US', 'pt-BR', 'es', 'fr', 'de', 'it'];
for (const locale of expected) {
  assert.ok(source.includes(`'${locale}'`) || source.includes(`code: '${locale}'`), `Missing locale ${locale}`);
}
const files = readdirSync(new URL('../src/i18n/locales/', import.meta.url)).sort();
assert.deepEqual(files, ['de.json', 'en-US.json', 'es.json', 'fr.json', 'it.json', 'pt-BR.json']);
for (const file of files) {
  JSON.parse(readFileSync(new URL(`../src/i18n/locales/${file}`, import.meta.url), 'utf8'));
}
console.log('Locale configuration: 6 supported locales; all translation JSON files are valid.');
