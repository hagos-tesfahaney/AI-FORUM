import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkText } from '../src/api/rag/service/rag.service.js';

test('chunkText splits text properly into overlapping chunks', () => {
  const shortText = 'Hello world this is a short test document.';
  const chunksShort = chunkText(shortText, 900, 120);
  assert.equal(chunksShort.length, 1);
  assert.equal(chunksShort[0], shortText);

  // Generate a long text of 2500 characters
  const sentence = 'React is a popular JavaScript library for building modern user interfaces with components and hooks. ';
  const longText = sentence.repeat(30); // ~3000 chars

  const chunksLong = chunkText(longText, 500, 100);
  assert.ok(chunksLong.length > 1, 'Should create multiple chunks for long text');
  for (const chunk of chunksLong) {
    assert.ok(chunk.length <= 600, 'Chunk should roughly match max chunk size');
    assert.ok(chunk.length > 0, 'Chunk should not be empty');
  }
});

test('chunkText handles empty or null text gracefully', () => {
  assert.deepEqual(chunkText(''), []);
  assert.deepEqual(chunkText(null), []);
  assert.deepEqual(chunkText(undefined), []);
});
