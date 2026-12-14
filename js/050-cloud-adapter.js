/* BADOC CLOUD — Firebase Realtime Database adapter.
   Exposes window.BadocCloud.createClient() with the same small surface the app
   already uses: from(table) rows, storage.from(bucket) files, channel() realtime.
   Data layout under /badoc:
     rows/<table>/<id>        { j: "<row as JSON string>" }
     blobs/<bucket>/<path>    { d: base64(gzip(bytes)), z: 1, ct, size }
     meta/<bucket>/<path>     { size, at, ct }      (tiny; read before blobs)
     bc/<channel>/<pushId>    { e: event, p: payload JSON, s: sender, t: ts }
   Realtime listeners sit only on small nodes, and reads are served from a live
   cache / IndexedDB cache whenever possible to keep download traffic low. */
(function () {
  "use strict";
  var ROOT = "badoc";
  var dbp = null;
  var health = { connected: null, lastOkAt: 0, lastError: "", lastErrorAt: 0, errors: 0, transport: "SDK default" };
  var transportConfigured = false;
  var sdkTransportLogs = [];
  var cspTransportBlocks = [];
  var diagnosticsInstalled = false;
  function redactDiagnostic(value) {
    return String(value || "")
      .replace(/((?:auth|token|access_token|idToken|key)=)[^&\s]+/gi, "$1[redacted]")
      .replace(/(https?:\/\/[^?\s]+)\?[^\s]*/gi, "$1?[redacted]")
      .replace(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[redacted-token]")
      .slice(0, 320);
  }
  function addDiagnosticLog(list, value) {
    list.push(redactDiagnostic(value));
    if (list.length > 20) list.shift();
  }
  function installConnectionDiagnostics(fb) {
    if (diagnosticsInstalled) return;
    diagnosticsInstalled = true;
    try {
      var ns = fb && fb.database;
      // Firebase wire logging serialises every payload; keep it opt-in (localStorage badoc-firebase-debug=1).
      var debugWire = false;
      try { debugWire = localStorage.getItem("badoc-firebase-debug") === "1"; } catch (_) {}
      if (debugWire && ns && typeof ns.enableLogging === "function") {
        ns.enableLogging(function (message) {
          var line = String(message || "");
          if (/error|fail|warn|connect|websocket|long.?poll|polling|transport|handshake|closed|timeout|http/i.test(line)) {
            addDiagnosticLog(sdkTransportLogs, line);
          }
        }, false);
      }
    } catch (error) {
      addDiagnosticLog(sdkTransportLogs, "Could not enable Firebase SDK logging: " + (error && error.message || error));
    }
    try {
      window.addEventListener("securitypolicyviolation", function (event) {
        var directive = String(event.effectiveDirective || event.violatedDirective || "unknown directive");
        var blocked = redactDiagnostic(String(event.blockedURI || "unknown URI").replace(/\?.*$/, ""));
        addDiagnosticLog(cspTransportBlocks, directive + " blocked " + blocked);
      });
    } catch (_) {}
  }
  function getConnectionDiagnostics() {
    return {
      transport: health.transport,
      connected: health.connected,
      lastError: health.lastError,
      sdkLogs: sdkTransportLogs.slice(-12),
      cspBlocks: cspTransportBlocks.slice(-12)
    };
  }
  function watchClock(db) {
    try { db.ref(".info/serverTimeOffset").on("value", function (s) { var v = s.val(); if (typeof v === "number" && window.__badocTime) window.__badocTime.setOffset(v); }); } catch (e) {}
    try { db.ref(".info/connected").on("value", function (s) { health.connected = s.val() === true; if (health.connected) health.lastOkAt = Date.now(); }); } catch (e) {}
  }

  function getDb() {
    if (window.BADOC_CLOUD_DISABLED) return Promise.reject(new Error("Cloud sync is disabled. This dashboard is running in local-only mode."));
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      try {
        var fb = window.firebase;
        if (!fb || !fb.database) throw new Error("Firebase SDK not loaded");
        var cfg = window.BADOC_FIREBASE_CONFIG || {};
        if (!cfg.databaseURL) throw new Error("Firebase databaseURL missing");
        installConnectionDiagnostics(fb);
        var app = fb.apps && fb.apps.length ? fb.app() : fb.initializeApp(cfg);
        var dbi = fb.database(app);
        // Firebase exposes forceLongPolling on the Realtime Database INSTANCE
        // (dbi.INTERNAL), not on the firebase.database namespace function.
        // Apply it before the first listener/ref starts a network connection.
        if (!transportConfigured) {
          try {
            var internalApi = dbi && dbi.INTERNAL;
            // Long-polling is much slower than websockets, and the SDK already falls
            // back to it by itself when websockets are blocked. Force it only when
            // localStorage "badoc-force-longpoll" is "1".
            var forceLP = false;
            try { forceLP = localStorage.getItem("badoc-force-longpoll") === "1"; } catch (_) {}
            if (!forceLP) {
              health.transport = "SDK default (websocket, automatic long-poll fallback)";
              health.transportWarning = "";
            } else if (internalApi && typeof internalApi.forceLongPolling === "function") {
              internalApi.forceLongPolling();
              health.transport = "HTTP long-polling";
              health.transportWarning = "";
            } else {
              health.transport = "SDK default (database instance long-polling API unavailable)";
              health.transportWarning = "The loaded Firebase Realtime Database compat build does not expose Database.INTERNAL.forceLongPolling().";
            }
          } catch (transportError) {
            health.transport = "SDK default (long-polling setup failed)";
            health.transportWarning = String(transportError && transportError.message || transportError);
          }
          transportConfigured = true;
        }
        watchClock(dbi); resolve(dbi);
      } catch (e) { dbp = null; reject(e); }
    });
    return dbp;
  }
  function err(message, code) { return { message: String(message || "Cloud error"), code: code || "" }; }
  var FIREBASE_READ_TIMEOUT_MS = 20000;
  var FIREBASE_BLOB_READ_TIMEOUT_MS = 45000;
  var FIREBASE_WRITE_TIMEOUT_MS = 30000;
  function rememberCloudError(error) {
    health.lastError = String(error && error.message || error || "Firebase operation failed");
    health.lastErrorAt = Date.now();
    health.errors = Number(health.errors || 0) + 1;
  }
  function rememberCloudSuccess() {
    health.connected = true;
    health.lastOkAt = Date.now();
    health.lastError = "";
    health.lastErrorAt = 0;
  }
  function withTimeout(promise, ms, label) {
    var timer;
    return Promise.race([
      Promise.resolve(promise),
      new Promise(function (_, reject) {
        timer = setTimeout(function () {
          reject(new Error((label || "Firebase operation") + " timed out after " + Math.round(ms / 1000) + " seconds. Check Firebase connectivity."));
        }, ms);
      })
    ]).catch(function (error) {
      rememberCloudError(error);
      throw error;
    }).finally(function () { clearTimeout(timer); });
  }
  function waitForConnection(timeoutMs) {
    return getDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var settled = false, timer = null, connectedRef = db.ref(".info/connected");
        var done = function (fn, value) {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          try { connectedRef.off("value", onValue); } catch (_) {}
          fn(value);
        };
        var onValue = function (snap) {
          var connected = snap && snap.val() === true;
          health.connected = connected;
          if (connected) {
            rememberCloudSuccess();
            done(resolve, true);
          }
        };
        var onError = function (error) {
          rememberCloudError(error);
          done(reject, error instanceof Error ? error : new Error(String(error || "Firebase connection-state read failed")));
        };
        var limit = Math.max(1000, Number(timeoutMs) || 20000);
        timer = setTimeout(function () {
          var error = new Error("Firebase Realtime Database did not establish a connection within " + Math.round(limit / 1000) + " seconds using " + health.transport + ". The browser/network may be blocking Firebase HTTPS requests or the database endpoint may be unavailable.");
          rememberCloudError(error);
          done(reject, error);
        }, limit);
        try {
          connectedRef.on("value", onValue, onError);
          // Ask the SDK to reconnect in case another app component previously
          // placed this database instance offline.
          if (typeof db.goOnline === "function") db.goOnline();
        } catch (error) { rememberCloudError(error); done(reject, error); }
      });
    });
  }
  function firebaseOnce(query, label, ms) {
    return new Promise(function (resolve, reject) {
      var settled = false, timer = null;
      var done = function (fn, value) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        try { query.off("value", onValue); } catch (_) {}
        if (fn === resolve) rememberCloudSuccess();
        else rememberCloudError(value);
        fn(value);
      };
      var onValue = function (snap) { done(resolve, snap); };
      var onError = function (error) { done(reject, error instanceof Error ? error : new Error(String(error || "Firebase read failed"))); };
      var timeoutMs = ms || FIREBASE_READ_TIMEOUT_MS;
      timer = setTimeout(function () {
        done(reject, new Error((label || "Firebase read") + " timed out after " + Math.round(timeoutMs / 1000) + " seconds. Check Firebase connectivity."));
      }, timeoutMs);
      try { query.on("value", onValue, onError); }
      catch (error) { done(reject, error); }
    });
  }
  function enc(s) { return encodeURIComponent(String(s)).replace(/\./g, "%2E") || "_"; }
  function dec(s) { try { return decodeURIComponent(s); } catch (_) { return s; } }
  function ref(db, p) { return db.ref(ROOT + "/" + p); }

  /* ---------- bytes <-> base64 (+ gzip) ---------- */
  function toB64(u8) {
    var out = "", CH = 0x8000;
    for (var i = 0; i < u8.length; i += CH) out += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(out);
  }
  function fromB64(b64) {
    var bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }
  async function pipe(u8, stream) {
    var res = new Response(new Blob([u8]).stream().pipeThrough(stream));
    return new Uint8Array(await res.arrayBuffer());
  }
  async function toBytes(data) {
    if (data == null) return new Uint8Array(0);
    if (typeof data === "string") return new TextEncoder().encode(data);
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (typeof Blob !== "undefined" && data instanceof Blob) return new Uint8Array(await data.arrayBuffer());
    return new TextEncoder().encode(JSON.stringify(data));
  }
  async function pack(data) {
    var raw = await toBytes(data), z = 0, body = raw;
    if (typeof CompressionStream !== "undefined") {
      try { body = await pipe(raw, new CompressionStream("gzip")); z = 1; } catch (_) { body = raw; z = 0; }
    }
    return { d: toB64(body), z: z, size: raw.length };
  }
  async function unpack(node, ct) {
    var bytes = fromB64(node.d || "");
    if (node.z) bytes = await pipe(bytes, new DecompressionStream("gzip"));
    return new Blob([bytes], { type: ct || node.ct || "application/octet-stream" });
  }

  /* ---------- tiny IndexedDB cache for downloaded files ---------- */
  var idbp = null;
  function idb() {
    if (idbp) return idbp;
    idbp = new Promise(function (resolve) {
      try {
        var rq = indexedDB.open("badoc-cloud-cache", 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore("f"); };
        rq.onsuccess = function () { resolve(rq.result); };
        rq.onerror = function () { resolve(null); };
      } catch (_) { resolve(null); }
    });
    return idbp;
  }
  async function cacheGet(k) {
    var db = await idb(); if (!db) return null;
    return new Promise(function (res) {
      try { var r = db.transaction("f").objectStore("f").get(k); r.onsuccess = function () { res(r.result || null); }; r.onerror = function () { res(null); }; }
      catch (_) { res(null); }
    });
  }
  async function cacheSet(k, v) {
    var db = await idb(); if (!db) return;
    try { db.transaction("f", "readwrite").objectStore("f").put(v, k); } catch (_) {}
  }
  async function cacheDel(k) {
    var db = await idb(); if (!db) return;
    try { db.transaction("f", "readwrite").objectStore("f").delete(k); } catch (_) {}
  }

  /* ---------- rows ---------- */
  var liveRows = {}; // "table/id" -> { val, ready }
  function parseRow(node) {
    if (!node || typeof node.j !== "string") return null;
    try { return JSON.parse(node.j); } catch (_) { return null; }
  }
  async function readRow(table, id) {
    var key = table + "/" + id, live = liveRows[key];
    if (live && live.ready) return live.val;
    var db = await getDb();
    var snap = await ref(db, "rows/" + enc(table) + "/" + enc(id)).once("value");
    return parseRow(snap.val());
  }
  async function mutateRow(table, id, fn, createIfMissing) {
    var db = await getDb();
    var r = ref(db, "rows/" + enc(table) + "/" + enc(id));
    var snap = await r.once("value");
    var seed = parseRow(snap.val());
    if (!seed && !createIfMissing) return null;
    var result = null;
    var tx = await r.transaction(function (cur) {
      var base = cur !== null && cur !== undefined ? parseRow(cur) : seed;
      if (!base && !createIfMissing) return undefined;
      result = fn(base || {});
      return { j: JSON.stringify(result) };
    }, undefined, false);
    return tx.committed ? result : null;
  }

  // Insert must be atomic. A read-then-write check can overwrite another
  // device's row when two clients create the same id at nearly the same time.
  async function insertRowAtomically(table, payload) {
    if (!payload || payload.id == null) throw new Error("Row id required");
    var db = await getDb();
    var r = ref(db, "rows/" + enc(table) + "/" + enc(payload.id));
    var tx = await r.transaction(function (cur) {
      if (cur !== null && cur !== undefined) return;
      return { j: JSON.stringify(Object.assign({}, payload)) };
    }, undefined, false);
    var saved = tx.snapshot && tx.snapshot.val();
    return { duplicate: !tx.committed, row: parseRow(saved) };
  }

  function Query(table) {
    this.t = table; this.op = "select"; this.filters = {}; this.payload = null;
    this.returning = false; this.mode = "many";
  }
  Query.prototype.select = function () { if (this.op !== "select") this.returning = true; return this; };
  Query.prototype.insert = function (p) { this.op = "insert"; this.payload = Array.isArray(p) ? p[0] : p; return this; };
  Query.prototype.upsert = function (p) { this.op = "upsert"; this.payload = Array.isArray(p) ? p[0] : p; return this; };
  Query.prototype.update = function (p) { this.op = "update"; this.payload = p; return this; };
  Query.prototype.delete = function () { this.op = "delete"; return this; };
  Query.prototype.eq = function (c, v) { this.filters[c] = v; return this; };
  Query.prototype.limit = function () { return this; };
  Query.prototype.order = function () { return this; };
  Query.prototype.maybeSingle = function () { this.mode = "maybe"; return this; };
  Query.prototype.single = function () { this.mode = "single"; return this; };
  Query.prototype.then = function (a, b) { return this.exec().then(a, b); };
  Query.prototype.exec = async function () {
    try {
      var id = this.filters.id != null ? this.filters.id : (this.payload && this.payload.id);
      if (id == null && this.op === "select") {
        // No id filter: return every row of the table (used for small index tables).
        var dbt = await getDb(), ts = await ref(dbt, "rows/" + enc(this.t)).once("value"), all = [];
        ts.forEach(function (c) { var r0 = parseRow(c.val()); if (r0) all.push(r0); });
        return { data: all, error: null };
      }
      if (id == null) return { data: null, error: err("Row id required") };
      id = String(id);
      var row = null, self = this;
      if (this.op === "select") row = await readRow(this.t, id);
      else if (this.op === "delete") {
        var db = await getDb(); await withTimeout(ref(db, "rows/" + enc(this.t) + "/" + enc(id)).remove(), FIREBASE_WRITE_TIMEOUT_MS, "Firebase row delete");
        delete liveRows[this.t + "/" + id];
        return { data: null, error: null };
      } else if (this.op === "update") {
        row = await mutateRow(this.t, id, function (b) { return Object.assign({}, b, self.payload); }, false);
      } else if (this.op === "upsert") {
        row = await mutateRow(this.t, id, function (b) { return Object.assign({}, b, self.payload); }, true);
      } else if (this.op === "insert") {
        var inserted = await insertRowAtomically(this.t, self.payload);
        if (inserted.duplicate) return { data: null, error: err("duplicate key value", "23505") };
        row = inserted.row;
      }
      if (this.op !== "select" && !this.returning) return { data: null, error: null };
      if (this.mode === "many") return { data: row ? [row] : [], error: null };
      if (!row && this.mode === "single") return { data: null, error: err("No rows found", "PGRST116") };
      return { data: row || null, error: null };
    } catch (e) { return { data: null, error: err(e && e.message) }; }
  };

  /* ---------- storage ---------- */
  function Bucket(name) { this.b = name; }
  Bucket.prototype.upload = async function (path, data, opts) {
    try {
      var db = await getDb(), k = enc(path), ct = (opts && opts.contentType) || (data && data.type) || "application/octet-stream";
      if (!(opts && opts.upsert)) {
        var ex = await ref(db, "meta/" + enc(this.b) + "/" + k).once("value");
        if (ex.exists()) return { data: null, error: err("The resource already exists", "409") };
      }
      var p = await pack(data), at = Date.now(), up = {};
      up["blobs/" + enc(this.b) + "/" + k] = { d: p.d, z: p.z, ct: ct, size: p.size };
      up["meta/" + enc(this.b) + "/" + k] = { size: p.size, at: at, ct: ct };
      await withTimeout(ref(db, "").update(up), 60000, "Firebase file upload");
      await cacheDel(this.b + "/" + path);
      return { data: { path: path }, error: null };
    } catch (e) { return { data: null, error: err(e && e.message) }; }
  };
  Bucket.prototype.download = async function (path) {
    try {
      var db = await getDb(), k = enc(path), ck = this.b + "/" + path;
      var m = await ref(db, "meta/" + enc(this.b) + "/" + k).once("value");
      if (!m.exists()) { await cacheDel(ck); return { data: null, error: err("Object not found", "404") }; }
      var meta = m.val(), cached = await cacheGet(ck);
      if (cached && cached.at === meta.at && cached.blob) return { data: cached.blob, error: null };
      var s = await ref(db, "blobs/" + enc(this.b) + "/" + k).once("value");
      if (!s.exists()) return { data: null, error: err("Object not found", "404") };
      var blob = await unpack(s.val(), meta.ct);
      cacheSet(ck, { at: meta.at, blob: blob });
      return { data: blob, error: null };
    } catch (e) { return { data: null, error: err(e && e.message) }; }
  };
  Bucket.prototype.remove = async function (paths) {
    try {
      var db = await getDb(), up = {}, b = this.b;
      (paths || []).forEach(function (p) {
        up["blobs/" + enc(b) + "/" + enc(p)] = null;
        up["meta/" + enc(b) + "/" + enc(p)] = null;
      });
      await withTimeout(ref(db, "").update(up), FIREBASE_WRITE_TIMEOUT_MS, "Firebase file delete");
      await Promise.all((paths || []).map(function (p) { return cacheDel(b + "/" + p); }));
      return { data: (paths || []).map(function (p) { return { name: p }; }), error: null };
    } catch (e) { return { data: null, error: err(e && e.message) }; }
  };
  Bucket.prototype.list = async function (prefix, opts) {
    try {
      var db = await getDb(), pre = prefix ? String(prefix).replace(/\/+$/, "") + "/" : "";
      var q = ref(db, "meta/" + enc(this.b)).orderByKey();
      if (pre) q = q.startAt(enc(pre)).endAt(enc(pre) + "\uf8ff");
      if (opts && opts.limit) q = q.limitToFirst(opts.limit);
      var snap = await q.once("value"), out = [];
      snap.forEach(function (c) {
        var full = dec(c.key), v = c.val() || {};
        out.push({ name: full.slice(pre.length), id: c.key, updated_at: v.at ? new Date(v.at).toISOString() : null, metadata: { size: v.size, mimetype: v.ct } });
      });
      return { data: out, error: null };
    } catch (e) { return { data: null, error: err(e && e.message) }; }
  };

  /* ---------- realtime channels ---------- */
  var senderId = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function Channel(name) { this.name = name; this.handlers = []; this.offs = []; this.closed = false; }
  Channel.prototype.on = function (type, filter, cb) { this.handlers.push({ type: type, filter: filter || {}, cb: cb }); return this; };
  Channel.prototype.subscribe = function (statusCb) {
    var self = this;
    getDb().then(function (db) {
      if (self.closed) return;
      var wasUp = false;
      var conn = db.ref(".info/connected"), cl = conn.on("value", function (s) {
        if (s.val() === true) { wasUp = true; statusCb && statusCb("SUBSCRIBED"); }
        else if (wasUp) statusCb && statusCb("CHANNEL_ERROR");
      });
      self.offs.push(function () { conn.off("value", cl); });

      self.handlers.forEach(function (h) {
        if (h.type === "broadcast") {
          var q = ref(db, "bc/" + enc(self.name)).limitToLast(1), lastKey = null, started = false;
          q.once("value", function (snap) {
            snap.forEach(function (c) { lastKey = c.key; });
            started = true;
            var lc = q.on("child_added", function (c) {
              if (lastKey && c.key <= lastKey) return;
              var v = c.val() || {};
              if (v.s === senderId || (h.filter.event && v.e !== h.filter.event)) return;
              var payload = null; try { payload = JSON.parse(v.p); } catch (_) {}
              try { h.cb({ event: v.e, payload: payload, type: "broadcast" }); } catch (e) { console.warn(e); }
            });
            self.offs.push(function () { q.off("child_added", lc); });
          });
        } else if (h.type === "postgres_changes") {
          var f = h.filter || {}, m = /^id=eq\.(.+)$/.exec(f.filter || "");
          var table = f.table || "";
          if (!m) return;
          var id = m[1], key = table + "/" + id, r = ref(db, "rows/" + enc(table) + "/" + enc(id)), first = true, prev = null;
          liveRows[key] = liveRows[key] || { val: null, ready: false };
          var lv = r.on("value", function (snap) {
            var row = parseRow(snap.val());
            liveRows[key] = { val: row, ready: true };
            if (first) { first = false; prev = row; return; }
            var ev = prev ? "UPDATE" : "INSERT"; prev = row;
            if (!row) return;
            if (f.event && f.event !== "*" && f.event !== ev) return;
            try { h.cb({ eventType: ev, schema: f.schema || "public", table: table, new: row, old: null }); } catch (e) { console.warn(e); }
          });
          self.offs.push(function () { r.off("value", lv); if (liveRows[key]) liveRows[key].ready = false; });
        }
      });
    }).catch(function (e) { console.warn("Cloud channel:", e); statusCb && statusCb("CHANNEL_ERROR"); });
    return this;
  };
  Channel.prototype.send = async function (msg) {
    try {
      var db = await getDb(), r = ref(db, "bc/" + enc(this.name)), p = r.push();
      await p.set({ e: msg && msg.event || "", p: JSON.stringify(msg && msg.payload || null), s: senderId, t: Date.now() });
      setTimeout(function () { try { p.remove(); } catch (_) {} }, 20000);
      return "ok";
    } catch (e) { return "error"; }
  };
  Channel.prototype.unsubscribe = function () {
    this.closed = true; this.offs.splice(0).forEach(function (f) { try { f(); } catch (_) {} });
    return Promise.resolve("ok");
  };

  // Coalesce identical simultaneous reads across dashboard sections. This is
  // in-flight deduplication only (not a TTL cache), so later reads always reach
  // the current Firebase-backed data and realtime notifications remain authoritative.
  var inFlightCloudReads = Object.create(null);
  function copyCloudReadResult(result) {
    if (!result) return result;
    var data = result.data;
    if (data && typeof data === "object") {
      try { data = JSON.parse(JSON.stringify(data)); } catch (_) {}
    }
    return { data: data, error: result.error || null };
  }
  function track(proto, name) {
    var o = proto[name];
    proto[name] = async function () {
      var r, joinable = name === "exec" && this.op === "select";
      var key = joinable ? JSON.stringify({
        table: this.t, filters: this.filters || {}, mode: this.mode || "many"
      }) : "";
      if (joinable && inFlightCloudReads[key]) {
        r = copyCloudReadResult(await inFlightCloudReads[key]);
      } else {
        var request = o.apply(this, arguments);
        if (joinable) inFlightCloudReads[key] = request;
        try { r = await request; }
        finally {
          if (joinable && inFlightCloudReads[key] === request) delete inFlightCloudReads[key];
        }
      }
      if (r && r.error) { if (r.error.code !== "404" && r.error.code !== "PGRST116") { health.errors++; health.lastError = String(r.error.message || "Cloud error"); health.lastErrorAt = Date.now(); } }
      else if (r) health.lastOkAt = Date.now();
      return r;
    };
  }
  track(Query.prototype, "exec");
  ["upload", "download", "remove", "list"].forEach(function (n) { track(Bucket.prototype, n); });

  /* Atomic lease: only one device can hold `name` at a time (used for the 12 AM reset). */
  function claim(name, owner, ttlMs) {
    return getDb().then(function (db) {
      var r = ref(db, "locks/" + enc(name));
      var now = Date.now() + (window.__badocTime ? window.__badocTime.offset() : 0);
      return r.transaction(function (cur) {
        if (cur && cur.until > now && cur.owner !== owner) return;   // held by another device -> abort
        return { owner: owner, until: now + (ttlMs || 60000), at: now };
      }, undefined, false).then(function (res) { return !!res.committed; });
    });
  }
  // Release a short-lived writer lease immediately after the transaction.
  // Only the current owner can remove it; a different device's lock is untouched.
  function release(name, owner) {
    return getDb().then(function (db) {
      var r = ref(db, "locks/" + enc(name));
      return r.transaction(function (cur) {
        if (cur && cur.owner === owner) return null;
        return;
      }, undefined, false).then(function (res) { return !!res.committed; });
    });
  }

  /* CFR1 uses a fenced lease and its ledger in the SAME RTDB transaction node.
     This is stronger than a Storage upload guarded by a separate lock: an old
     owner whose lease expired cannot commit a late write after a new owner wins. */
  function cfr1Now() { return Date.now() + (window.__badocTime ? window.__badocTime.offset() : 0); }
  // Retry Firebase's transaction-level maxretry errors for every write on the
  // shared CFR1 state node, not only lease acquisition. Use a fresh transaction
  // attempt with bounded exponential backoff; preserve non-transient errors.
  async function cfr1TransactionWithRetry(reference, updater, label, nullCacheSeed) {
    var lastError = null;
    for (var attempt = 0; attempt < 5; attempt++) {
      // Reset this guard for each transport retry. A Firebase transaction may
      // call the updater with null even when the remote node exists but is not
      // yet cached locally. Return one fail-closed seed so the server can reject
      // the null hash and replay the updater with the authoritative value.
      var transactionUpdater = updater;
      if (nullCacheSeed) {
        var usedNullCacheSeed = false;
        transactionUpdater = function (cur) {
          if (cur == null) {
            if (usedNullCacheSeed) return;
            usedNullCacheSeed = true;
            return nullCacheSeed;
          }
          return updater(cur);
        };
      }
      try {
        var result = await reference.transaction(transactionUpdater, undefined, false);
        rememberCloudSuccess();
        return result;
      } catch (error) {
        lastError = error;
        rememberCloudError(error);
        var message = String(error && (error.message || error.code) || error).toLowerCase();
        var transient = /maxretry|disconnect|network|timeout|unavailable|connection/.test(message);
        if (!transient || attempt === 4) break;
        var delay = 300 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        await new Promise(function (resolve) { setTimeout(resolve, delay); });
      }
    }
    var detail = String(lastError && (lastError.message || lastError.code) || lastError || "Unknown transaction error");
    throw new Error((label || "CFR1 cloud transaction") + " failed after bounded retries: " + detail);
  }
  async function readCfr1ServerSnapshot(reference, label) {
    // Reference.once("value") can resolve from the browser's local RTDB cache.
    // A cached, expired lease is not enough to authorize a destructive reset.
    // Require a live connection and a server-backed get before claiming a fence.
    await waitForConnection(FIREBASE_READ_TIMEOUT_MS);
    if (!reference || typeof reference.get !== "function") {
      throw new Error("Firebase does not support server-confirmed CFR1 control reads; reload BADOC Hub before retrying the reset.");
    }
    const snapshot = await withTimeout(
      reference.get(),
      FIREBASE_READ_TIMEOUT_MS,
      label || "CFR1 server-confirmed control read"
    );
    if (!snapshot || typeof snapshot.val !== "function") {
      throw new Error("CFR1 server-confirmed control read returned no snapshot.");
    }
    rememberCloudSuccess();
    return snapshot;
  }

  function cfr1BuildMissingCacheSeed(observed) {
    // Realtime Database transactions may call their updater with null before
    // the server's existing value has been loaded into this client's cache.
    // This seed is only a probe: if the remote control node exists, the server
    // rejects its null hash and re-runs the updater with the authoritative node.
    // If the node is genuinely missing, fail closed: do not resurrect an older
    // snapshot pointer and keep writes blocked until reset recovery completes.
    const source = observed && typeof observed === "object" ? observed : {};
    return {
      schema: "snapshot-v1",
      fenceCounter: Math.max(0, Number(source.fenceCounter || 0)),
      activeOwner: "",
      activeFence: Math.max(0, Number(source.activeFence || 0)),
      resetGeneration: Math.max(0, Number(source.resetGeneration || 0)),
      resetPending: true,
      resetDate: String(source.resetDate || ""),
      resetAt: cfr1Now(),
      resetCompletedAt: Number(source.resetCompletedAt || 0),
      ledgerRevision: Math.max(0, Number(source.ledgerRevision || 0)) + 1,
      ledgerSnapshot: null
    };
  }

  function cfr1SnapshotKey(prefix) {
    return String(prefix || "ledger") + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  }

  async function readCfr1LedgerState() {
    const db = await getDb();
    const controlRef = ref(db, "cfr1LedgerLease");
    let controlSnap = await controlRef.once("value");
    let control = controlSnap.val() || {};

    // One-time migration: copy the legacy inline ledger to an immutable payload
    // node, then record only its pointer and reset metadata in the small control
    // node. All subsequent transactions touch only this compact control record.
    if (control.schema !== "snapshot-v1") {
      control = await ensureCfr1Control(db, control);
    }

    for (let attempt = 0; attempt < 4; attempt++) {
      if (control.resetPending === true || !control.ledgerSnapshot) {
        return Object.assign({}, control, { ledger: null });
      }
      const key = String(control.ledgerSnapshot);
      const revision = Number(control.ledgerRevision || 0);
      const payloadSnap = await ref(db, "cfr1LedgerSnapshots/" + key).once("value");
      const verifySnap = await controlRef.once("value");
      const verify = verifySnap.val() || {};
      if (verify.schema !== "snapshot-v1") {
        control = await ensureCfr1Control(db, verify);
        continue;
      }
      if (String(verify.ledgerSnapshot || "") !== key ||
          Number(verify.ledgerRevision || 0) !== revision ||
          verify.resetPending === true) {
        control = verify;
        continue;
      }
      const ledger = payloadSnap.val();
      if (!ledger || typeof ledger !== "object") {
        throw new Error("CFR1 ledger snapshot pointer exists but its payload is missing: " + key);
      }
      return Object.assign({}, verify, { ledger: ledger });
    }
    throw new Error("CFR1 ledger snapshot changed repeatedly while reading; retry the cloud sync.");
  }

  async function ensureCfr1Control(db, currentControl, owner) {
    const controlRef = ref(db, "cfr1LedgerLease");
    const current = currentControl || (await controlRef.once("value")).val() || {};
    if (current.schema === "snapshot-v1") return current;

    const legacySnap = await ref(db, "cfr1LedgerState").once("value");
    const legacy = legacySnap.val() || {};
    const now = cfr1Now();
    const legacyLease = legacy.lease || null;
    if (legacyLease && legacyLease.schema !== "split-v1" &&
        Number(legacyLease.until || 0) > now && legacyLease.owner !== owner) {
      throw new Error("A legacy CFR1 writer is still active. Close older BADOC Hub tabs and retry after its lease expires.");
    }
    if (current.lease && Number(current.lease.until || 0) > now && current.lease.owner !== owner) {
      throw new Error("Another CFR1 writer is still active. Close other BADOC Hub tabs and retry after its lease expires.");
    }

    let snapshotKey = current.ledgerSnapshot || null;
    if (!snapshotKey && legacy.ledger && typeof legacy.ledger === "object") {
      snapshotKey = cfr1SnapshotKey("legacy");
      await ref(db, "cfr1LedgerSnapshots/" + snapshotKey).set(legacy.ledger);
    }

    const res = await cfr1TransactionWithRetry(controlRef, function (cur) {
      cur = cur || {};
      if (cur.schema === "snapshot-v1") return;
      const next = Object.assign({}, cur, {
        schema: "snapshot-v1",
        fenceCounter: Math.max(Number(cur.fenceCounter || 0), Number(legacy.fenceCounter || 0),
          Number(legacy.activeFence || 0), Number(legacyLease && legacyLease.fence || 0)),
        activeOwner: cur.activeOwner || legacy.activeOwner || "",
        activeFence: Math.max(Number(cur.activeFence || 0), Number(legacy.activeFence || 0)),
        resetGeneration: Math.max(Number(cur.resetGeneration || 0), Number(legacy.resetGeneration || 0)),
        resetPending: cur.resetPending === true || legacy.resetPending === true,
        resetDate: cur.resetDate || legacy.resetDate || "",
        resetAt: Number(cur.resetAt || legacy.resetAt || 0),
        resetCompletedAt: Number(cur.resetCompletedAt || legacy.resetCompletedAt || 0),
        ledgerRevision: Math.max(Number(cur.ledgerRevision || 0), Number(legacy.ledgerRevision || 0)),
        ledgerSnapshot: cur.ledgerSnapshot || snapshotKey || null,
        migratedAt: now
      });
      return next;
    }, "CFR1 control-node migration");
    let migrated = res.snapshot && res.snapshot.val();
    if (!res.committed || !migrated || migrated.schema !== "snapshot-v1") {
      // Another device may have completed the one-time migration first.
      const confirmed = (await controlRef.once("value")).val() || {};
      if (confirmed.schema !== "snapshot-v1") {
        throw new Error("CFR1 control-node migration was not confirmed.");
      }
      migrated = confirmed;
    }
    return migrated;
  }

  async function assertNoLegacyCfr1Writer(db, owner) {
    const legacySnap = await ref(db, "cfr1LedgerState").once("value");
    const legacy = legacySnap.val() || {};
    const lease = legacy.lease || null;
    if (lease && lease.schema !== "split-v1" && Number(lease.until || 0) > cfr1Now() && lease.owner !== owner) {
      throw new Error("A legacy CFR1 writer is still active. Close older BADOC Hub tabs and retry after its lease expires.");
    }
  }

  function readCfr1LeaseState() {
    return getDb().then(function (db) { return ref(db, "cfr1LedgerLease").once("value"); })
      .then(function (snap) { return snap.val() || {}; });
  }

  async function getCfr1LeaseDiagnostics(owner) {
    const db = await getDb();
    const pair = await Promise.all([
      ref(db, "cfr1LedgerLease").once("value"),
      ref(db, "cfr1LedgerState").once("value")
    ]);
    const control = pair[0].val() || {};
    const legacy = pair[1].val() || {};
    const now = cfr1Now();
    const controlLease = control.lease || null;
    const legacyLease = legacy.lease && legacy.lease.schema !== "split-v1" ? legacy.lease : null;
    const controlUntil = Number(controlLease && controlLease.until || 0);
    const legacyUntil = Number(legacyLease && legacyLease.until || 0);
    return {
      controlSchema: String(control.schema || "missing"),
      controlLeasePresent: !!controlLease,
      controlLeaseActive: !!controlLease && controlUntil > now,
      controlLeaseExpired: !!controlLease && controlUntil <= now,
      controlLeaseUntil: controlUntil,
      controlLeaseRemainingMs: controlUntil - now,
      controlLeaseOwnerMatches: !!owner && !!controlLease && controlLease.owner === owner,
      controlLeaseFence: Number(controlLease && controlLease.fence || 0),
      legacyLeasePresent: !!legacyLease,
      legacyLeaseActive: !!legacyLease && legacyUntil > now,
      legacyLeaseExpired: !!legacyLease && legacyUntil <= now,
      legacyLeaseUntil: legacyUntil,
      legacyLeaseOwnerMatches: !!owner && !!legacyLease && legacyLease.owner === owner,
      checkedAt: now,
      resetPending: control.resetPending === true || legacy.resetPending === true
    };
  }

  function claimCfr1Lease(owner, ttlMs) {
    return getDb().then(async function (db) {
      if (typeof owner !== "string" || !owner.trim()) {
        throw new Error("CFR1 lease owner identifier is missing; the reset was not started.");
      }
      await assertNoLegacyCfr1Writer(db, owner);
      const r = ref(db, "cfr1LedgerLease");

      // Read from Firebase before entering the transaction. A local cached value
      // may still show a competing lease that has already expired in the cloud.
      // Do not try to force server validation by writing the unchanged cached
      // record: abort locally on a real conflict and verify it with a fresh read.
      for (let attempt = 0; attempt < 4; attempt++) {
        const observedSnap = await readCfr1ServerSnapshot(r, "CFR1 lease preflight");
        let observed = observedSnap.val() || {};
        if (observed.schema !== "snapshot-v1") {
          await ensureCfr1Control(db, observed, owner);
          continue;
        }

        if (observed.resetPending === true) {
          throw new Error("A CFR1 reset is pending; ordinary ledger publishing is paused until reset completion.");
        }
        const observedLease = observed.lease || null;
        const observedUntil = Number(observedLease && observedLease.until || 0);
        if (observedLease && observedUntil > cfr1Now() &&
            (observedLease.owner !== owner || observedLease.purpose === "reset")) {
          const expiry = new Date(observedUntil).toISOString();
          const ownerHint = String(observedLease.owner || "").slice(0, 8) || "unknown";
          throw new Error("The cloud confirms an active CFR1 lease owned by " +
            ownerHint + " until " + expiry + " (UTC).");
        }

        const res = await cfr1TransactionWithRetry(r, function (cur) {
          const now = cfr1Now();
          if (!cur || cur.schema !== "snapshot-v1" || cur.resetPending === true) return;
          const lease = cur.lease || null;
          // If another device wins after the preflight read, abort without
          // changing its record. The server-confirmed read below identifies it.
          if (lease && Number(lease.until || 0) > now &&
              (lease.owner !== owner || lease.purpose === "reset")) return;

          const sameLiveOwner = !!(lease && lease.owner === owner && Number(lease.until || 0) > now);
          const fence = sameLiveOwner ? Number(lease.fence || 0) :
            Math.max(Number(cur.fenceCounter || 0), Number(cur.activeFence || 0)) + 1;
          const nextLease = { owner: owner, fence: fence, until: now + (ttlMs || 60000), purpose: "write" };

          // Claim and activate the fencing token atomically on the compact node.
          return Object.assign({}, cur, {
            fenceCounter: Math.max(Number(cur.fenceCounter || 0), fence),
            activeOwner: owner,
            activeFence: fence,
            lease: nextLease
          });
        }, "CFR1 control lease acquisition", cfr1BuildMissingCacheSeed(observed));

        const saved = res.snapshot && res.snapshot.val() || {};
        const savedLease = saved.lease || null;
        if (res.committed && savedLease && savedLease.owner === owner &&
            saved.activeOwner === owner && Number(saved.activeFence || 0) === Number(savedLease.fence) &&
            Number(savedLease.until || 0) > cfr1Now()) {
          return { owner: owner, fence: Number(savedLease.fence || 0), until: Number(savedLease.until || 0) };
        }

        // A failed/no-op transaction is not proof that a peer owns the lock.
        // Re-read from the server; retry only when that read confirms the lease
        // is absent or expired. A live competing lease is never overwritten.
        const freshSnap = await readCfr1ServerSnapshot(r, "CFR1 lease conflict verification");
        const fresh = freshSnap.val() || {};
        if (fresh.resetPending === true) {
          throw new Error("A CFR1 reset is pending; ordinary ledger publishing is paused until reset completion.");
        }
        const freshLease = fresh.lease || null;
        const freshUntil = Number(freshLease && freshLease.until || 0);
        if (fresh.schema !== "snapshot-v1") {
          await ensureCfr1Control(db, fresh, owner);
          continue;
        }
        if (freshLease && freshUntil > cfr1Now() &&
            (freshLease.owner !== owner || freshLease.purpose === "reset")) {
          const expiry = new Date(freshUntil).toISOString();
          const ownerHint = String(freshLease.owner || "").slice(0, 8) || "unknown";
          throw new Error("The cloud confirms an active CFR1 lease owned by " +
            ownerHint + " until " + expiry + " (UTC).");
        }

        if (attempt < 3) {
          await new Promise(function (resolve) { setTimeout(resolve, 200 * Math.pow(2, attempt)); });
        }
      }

      const latestSnap = await readCfr1ServerSnapshot(r, "CFR1 final lease verification");
      const latest = latestSnap.val() || {};
      const latestLease = latest.lease || null;
      const until = Number(latestLease && latestLease.until || 0);
      if (latestLease && until > cfr1Now() && latestLease.owner !== owner) {
        throw new Error("The cloud confirms another CFR1 lease is active until " + new Date(until).toISOString() + " (UTC).");
      }
      throw new Error("CFR1 lease was not granted after four fresh server-confirmed attempts; the latest cloud record shows no active competing lease. The atomic write did not commit. The transaction callback did not accept the server-confirmed control record; no CFR1 reset was performed. This is a Firebase transaction/cache consistency failure, not proof another dashboard is open.");
    });
  }

  async function renewCfr1Lease(owner, fence, ttlMs) {
    const db = await getDb();
    const r = ref(db, "cfr1LedgerLease");
    const currentSnap = await readCfr1ServerSnapshot(r, "CFR1 control lease renewal preflight");
    const current = currentSnap.val() || {};
    if (current.schema !== "snapshot-v1" || !current.lease ||
        current.lease.owner !== owner || Number(current.lease.fence) !== Number(fence) ||
        current.activeOwner !== owner || Number(current.activeFence || 0) !== Number(fence)) return null;
    const res = await cfr1TransactionWithRetry(r, function (cur) {
      if (!cur || cur.schema !== "snapshot-v1" || !cur.lease ||
          cur.lease.owner !== owner || Number(cur.lease.fence) !== Number(fence) ||
          cur.activeOwner !== owner || Number(cur.activeFence || 0) !== Number(fence) ||
          (cur.resetPending === true && (cur.resetOwner !== owner || Number(cur.resetFence || 0) !== Number(fence)))) return;
      const now = cfr1Now();
      return Object.assign({}, cur, { lease: Object.assign({}, cur.lease, { until: now + (ttlMs || 60000) }) });
    }, "CFR1 control lease renewal", cfr1BuildMissingCacheSeed(current));
    if (!res.committed) return null;
    const saved = res.snapshot && res.snapshot.val();
    const lease = saved && saved.lease;
    return lease && lease.owner === owner && Number(lease.fence) === Number(fence)
      ? { owner: owner, fence: Number(fence), until: Number(lease.until || 0) }
      : null;
  }

  async function activateCfr1Lease(owner, fence, ttlMs) {
    const db = await getDb();
    const snap = await ref(db, "cfr1LedgerLease").once("value");
    const state = snap.val() || {};
    const lease = state.lease || null;
    const now = cfr1Now();
    if (state.schema !== "snapshot-v1" || state.resetPending === true || !lease ||
        lease.purpose === "reset" || lease.owner !== owner ||
        Number(lease.fence) !== Number(fence) || Number(lease.until || 0) <= now ||
        state.activeOwner !== owner || Number(state.activeFence || 0) !== Number(fence)) {
      throw new Error("The compact CFR1 control lease expired or changed before use.");
    }
    // Best-effort compatibility tombstone for older builds. This is a child set,
    // not a transaction on the large legacy ledger node; new builds ignore it.
    try {
      await ref(db, "cfr1LedgerState/lease").set({
        owner: "__badoc_split_v1__",
        fence: Number(fence),
        until: now + 30 * 24 * 60 * 60 * 1000,
        schema: "split-v1"
      });
    } catch (error) {
      console.warn("CFR1 legacy-client compatibility marker could not be written:", error);
    }
    return { owner: owner, fence: Number(fence), active: true };
  }

  function releaseCfr1Lease(owner, fence) {
    return getDb().then(async function (db) {
      var r = ref(db, "cfr1LedgerLease");
      const currentSnap = await readCfr1ServerSnapshot(r, "CFR1 control lease release preflight");
      const current = currentSnap.val() || {};
      if (current.schema !== "snapshot-v1" || !current.lease ||
          current.lease.owner !== owner || Number(current.lease.fence) !== Number(fence)) return false;
      const res = await cfr1TransactionWithRetry(r, function (cur) {
        if (!cur || cur.schema !== "snapshot-v1" || !cur.lease ||
            cur.lease.owner !== owner || Number(cur.lease.fence) !== Number(fence) ||
            (cur.resetPending === true && cur.resetOwner === owner)) return;
        var next = Object.assign({}, cur); delete next.lease; return next;
      }, "CFR1 control lease release", cfr1BuildMissingCacheSeed(current));
      return !!res.committed;
    });
  }
  async function writeCfr1Ledger(owner, fence, ledger) {
    const db = await getDb();
    const controlRef = ref(db, "cfr1LedgerLease");
    const beforeSnap = await readCfr1ServerSnapshot(controlRef, "CFR1 fenced write preflight");
    const before = beforeSnap.val() || {};
    if (before.schema !== "snapshot-v1" || !before.lease ||
        before.lease.owner !== owner || Number(before.lease.fence) !== Number(fence) ||
        Number(before.lease.until || 0) <= cfr1Now() ||
        before.activeOwner !== owner || Number(before.activeFence || 0) !== Number(fence)) {
      throw new Error("CFR1 fenced write rejected: current control lease is not owned by this writer");
    }
    if (before.resetPending === true ||
        Number(ledger && ledger._resetGeneration || 0) !== Number(before.resetGeneration || 0)) {
      throw new Error("CFR1 fenced write rejected: reset is pending or ledger generation is stale");
    }

    const snapshotKey = cfr1SnapshotKey("ledger");
    await ref(db, "cfr1LedgerSnapshots/" + snapshotKey).set(ledger);
    let previousSnapshot = null;
    let committed = false;
    const res = await cfr1TransactionWithRetry(controlRef, function (cur) {
      committed = false;
      previousSnapshot = null;
      const now = cfr1Now();
      if (!cur || cur.schema !== "snapshot-v1" || !cur.lease ||
          cur.lease.owner !== owner || Number(cur.lease.fence) !== Number(fence) ||
          Number(cur.lease.until || 0) <= now ||
          cur.activeOwner !== owner || Number(cur.activeFence || 0) !== Number(fence) ||
          cur.resetPending === true ||
          Number(ledger && ledger._resetGeneration || 0) !== Number(cur.resetGeneration || 0)) return;
      previousSnapshot = cur.ledgerSnapshot || null;
      committed = true;
      return Object.assign({}, cur, {
        ledgerSnapshot: snapshotKey,
        ledgerRevision: Number(cur.ledgerRevision || 0) + 1,
        ledgerUpdatedAt: now
      });
    }, "CFR1 snapshot-pointer publish", cfr1BuildMissingCacheSeed(before));
    if (!res.committed || !committed) {
      try { await ref(db, "cfr1LedgerSnapshots/" + snapshotKey).remove(); } catch (error) {}
      throw new Error("CFR1 fenced publish rejected: lease, fence, or reset generation changed before the snapshot pointer committed");
    }
    if (previousSnapshot && previousSnapshot !== snapshotKey) {
      try { await ref(db, "cfr1LedgerSnapshots/" + previousSnapshot).remove(); }
      catch (error) { console.warn("Old CFR1 snapshot cleanup deferred:", error); }
    }
    return res.snapshot && res.snapshot.val() || null;
  }

  async function beginCfr1Reset(owner, resetDate, ttlMs) {
    if (typeof owner !== "string" || !owner.trim()) {
      throw new Error("CFR1 reset owner identifier is missing.");
    }
    const db = await getDb();
    const controlRef = ref(db, "cfr1LedgerLease");
    let observed = (await readCfr1ServerSnapshot(controlRef, "CFR1 reset-priority preflight")).val() || {};
    if (observed.schema !== "snapshot-v1") {
      observed = await ensureCfr1Control(db, observed, owner);
      observed = (await readCfr1ServerSnapshot(controlRef, "CFR1 reset-priority migration verification")).val() || {};
    }
    if (observed.schema !== "snapshot-v1") {
      throw new Error("CFR1 reset priority requires a valid snapshot-v1 control record.");
    }

    let acquired = null;
    let previousSnapshot = null;
    const res = await cfr1TransactionWithRetry(controlRef, function (cur) {
      acquired = null;
      previousSnapshot = null;
      const now = cfr1Now();
      if (!cur || cur.schema !== "snapshot-v1") return;

      const lease = cur.lease || null;
      const leaseUntil = Number(lease && lease.until || 0);
      const leaseActive = !!lease && leaseUntil > now;
      const pending = cur.resetPending === true;

      // A second reset must not displace a live reset owner. Re-entry by the
      // same reset owner is idempotent and only extends its existing lease.
      if (pending && leaseActive) {
        const sameResetOwner = cur.resetOwner === owner && lease.owner === owner &&
          lease.purpose === "reset" && Number(cur.resetFence || 0) === Number(lease.fence) &&
          cur.activeOwner === owner && Number(cur.activeFence || 0) === Number(lease.fence);
        if (!sameResetOwner) return;
        const until = now + (ttlMs || 90000);
        acquired = {
          owner: owner, fence: Number(lease.fence), until: until,
          resetGeneration: Number(cur.resetGeneration || 0), resumed: true
        };
        return Object.assign({}, cur, {
          lease: Object.assign({}, lease, { until: until, purpose: "reset" })
        });
      }

      // Another active reset also retains priority after its marker has been
      // finalized but before its cleanup callback releases the lease.
      if (!pending && leaseActive && lease.purpose === "reset" && lease.owner !== owner) return;

      // If resetPending is true but a different live lease remains, it belongs
      // to an earlier/legacy reset attempt. Do not steal an in-flight reset.
      // Once that lease expires, this reset safely resumes the pending reset.
      if (pending && leaseActive) return;

      const fence = Math.max(
        Number(cur.fenceCounter || 0),
        Number(cur.activeFence || 0),
        Number(lease && lease.fence || 0)
      ) + 1;
      const until = now + (ttlMs || 90000);
      const resetGeneration = pending
        ? Number(cur.resetGeneration || 0)
        : Number(cur.resetGeneration || 0) + 1;
      const oldSnapshot = cur.ledgerSnapshot || null;
      const ledgerRevision = Number(cur.ledgerRevision || 0) +
        (oldSnapshot || !pending ? 1 : 0);
      const nextLease = { owner: owner, fence: fence, until: until, purpose: "reset" };

      previousSnapshot = oldSnapshot;
      acquired = {
        owner: owner, fence: fence, until: until,
        resetGeneration: resetGeneration, resumed: pending
      };
      return Object.assign({}, cur, {
        fenceCounter: fence,
        activeOwner: owner,
        activeFence: fence,
        lease: nextLease,
        resetPending: true,
        resetOwner: owner,
        resetFence: fence,
        resetGeneration: resetGeneration,
        resetDate: pending ? String(cur.resetDate || resetDate || "") : String(resetDate || ""),
        resetAt: pending ? Number(cur.resetAt || now) : now,
        resetCompletedAt: 0,
        ledgerSnapshot: null,
        ledgerRevision: ledgerRevision
      });
    }, "CFR1 reset-priority lease and marker", cfr1BuildMissingCacheSeed(observed));

    if (!res.committed || !acquired) {
      const latest = (await readCfr1ServerSnapshot(controlRef, "CFR1 reset-priority conflict verification")).val() || {};
      const liveLease = latest.lease || null;
      const liveUntil = Number(liveLease && liveLease.until || 0);
      const liveReset = latest.resetPending === true || (liveLease && liveLease.purpose === "reset");
      if (liveLease && liveUntil > cfr1Now() && liveReset) {
        throw new Error("Another CFR1 reset is already active in browser/session " +
          String(liveLease.owner || "unknown") + " until " + new Date(liveUntil).toISOString() +
          ". This reset was not allowed to interrupt another reset.");
      }
      throw new Error("CFR1 reset priority could not commit its atomic marker and fencing token. Cloud owner=" +
        String(liveLease && liveLease.owner || "none") + ", fence=" +
        String(liveLease && liveLease.fence || "none") + ", resetPending=" +
        String(latest.resetPending === true) + ". No reset was reported as complete.");
    }

    if (previousSnapshot) {
      try { await ref(db, "cfr1LedgerSnapshots/" + previousSnapshot).remove(); }
      catch (error) { console.warn("Old CFR1 snapshot cleanup deferred after priority reset:", error); }
    }
    return acquired;
  }

  async function resetCfr1Ledger(owner, fence, resetDate) {
    const db = await getDb();
    const controlRef = ref(db, "cfr1LedgerLease");
    const observedSnap = await readCfr1ServerSnapshot(controlRef, "CFR1 reset-marker preflight");
    const observed = observedSnap.val() || {};
    const observedLease = observed.lease || null;
    const observedUntil = Number(observedLease && observedLease.until || 0);
    const now = cfr1Now();
    if (observed.schema !== "snapshot-v1" || !observedLease ||
        observedLease.owner !== owner || Number(observedLease.fence) !== Number(fence) ||
        observedUntil <= now || observed.activeOwner !== owner ||
        Number(observed.activeFence || 0) !== Number(fence)) {
      throw new Error("CFR1 reset preflight rejected: expected this browser's active lease/fence " +
        String(fence) + "; cloud lease owner=" + String(observedLease && observedLease.owner || "none") +
        ", lease fence=" + String(observedLease && observedLease.fence || "none") +
        ", active owner=" + String(observed.activeOwner || "none") +
        ", active fence=" + String(observed.activeFence || 0) +
        ", lease expiry=" + (observedUntil ? new Date(observedUntil).toISOString() : "none") + ".");
    }

    let oldSnapshot = null;
    let committed = false;
    const res = await cfr1TransactionWithRetry(controlRef, function (cur) {
      // The callback may run first with null from the local cache. The common
      // transaction wrapper submits a fail-closed seed in that case; Firebase
      // must then rerun this updater with the real server record.
      committed = false;
      oldSnapshot = null;
      const currentTime = cfr1Now();
      if (!cur || cur.schema !== "snapshot-v1" || !cur.lease ||
          cur.lease.owner !== owner || Number(cur.lease.fence) !== Number(fence) ||
          Number(cur.lease.until || 0) <= currentTime ||
          cur.activeOwner !== owner || Number(cur.activeFence || 0) !== Number(fence)) return;
      oldSnapshot = cur.ledgerSnapshot || null;
      committed = true;
      return Object.assign({}, cur, {
        ledgerSnapshot: null,
        resetPending: true,
        resetGeneration: Number(cur.resetGeneration || 0) + 1,
        resetDate: String(resetDate || ""),
        resetAt: currentTime,
        ledgerRevision: Number(cur.ledgerRevision || 0) + 1
      });
    }, "CFR1 reset marker on compact control node", cfr1BuildMissingCacheSeed(observed));
    if (!res.committed || !committed) {
      const latestSnap = await readCfr1ServerSnapshot(controlRef, "CFR1 reset-marker failure diagnostics");
      const latest = latestSnap.val() || {};
      const latestLease = latest.lease || null;
      const latestUntil = Number(latestLease && latestLease.until || 0);
      throw new Error("CFR1 reset rejected: expected owner/fence " + String(owner) + "/" + String(fence) +
        "; cloud lease owner/fence=" + String(latestLease && latestLease.owner || "none") + "/" +
        String(latestLease && latestLease.fence || "none") +
        "; active owner/fence=" + String(latest.activeOwner || "none") + "/" +
        String(latest.activeFence || 0) +
        "; lease remaining=" + Math.max(0, Math.round((latestUntil - cfr1Now()) / 1000)) +
        "s. The fenced reset marker was not committed.");
    }
    if (oldSnapshot) {
      try { await ref(db, "cfr1LedgerSnapshots/" + oldSnapshot).remove(); }
      catch (error) { console.warn("Old CFR1 snapshot cleanup deferred after reset:", error); }
    }
    return res.snapshot && res.snapshot.val() || null;
  }
  function completeCfr1Reset(owner, fence) {
    return getDb().then(async function (db) {
      var r = ref(db, "cfr1LedgerLease");
      const observedSnap = await readCfr1ServerSnapshot(r, "CFR1 reset finalization preflight");
      const observed = observedSnap.val() || {};
      let committed = false;
      const res = await cfr1TransactionWithRetry(r, function (cur) {
        committed = false;
        var now = cfr1Now();
        if (!cur || cur.schema !== "snapshot-v1" || !cur.lease ||
            cur.lease.owner !== owner || Number(cur.lease.fence) !== Number(fence) ||
            Number(cur.lease.until || 0) <= now ||
            cur.activeOwner !== owner || Number(cur.activeFence || 0) !== Number(fence) ||
            cur.resetPending !== true || cur.resetOwner !== owner ||
            Number(cur.resetFence || 0) !== Number(fence) ||
            cur.lease.purpose !== "reset") return;
        committed = true;
        const next = Object.assign({}, cur, { resetPending: false, resetCompletedAt: now });
        delete next.resetOwner;
        delete next.resetFence;
        return next;
      }, "CFR1 reset finalization on compact control node", cfr1BuildMissingCacheSeed(observed));
      if (!res.committed || !committed) {
        const latestSnap = await readCfr1ServerSnapshot(r, "CFR1 reset finalization failure diagnostics");
        const latest = latestSnap.val() || {};
        const lease = latest.lease || null;
        throw new Error("CFR1 reset completion rejected: expected owner/fence " + String(owner) + "/" + String(fence) +
          "; cloud lease owner/fence=" + String(lease && lease.owner || "none") + "/" +
          String(lease && lease.fence || "none") + "; active owner/fence=" +
          String(latest.activeOwner || "none") + "/" + String(latest.activeFence || 0) +
          "; resetPending=" + String(latest.resetPending === true) + ".");
      }
      return res.snapshot && res.snapshot.val() || null;
    });
  }

