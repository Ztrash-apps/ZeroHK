const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { sharedProfileSnapshot, mergeRemoteProfile, preserveLocalProfileAfterRemoteDelete, mergeGroupRows, buttonDestination } = require('../sync-service');

test('solo sube perfiles y barras marcados para compartir', () => {
  const profile = { id: 'p1', syncEnabled: true, buttons: [
    { id: 'shared', label: 'Compartida', syncEnabled: true },
    { id: 'local', label: 'Privada', syncEnabled: false }
  ] };
  assert.deepEqual(sharedProfileSnapshot(profile).buttons.map(button => button.id), ['shared']);
});

test('los cambios remotos conservan las barras locales', () => {
  const local = { id: 'p1', syncEnabled: true, buttons: [{ id: 'shared', label: 'Vieja' }, { id: 'local', label: 'Privada', syncEnabled: false }] };
  const remote = { id: 'p1', buttons: [{ id: 'shared', label: 'Nueva' }, { id: 'other', label: 'Otra' }] };
  const merged = mergeRemoteProfile(local, remote);
  assert.deepEqual(merged.buttons.map(button => [button.id, button.label]), [['shared', 'Nueva'], ['local', 'Privada'], ['other', 'Otra']]);
});

test('al borrar el perfil remoto rescata sus barras locales', () => {
  const profile = { id: 'p1', syncEnabled: true, buttons: [{ id: 'shared' }, { id: 'local', syncEnabled: false }] };
  const preserved = preserveLocalProfileAfterRemoteDelete(profile);
  assert.deepEqual(preserved.buttons.map(button => button.id), ['local']);
  assert.equal(preserved.syncEnabled, false);
});

test('la interfaz muestra controles de sincronización por perfil y barra', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const renderer = fs.readFileSync(path.join(root, 'renderer.js'), 'utf8');
  assert.match(html, /id="profileSyncLabel"/);
  assert.match(renderer, /data-sync-group/);
  assert.match(renderer, /Solo local/);
  assert.match(renderer, /preview-sync-indicator/);
});

test('cada barra tiene un único grupo o permanece local', () => {
  assert.equal(buttonDestination({ syncGroupId: 'grupo-a' }), 'grupo-a');
  assert.equal(buttonDestination({ syncGroupId: null }), null);
  const local = { profiles: [{ id: 'p1', name: 'Perfil', buttons: [{ id: 'local', label: 'Privada', syncGroupId: null }] }] };
  const rows = [{ group_id: 'grupo-a', profile_id: 'p1', button_id: 'remota', profile_data: { name: 'Perfil' }, button_data: { label: 'Compartida' }, revision: 1, deleted_at: null }];
  const merged = mergeGroupRows(local, rows);
  assert.deepEqual(merged.profiles[0].buttons.map(button => [button.id, button.syncGroupId]), [['local', null], ['remota', 'grupo-a']]);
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
  assert.match(service, /button\.syncGroupId = null/);
});
