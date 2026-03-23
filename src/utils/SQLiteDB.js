// ─── SQLiteDB.js ──────────────────────────────────────────────────────────────
// Nexus Justice v6 — ALL advocate data stored locally, never on MongoDB
//
// Data that lives here (on device only):
//   • clients / cases
//   • client documents (metadata)
//   • knowledge base docs
//   • temporary instructions
//   • chat history (consult AI)
//   • draft pages (writing desk)
//   • call logs
//
// Storage stack:
//   Primary   → SQLite via sql.js WASM in OPFS (Origin Private File System)
//   Backup    → Google Drive appDataFolder (hidden from user's Drive UI)
//   Auto-save → Every write + beforeunload + every 6 hours if online
//
// What stays on MongoDB (server only):
//   • Advocate account / auth / subscription
//   • Incoming call records (dialer webhook — comes from phone, not browser)
//   • HQ chat & notifications
//   • AI model serving (Sarvam, Serper)
// ─────────────────────────────────────────────────────────────────────────────

const DB_FILE_NAME     = 'nexus_justice.db';
const GDRIVE_FILE_NAME = 'nexus_justice_backup.db';
const GDRIVE_SCOPE     = 'https://www.googleapis.com/auth/drive.appdata';

class NexusSQLiteDB {
  constructor() {
    this._db       = null;
    this._SQL      = null;
    this._opfsFile = null;
    this._ready    = null;
    this._gToken   = null;
    this._dirty    = false; // true when unsaved writes exist
    this._autoSaveTimer = null;
  }

  // ── Init ──────────────────────────────────────────────────────────────────
  async init() {
    if (this._db) return;
    if (this._ready) return this._ready;
    this._ready = (async () => {
      const initSqlJs = (await import('https://cdn.jsdelivr.net/npm/sql.js@1.12.0/dist/sql-wasm.js')).default;
      this._SQL = await initSqlJs({
        locateFile: f => `https://cdn.jsdelivr.net/npm/sql.js@1.12.0/dist/${f}`,
      });

      let existingData = null;
      try {
        const root = await navigator.storage.getDirectory();
        const fh   = await root.getFileHandle(DB_FILE_NAME, { create: false });
        existingData = new Uint8Array(await (await fh.getFile()).arrayBuffer());
        this._opfsFile = fh;
        console.log('[SQLite] Loaded from OPFS');
      } catch {
        const root = await navigator.storage.getDirectory();
        this._opfsFile = await root.getFileHandle(DB_FILE_NAME, { create: true });
        console.log('[SQLite] New database created');
      }

      this._db = new this._SQL.Database(existingData || undefined);
      this._createSchema();
      await this._persist();

      if (navigator.storage?.persist) await navigator.storage.persist();

      // Save on close
      window.addEventListener('beforeunload', () => { if (this._dirty) this._persistSync(); });

      // Restore Google token
      this.restoreGoogleToken();

      // Auto-backup when online
      window.addEventListener('online', () => this.autoBackupIfOnline());
    })();
    return this._ready;
  }