async function recoverCfr1Reset() {
    const db = await getDb();
    const controlRef = ref(db, "cfr1LedgerLease");
    let control = (await readCfr1ServerSnapshot(controlRef, "CFR1 interrupted-reset recovery preflight")).val() || {};
    if (control.schema !== "snapshot-v1") {
      // Reads can migrate a legacy ledger, but do not force a reset recovery
      // unless there is actually an interrupted legacy reset to recover.
      const legacy = (await ref(db, "cfr1LedgerState").once("value")).val() || {};
      if (legacy.resetPending !== true) return false;
      control = await ensureCfr1Control(db, control);
      control = (await readCfr1ServerSnapshot(controlRef, "CFR1 migrated reset-recovery preflight")).val() || {};
    }
    if (control.schema !== "snapshot-v1" || control.resetPending !== true) return false;
    let recovered = false;
    const res = await cfr1TransactionWithRetry(controlRef, function (cur) {
      recovered = false;
      const now = cfr1Now();
      if (!cur || cur.schema !== "snapshot-v1" || cur.resetPending !== true) return;
      if (cur.lease && Number(cur.lease.until || 0) > now) return;
      const next = Object.assign({}, cur, { resetPending: false, resetRecoveredAt: now });
      delete next.lease;
      delete next.resetOwner;
      delete next.resetFence;
      recovered = true;
      return next;
    }, "CFR1 interrupted-reset recovery on compact control node", cfr1BuildMissingCacheSeed(control));
    if (!res.committed) return false;
    return !res.snapshot.val()?.resetPending || recovered;
  }

