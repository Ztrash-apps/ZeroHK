const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'styles-variables.css'), 'utf8');

test('offers a large text editor and replace-all controls', () => {
  assert.match(html, /id="textEditorDialog"/);
  assert.match(html, /id="expandedTextEditor"/);
  assert.match(html, /id="replaceAllBtn"/);
  assert.match(renderer, /class="expand-text-button"/);
});

test('selected text stays visible over the syntax highlighting layer', () => {
  assert.match(styles, /\.template-editor textarea::selection/);
  assert.match(styles, /-webkit-text-fill-color: #fff/);
  assert.match(styles, /\.template-editor textarea:focus,[\s\S]*background: transparent !important/);
});

test('Ctrl+F2 uses the selected text and replacement updates the source field', () => {
  assert.match(renderer, /event\.ctrlKey && event\.key === 'F2'/);
  assert.match(renderer, /editor\.value\.split\(find\)\.join/);
  assert.match(renderer, /expandedEditorSource\.dispatchEvent/);
});
