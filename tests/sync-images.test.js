const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { imageStorageObjectPath } = require('../sync-service');

test('genera una ruta de Storage estable sin exponer la ruta local', () => {
  const first = imageStorageObjectPath('grupo', 'perfil', 'boton', 'C:\\Fotos\\bono.png', Buffer.from('imagen'));
  const second = imageStorageObjectPath('grupo', 'perfil', 'boton', 'D:\\Otra\\bono.png', Buffer.from('imagen'));
  assert.equal(first, second);
  assert.match(first, /^grupo\/perfil\/boton\/[a-f0-9]{64}\.png$/);
  assert.doesNotMatch(first, /Fotos|Otra|C:|D:/);
});

test('la sincronización sube y descarga imágenes mediante el bucket privado', () => {
  const service = fs.readFileSync('sync-service.js', 'utf8');
  const sql = fs.readFileSync('supabase/zerohk-sync-images.sql', 'utf8');
  assert.match(service, /storage\.from\('zerohk-images'\)\.upload/);
  assert.match(service, /storage\.from\('zerohk-images'\)\.download/);
  assert.match(service, /cloud\.imagePath = ''/);
  assert.match(sql, /insert into storage\.buckets/);
  assert.match(sql, /zerohk_is_group_member/);
  assert.match(sql, /for select to authenticated/);
  assert.match(sql, /for insert to authenticated/);
});
