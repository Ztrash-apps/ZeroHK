const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { ZeroHKSyncService, mergeGroupRows, profileDestination, syncError, isDeviceIdentityConflict } = require('../sync-service');

test('convierte errores de Supabase en mensajes legibles para Electron', () => {
  const error = syncError({ message: 'Código inválido o vencido', code: 'P0001' });
  assert.equal(error instanceof Error, true);
  assert.equal(error.message, 'Código inválido o vencido');
  assert.equal(error.code, 'P0001');
  assert.notEqual(String(error), '[object Object]');
});

test('detecta una identidad de PC duplicada para recuperarla automáticamente', () => {
  assert.equal(isDeviceIdentityConflict({ message: 'duplicate key value violates unique constraint "zerohk_sync_devices_pkey"' }), true);
  assert.equal(isDeviceIdentityConflict({ message: 'Código inválido o vencido' }), false);
});

test('la interfaz muestra un único destino para el perfil completo', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  assert.match(html, /id="profileSyncControl"/);
  assert.match(html, /id="profileSyncGroup"/);
  assert.doesNotMatch(renderer, /data-sync-group/);
  assert.match(renderer, /profileSyncControl.*classList\.toggle\('shared'/);
  const styles = fs.readFileSync(path.join(root, 'styles-sync-selection.css'), 'utf8');
  assert.match(styles, /text-align-last:\s*center/);
  assert.match(styles, /select::picker-icon[^}]*border-right:[^}]*border-bottom:/s);
  assert.match(renderer, /profileSyncGroup.*addEventListener\('change', async/);
  assert.match(renderer, /await save\(false\)/);
  assert.match(renderer, /preview-sync-indicator/);
});

test('el perfil completo tiene un único grupo y sus barras viajan juntas', () => {
  assert.equal(profileDestination({ syncGroupId: 'grupo-a' }), 'grupo-a');
  assert.equal(profileDestination({ syncGroupId: null }), null);
  const local = { profiles: [{ id: 'p1', name: 'Perfil', syncGroupId: 'grupo-a', buttons: [{ id: 'local', label: 'Anterior' }] }] };
  const rows = [{ group_id: 'grupo-a', profile_id: 'p1', button_id: 'remota', profile_data: { name: 'Perfil' }, button_data: { label: 'Compartida' }, revision: 1, deleted_at: null }];
  const merged = mergeGroupRows(local, rows);
  assert.equal(merged.profiles[0].syncGroupId, 'grupo-a');
  assert.deepEqual(merged.profiles[0].buttons.map(button => button.id), ['local', 'remota']);
});

test('la limpieza anterior elimina solo perfiles identificados por la sincronización vieja', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zerohk-legacy-'));
  const local = { profiles: [{ id: 'viejo', name: 'Sincronizado antes', buttons: [] }, { id: 'local', name: 'Solo local', buttons: [] }] };
  fs.writeFileSync(path.join(dataDir, 'sync-device.json'), JSON.stringify({ id: 'device', name: 'PC', groups: [], revisions: {}, knownBars: [], workspaceId: 'anterior', knownProfileIds: ['viejo'] }));
  let stored = local;
  const service = new ZeroHKSyncService({ dataDir, readLocal: () => stored, writeLocal: value => { stored = value; }, notify: () => {} });
  const result = service.cleanupLegacyProfiles();
  assert.equal(result.removed, 1);
  assert.deepEqual(stored.profiles.map(profile => profile.id), ['local']);
  assert.deepEqual(service.device.knownProfileIds, []);
  assert.equal(service.device.workspaceId, null);
});

test('la interfaz protege cambios locales ante actualizaciones remotas', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  assert.match(html, /id="syncConflictDialog"/);
  assert.match(html, /id="useCloudVersionBtn"/);
  assert.match(html, /id="keepLocalVersionBtn"/);
  assert.match(renderer, /if \(dirty\).*pendingRemoteState/);
});

test('Supabase modela membresías independientes y revisiones por barra', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'zerohk-sync-groups.sql'), 'utf8');
  assert.match(sql, /create table if not exists public\.zerohk_groups/);
  assert.match(sql, /create table if not exists public\.zerohk_group_members/);
  assert.match(sql, /primary key \(group_id, profile_id, button_id\)/);
  assert.match(sql, /p_expected_revision/);
  assert.match(sql, /raise exception 'CONFLICT'/);
  assert.match(sql, /Demasiados intentos/);
  assert.match(sql, /zerohk_leave_group/);
});

test('desvincular conserva las barras localmente y requiere confirmación', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
const service = fs.readFileSync(path.join(root, 'sync-service.js'), 'utf8');
  assert.match(html, /id="leaveGroupDialog"/);
  assert.match(html, /id="confirmLeaveGroupBtn"/);
  assert.match(renderer, /data-leave-group/);
  assert.match(service, /profile\.syncGroupId = null/);
});
