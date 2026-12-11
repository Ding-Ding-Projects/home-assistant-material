'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// Every folder or file path box must have a drop helper beside it. A path box
// is a text box whose id ends in -key, -path, -parent, -dest, -dir or -folder.
const parts = path.join(__dirname, '..', 'src', 'renderer', 'parts');
const source = fs.readdirSync(parts).filter((f) => f.endsWith('.js'))
  .map((f) => fs.readFileSync(path.join(parts, f), 'utf8')).join('\n');

test('every path box has a drop helper', () => {
  const boxes = [...source.matchAll(/<input class="input[^"]*" id="([a-z0-9-]+-(?:key|path|parent|dest|dir|folder))"/g)].map((m) => m[1]);
  assert.ok(boxes.length >= 4, 'the path boxes were found');
  const missing = [...new Set(boxes)].filter((id) => !source.includes(`dropHelp('${id}'`));
  assert.deepStrictEqual(missing, []);
});

test('the main process checks a dropped path before a box takes it', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload.js'), 'utf8');
  assert.match(main, /h\('pathKind'/);
  assert.match(preload, /'pathKind'/);
  assert.match(preload, /webUtils\.getPathForFile/);
});
