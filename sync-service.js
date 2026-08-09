const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const SUPABASE_URL = 'https://sxceiusjogeympbusvgo.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_SmTM4uyf5gLhKIKPwyVcRQ_-yD0zfcx';

function atomicJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(temporary, file);
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

class ZeroHKSyncService {
  constructor({ dataDir, readLocal, writeLocal, notify }) {
    this.authFile = path.join(dataDir, 'sync-auth.json');
    this.deviceFile = path.join(dataDir, 'sync-device.json');
    this.readLocal = readLocal;
    this.writeLocal = writeLocal;
    this.notify = notify;
    this.channel = null;
    this.syncing = false;
    this.device = readJson(this.deviceFile, { id: crypto.randomUUID(), name: os.hostname(), workspaceId: null, knownProfileIds: [] });
    atomicJson(this.deviceFile, this.device);
    const storage = {
      getItem: key => readJson(this.authFile, {})[key] ?? null,
      setItem: (key, value) => { const data = readJson(this.authFile, {}); data[key] = value; atomicJson(this.authFile, data); },
      removeItem: key => { const data = readJson(this.authFile, {}); delete data[key]; atomicJson(this.authFile, data); }
    };
    this.client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  }

  saveDevice() { atomicJson(this.deviceFile, this.device); }
  emit(status, detail = '') { this.notify({ status, detail, linked: Boolean(this.device.workspaceId), deviceName: this.device.name }); }

  async ensureSession() {
    const { data } = await this.client.auth.getSession();
    if (data.session) return data.session;
    const result = await this.client.auth.signInAnonymously();
    if (result.error) throw result.error;
    return result.data.session;
  }

  async initialize() {
    try {
      this.emit('connecting', 'Conectando con Supabase…');
      await this.ensureSession();
      const { data, error } = await this.client.from('zerohk_devices').select('id,workspace_id,name').eq('id', this.device.id).maybeSingle();
      if (error) throw error;
      if (!data) return this.emit('local', 'Guardado local · Conectá otra PC');
      this.device.workspaceId = data.workspace_id; this.device.name = data.name; this.saveDevice();
      await this.pullRemote();
      this.subscribe();
      this.emit('synced', 'Sincronizado con Supabase');
    } catch (error) { this.emit('error', error.message || 'No se pudo conectar'); }
  }

  async createCode() {
    await this.ensureSession();
    let result;
    if (this.device.workspaceId) result = await this.client.rpc('zerohk_issue_pair_code', { p_device_id: this.device.id });
    else result = await this.client.rpc('zerohk_create_workspace', { p_device_id: this.device.id, p_device_name: this.device.name });
    if (result.error) throw result.error;
    if (result.data.workspace_id) { this.device.workspaceId = result.data.workspace_id; this.saveDevice(); }
    await this.pushLocal(this.readLocal());
    this.subscribe();
    this.emit('synced', 'Código listo · Esperando otra PC');
    return result.data;
  }

  async join(code) {
    await this.ensureSession();
    const result = await this.client.rpc('zerohk_join_workspace', { p_device_id: this.device.id, p_device_name: this.device.name, p_code: code });
    if (result.error) throw result.error;
    this.device.workspaceId = result.data.workspace_id; this.saveDevice();
    const merged = await this.pullRemote(true);
    await this.pushLocal(merged);
    this.subscribe();
    this.emit('synced', 'PC vinculada y sincronizada');
    return { state: merged, deviceName: this.device.name };
  }

  async remoteRows() {
    const result = await this.client.from('zerohk_profiles').select('profile_id,data,revision,deleted_at').eq('workspace_id', this.device.workspaceId);
    if (result.error) throw result.error;
    return result.data || [];
  }

  async pullRemote(keepLocalOnly = true) {
    if (!this.device.workspaceId || this.syncing) return this.readLocal();
    this.syncing = true;
    try {
      const local = this.readLocal();
      const localMap = new Map((keepLocalOnly ? local.profiles : []).map(profile => [profile.id, profile]));
      const rows = await this.remoteRows();
      for (const row of rows) {
        if (row.deleted_at) localMap.delete(row.profile_id);
        else localMap.set(row.profile_id, row.data);
      }
      const next = { profiles: [...localMap.values()] };
      this.device.knownProfileIds = rows.filter(row => !row.deleted_at).map(row => row.profile_id); this.saveDevice();
      this.writeLocal(next);
      return next;
    } finally { this.syncing = false; }
  }

  async pushLocal(payload) {
    if (!this.device.workspaceId || this.syncing) return;
    this.syncing = true;
    try {
      this.emit('syncing', 'Subiendo cambios…');
      const rows = await this.remoteRows();
      const remote = new Map(rows.map(row => [row.profile_id, row]));
      const profiles = Array.isArray(payload?.profiles) ? payload.profiles : [];
      const localIds = new Set(profiles.map(profile => profile.id));
      for (const profile of profiles) {
        const result = await this.client.rpc('zerohk_put_profile', { p_device_id: this.device.id, p_profile_id: profile.id, p_data: profile, p_expected_revision: remote.get(profile.id)?.revision ?? null });
        if (result.error) throw result.error;
      }
      for (const profileId of this.device.knownProfileIds || []) {
        if (localIds.has(profileId) || !remote.has(profileId) || remote.get(profileId).deleted_at) continue;
        const result = await this.client.rpc('zerohk_delete_profile', { p_device_id: this.device.id, p_profile_id: profileId, p_expected_revision: remote.get(profileId).revision });
        if (result.error) throw result.error;
      }
      this.device.knownProfileIds = [...localIds]; this.saveDevice();
      this.emit('synced', 'Todos los cambios están sincronizados');
    } catch (error) { this.emit('error', error.message || 'No se pudo sincronizar'); throw error; }
    finally { this.syncing = false; }
  }

  subscribe() {
    if (!this.device.workspaceId || this.channel) return;
    this.channel = this.client.channel(`zerohk:${this.device.workspaceId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'zerohk_profiles', filter: `workspace_id=eq.${this.device.workspaceId}` }, async () => {
      try { const next = await this.pullRemote(true); this.notify({ status: 'remote', detail: 'Cambios recibidos de otra PC', linked: true, state: next, deviceName: this.device.name }); }
      catch (error) { this.emit('error', error.message); }
    }).subscribe();
  }

  getStatus() { return { status: this.device.workspaceId ? 'synced' : 'local', linked: Boolean(this.device.workspaceId), detail: this.device.workspaceId ? 'Sincronizado con Supabase' : 'Guardado local · Conectá otra PC', deviceName: this.device.name }; }
}

module.exports = { ZeroHKSyncService, SUPABASE_URL };
