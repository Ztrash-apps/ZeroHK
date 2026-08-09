const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const SUPABASE_URL = 'https://sxceiusjogeympbusvgo.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_SmTM4uyf5gLhKIKPwyVcRQ_-yD0zfcx';

function syncError(value, fallback = 'No se pudo completar la sincronización.') {
  if (value instanceof Error) return value;
  const message = [value?.message, value?.details, value?.hint].find(text => typeof text === 'string' && text.trim()) || fallback;
  const error = new Error(message);
  if (value?.code) error.code = value.code;
  return error;
}

function isDeviceIdentityConflict(value) {
  const detail = [value?.message, value?.details, value?.hint, value?.code, value].filter(Boolean).join(' ');
  return /zerohk_sync_devices_pkey|duplicate key value.*zerohk_sync_devices/i.test(detail);
}

function atomicJson(file, value) { fs.mkdirSync(path.dirname(file), { recursive: true }); const temporary = `${file}.tmp`; fs.writeFileSync(temporary, JSON.stringify(value, null, 2), 'utf8'); fs.renameSync(temporary, file); }
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function barKey(groupId, profileId, buttonId) { return `${groupId}:${profileId}:${buttonId}`; }
function profileMetadata(profile) { const { buttons, ...metadata } = profile; return { ...metadata, syncEnabled: undefined }; }
function buttonDestination(button) { return typeof button?.syncGroupId === 'string' && button.syncGroupId ? button.syncGroupId : null; }
function profileDestination(profile) { return typeof profile?.syncGroupId === 'string' && profile.syncGroupId ? profile.syncGroupId : null; }
function safePathPart(value) { return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100) || 'item'; }
const SYNC_IMAGE_EXTENSION = /^\.(png|jpe?g|jfif|gif|webp|bmp|dib|tiff?|svg|ico|avif|heic|heif)$/;
function imageContentType(extension) { return ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.jfif': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp', '.dib': 'image/bmp', '.tif': 'image/tiff', '.tiff': 'image/tiff', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.avif': 'image/avif', '.heic': 'image/heic', '.heif': 'image/heif' })[extension] || 'application/octet-stream'; }
function imageStorageObjectPath(groupId, profileId, buttonId, filePath, content) {
  const extension = path.extname(filePath || '').toLowerCase();
  const safeExtension = SYNC_IMAGE_EXTENSION.test(extension) ? extension : '.img';
  const hash = crypto.createHash('sha256').update(content).digest('hex');
  return `${safePathPart(groupId)}/${safePathPart(profileId)}/${safePathPart(buttonId)}/${hash}${safeExtension}`;
}

function mergeGroupRows(local, rows) {
  const profiles = new Map((local?.profiles || []).map(profile => [profile.id, { ...profile, buttons: [...(profile.buttons || [])] }]));
  for (const row of rows || []) {
    let profile = profiles.get(row.profile_id);
    if (!profile && row.deleted_at) continue;
    if (!profile) { profile = { ...row.profile_data, id: row.profile_id, buttons: [] }; profiles.set(row.profile_id, profile); }
    const index = profile.buttons.findIndex(button => button.id === row.button_id);
    if (row.deleted_at) { if (index >= 0) profile.buttons.splice(index, 1); continue; }
    const incoming = { ...row.button_data, id: row.button_id };
    delete incoming.syncGroupId; delete incoming.syncEnabled;
    if (index >= 0) profile.buttons[index] = incoming; else profile.buttons.push(incoming);
    const localButtons = profile.buttons;
    Object.assign(profile, row.profile_data, { id: row.profile_id, syncGroupId: row.group_id, buttons: localButtons });
  }
  return { profiles: [...profiles.values()].filter(profile => (profile.buttons || []).length || !profileDestination(profile)) };
}

// Compatibility helpers kept for existing profile-level tests and old local data.
function isSharedProfile(profile) { return profile?.syncEnabled !== false; }
function isSharedButton(button) { return button?.syncEnabled !== false; }
function sharedProfileSnapshot(profile) { return { ...profile, syncEnabled: true, buttons: (profile.buttons || []).filter(isSharedButton).map(button => ({ ...button, syncEnabled: true })) }; }
function mergeRemoteProfile(localProfile, remoteProfile) {
  if (localProfile?.syncEnabled === false) return localProfile;
  const remoteButtons = new Map((remoteProfile.buttons || []).map(button => [button.id, { ...button, syncEnabled: true }])); const buttons = [];
  for (const localButton of localProfile?.buttons || []) { if (!isSharedButton(localButton)) buttons.push(localButton); else if (remoteButtons.has(localButton.id)) { buttons.push(remoteButtons.get(localButton.id)); remoteButtons.delete(localButton.id); } }
  return { ...remoteProfile, syncEnabled: true, buttons: [...buttons, ...remoteButtons.values()] };
}
function preserveLocalProfileAfterRemoteDelete(profile) { if (!profile || profile.syncEnabled === false) return profile; const buttons = (profile.buttons || []).filter(button => !isSharedButton(button)); return buttons.length ? { ...profile, syncEnabled: false, buttons } : null; }

class ZeroHKSyncService {
  constructor({ dataDir, readLocal, writeLocal, notify }) {
    this.authFile = path.join(dataDir, 'sync-auth.json'); this.deviceFile = path.join(dataDir, 'sync-device.json');
    this.imagesDir = path.join(dataDir, 'synced-images');
    this.readLocal = readLocal; this.writeLocal = writeLocal; this.notify = notify; this.channel = null; this.syncing = false;
    this.device = readJson(this.deviceFile, { id: crypto.randomUUID(), name: os.hostname(), groups: [], revisions: {}, knownBars: [] });
    this.device.groups ||= []; this.device.revisions ||= {}; this.device.knownBars ||= []; atomicJson(this.deviceFile, this.device);
    const storage = { getItem: key => readJson(this.authFile, {})[key] ?? null, setItem: (key, value) => { const data = readJson(this.authFile, {}); data[key] = value; atomicJson(this.authFile, data); }, removeItem: key => { const data = readJson(this.authFile, {}); delete data[key]; atomicJson(this.authFile, data); } };
    this.client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  }
  saveDevice() { atomicJson(this.deviceFile, this.device); }
  resetDeviceIdentity() {
    this.device.id = crypto.randomUUID();
    this.device.groups = []; this.device.revisions = {}; this.device.knownBars = [];
    this.saveDevice();
  }
  legacyProfileIds() { const existing = new Set((this.readLocal()?.profiles || []).map(profile => profile.id)); return (this.device.knownProfileIds || []).filter(id => existing.has(id)); }
  emit(status, detail = '', extra = {}) { this.notify({ status, detail, linked: this.device.groups.length > 0, groups: this.device.groups, deviceName: this.device.name, legacyProfileIds: this.legacyProfileIds(), ...extra }); }
  async ensureSession() { const { data } = await this.client.auth.getSession(); if (data.session) return data.session; const result = await this.client.auth.signInAnonymously(); if (result.error) throw syncError(result.error, 'No se pudo iniciar la conexión segura con Supabase.'); return result.data.session; }
  async register() {
    let result = await this.client.rpc('zerohk_register_device', { p_device_id: this.device.id, p_name: this.device.name });
    if (result.error && isDeviceIdentityConflict(result.error)) {
      this.resetDeviceIdentity();
      result = await this.client.rpc('zerohk_register_device', { p_device_id: this.device.id, p_name: this.device.name });
    }
    if (result.error) throw syncError(result.error, 'No se pudo registrar esta PC.');
    if (result.data && result.data !== this.device.id) { this.device.id = result.data; this.saveDevice(); }
  }
  async refreshGroups() { const result = await this.client.rpc('zerohk_groups_for_device', { p_device_id: this.device.id }); if (result.error) throw syncError(result.error, 'No se pudieron consultar los grupos.'); this.device.groups = result.data || []; this.saveDevice(); return this.device.groups; }
  async refreshStatus() { await this.ensureSession(); await this.register(); await this.refreshGroups(); return this.getStatus(); }
  async initialize() {
    try { this.emit('connecting', 'Conectando con Supabase…'); await this.ensureSession(); await this.register(); await this.refreshGroups(); if (this.device.groups.length) { await this.pullRemote(); this.subscribe(); this.emit('synced', `${this.device.groups.length} grupo${this.device.groups.length === 1 ? '' : 's'} sincronizado${this.device.groups.length === 1 ? '' : 's'}`); } else this.emit('local', 'Sin grupos · Guardado local'); }
    catch (error) { this.emit('error', /zerohk_register_device|schema cache/i.test(error.message || '') ? 'Ejecutá zerohk-sync-groups.sql en Supabase' : (error.message || 'No se pudo conectar')); }
  }
  async createCode({ groupId = null, name = 'Nuevo grupo' } = {}) {
    await this.ensureSession(); await this.register();
    const result = groupId ? await this.client.rpc('zerohk_issue_group_code', { p_device_id: this.device.id, p_group_id: groupId }) : await this.client.rpc('zerohk_create_group', { p_device_id: this.device.id, p_name: name });
    if (result.error) throw syncError(result.error, 'No se pudo generar el código.'); await this.refreshGroups(); this.subscribe(); this.emit('synced', 'Código listo · Esperando otra PC'); return result.data;
  }
  async join(code) {
    await this.ensureSession();
    let result = await this.client.rpc('zerohk_join_group', { p_device_id: this.device.id, p_name: this.device.name, p_code: code });
    if (result.error && isDeviceIdentityConflict(result.error)) {
      this.resetDeviceIdentity();
      result = await this.client.rpc('zerohk_join_group', { p_device_id: this.device.id, p_name: this.device.name, p_code: code });
    }
    if (result.error) throw syncError(result.error, 'Código inválido o vencido.');
    await this.refreshGroups(); const merged = await this.pullRemote(); this.subscribe(); this.emit('synced', 'Grupo conectado y sincronizado');
    return { state: merged, groups: this.device.groups, deviceName: this.device.name };
  }
  async leaveGroup(groupId) {
    if (!this.device.groups.some(group => group.id === groupId)) throw new Error('Esta PC ya no pertenece al grupo.');
    const result = await this.client.rpc('zerohk_leave_group', { p_device_id: this.device.id, p_group_id: groupId }); if (result.error) throw syncError(result.error, 'No se pudo desvincular esta PC.');
    const local = this.readLocal();
    for (const profile of local.profiles || []) if (profileDestination(profile) === groupId) profile.syncGroupId = null;
    this.writeLocal(local);
    this.device.knownBars = this.device.knownBars.filter(key => !key.startsWith(`${groupId}:`));
    for (const key of Object.keys(this.device.revisions)) if (key.startsWith(`${groupId}:`)) delete this.device.revisions[key];
    await this.refreshGroups(); this.emit(this.device.groups.length ? 'synced' : 'local', 'PC desvinculada · Las barras quedaron locales', { state: local });
    return { state: local, groups: this.device.groups };
  }
  cleanupLegacyProfiles() {
    const legacyIds = new Set(this.legacyProfileIds());
    if (!legacyIds.size) return { state: this.readLocal(), removed: 0 };
    const local = this.readLocal();
    local.profiles = (local.profiles || []).filter(profile => !legacyIds.has(profile.id));
    this.writeLocal(local);
    this.device.knownProfileIds = [];
    this.device.workspaceId = null;
    this.device.legacyCleanupDone = true;
    this.saveDevice();
    this.emit(this.device.groups.length ? 'synced' : 'local', `${legacyIds.size} perfil${legacyIds.size === 1 ? '' : 'es'} anterior${legacyIds.size === 1 ? '' : 'es'} eliminado${legacyIds.size === 1 ? '' : 's'}`, { state: local });
    return { state: local, removed: legacyIds.size };
  }
  async remoteRows() { const ids = this.device.groups.map(group => group.id); if (!ids.length) return []; const result = await this.client.from('zerohk_group_bars').select('group_id,profile_id,button_id,profile_data,button_data,revision,updated_by,updated_at,deleted_at').in('group_id', ids); if (result.error) throw syncError(result.error, 'No se pudieron descargar las barras del grupo.'); return result.data || []; }
  async cloudButton(groupId, profileId, button) {
    const cloud = { ...button };
    if (button.action !== 'image_text') return { button: cloud, image: false, uploaded: false };
    const localPath = typeof button.imagePath === 'string' ? button.imagePath : '';
    if (localPath && fs.existsSync(localPath)) {
      const content = fs.readFileSync(localPath);
      const objectPath = imageStorageObjectPath(groupId, profileId, button.id, localPath, content);
      let shouldUpload = button.imageStoragePath !== objectPath;
      if (!shouldUpload) {
        const folder = path.posix.dirname(objectPath); const objectName = path.posix.basename(objectPath);
        const listing = await this.client.storage.from('zerohk-images').list(folder, { search: objectName, limit: 2 });
        if (listing.error) throw syncError(listing.error, 'No se pudo comprobar la imagen en Supabase.');
        shouldUpload = !(listing.data || []).some(item => item.name === objectName);
      }
      if (shouldUpload) {
        const extension = path.extname(objectPath).toLowerCase();
        const upload = await this.client.storage.from('zerohk-images').upload(objectPath, content, { contentType: imageContentType(extension), upsert: true });
        if (upload.error) throw syncError(upload.error, 'No se pudo subir la imagen a Supabase.');
        button.imageStoragePath = objectPath;
      }
      cloud.imageStoragePath = objectPath;
      cloud.imageName = path.basename(localPath);
      cloud.imagePath = '';
      return { button: cloud, image: true, uploaded: shouldUpload };
    }
    if (!button.imageStoragePath) throw new Error(`No se encontró la imagen local de “${button.label || 'esta barra'}”.`);
    cloud.imagePath = '';
    return { button: cloud, image: true, uploaded: false };
  }
  async hydrateRemoteImages(rows) {
    for (const row of rows || []) {
      const button = row.button_data;
      if (row.deleted_at || button?.action !== 'image_text' || !button.imageStoragePath) continue;
      const storedName = path.basename(button.imageStoragePath);
      const extension = path.extname(storedName).toLowerCase();
      const safeStoredName = /^[a-f0-9]{64}\.[a-z0-9]+$/i.test(storedName) ? storedName : `${safePathPart(storedName)}${SYNC_IMAGE_EXTENSION.test(extension) ? extension : '.img'}`;
      const fileName = `${safePathPart(row.button_id)}-${safeStoredName}`;
      const destination = path.join(this.imagesDir, safePathPart(row.group_id), safePathPart(row.profile_id), fileName);
      if (!fs.existsSync(destination)) {
        const download = await this.client.storage.from('zerohk-images').download(button.imageStoragePath);
        if (download.error) throw syncError(download.error, 'No se pudo descargar una imagen sincronizada.');
        const content = Buffer.from(await download.data.arrayBuffer());
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        const temporary = `${destination}.tmp`; fs.writeFileSync(temporary, content); fs.renameSync(temporary, destination);
      }
      row.button_data = { ...button, imagePath: destination };
    }
    return rows;
  }
  rememberRows(rows) { for (const row of rows) this.device.revisions[barKey(row.group_id, row.profile_id, row.button_id)] = row.revision; this.device.knownBars = rows.filter(row => !row.deleted_at).map(row => barKey(row.group_id, row.profile_id, row.button_id)); this.saveDevice(); }
  async pullRemote() { if (this.syncing) return this.readLocal(); this.syncing = true; try { const rows = await this.hydrateRemoteImages(await this.remoteRows()); const next = mergeGroupRows(this.readLocal(), rows); this.rememberRows(rows); this.writeLocal(next); return next; } finally { this.syncing = false; } }
  async pushLocal(payload, { force = false } = {}) {
    if (!this.device.groups.length) return null;
    const waitStarted = Date.now();
    while (this.syncing && Date.now() - waitStarted < 10000) await new Promise(resolve => setTimeout(resolve, 50));
    if (this.syncing) throw new Error('La sincronización sigue ocupada. Intentá guardar nuevamente.');
    this.syncing = true;
    let imageCount = 0; let uploadedImages = 0; let sharedProfiles = 0;
    try {
      this.emit('syncing', 'Subiendo cambios…');
      if (force) this.rememberRows(await this.remoteRows());
      const validGroups = new Set(this.device.groups.map(group => group.id)); const intended = new Set();
      for (const profile of payload?.profiles || []) {
        const groupId = profileDestination(profile); if (!groupId || !validGroups.has(groupId)) continue;
        sharedProfiles += 1;
        for (const button of profile.buttons || []) {
        const key = barKey(groupId, profile.id, button.id); intended.add(key);
        const cloud = await this.cloudButton(groupId, profile.id, button);
        if (cloud.image) imageCount += 1; if (cloud.uploaded) uploadedImages += 1;
        const result = await this.client.rpc('zerohk_put_group_bar', { p_device_id: this.device.id, p_group_id: groupId, p_profile_id: profile.id, p_button_id: button.id, p_profile_data: profileMetadata(profile), p_button_data: cloud.button, p_expected_revision: this.device.revisions[key] ?? null });
        if (result.error) throw Object.assign(new Error(result.error.message === 'CONFLICT' ? `Otra PC modificó “${button.label || 'esta barra'}”. Elegí qué versión conservar.` : result.error.message), { code: result.error.message === 'CONFLICT' ? 'SYNC_CONFLICT' : undefined });
        this.device.revisions[key] = result.data.revision;
        }
      }
      for (const key of this.device.knownBars || []) {
        if (intended.has(key)) continue; const [groupId, profileId, buttonId] = key.split(':');
        const result = await this.client.rpc('zerohk_delete_group_bar', { p_device_id: this.device.id, p_group_id: groupId, p_profile_id: profileId, p_button_id: buttonId, p_expected_revision: this.device.revisions[key] });
        if (result.error) throw Object.assign(new Error(result.error.message === 'CONFLICT' ? 'Otra PC modificó una barra que intentaste retirar del grupo.' : result.error.message), { code: result.error.message === 'CONFLICT' ? 'SYNC_CONFLICT' : undefined });
      }
      this.device.knownBars = [...intended]; this.saveDevice(); this.writeLocal(payload); this.emit('synced', 'Cambios e imágenes sincronizados por grupo');
      return { sharedProfiles, imageCount, uploadedImages };
    } catch (error) { this.emit(error.code === 'SYNC_CONFLICT' ? 'conflict' : 'error', error.message); throw error; } finally { this.syncing = false; }
  }
  subscribe() { if (this.channel) return; this.channel = this.client.channel(`zerohk-groups:${this.device.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'zerohk_group_bars' }, async payload => { if (payload.new?.updated_by === this.device.id) return; try { const next = await this.pullRemote(); this.emit('remote', 'Cambios recibidos de otro equipo', { state: next }); } catch (error) { this.emit('error', error.message); } }).subscribe(); }
  getStatus() { return { status: this.device.groups.length ? 'synced' : 'local', linked: this.device.groups.length > 0, groups: this.device.groups, detail: this.device.groups.length ? `${this.device.groups.length} grupo${this.device.groups.length === 1 ? '' : 's'} conectado${this.device.groups.length === 1 ? '' : 's'}` : 'Sin grupos · Guardado local', deviceName: this.device.name, legacyProfileIds: this.legacyProfileIds() }; }
}

module.exports = { ZeroHKSyncService, SUPABASE_URL, syncError, isDeviceIdentityConflict, imageStorageObjectPath, barKey, buttonDestination, profileDestination, mergeGroupRows, isSharedProfile, isSharedButton, sharedProfileSnapshot, mergeRemoteProfile, preserveLocalProfileAfterRemoteDelete };
