'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = __dirname;
const file = name => path.join(root, 'src', name);
const read = name => fs.readFileSync(file(name), 'utf8').replace(/\r\n?/g, '\n').trimEnd();
const {url} = JSON.parse(read('site.json'));
assert.match(url, /^https:\/\/[a-zA-Z0-9.-]+\/[a-zA-Z0-9._\/-]*$/);
const qr = fs.readFileSync(file('share-qr.png'));
assert.equal(qr.toString('hex', 0, 8), '89504e470d0a1a0a');
const js = ['sky', 'particles', 'scene', 'hand-tracker', 'app']
  .map(module => read(module + '.js')).join('\n\n');
const page = read('main.html')
  .replace('%%CODE%%', 'data:image/png;base64,' + qr.toString('base64'))
  .replace('%%URL%%', url)
  .replace('/*CSS*/', () => read('style.css'))
  .replace('/*JS*/', () => js) + '\n';
assert.doesNotMatch(page, /%%[A-Z]+%%|<script[^>]+src=/i);
assert.ok(page.includes('value="' + url + '"') && page.includes('class HandTracker'));
new Function(js); // Check syntax without executing browser APIs.
const target = path.join(root, 'docs', 'index.html');
if (process.argv.includes('--check')) {
  assert.equal(fs.readFileSync(target, 'utf8').replace(/\r\n?/g,'\n'), page,
    'Outdated docs/index.html. Run node build.cjs first.');
} else {
  fs.mkdirSync(path.dirname(target), {recursive:true});
  fs.writeFileSync(target, page);
}
console.log('Verified docs/index.html', Buffer.byteLength(page), 'bytes');
