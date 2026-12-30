import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const linkMetadata = require('../electron/linkMetadata.cjs');
const clipboard = await import('../components/canvas/clipboardUtils.ts');

test('isPublicHttpUrl permits public http/https URLs and rejects loopback/private targets', () => {
  assert.equal(linkMetadata.isPublicHttpUrl('https://sketchfab.com/3d-models/test'), true);
  assert.equal(linkMetadata.isPublicHttpUrl('http://example.com/page'), true);
  assert.equal(linkMetadata.isPublicHttpUrl('http://127.0.0.1:3333'), false);
  assert.equal(linkMetadata.isPublicHttpUrl('http://localhost:18923/api/harness/status'), false);
  assert.equal(linkMetadata.isPublicHttpUrl('http://192.168.1.1/admin'), false);
  assert.equal(linkMetadata.isPublicHttpUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(linkMetadata.isPublicHttpUrl('file:///C:/Windows/win.ini'), false);
});

test('extractHtmlMetadata parses OpenGraph tags, decodes entities, and resolves relative images', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Fallback Title</title>
        <meta content="Breaking Bad &amp; RV &quot;Crystal Ship&quot;" property="og:title" />
        <meta property="og:description" content="An iconic RV &#39;3D&#39; model." />
        <meta property="og:image" content="/thumbnails/rv-preview.jpg" />
      </head>
      <body></body>
    </html>
  `;
  const result = linkMetadata.extractHtmlMetadata(html, 'https://sketchfab.com/3d-models/rv');
  assert.equal(result.blocked, false);
  assert.equal(result.title, 'Breaking Bad & RV "Crystal Ship"');
  assert.equal(result.description, "An iconic RV '3D' model.");
  assert.equal(result.thumbnailUrl, 'https://sketchfab.com/thumbnails/rv-preview.jpg');
});

test('extractHtmlMetadata detects anti-bot / WAF challenge pages instead of returning junk titles', () => {
  const cfChallenge = '<html><head><title>Just a moment...</title></head><body>Enable JavaScript and cookies to continue</body></html>';
  assert.equal(linkMetadata.extractHtmlMetadata(cfChallenge, 'https://www.turbosquid.com/test', 403).blocked, true);

  const jdVerify = '<html><head><title>京东验证</title></head><body></body></html>';
  assert.equal(linkMetadata.extractHtmlMetadata(jdVerify, 'https://search.jd.com/Search', 200).blocked, true);

  assert.equal(linkMetadata.extractHtmlMetadata('', 'https://www.cgtrader.com/test', 202).blocked, true);
});

test('extractLinkTitleFromHtml recovers page title when pasting rich anchor links', () => {
  const html = '<a href="https://www.turbosquid.com/3d-models/rv-123">1986 Fleetwood Bounder RV 3D Model</a>';
  assert.equal(
    clipboard.extractLinkTitleFromHtml(html, 'https://www.turbosquid.com/3d-models/rv-123'),
    '1986 Fleetwood Bounder RV 3D Model'
  );
  // Ignore anchors whose text is just the raw URL
  const rawHtml = '<a href="https://example.com">https://example.com</a>';
  assert.equal(clipboard.extractLinkTitleFromHtml(rawHtml, 'https://example.com'), undefined);
});

/** Replace the network with fixed replies, keyed by a part of the address. */
async function withReplies(replies, run) {
  const original = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async address => {
    requested.push(String(address));
    const key = Object.keys(replies).find(part => String(address).startsWith(part));
    if (!key) throw new Error('offline');
    const { status = 200, body = '', type = 'text/html' } = replies[key];
    return new Response(body, { status, headers: { 'content-type': type } });
  };
  try {
    return { result: await run(), requested };
  } finally {
    globalThis.fetch = original;
  }
}
const MODEL = 'https://sketchfab.com/3d-models/superman-61ec';
const OEMBED = { 'https://sketchfab.com/oembed?': { type: 'application/json', body: JSON.stringify({ title: 'Superman', author_name: 'Ann', thumbnail_url: 'https://media.sketchfab.com/a.jpeg' }) } };

test('a page behind a bot check gets its preview from the official endpoint of that site', async () => {
  const { result, requested } = await withReplies({ ...OEMBED, [MODEL]: { status: 202 } }, () => linkMetadata.fetchLinkMetadata(MODEL));
  assert.equal(result.ok, true);
  assert.equal(result.title, 'Superman');
  assert.equal(result.thumbnailUrl, 'https://media.sketchfab.com/a.jpeg');
  assert.equal(requested.some(address => address.includes('noembed')), false, 'no third-party service is needed');
});

test('a readable page without an image keeps its text and takes the official image', async () => {
  const page = '<head><title>Page title</title><meta name="description" content="Page text"></head>';
  const { result } = await withReplies({ ...OEMBED, [MODEL]: { body: page } }, () => linkMetadata.fetchLinkMetadata(MODEL));
  assert.deepEqual([result.title, result.description, result.thumbnailUrl], ['Page title', 'Page text', 'https://media.sketchfab.com/a.jpeg']);
});

test('look-alike hosts are not treated as a known site, and a refused page reports its status', async () => {
  const fake = 'https://notsketchfab.com/x';
  const { result, requested } = await withReplies({ [fake]: { status: 403 } }, () => linkMetadata.fetchLinkMetadata(fake));
  assert.deepEqual([result.ok, result.blocked, result.status], [false, true, 403]);
  assert.equal(requested.some(address => address.includes('sketchfab.com/oembed')), false);
});