  // ── Schema — ALL advocate data ────────────────────────────────────────────
  _createSchema() {
    this._db.run(`
      -- Clients & Cases
      CREATE TABLE IF NOT EXISTS clients (
        id               INTEGER PRIMARY KEY AUTOINCREMENT,
        sl_no            INTEGER,
        name             TEXT NOT NULL,
        phone            TEXT DEFAULT '',
        email            TEXT DEFAULT '',
        address          TEXT DEFAULT '',
        court_name       TEXT DEFAULT '',
        case_number      TEXT DEFAULT '',
        case_type        TEXT DEFAULT '',
        opp_advocate     TEXT DEFAULT '',
        next_posting_date TEXT DEFAULT '',
        purpose_of_posting TEXT DEFAULT '',
        status           TEXT DEFAULT 'active',
        notes            TEXT DEFAULT '',
        created_at       TEXT DEFAULT (datetime('now')),
        updated_at       TEXT DEFAULT (datetime('now'))
      );

      -- Client attached documents (metadata only — file bytes go to Drive)
      CREATE TABLE IF NOT EXISTS client_docs (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        client_id    INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
        name         TEXT NOT NULL,
        size         TEXT DEFAULT '',
        file_type    TEXT DEFAULT '',
        gdrive_id    TEXT DEFAULT '',
        uploaded_at  TEXT DEFAULT (datetime('now'))
      );

      -- Knowledge base PDFs
      CREATE TABLE IF NOT EXISTS kb_docs (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        category    TEXT DEFAULT 'general',
        name        TEXT NOT NULL,
        size        TEXT DEFAULT '',
        pages       INTEGER DEFAULT 0,
        content     TEXT DEFAULT '',
        uploaded_at TEXT DEFAULT (datetime('now'))
      );

      -- Temporary AI instructions
      CREATE TABLE IF NOT EXISTS instructions (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        text       TEXT NOT NULL,
        active     INTEGER DEFAULT 1,
        created_at TEXT DEFAULT (datetime('now'))
      );

      -- Consult AI chat history
      CREATE TABLE IF NOT EXISTS chat_history (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        role       TEXT NOT NULL,
        content    TEXT NOT NULL,
        model      TEXT DEFAULT '',
        created_at TEXT DEFAULT (datetime('now'))
      );

      -- Writing desk drafts
      CREATE TABLE IF NOT EXISTS drafts (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        title        TEXT DEFAULT 'Untitled Draft',
        client_name  TEXT DEFAULT '',
        case_number  TEXT DEFAULT '',
        pages_json   TEXT DEFAULT '[""]',
        suggestions_json TEXT DEFAULT '[]',
        updated_at   TEXT DEFAULT (datetime('now')),
        created_at   TEXT DEFAULT (datetime('now'))
      );

      -- Incoming call logs (from dialer)
      CREATE TABLE IF NOT EXISTS call_logs (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        caller_name  TEXT DEFAULT '',
        caller_phone TEXT DEFAULT '',
        duration     TEXT DEFAULT '',
        summary      TEXT DEFAULT '',
        transcript   TEXT DEFAULT '',
        status       TEXT DEFAULT 'ended',
        called_at    TEXT DEFAULT (datetime('now'))
      );

      -- Indexes
      CREATE INDEX IF NOT EXISTS idx_clients_name   ON clients(name);
      CREATE INDEX IF NOT EXISTS idx_clients_status ON clients(status);
      CREATE INDEX IF NOT EXISTS idx_kb_category    ON kb_docs(category);
      CREATE INDEX IF NOT EXISTS idx_chat_created   ON chat_history(created_at);
      CREATE INDEX IF NOT EXISTS idx_calls_phone    ON call_logs(caller_phone);
    `);
  }

  // ── Persist to OPFS ───────────────────────────────────────────────────────
  async _persist() {
    if (!this._db || !this._opfsFile) return;
    try {
      const data = this._db.export();
      const writable = await this._opfsFile.createWritable();
      await writable.write(data);
      await writable.close();
      this._dirty = false;
    } catch (e) { console.error('[SQLite] Persist error:', e); }
  }

  // Synchronous fallback for beforeunload
  _persistSync() {
    if (!this._db) return;
    try {
      const data = this._db.export();
      // Store in sessionStorage as base64 emergency backup
      const b64 = btoa(String.fromCharCode(...data));
      sessionStorage.setItem('nj_db_emergency', b64);
    } catch {}
  }

  // Debounced auto-save (200ms after last write)
  _schedulePersist() {
    this._dirty = true;
    clearTimeout(this._autoSaveTimer);
    this._autoSaveTimer = setTimeout(() => this._persist(), 200);
  }

  // ── Helper ────────────────────────────────────────────────────────────────
  _rows(result) {
    if (!result?.[0]) return [];
    const { columns, values } = result[0];
    return values.map(row => Object.fromEntries(columns.map((c, i) => [c, row[i]])));
  }

  _one(result) { return this._rows(result)[0] || null; }

