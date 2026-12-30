import assert from 'node:assert/strict';
import test from 'node:test';

const { getCardShortTitle } = await import('../store/workspaceSearch.ts');

const link = (label, value) => getCardShortTitle({ id: 'x', type: 'link', label, value });

test('long page titles keep only the leading part', () => {
  assert.equal(link('Robot wanderer - Download Free 3D model by efforya', 'https://sketchfab.com/3d-models/abc'), 'Robot wanderer');
  assert.equal(link('(1) Superman (Textured) (Rigged) - Download Free 3D model', 'https://sketchfab.com/3d-models/abc'), 'Superman (Textured) (Rigged)');
  assert.equal(link('AI 订阅比价：ChatGPT、Claude、Gemini 官方价与卡网价对比 | PriceAI', 'https://example.com'), 'AI 订阅比价：ChatGPT、Claude、Gemini 官方价与卡网价对比');
});

test('a leading site name is not mistaken for the title, and short titles stay whole', () => {
  const github = 'GitHub - jerrygugu/xiaozhi-android: Android client';
  assert.equal(link(github, 'https://github.com/jerrygugu/xiaozhi-android'), github);
  assert.equal(link('Quaternius • Free Assets', 'https://quaternius.com'), 'Quaternius • Free Assets');
  assert.equal(getCardShortTitle({ id: 'n', type: 'text', label: 'My own note - with a long second part', value: '' }), 'My own note - with a long second part');
});