window.BadocCloud = {
    health: function () { return Object.assign({}, health, { offset: window.__badocTime ? window.__badocTime.offset() : 0 }); },
    getConnectionDiagnostics: getConnectionDiagnostics,
    claim: claim,
    release: release,
    claimCfr1Lease: claimCfr1Lease,
    releaseCfr1Lease: releaseCfr1Lease,
    readCfr1LedgerState: readCfr1LedgerState,
    readCfr1LeaseState: readCfr1LeaseState,
    getCfr1LeaseDiagnostics: getCfr1LeaseDiagnostics,
    claimCfr1Lease: claimCfr1Lease,
    renewCfr1Lease: renewCfr1Lease,
    activateCfr1Lease: activateCfr1Lease,
    releaseCfr1Lease: releaseCfr1Lease,
    writeCfr1Ledger: writeCfr1Ledger,
    beginCfr1Reset: beginCfr1Reset,
    resetCfr1Ledger: resetCfr1Ledger,
    completeCfr1Reset: completeCfr1Reset,
    recoverCfr1Reset: recoverCfr1Reset,
    provider: "firebase",
    waitForConnection: waitForConnection,
    createClient: function () {
      return {
        from: function (t) { return new Query(t); },
        storage: { from: function (b) { return new Bucket(b); } },
        channel: function (n) { return new Channel(n); },
        removeChannel: function (ch) { return ch && ch.unsubscribe ? ch.unsubscribe() : Promise.resolve("ok"); }
      };
    },
    ready: function () { return getDb().then(function () { return true; }); }
  };
})();
