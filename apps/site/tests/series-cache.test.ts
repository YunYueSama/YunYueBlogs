import assert from 'node:assert/strict';
import { validateHeaderValue } from 'node:http';
import test from 'node:test';
import { seriesTag } from '../src/lib/series-cache';

test('中文系列、逗号与最长系列名在 HTTP 缓存头中各占一个独立标签', () => {
  const names = ['Agent应用开发', '第一卷,第二卷', '篇'.repeat(160), '篇'.repeat(159) + '章'];
  const tags = names.map(seriesTag);
  const header = tags.join(',');
  validateHeaderValue('x-next-cache-tags', header);
  assert.deepEqual(header.split(','), tags);
  assert.ok(tags.every(tag => tag.length <= 256));
  assert.equal(new Set(tags).size, names.length);
  assert.deepEqual(names.map(seriesTag), tags);
});