  // ═══════════════════════════════════════════════════════════════════════════
  // CLIENTS / CASES
  // ═══════════════════════════════════════════════════════════════════════════
  async addClient(c) {
    await this.init();
    const count = this._db.exec('SELECT COUNT(*) FROM clients')[0]?.values[0][0] || 0;
    this._db.run(
      `INSERT INTO clients (sl_no,name,phone,email,address,court_name,case_number,case_type,opp_advocate,next_posting_date,purpose_of_posting,status,notes)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [count+1, c.name||'', c.phone||'', c.email||'', c.address||'',
       c.courtName||c.court_name||'', c.caseNumber||c.case_number||'',
       c.caseType||c.case_type||'', c.oppAdvocateName||c.opp_advocate||'',
       c.nextPostingDate||c.next_posting_date||'',
       c.purposeOfPosting||c.purpose_of_posting||'',
       c.status||'active', c.notes||'']
    );
    this._schedulePersist();
    const id = this._db.exec('SELECT last_insert_rowid()')[0]?.values[0][0];
    return this.getClientById(id);
  }

  async getClients() {
    await this.init();
    return this._rows(this._db.exec('SELECT * FROM clients ORDER BY sl_no ASC, updated_at DESC'));
  }

  async getClientById(id) {
    await this.init();
    return this._one(this._db.exec('SELECT * FROM clients WHERE id = ?', [id]));
  }

  async searchClients(q) {
    await this.init();
    const like = `%${q}%`;
    return this._rows(this._db.exec(
      `SELECT * FROM clients WHERE name LIKE ? OR case_number LIKE ? OR court_name LIKE ? OR phone LIKE ? ORDER BY updated_at DESC`,
      [like, like, like, like]
    ));
  }

  async updateClient(id, fields) {
    await this.init();
    const map = {
      name:'name', phone:'phone', email:'email', address:'address',
      courtName:'court_name', court_name:'court_name',
      caseNumber:'case_number', case_number:'case_number',
      caseType:'case_type', case_type:'case_type',
      oppAdvocateName:'opp_advocate', opp_advocate:'opp_advocate',
      nextPostingDate:'next_posting_date', next_posting_date:'next_posting_date',
      purposeOfPosting:'purpose_of_posting', purpose_of_posting:'purpose_of_posting',
      status:'status', notes:'notes',
    };
    const cols = Object.keys(fields).map(k => map[k]).filter(Boolean);
    const vals = Object.keys(fields).filter(k => map[k]).map(k => fields[k]);
    if (!cols.length) return;
    this._db.run(
      `UPDATE clients SET ${cols.map(c=>`${c}=?`).join(',')}, updated_at=datetime('now') WHERE id=?`,
      [...vals, id]
    );
    this._schedulePersist();
  }

  async deleteClient(id) {
    await this.init();
    this._db.run('DELETE FROM clients WHERE id = ?', [id]);
    this._schedulePersist();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CLIENT DOCUMENTS
  // ═══════════════════════════════════════════════════════════════════════════
  async addClientDoc(clientId, doc) {
    await this.init();
    this._db.run(
      `INSERT INTO client_docs (client_id,name,size,file_type,gdrive_id) VALUES (?,?,?,?,?)`,
      [clientId, doc.name||'', doc.size||'', doc.type||doc.file_type||'', doc.gdriveId||doc.gdrive_id||'']
    );
    this._schedulePersist();
    const id = this._db.exec('SELECT last_insert_rowid()')[0]?.values[0][0];
    return { id, client_id: clientId, ...doc };
  }

  async getClientDocs(clientId) {
    await this.init();
    return this._rows(this._db.exec(
      'SELECT * FROM client_docs WHERE client_id = ? ORDER BY uploaded_at DESC', [clientId]
    ));
  }

  async deleteClientDoc(docId) {
    await this.init();
    this._db.run('DELETE FROM client_docs WHERE id = ?', [docId]);
    this._schedulePersist();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // KNOWLEDGE BASE
  // ═══════════════════════════════════════════════════════════════════════════
  async addKBDoc(doc) {
    await this.init();
    this._db.run(
      `INSERT INTO kb_docs (category,name,size,pages,content) VALUES (?,?,?,?,?)`,
      [doc.category||'general', doc.name||'', doc.size||'', doc.pages||0, doc.content||'']
    );
    this._schedulePersist();
    const id = this._db.exec('SELECT last_insert_rowid()')[0]?.values[0][0];
    return { id, ...doc };
  }

  async getKBDocs(category = null) {
    await this.init();
    const sql = category
      ? 'SELECT * FROM kb_docs WHERE category = ? ORDER BY uploaded_at DESC'
      : 'SELECT * FROM kb_docs ORDER BY uploaded_at DESC';
    return this._rows(this._db.exec(sql, category ? [category] : undefined));
  }

  async deleteKBDoc(id) {
    await this.init();
    this._db.run('DELETE FROM kb_docs WHERE id = ?', [id]);
    this._schedulePersist();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // INSTRUCTIONS
  // ═══════════════════════════════════════════════════════════════════════════
  async addInstruction(text) {
    await this.init();
    this._db.run('INSERT INTO instructions (text, active) VALUES (?, 1)', [text]);
    this._schedulePersist();
    const id = this._db.exec('SELECT last_insert_rowid()')[0]?.values[0][0];
    return { id, text, active: 1, created_at: new Date().toISOString() };
  }

  async getInstructions() {
    await this.init();
    return this._rows(this._db.exec('SELECT * FROM instructions ORDER BY created_at DESC'));
  }

  async toggleInstruction(id, active) {
    await this.init();
    this._db.run('UPDATE instructions SET active = ? WHERE id = ?', [active ? 1 : 0, id]);
    this._schedulePersist();
  }

  async deleteInstruction(id) {
    await this.init();
    this._db.run('DELETE FROM instructions WHERE id = ?', [id]);
    this._schedulePersist();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CHAT HISTORY
  // ═══════════════════════════════════════════════════════════════════════════
  async saveChatMessage(role, content, model = '') {
    await this.init();
    this._db.run(
      'INSERT INTO chat_history (role, content, model) VALUES (?,?,?)',
      [role, content, model]
    );
    this._schedulePersist();
  }

  async getChatHistory(limit = 50) {
    await this.init();
    return this._rows(this._db.exec(
      'SELECT * FROM chat_history ORDER BY created_at ASC LIMIT ?', [limit]
    ));
  }

  async clearChatHistory() {
    await this.init();
    this._db.run('DELETE FROM chat_history');
    this._schedulePersist();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // DRAFTS (Writing Desk)
  // ═══════════════════════════════════════════════════════════════════════════
  async saveDraft(draft) {
    await this.init();
    if (draft.id) {
      this._db.run(
        `UPDATE drafts SET title=?,client_name=?,case_number=?,pages_json=?,suggestions_json=?,updated_at=datetime('now') WHERE id=?`,
        [draft.title||'', draft.clientName||'', draft.caseNumber||'',
         JSON.stringify(draft.pages||['']), JSON.stringify(draft.suggestions||[]), draft.id]
      );
    } else {
      this._db.run(
        `INSERT INTO drafts (title,client_name,case_number,pages_json,suggestions_json) VALUES (?,?,?,?,?)`,
        [draft.title||'Untitled Draft', draft.clientName||'', draft.caseNumber||'',
         JSON.stringify(draft.pages||['']), JSON.stringify(draft.suggestions||[])]
      );
    }
    this._schedulePersist();
    if (!draft.id) {
      return this._db.exec('SELECT last_insert_rowid()')[0]?.values[0][0];
    }
    return draft.id;
  }

  async getDrafts() {
    await this.init();
    return this._rows(this._db.exec('SELECT id,title,client_name,case_number,updated_at,created_at FROM drafts ORDER BY updated_at DESC'))
      .map(d => ({ ...d, pages: undefined, suggestions: undefined }));
  }

  async getDraft(id) {
    await this.init();
    const row = this._one(this._db.exec('SELECT * FROM drafts WHERE id = ?', [id]));
    if (!row) return null;
    return { ...row, pages: JSON.parse(row.pages_json||'[""]'), suggestions: JSON.parse(row.suggestions_json||'[]') };
  }

  async deleteDraft(id) {
    await this.init();
    this._db.run('DELETE FROM drafts WHERE id = ?', [id]);
    this._schedulePersist();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CALL LOGS (saved from dialer webhook data)
  // ═══════════════════════════════════════════════════════════════════════════
  async saveCallLog(call) {
    await this.init();
    this._db.run(
      `INSERT INTO call_logs (caller_name,caller_phone,duration,summary,transcript,status) VALUES (?,?,?,?,?,?)`,
      [call.caller||call.caller_name||'', call.phone||call.caller_phone||'',
       call.duration||'', call.summary||'', call.transcript||'', call.status||'ended']
    );
    this._schedulePersist();
  }

  async getCallLogs(limit = 50) {
    await this.init();
    return this._rows(this._db.exec(
      'SELECT * FROM call_logs ORDER BY called_at DESC LIMIT ?', [limit]
    ));
  }

  async deleteCallLog(id) {
    await this.init();
    this._db.run('DELETE FROM call_logs WHERE id = ?', [id]);
    this._schedulePersist();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STATS
  // ═══════════════════════════════════════════════════════════════════════════
  async getStats() {
    await this.init();
    const r = this._db.exec(`
      SELECT
        (SELECT COUNT(*) FROM clients WHERE status='active') AS active_cases,
        (SELECT COUNT(*) FROM clients)                        AS total_clients,
        (SELECT COUNT(*) FROM instructions WHERE active=1)    AS active_instructions,
        (SELECT COUNT(*) FROM call_logs)                      AS total_calls,
        (SELECT COUNT(*) FROM kb_docs)                        AS kb_docs,
        (SELECT COUNT(*) FROM drafts)                         AS drafts
    `);
    const row = r[0]?.values[0] || [0,0,0,0,0,0];
    return {
      activeCases:        row[0],
      totalClients:       row[1],
      activeInstructions: row[2],
      totalCalls:         row[3],
      kbDocs:             row[4],
      drafts:             row[5],
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // GOOGLE DRIVE BACKUP
  // ═══════════════════════════════════════════════════════════════════════════
  setGoogleToken(token) {
    this._gToken = token;
    localStorage.setItem('nj_gdrive_token', token);
  }

  restoreGoogleToken() {
    this._gToken = localStorage.getItem('nj_gdrive_token') || null;
    return !!this._gToken;
  }

  clearGoogleToken() {
    this._gToken = null;
    localStorage.removeItem('nj_gdrive_token');
    localStorage.removeItem('nj_gdrive_last_backup');
  }

  async backupToDrive() {
    if (!this._gToken || !this._db) return { ok: false, error: 'Not signed in to Google' };
    try {
      const data = this._db.export();
      const blob = new Blob([data], { type: 'application/octet-stream' });
      const meta = JSON.stringify({ name: GDRIVE_FILE_NAME, parents: ['appDataFolder'] });
      const form = new FormData();
      form.append('metadata', new Blob([meta], { type: 'application/json' }));
      form.append('file', blob);

      const listRes  = await fetch(
        `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='${GDRIVE_FILE_NAME}'`,
        { headers: { Authorization: `Bearer ${this._gToken}` } }
      );
      const existing = (await listRes.json()).files?.[0]?.id;

      const url = existing
        ? `https://www.googleapis.com/upload/drive/v3/files/${existing}?uploadType=multipart`
        : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
      const method = existing ? 'PATCH' : 'POST';

      const res = await fetch(url, { method, headers: { Authorization: `Bearer ${this._gToken}` }, body: form });
      if (!res.ok) throw new Error(`Drive upload failed: ${res.status}`);
      const result = await res.json();
      localStorage.setItem('nj_gdrive_last_backup', new Date().toISOString());
      console.log('[SQLite] Backed up to Drive:', result.id);
      return { ok: true, fileId: result.id };
    } catch (e) {
      console.error('[SQLite] Drive backup error:', e);
      return { ok: false, error: e.message };
    }
  }

