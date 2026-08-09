const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8');
const renderer = fs.readFileSync('renderer.js', 'utf8');
const styles = fs.readFileSync('styles-sync.css', 'utf8');
const codeStyles = fs.readFileSync('styles-sync-code.css', 'utf8');
const syncService = fs.readFileSync('sync-service.js', 'utf8');
const syncSql = fs.readFileSync('supabase/zerohk-sync.sql', 'utf8');
const groupSql = fs.readFileSync('supabase/zerohk-sync-groups.sql', 'utf8');
test('la sincronización se abre como popup desde la barra lateral', () => {
  assert.match(html, /id="syncDevicesBtn"/); assert.match(html, /id="syncDialog"/);
  assert.match(html, /data-sync-mode="create"/); assert.match(html, /data-sync-mode="join"/);
  assert.match(renderer, /syncDialog.*classList\.remove\('hidden'\)/);
  assert.doesNotMatch(html, /Falta configurar <code>SUPABASE_URL/);
  assert.match(html, /id="syncConnectionDetail"/);
});

test('permite quitar restos identificados de la sincronización anterior', () => {
  const main = fs.readFileSync('main.js', 'utf8');
  const preload = fs.readFileSync('preload.js', 'utf8');
  assert.match(html, /id="cleanupLegacySyncBtn"/);
  assert.match(html, /id="cleanupLegacyDialog"/);
  assert.match(preload, /sync:cleanup-legacy/);
  assert.match(main, /sync:cleanup-legacy/);
  assert.match(syncService, /cleanupLegacyProfiles\(\)/);
});
test('el actualizador permanece al fondo sobre el estado local', () => {
  assert.ok(html.indexOf('id="syncDevicesBtn"') < html.indexOf('id="updateCard"'));
  assert.doesNotMatch(html, /class="sidebar-footer"/);
  assert.match(html, /Guardado local · Todo queda en tu PC/);
  assert.match(styles, /\.profiles-list\{flex:1;min-height:0\}/); assert.match(styles, /\.update-card\{flex:none/);
});
test('el estado de sincronización cabe dentro del botón lateral', () => {
  const selectionStyles = fs.readFileSync('styles-sync-selection.css', 'utf8');
  assert.match(syncService, /Sin grupos · Guardado local/);
  assert.match(selectionStyles, /#syncSidebarDetail[^}]*text-overflow: ellipsis/s);
});
test('genera códigos aleatorios con una barra de expiración descendente', () => {
  assert.match(html, /id="generatePairCodeBtn"/); assert.match(html, /id="syncExpiryBar"/);
  assert.match(syncSql, /gen_random_bytes\(4\)/); assert.match(renderer, /SYNC_CODE_LIFETIME_MS = 5 \* 60 \* 1000/);
  assert.match(syncService, /zerohk_issue_group_code/); assert.match(renderer, /window\.api\.createSyncCode\(\{ groupId, name \}\)/);
  assert.match(groupSql, /zerohk_group_random_code/);
  assert.match(renderer, /syncExpiryBar.*scaleX/); assert.match(codeStyles, /transform-origin:left center/);
});
test('confirma visualmente cuando otra PC utiliza el código', () => {
  assert.match(renderer, /checkPairingConnection/);
  assert.match(renderer, /setInterval\(checkPairingConnection, 2000\)/);
  assert.match(renderer, /PC CONECTADA/);
  assert.match(renderer, /has-linked-pcs/);
});
test('reinicia el código al crear otro grupo y permite copiarlo', () => {
  const preload = fs.readFileSync('preload.js', 'utf8');
  assert.match(html, /id="copySyncCodeBtn"/);
  assert.match(renderer, /function resetSyncCreatePanel/);
  assert.match(renderer, /if \(!joining\) resetSyncCreatePanel\(\)/);
  assert.match(renderer, /window\.api\.copyText\(code\)/);
  assert.match(preload, /clipboard:write-text/);
  assert.match(fs.readFileSync('main.js', 'utf8'), /clipboard\.writeText/);
});
