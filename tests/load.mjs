import { readFileSync } from 'node:fs';
export const read = (n) => JSON.parse(readFileSync(new URL(`../public/data/${n}.json`, import.meta.url)));