  async restoreFromDrive() {
    if (!this._gToken) return { ok: false, error: 'Not signed in to Google' };
    try {
      const listRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='${GDRIVE_FILE_NAME}'`,
        { headers: { Authorization: `Bearer ${this._gToken}` } }
      );
      const fileId = (await listRes.json()).files?.[0]?.id;
      if (!fileId) return { ok: false, error: 'No backup found in Drive' };

      const dlRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
        { headers: { Authorization: `Bearer ${this._gToken}` } }
      );
      const data = new Uint8Array(await dlRes.arrayBuffer());
      this._db = new this._SQL.Database(data);
      await this._persist();
      console.log('[SQLite] Restored from Drive');
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  }

  async autoBackupIfOnline() {
    if (!navigator.onLine || !this._gToken) return;
    const last = localStorage.getItem('nj_gdrive_last_backup');
    if (last && (Date.now() - new Date(last).getTime()) < 6 * 3600000) return;
    return this.backupToDrive();
  }

  lastBackupTime() {
    const t = localStorage.getItem('nj_gdrive_last_backup');
    return t ? new Date(t) : null;
  }

  exportDB() {
    if (!this._db) return;
    const data = this._db.export();
    const blob = new Blob([data], { type: 'application/octet-stream' });
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob), download: 'nexus_justice_export.db'
    });
    a.click(); URL.revokeObjectURL(a.href);
  }
}

export const db = new NexusSQLiteDB();
export default db;

export async function signInWithGoogle() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  if (!clientId) { console.warn('[Drive] VITE_GOOGLE_CLIENT_ID not set'); return null; }
  return new Promise(resolve => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GDRIVE_SCOPE,
      callback: r => {
        if (r.access_token) { db.setGoogleToken(r.access_token); resolve(r.access_token); }
        else resolve(null);
      },
    });
    client.requestAccessToken();
  });
}
