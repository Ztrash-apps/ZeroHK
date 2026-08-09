const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ZeroHKSyncService, imageStorageObjectPath } = require('../sync-service');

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

test('vuelve a subir una imagen si la referencia local existe pero el bucket está vacío', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zerohk-image-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const imagePath = path.join(directory, 'bono.png'); fs.writeFileSync(imagePath, 'imagen');
  const expected = imageStorageObjectPath('group', 'profile', 'button', imagePath, Buffer.from('imagen'));
  let uploaded = null;
  const service = Object.create(ZeroHKSyncService.prototype);
  service.client = { storage: { from: () => ({
    list: async () => ({ data: [], error: null }),
    upload: async (objectPath) => { uploaded = objectPath; return { data: {}, error: null }; }
  }) } };
  const result = await service.cloudButton('group', 'profile', { id: 'button', label: 'Bono', action: 'image_text', imagePath, imageStoragePath: expected });
  assert.equal(uploaded, expected);
  assert.equal(result.uploaded, true);
  assert.equal(result.button.imagePath, '');
});
