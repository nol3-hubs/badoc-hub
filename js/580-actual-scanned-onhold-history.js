/*
 * BADOC Hub — Actual Scanned by Riders: persistent OnHold history overlay
 * Version: 2.0.0
 * Load this AFTER actual-scanned.js.
 * This module preserves Ever OnHold history and reads rider attribution from
 * the shared Planning Board Assigned Today cloud ledger.
 */
(function () {
  "use strict";

  const DB_NAME = "BadocHubActualScannedHistoryV1";
  const STORE_NAME = "onhold";
  const DB_VERSION = 2;
  const HISTORY_KEY = "badoc_hold_history_v2"; // existing legacy TN-only history
  const INVALID_DRIVER = /^(?:0+|N\/?A|NONE|NULL|UNKNOWN|UNASSIGNED|-)$/i;
  const ALL_DATES_VALUE = "__ALL_DATES__";
  const UNATTRIBUTED_RIDER_KEY = "UNATTRIBUTED_ONHOLD";
  const STATUS_ALIASES = ["Parcel Status To", "Status To", "TO Status", "To Status", "Status To (Current)", "Status", "Parcel Status", "Delivery Status", "Current Status"];
  // Keep these pickup aliases aligned with badocOnholdPickupBeforeCutoff()
  // so historical capture uses the same fixed 3:00 PM Manila classifier.
  const PICKUP_ALIASES = ["Pick Up Time", "Pickup Time", "First Pick Up Time", "First Pickup Time", "First Pickup DateTime", "At Pick Up Time", "Pickup Date Time", "Pickup Datetime", "Pickup Timestamp", "Scanned Time"];
  const ONHOLD_TIME_ALIASES = ["OnHold Time", "On Hold Time", "OnHold Date Time", "On Hold Date Time", "OnHold Timestamp"];
  const RIDER_ID_ALIASES = ["Driver ID", "Rider ID", "Delivery Driver ID", "Delivery Rider ID", "Last Mile Driver ID", "LM Driver ID", "Scan Driver ID", "Actual Driver ID", "Courier ID"];
  const RIDER_NAME_ALIASES = ["Driver Name", "Rider Name", "Delivery Driver Name", "Delivery Rider Name", "Last Mile Driver Name", "LM Driver Name", "Scan Driver Name", "Actual Driver Name", "Courier Name", "Driver", "Rider"];
  const AT_NUMBER_ALIASES = ["AT Number", "AT No"];

  let dbPromise = null;
  let historyReady = false;
  window.__badocActualScannedOnholdHistoryReadiness={checked:false,loaded:false,cloudLoaded:false,historyFieldPresent:false,localLoaded:false,count:0,error:""};
  let historyByKey = new Map();
  let historyIndexVersion = 0;
  let historyIndexBuiltVersion = -1;
  let historyByTrackingKey = new Map();
  let assignedLedgerSource = null;
  let assignedLedgerSourceLength = -1;
  let assignedLedgerByTrackingKey = new Map();
  let riderRosterSource = null;
  let riderRosterSourceLength = -1;
  let riderRosterById = new Map();
  let riderRosterByName = new Map();
  let writeChain = Promise.resolve();
  let cloudWriteChain = Promise.resolve();
  let pendingSharedHistoryRows = [];
  const sharedHistoryByKey = new Map();
  let renderQueued = false;
  let lastRenderManilaDayKey = "";
  let baseRender = null;
  let baseGetData = null;

  function norm(value) {
    return String(value ?? "").trim().toUpperCase().replace(/\s+/g, " ");
  }
  function key(value) {
    return norm(value).replace(/[^A-Z0-9]/g, "");
  }
  function compact(value) {
    return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }
  // Normalize each distinct header once, then cache its normalized field map per row.
  const compactCache = new Map();
  const rowFieldIndexCache = new WeakMap();
  function compactCached(name) {
    let cached = compactCache.get(name);
    if (cached === undefined) {
      cached = compact(name);
      if (compactCache.size > 5000) compactCache.clear();
      compactCache.set(name, cached);
    }
    return cached;
  }
  function rowFieldIndex(row) {
    if (!row || typeof row !== "object") return null;
    let index = rowFieldIndexCache.get(row);
    if (index) return index;
    index = new Map();
    Object.keys(row).forEach(name => {
      const normalized = compactCached(name);
      if (!index.has(normalized)) index.set(normalized, name);
    });
    rowFieldIndexCache.set(row, index);
    return index;
  }
  function field(row, aliases) {
    const index = rowFieldIndex(row);
    if (!index) return "";
    for (const alias of aliases) {
      const found = index.get(compactCached(alias));
      if (found !== undefined && String(row[found] ?? "").trim() !== "") return String(row[found]).trim();
    }
    return "";
  }
  function trackingNumber(row) {
    try {
      if (typeof window.spxTN === "function") {
        const value = String(window.spxTN(row) || "").trim();
        if (value) return value;
      }
    } catch (_) {}
    return field(row, ["SPX TN", "SLS Tracking Number", "SPX Tracking Number", "Tracking Number", "SPX Tracking No", "AWB"]);
  }
  function manilaDateParts(date) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    }).formatToParts(date);
    const result = {};
    parts.forEach(part => { if (part.type !== "literal") result[part.type] = part.value; });
    return result;
  }
  function todayManilaKey() {
    const p = manilaDateParts(new Date());
    return `${p.year}-${p.month}-${p.day}`;
  }
  function parseManilaStamp(rawValue) {
    const raw = String(rawValue ?? "").trim();
    if (!raw) return null;
    let match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(AM|PM)?$/i);
    if (match) {
      let hour = Number(match[4]);
      const meridiem = String(match[7] || "").toUpperCase();
      if (meridiem === "AM" && hour === 12) hour = 0;
      else if (meridiem === "PM" && hour < 12) hour += 12;
      return {
        dateKey: `${match[1]}-${String(Number(match[2])).padStart(2, "0")}-${String(Number(match[3])).padStart(2, "0")}`,
        minutes: hour * 60 + Number(match[5]) + Number(match[6] || 0) / 60
      };
    }
    match = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
    if (match) {
      let year = Number(match[3]);
      if (year < 100) year += 2000;
      let hour = Number(match[4]);
      const meridiem = String(match[7] || "").toUpperCase();
      if (meridiem === "AM" && hour === 12) hour = 0;
      else if (meridiem === "PM" && hour < 12) hour += 12;
      return {
        dateKey: `${year}-${String(Number(match[1])).padStart(2, "0")}-${String(Number(match[2])).padStart(2, "0")}`,
        minutes: hour * 60 + Number(match[5]) + Number(match[6] || 0) / 60
      };
    }
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return null;
    const p = manilaDateParts(parsed);
    return { dateKey: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute || 0) + Number(p.second || 0) / 60 };
  }
  function onholdStatus(row) {
    const status = norm(field(row, STATUS_ALIASES)).replace(/[_-]+/g, " ").replace(/\s+/g, " ");
    if (!status || /(^|\s)(DELIVERING|DELIVERED)$/.test(status)) return false;
    const pickup = parseManilaStamp(field(row, PICKUP_ALIASES));
    return !!pickup && pickup.dateKey === todayManilaKey() && pickup.minutes < 900;
  }
  function explicitOnhold(row) {
    const status = norm(field(row, STATUS_ALIASES)).replace(/[_-]+/g, " ").replace(/\s+/g, " ");
    return ["ONHOLD", "ON HOLD", "LMHUB ONHOLD", "LMHUB ON HOLD"].includes(status);
  }
  function invalidateHistoryIndex() {
    historyIndexVersion++;
  }
  function invalidateAssignedLedgerIndex() {
    assignedLedgerSource = null;
    assignedLedgerSourceLength = -1;
  }
  function invalidateRiderRosterIndex() {
    riderRosterSource = null;
    riderRosterSourceLength = -1;
  }
  function ensureHistoryTrackingIndex() {
    if (historyIndexBuiltVersion === historyIndexVersion) return historyByTrackingKey;
    const index = new Map();
    historyByKey.forEach(record => {
      const tnKey = key(record?.tn);
      if (!tnKey) return;
      if (!index.has(tnKey)) index.set(tnKey, []);
      index.get(tnKey).push(record);
    });
    index.forEach(rows => rows.sort((a,b) =>
      String(b.onholdDate || "").localeCompare(String(a.onholdDate || "")) ||
      Number(b.recordedAt || 0) - Number(a.recordedAt || 0)
    ));
    historyByTrackingKey = index;
    historyIndexBuiltVersion = historyIndexVersion;
    return historyByTrackingKey;
  }
  function ensureAssignedLedgerIndex() {
    const rows = Array.isArray(window.__badocActualScannedAssignedLedgerRows)
      ? window.__badocActualScannedAssignedLedgerRows : [];
    if (rows === assignedLedgerSource && rows.length === assignedLedgerSourceLength) return assignedLedgerByTrackingKey;
    const index = new Map();
    rows.forEach(item => {
      const tnKey = key(item?.trackingKey || item?.trackingNumber);
      if (!tnKey) return;
      if (!index.has(tnKey)) index.set(tnKey, []);
      index.get(tnKey).push(item);
    });
    assignedLedgerSource = rows;
    assignedLedgerSourceLength = rows.length;
    assignedLedgerByTrackingKey = index;
    return assignedLedgerByTrackingKey;
  }
  function ensureRiderRosterIndex() {
    const rows = typeof ridersData !== "undefined" && Array.isArray(ridersData) ? ridersData : [];
    if (rows === riderRosterSource && rows.length === riderRosterSourceLength) return;
    const byId = new Map(), byName = new Map();
    rows.forEach(row => {
      const id = key(row?.["Driver ID"]);
      const name = key(row?.["Driver Name"]);
      if (id && !byId.has(id)) byId.set(id, row);
      if (name && !byName.has(name)) byName.set(name, row);
    });
    riderRosterSource = rows;
    riderRosterSourceLength = rows.length;
    riderRosterById = byId;
    riderRosterByName = byName;
  }
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error("IndexedDB is unavailable"));
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error || new Error("Could not open OnHold history storage"));
      request.onblocked = () => reject(new Error("OnHold history storage is blocked by another dashboard tab"));
    }).catch(error => {
      dbPromise = null;
      throw error;
    });
    return dbPromise;
  }
  function loadLegacyKeys() {
    try {
      const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      return new Set(Array.isArray(raw) ? raw.map(key).filter(Boolean) : []);
    } catch (_) { return new Set(); }
  }
  function saveLegacyKeys() {
    // This legacy list has no date field, so rebuild it only from the dated
    // history records that survived the Manila daily-retention cleanup.
    try {
      const saved = new Map();
      historyByKey.forEach(record => {
        const tn = String(record?.tn || "").trim();
        const normalized = key(tn);
        if (normalized && !saved.has(normalized)) saved.set(normalized, tn);
      });
      localStorage.setItem(HISTORY_KEY, JSON.stringify([...saved.values()]));
    } catch (error) {
      console.warn("BADOC legacy OnHold history could not be updated:", error);
    }
  }
  function dateKeyFromRaw(rawValue, fallback = "") {
    const raw = String(rawValue ?? "").trim();
    if (!raw) return fallback;
    let match = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (match) return match[1] + "-" + String(Number(match[2])).padStart(2, "0") + "-" + String(Number(match[3])).padStart(2, "0");
    match = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
    if (match) {
      let year = Number(match[3]); if (year < 100) year += 2000;
      const first = Number(match[1]), second = Number(match[2]);
      const month = first > 12 ? second : first, day = first > 12 ? first : second;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return String(year) + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
      }
    }
    const parsed = parseManilaStamp(raw);
    return parsed?.dateKey || fallback;
  }
  function riderVehicle(riderId, riderName, fallback = "") {
    ensureRiderRosterIndex();
    const matched = (riderId && riderRosterById.get(key(riderId))) ||
      (riderName && riderRosterByName.get(key(riderName))) || null;
    const rosterVehicle = matched
      ? field(matched, ["Vehicle Type", "Rider Vehicle Type", "Driver Vehicle Type", "Vehicle", "Vehicle Category", "Fleet Type"])
      : "";
    return rosterVehicle || fallback || "";
  }
  function findAssignedTodayLedgerMatch(tn, date) {
    const trackingKey = key(tn);
    const dateKey = dateKeyFromRaw(date, todayManilaKey());
    if (!trackingKey || !dateKey) return null;
    const sameTrackingNumber = ensureAssignedLedgerIndex().get(trackingKey) || [];
    let matches = sameTrackingNumber.filter(item => String(item?.dateKey || "") === dateKey);
    // A parcel can enter OnHold or receive a later status export after its
    // original Assigned Today date. For those history events, retain the
    // latest saved Planning Board assignment on or before the event date.
    if (!matches.length) {
      const eligible = sameTrackingNumber.filter(item => {
        const assignedDate = String(item?.dateKey || "");
        return assignedDate && assignedDate <= dateKey;
      });
      if (eligible.length) {
        const latestDate = eligible.reduce((latest,item) =>
          String(item.dateKey) > latest ? String(item.dateKey) : latest, "");
        matches = eligible.filter(item => String(item.dateKey) === latestDate);
      }
    }
    if (!matches.length) return null;
    const identities = new Map();
    matches.forEach(item => {
      const id = String(item?.riderId || "").trim();
      const name = String(item?.riderName || "").trim();
      const identity = id ? "ID:" + key(id) : (name ? "NAME:" + key(name) : "");
      if (identity) identities.set(identity, item);
    });
    return identities.size === 1 ? [...identities.values()][0] : null;
  }
  function resolveOnholdAttribution({ tn, row = null, event = null, date = "", actualId = "", actualName = "", hasScanner = false } = {}) {
    const dateKey = dateKeyFromRaw(date, todayManilaKey());
    const eventId = String(event?.riderId || "").trim();
    const eventName = String(event?.riderName || "").trim();
    const rowId = String(actualId || "").trim();
    const rowName = String(actualName || "").trim();
    const directId = eventId || (hasScanner ? rowId : "");
    const directName = eventName || (hasScanner ? rowName : "");
    if (directId || directName) {
      return {
        riderId: directId, riderName: directName || (directId ? "Driver " + directId : ""),
        riderKey: directId ? "ID:" + key(directId) : "NAME:" + key(directName),
        vehicle: event?.vehicle || riderVehicle(directId, directName, ""),
        atNumber: event?.atNumber || field(row, ["AT Number", "AT No"]),
        assignmentDate: "", source: eventId || eventName ? "OnHold event" : "SPX parcel export"
      };
    }
    const assigned = findAssignedTodayLedgerMatch(tn, dateKey);
    if (assigned?.riderId || assigned?.riderName) {
      const riderId = String(assigned.riderId || "").trim();
      const riderName = String(assigned.riderName || "").trim() || (riderId ? "Driver " + riderId : "");
      return {
        riderId, riderName,
        riderKey: riderId ? "ID:" + key(riderId) : "NAME:" + key(riderName),
        vehicle: riderVehicle(riderId, riderName, assigned.vehicle || event?.vehicle || ""),
        atNumber: event?.atNumber || field(row, ["AT Number", "AT No"]),
        assignmentDate: String(assigned.dateKey || dateKey),
        source: "Planning Board Assigned Today cloud ledger"
      };
    }
    return {
      riderId: "", riderName: "Unattributed OnHold", riderKey: "",
      vehicle: event?.vehicle || "", atNumber: event?.atNumber || field(row, ["AT Number", "AT No"]),
      source: "Unattributed OnHold"
    };
  }
  function makeHistoryRecord(row) {
    const tn = trackingNumber(row);
    const tnKey = key(tn);
    if (!tnKey) return null;
    const pickupRaw = field(row, PICKUP_ALIASES);
    const onholdRaw = field(row, ONHOLD_TIME_ALIASES);
    const eventRaw = onholdRaw || pickupRaw;
    const eventStamp = parseManilaStamp(eventRaw);
    const onholdDate = eventStamp?.dateKey || todayManilaKey();
    const historyKey = `${onholdDate}|${tnKey}`;
    const rawId = field(row, RIDER_ID_ALIASES);
    const rawName = field(row, RIDER_NAME_ALIASES);
    const riderId = INVALID_DRIVER.test(rawId) ? "" : rawId;
    const riderName = INVALID_DRIVER.test(rawName) ? "" : rawName;
    return {
      key: historyKey,
      tn,
      onholdDate,
      onholdAt: eventRaw || new Date().toISOString(),
      riderId,
      riderName,
      atNumber: field(row, AT_NUMBER_ALIASES),
      town: field(row, ["Town Name", "Town", "Delivery Town", "Municipality"]),
      vehicle: field(row, ["Vehicle Type", "Rider Vehicle Type", "Driver Vehicle Type"]),
      area: String(row?._area || "").trim().toUpperCase(),
      orderId: field(row, ["Order ID", "Shopee Order SN", "Order SN", "Order Number"]),
      recordedAt: Date.now()
    };
  }
  function collectRows(rows) {
    if (!Array.isArray(rows)) return [];
    const records = [];
    rows.forEach(row => {
      if (!row || typeof row !== "object") return;
      // Keep explicit OnHold history even after the live status changes to
      // Delivered/Delivering. OnHold Time is the strongest event evidence;
      // otherwise use the explicit status or the dashboard's fixed 3 PM rule.
      if (!field(row, ONHOLD_TIME_ALIASES) && !explicitOnhold(row) && !onholdStatus(row)) return;
      const record = makeHistoryRecord(row);
      if (record) records.push(record);
    });
    return records;
  }
  function mergeHistoryRecord(previous, record) {
    if (!previous) return { ...record };
    const previousId = String(previous.riderId || "").trim();
    const incomingId = String(record.riderId || "").trim();
    const idConflict = !!(previousId && incomingId && key(previousId) !== key(incomingId));
    return {
      ...previous,
      key: previous.key || record.key,
      tn: previous.tn || record.tn,
      onholdDate: previous.onholdDate || record.onholdDate,
      onholdAt: previous.onholdAt || record.onholdAt,
      riderId: previousId || incomingId,
      riderName: String(previous.riderName || "").trim() || (!idConflict ? String(record.riderName || "").trim() : ""),
      atNumber: previous.atNumber || record.atNumber,
      town: previous.town || record.town,
      vehicle: previous.vehicle || record.vehicle,
      area: previous.area || record.area,
      orderId: previous.orderId || record.orderId,
      recordedAt: Number(previous.recordedAt || record.recordedAt || 0)
    };
  }
  function historyRecordDateKey(record) {
    const fromFields=String(record?.onholdDate||record?.dateKey||"").trim();
    if(fromFields)return fromFields.slice(0,10);
    const fromKey=String(record?.key||"").split("|")[0].trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(fromKey)?fromKey:"";
  }
  async function pruneLocalHistoryBeforeToday(today=todayManilaKey()) {
    const db=await openDb();
    const tx=db.transaction(STORE_NAME,"readwrite");
    const store=tx.objectStore(STORE_NAME);
    const request=store.getAll();
    let removed=0;
    request.onsuccess=()=>{
      (Array.isArray(request.result)?request.result:[]).forEach(record=>{
        const date=historyRecordDateKey(record);
        if(date&&date<today){store.delete(record.key);removed++;}
      });
    };
    await new Promise((resolve,reject)=>{
      tx.oncomplete=resolve;
      tx.onerror=()=>reject(tx.error||new Error("Previous-day OnHold history cleanup failed"));
      tx.onabort=()=>reject(tx.error||new Error("Previous-day OnHold history cleanup was aborted"));
    });
    for(const [recordKey,record] of historyByKey){
      const date=historyRecordDateKey(record);
      if(date&&date<today)historyByKey.delete(recordKey);
    }
    for(const [recordKey,record] of sharedHistoryByKey){
      const date=historyRecordDateKey(record);
      if(date&&date<today)sharedHistoryByKey.delete(recordKey);
    }
    pendingSharedHistoryRows=pendingSharedHistoryRows.filter(record=>{
      const date=historyRecordDateKey(record);return !date||date>=today;
    });
    invalidateHistoryIndex();
    if(historyReady)saveLegacyKeys();
    window.__badocActualScannedOnholdHistoryCloudRows=[...sharedHistoryByKey.values()];
    window.__badocActualScannedOnholdHistoryRows=[...historyByKey.values()];
    window.__badocActualScannedOnholdHistoryReadiness={
      ...(window.__badocActualScannedOnholdHistoryReadiness||{}),
      localLoaded:true,count:historyByKey.size,prunedBefore:today,localRemoved:removed
    };
    return removed;
  }

  function setHistoryCloudStatus(message, state = "") {
    window.__badocActualScannedOnholdHistoryCloudState = state || message;
    const node = document.getElementById("actualScannedHistoryCloudStatus");
    if (node) node.textContent = message;
  }
  function queueCloudHistorySync(records) {
    const currentRows=(Array.isArray(records)?records:[]).filter(record=>{
      const date=historyRecordDateKey(record);return !date||date>=todayManilaKey();
    });
    if (!currentRows.length) return cloudWriteChain;
    cloudWriteChain = cloudWriteChain.then(async () => {
      const save = window.__badocCloudSaveActualScannedOnholdHistory;
      if (typeof save !== "function") {
        setHistoryCloudStatus("OnHold history: cloud sync is not available yet", "waiting");
        return;
      }
      setHistoryCloudStatus("OnHold history: syncing to shared cloud…", "syncing");
      try {
        const result = await save(currentRows);
        setHistoryCloudStatus("OnHold history: synced to shared cloud · " + Number(result?.historyCount || currentRows.length).toLocaleString() + " events", "synced");
      } catch (error) {
        console.warn("BADOC Actual Scanned OnHold cloud sync failed; local history remains saved:", error);
        setHistoryCloudStatus("OnHold history: cloud sync failed; saved locally and will retry on a later update", "error");
      }
    }).catch(error => console.warn("BADOC OnHold history sync queue:", error));
    return cloudWriteChain;
  }
  function persistRecords(records, options = {}) {
    if (!Array.isArray(records) || !records.length) return Promise.resolve();
    const changed = [];
    records.forEach(record => {
      if (!record?.key || !record?.tn) return;
      const recordDate=historyRecordDateKey(record);
      if(recordDate&&recordDate<todayManilaKey())return;
      const previous = historyByKey.get(record.key);
      const merged = mergeHistoryRecord(previous, record);
      const fields = ["riderId","riderName","atNumber","town","vehicle","area","orderId","onholdAt"];
      const differs = !previous || fields.some(field => String(previous[field] || "") !== String(merged[field] || ""));
      if (differs) {
        historyByKey.set(record.key, merged);
        changed.push(merged);
      }
    });
    if (!changed.length) return Promise.resolve();
    invalidateHistoryIndex();
    saveLegacyKeys();
    writeChain = writeChain.then(async () => {
      const db = await openDb();
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      changed.forEach(record => store.put(historyByKey.get(record.key) || record));
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error || new Error("OnHold history write failed"));
        tx.onabort = () => reject(tx.error || new Error("OnHold history write was aborted"));
      });
    }).catch(error => {
      console.warn("BADOC Actual Scanned OnHold history could not be saved:", error);
    });
    return writeChain.then(async () => {
      window.__badocActualScannedOnholdHistoryRows = [...historyByKey.values()];
      if (options.syncCloud !== false) await queueCloudHistorySync(changed);
    });
  }
  function captureRows(rows) {
    return persistRecords(collectRows(rows));
  }
  // Rendering used to re-scan every parcel row (plus every saved batch) each time.
  // Data changes announce themselves through "badoc:parcel-data-updated", which still
  // forces a full capture; a plain re-render skips it while the input arrays are unchanged.
  let lastCaptureSignature = null;
  function captureSignature() {
    const rows = typeof getParcelCountRows === "function" ? getParcelCountRows() : [];
    const exportRows = Array.isArray(window.__badocOnholdExportRows) ? window.__badocOnholdExportRows : [];
    const batchList = typeof batches !== "undefined" && Array.isArray(batches) ? batches : [];
    return {
      rows, rowsLength: Array.isArray(rows) ? rows.length : -1,
      exportRows, exportLength: exportRows.length,
      batchList, batchLength: batchList.length,
      batchRows: batchList.map(batch => Array.isArray(batch?.rows) ? batch.rows : null),
      lengths: batchList.map(batch => Array.isArray(batch?.rows) ? batch.rows.length : -1)
    };
  }
  function sameCaptureSignature(a, b) {
    if (!a || !b) return false;
    if (a.rows !== b.rows || a.rowsLength !== b.rowsLength) return false;
    if (a.exportRows !== b.exportRows || a.exportLength !== b.exportLength) return false;
    if (a.batchList !== b.batchList || a.batchLength !== b.batchLength) return false;
    return a.batchRows.every((arr, i) => arr === b.batchRows[i] && a.lengths[i] === b.lengths[i]);
  }
  function captureCurrentStateIfChanged() {
    const signature = captureSignature();
    if (sameCaptureSignature(signature, lastCaptureSignature)) return Promise.resolve();
    return captureCurrentState();
  }
  function captureCurrentState() {
    lastCaptureSignature = captureSignature();
    const rows = typeof getParcelCountRows === "function" ? getParcelCountRows() : [];
    const all = Array.isArray(rows) ? rows.slice() : [];
    if (Array.isArray(window.__badocOnholdExportRows)) all.push(...window.__badocOnholdExportRows);
    if (typeof batches !== "undefined" && Array.isArray(batches)) {
      batches.forEach(batch => { if (Array.isArray(batch?.rows)) all.push(...batch.rows); });
    }
    return captureRows(all);
  }
  function rememberSharedHistoryRows(rows) {
    (Array.isArray(rows) ? rows : []).forEach(row => {
      const date=historyRecordDateKey(row);
      if (row?.key && row?.tn && (!date || date>=todayManilaKey())) sharedHistoryByKey.set(row.key, row);
    });
    window.__badocActualScannedOnholdHistoryCloudRows = [...sharedHistoryByKey.values()];
  }
  async function mergeSharedHistoryRows(rows) {
    if (!Array.isArray(rows) || !rows.length) return;
    rememberSharedHistoryRows(rows);
    if (!historyReady) {
      pendingSharedHistoryRows = [...pendingSharedHistoryRows, ...rows];
      return;
    }
    await persistRecords(rows, { syncCloud: false });
    window.__badocActualScannedOnholdHistoryRows = [...historyByKey.values()];
    setHistoryCloudStatus("OnHold history: synced from shared cloud · " + historyByKey.size.toLocaleString() + " events", "synced");
    window.__badocRenderActualScannedByRiders?.();
  }
  function localHistoryRowsPendingCloud(){
    const localRows=[...historyByKey.values()];
    return localRows.filter(row=>{
      const shared=sharedHistoryByKey.get(row.key);
      return !shared||["riderId","riderName","atNumber","town","vehicle","area","orderId"]
        .some(field=>String(row[field]||"")&&!String(shared[field]||""));
    });
  }
  let cloudHistoryRefreshPromise=null;
  async function refreshSharedHistoryFromCloud(){
    if(cloudHistoryRefreshPromise)return cloudHistoryRefreshPromise;
    cloudHistoryRefreshPromise=(async()=>{
      const loader=window.__badocCloudLoadActualScannedOnholdHistory;
      if(typeof loader!=="function")throw new Error("Shared cloud history loader is unavailable.");
      setHistoryCloudStatus("OnHold history: checking shared cloud…","checking");
      const result=await loader();
      const rows=Array.isArray(result?.rows)?result.rows:[];
      rememberSharedHistoryRows(rows);
      if(rows.length)await mergeSharedHistoryRows(rows);
      const historyFieldPresent=result?.historyFieldPresent===true;
      window.__badocActualScannedOnholdHistoryReadiness={checked:true,loaded:!!result?.available&&historyFieldPresent,
        cloudLoaded:!!result?.available,historyFieldPresent,localLoaded:historyReady,count:historyByKey.size,
        error:historyFieldPresent?"":(result?.available?"shared OnHold history array is missing":"shared Assigned Today history record is missing")};
      if(result?.available){
        setHistoryCloudStatus("OnHold history: synced from shared cloud · "+
          Number(result.count||0).toLocaleString()+" cloud events · "+
          historyByKey.size.toLocaleString()+" combined events","synced");
      }else{
        setHistoryCloudStatus("OnHold history: cloud checked · no shared events yet · "+
          historyByKey.size.toLocaleString()+" local events waiting to migrate","local-pending");
      }
      const pending=localHistoryRowsPendingCloud();
      if(pending.length)await queueCloudHistorySync(pending);
      return result;
    })().catch(error=>{
      window.__badocActualScannedOnholdHistoryReadiness={checked:true,loaded:false,cloudLoaded:false,
        historyFieldPresent:false,localLoaded:historyReady,count:historyByKey.size,error:String(error?.message||error)};
      console.warn("BADOC shared OnHold history refresh failed:",error);
      setHistoryCloudStatus("OnHold history: cloud refresh failed · local history kept","error");
      throw error;
    }).finally(()=>{cloudHistoryRefreshPromise=null});
    return cloudHistoryRefreshPromise;
  }
  async function loadHistory() {
    let localLoaded=false,localError="";
    try {
      await pruneLocalHistoryBeforeToday(todayManilaKey());
      const db = await openDb();
      const records = await new Promise((resolve, reject) => {
        const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
        request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
        request.onerror = () => reject(request.error || new Error("Could not read OnHold history"));
      });
      records.forEach(record => {
        if (record?.key && record?.tn) historyByKey.set(record.key, record);
      });
      invalidateHistoryIndex();
      localLoaded=true;
    } catch (error) {
      localError=String(error?.message||error);
      console.warn("BADOC Actual Scanned OnHold history could not be loaded:", error);
    }

    historyReady = true;
    let cloudResult = null;
    let cloudError = null;
    setHistoryCloudStatus("OnHold history: checking shared cloud…", "checking");
    try {
      const loadCloud = window.__badocCloudLoadActualScannedOnholdHistory;
      if (typeof loadCloud !== "function") throw new Error("Shared cloud history loader is unavailable.");
      cloudResult = await loadCloud();
    } catch (error) {
      cloudError = error;
      console.warn("BADOC shared OnHold history could not be loaded:", error);
    }

    // Only the raw cloud list and cloud update events count as already shared.
    // The combined history variable also contains local IndexedDB rows.
    const sharedRows = [
      ...(Array.isArray(window.__badocActualScannedOnholdHistoryCloudRows) ? window.__badocActualScannedOnholdHistoryCloudRows : []),
      ...pendingSharedHistoryRows
    ];
    rememberSharedHistoryRows(sharedRows);
    pendingSharedHistoryRows = [];
    if (sharedRows.length) await persistRecords(sharedRows, { syncCloud: false });
    window.__badocActualScannedOnholdHistoryRows = [...historyByKey.values()];

    if (cloudResult?.available) {
      setHistoryCloudStatus(
        "OnHold history: loaded from shared cloud · " +
        Number(cloudResult.count || 0).toLocaleString() + " cloud events · " +
        historyByKey.size.toLocaleString() + " combined events",
        "synced"
      );
    } else if (cloudResult && cloudResult.available === false) {
      setHistoryCloudStatus(
        "OnHold history: cloud checked · no shared events yet · " +
        historyByKey.size.toLocaleString() + " local events waiting to migrate",
        "local-pending"
      );
    } else {
      setHistoryCloudStatus(
        "OnHold history: cloud check failed · " +
        historyByKey.size.toLocaleString() + " local events kept; will retry on next sync",
        "error"
      );
    }
    const cloudLoaded=!!cloudResult?.available;
    const historyFieldPresent=cloudResult?.historyFieldPresent===true;
    window.__badocActualScannedOnholdHistoryReadiness={
      checked:true,loaded:cloudLoaded&&historyFieldPresent,cloudLoaded,historyFieldPresent,
      localLoaded,count:historyByKey.size,error:cloudError?String(cloudError.message||cloudError):localError
    };
    if (cloudError) window.__badocActualScannedOnholdHistoryCloudError = String(cloudError.message || cloudError);
    if(localLoaded)saveLegacyKeys();
    window.__badocRenderActualScannedByRiders?.();
  }
  function historiesForTrackingNumber(tn) {
    const tnKey = key(tn);
    if (!tnKey) return [];
    return ensureHistoryTrackingIndex().get(tnKey) || [];
  }
  function findHistoryFromMatches(matching, row, preferredDate = "") {
    if (!matching.length) return null;
    const eventRaw = field(row, ONHOLD_TIME_ALIASES) || field(row, PICKUP_ALIASES);
    const parsed = parseManilaStamp(eventRaw);
    const targetDate = parsed?.dateKey || String(preferredDate || "").trim();
    if (targetDate) return matching.find(record => record.onholdDate === targetDate) || null;
    return matching[0];
  }
  function findHistory(tn, row, preferredDate = "") {
    return findHistoryFromMatches(historiesForTrackingNumber(tn), row, preferredDate);
  }
  function historyRiderKey(record) {
    if (record?.riderId) return "ID:" + key(record.riderId);
    if (record?.riderName) return "NAME:" + key(record.riderName);
    return "";
  }
  function applyAssignedTodayLedgerAttribution(record) {
    if (!record?.tn) return false;
    const assigned = findAssignedTodayLedgerMatch(record.tn, record.assignmentDate || record.date || todayManilaKey());
    if (!assigned) return false;
    const rawId = String(assigned.riderId || "").trim();
    const rawName = String(assigned.riderName || "").trim();
    const riderId = INVALID_DRIVER.test(rawId) ? "" : rawId;
    const riderName = INVALID_DRIVER.test(rawName) ? "" : rawName;
    if (!riderId && !riderName) return false;
    ensureRiderRosterIndex();
    const matched = (riderId && riderRosterById.get(key(riderId))) ||
      (riderName && riderRosterByName.get(key(riderName))) || null;
    record.actualId = riderId || String(matched?.["Driver ID"] || "").trim();
    record.actualName = (riderId && matched ? String(matched["Driver Name"] || "").trim() : "") ||
      riderName || String(matched?.["Driver Name"] || "").trim() ||
      (record.actualId ? "Driver " + record.actualId : "");
    if (!record.actualId && !record.actualName) return false;
    record.riderKey = record.actualId ? "ID:" + key(record.actualId) : "NAME:" + key(record.actualName);
    record.hasScanner = true; // legacy UI field: rider attribution exists, not scan-event proof
    record.vehicle = normalizedVehicle(riderVehicle(record.actualId, record.actualName, assigned.vehicle || record.vehicle));
    record.assignmentDate = String(assigned.dateKey || record.date || "");
    record.assignmentAttribution = "Planning Board Assigned Today";
    record.assignmentRecovered = true;
    record.attributionSource = "Planning Board Assigned Today cloud ledger";
    if (record.assigned) {
      const planned = riderRosterByName.get(key(record.assigned));
      const plannedId = String(planned?.["Driver ID"] || "").trim();
      record.comparison = record.actualId && plannedId
        ? (key(record.actualId) === key(plannedId) ? "Match" : "Mismatch")
        : (key(record.actualName) === key(record.assigned) ? "Match" : "Mismatch");
    } else record.comparison = "No planned rider";
    return true;
  }
  function applyHistory(data) {
    if (!data || !Array.isArray(data.records)) return data;
    data.records.forEach(record => {
      const matching = historiesForTrackingNumber(record.tn);
      const historical = findHistoryFromMatches(matching, record.row, record.onhold ? record.date : "");
      record.currentOnhold = record.onhold === true;
      record.everOnhold = matching.length > 0 || record.currentOnhold;
      record.onholdHistory = matching;
      record.onholdDates = [...new Set(matching.map(item => item.onholdDate).filter(Boolean))];
      // Keep current scan attribution and current activity date intact. OnHold
      // history has its own rider/town/vehicle fields so a later status or rider
      // update cannot rewrite who originally handled the OnHold parcel.
      applyAssignedTodayLedgerAttribution(record);
      const onholdAttribution = record.currentOnhold
        ? resolveOnholdAttribution({
            tn: record.tn, row: record.row, event: historical, date: record.date,
            actualId: record.actualId, actualName: record.actualName, hasScanner: record.hasScanner && !record.assignmentRecovered
          })
        : null;
      record.onholdRiderId = onholdAttribution?.riderId || "";
      record.onholdRiderName = onholdAttribution?.riderName || "";
      record.onholdRiderKey = onholdAttribution?.riderKey || "";
      record.onholdAtNumber = onholdAttribution?.atNumber || historical?.atNumber || field(record.row, AT_NUMBER_ALIASES);
      record.onholdAttribution = onholdAttribution?.source || (record.everOnhold ? "Historical OnHold" : "");
      record.onholdTown = historical?.town || (record.currentOnhold ? record.town : "");
      record.onholdVehicle = onholdAttribution?.vehicle || historical?.vehicle || (record.currentOnhold ? record.vehicle : "");
      record.onholdDate = historical?.onholdDate || "";
      if (!record.attributionSource) record.attributionSource = record.hasScanner ? "SPX parcel export" : "Unattributed";
    });
    data.historyRecords = [...historyByKey.values()];
    return data;
  }
  function selectedFilters() {
    return {date:todayManilaKey(),vehicle:"",rider:"",town:"",compare:"",status:"",search:""};
  }
  function setNumber(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = Number(value || 0).toLocaleString();
  }
  const CONSOLIDATED_AGENCY_CODES = Object.freeze({
    FASTRUST: "FST",
    INTERDICTION: "INT",
    MAILEXPERT: "MEX",
    MARTINDEVELOPMENTCORPORATION: "MDC",
    MARTINDEVELOPMENTCORP: "MDC",
    RGSERVE: "RGS"
  });
  const CONSOLIDATED_VALID_AGENCY_CODES = new Set([
    "FST", "INT", "MDC", "MEX", "SHM", "CEMS", "DVMSC", "RGS"
  ]);
  function consolidatedAgencyCode(value) {
    const normalized = String(value ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!normalized) return "";
    if (CONSOLIDATED_VALID_AGENCY_CODES.has(normalized)) return normalized;
    for (const [fullName, code] of Object.entries(CONSOLIDATED_AGENCY_CODES)) {
      if (normalized === fullName || normalized.startsWith(fullName)) return code;
    }
    // Keep unfamiliar source values visible rather than assigning an unverified code.
    return String(value).trim().toUpperCase();
  }

  function normalizedVehicle(value) {
    const valueKey = key(value);
    if (["2WH","2W","2WHEEL","2WHEELER","2WHEELERS","TWOWHEEL","TWOWHEELER","MOTORCYCLE"].includes(valueKey)) return "2WH";
    if (["3WH","3W","3WC","3WHEEL","3WHEELER","3WHEELERS","THREEWHEEL","THREEWHEELER","TRICYCLE"].includes(valueKey)) return "3WH";
    if (valueKey === "FLEXI" || valueKey === "FLEX" || valueKey.includes("FLEXI")) return "FLEXI";
    return "UNKNOWN";
  }
  function currentRowMatches(record, filters) {
    if (filters.date && filters.date !== ALL_DATES_VALUE && record.date !== filters.date) return false;
    if (filters.vehicle && record.vehicle !== filters.vehicle) return false;
    const effectiveRiderKey = record.currentOnhold
      ? (record.onholdRiderKey || (record.hasScanner ? record.riderKey : UNATTRIBUTED_RIDER_KEY))
      : record.riderKey;
    if (filters.rider && effectiveRiderKey !== filters.rider) return false;
    if (filters.town && record.town !== filters.town) return false;
    if (filters.compare && record.comparison !== filters.compare) return false;
    if (filters.status && record.status !== filters.status) return false;
    if (filters.search && ![record.actualName, record.actualId, record.tn, record.orderId, record.town, record.assigned, record.status].some(value => norm(value).includes(filters.search))) return false;
    return true;
  }
  function historyRowMatches(record, filters) {
    const resolved = resolveOnholdAttribution({ tn: record.tn, event: record, date: record.onholdDate });
    const riderKey = resolved.riderKey || UNATTRIBUTED_RIDER_KEY;
    if (filters.date && filters.date !== ALL_DATES_VALUE && record.onholdDate !== filters.date) return false;
    if (filters.vehicle && normalizedVehicle(record.vehicle) !== filters.vehicle) return false;
    if (filters.rider && riderKey !== filters.rider) return false;
    if (filters.town && norm(record.town) !== norm(filters.town)) return false;
    if (filters.compare && filters.compare !== "No planned rider") return false;
    if (filters.status && !["ONHOLD", "ON HOLD", "HISTORICAL ONHOLD"].includes(norm(filters.status).replace(/[_-]+/g, " "))) return false;
    if (filters.search && ![record.riderName, record.riderId, record.tn, record.orderId, record.town, "Historical OnHold"].some(value => norm(value).includes(filters.search))) return false;
    return true;
  }
  function refreshVisibleCounts(data, savedFilters) {
    const root = document.getElementById("actualScannedByRiders");
    if (!root) return;
    const filters = savedFilters || selectedFilters();
    const currentRows = (Array.isArray(data.records) ? data.records : []).filter(record => !record.historicalOnly && currentRowMatches(record, filters));
    const historyRows = [...historyByKey.values()].filter(record => historyRowMatches(record, filters));
    window.__actualScannedTownDistributionRows=currentRows;
    if(document.getElementById("actualScannedTownDistribution")?.open)window.__renderActualScannedTownDistribution?.();
    const riderStats = new Map();
    const ensureRider = (riderKey, id, name, vehicle) => {
      if (!riderKey) return null;
      if (!riderStats.has(riderKey)) riderStats.set(riderKey, {
        key: riderKey, id: id || "", name: name || (id ? "Driver " + id : "Unidentified"),
        vehicle: normalizedVehicle(vehicle), count: 0, delivered: 0, mismatch: 0,
        currentTns: new Set(), towns: new Map()
      });
      const group = riderStats.get(riderKey);
      if (!group.id && id) group.id = id;
      if ((!group.name || group.name === "Unidentified") && name) group.name = name;
      if (group.vehicle === "UNKNOWN" && vehicle) group.vehicle = normalizedVehicle(vehicle);
      return group;
    };
    const ensureTown = (group, town) => {
      const townName = String(town || "").trim();
      if (!townName) return null;
      const townKey = norm(townName);
      if (!group.towns.has(townKey)) group.towns.set(townKey, {
        town: townName, scanned: 0, delivered: 0, mismatch: 0,
        currentTns: new Set()
      });
      return group.towns.get(townKey);
    };
    currentRows.filter(record => record.hasScanner).forEach(record => {
      const group = ensureRider(record.riderKey, record.actualId, record.actualName, record.vehicle);
      if (!group) return;
      group.count++;
      if (record.delivered) group.delivered++;
      if (record.comparison === "Mismatch") group.mismatch++;
      const town = ensureTown(group, record.town);
      if (town) {
        town.scanned++;
        if (record.delivered) town.delivered++;
        if (record.comparison === "Mismatch") town.mismatch++;
      }
    });
    historyRows.forEach(record => {
      const resolved = resolveOnholdAttribution({ tn: record.tn, event: record, date: record.onholdDate });
      const riderKey = resolved.riderKey || UNATTRIBUTED_RIDER_KEY;
      const name = resolved.riderName || "Unattributed OnHold";
      const group = ensureRider(riderKey, resolved.riderId, name, resolved.vehicle || record.vehicle);
      if (!group) return;
      ensureTown(group, record.town);
    });
    // Current OnHold is a live status. Attribute every current OnHold parcel from
    // its matching same-day OnHold event first, then from an actual scanner field.
    // Never substitute a planned town assignment; unknowns remain explicitly visible.
    currentRows.filter(record => record.currentOnhold).forEach(record => {
      const historical = findHistory(record.tn, record.row, record.date);
      const resolved = resolveOnholdAttribution({
        tn: record.tn, row: record.row, event: historical, date: record.date,
        actualId: record.actualId, actualName: record.actualName, hasScanner: record.hasScanner && !record.assignmentRecovered
      });
      const id = resolved.riderId;
      const name = resolved.riderName || "Unattributed OnHold";
      const riderKey = resolved.riderKey || UNATTRIBUTED_RIDER_KEY;
      const group = ensureRider(riderKey, id, name, resolved.vehicle || historical?.vehicle || record.vehicle);
      if (!group) return;
      const tnKey = key(record.tn);
      if (tnKey) group.currentTns.add(tnKey);
      const town = ensureTown(group, historical?.town || record.town);
      if (town && tnKey) town.currentTns.add(tnKey);
    });
    const riders = [...riderStats.values()].map(group => ({
      ...group, current: group.currentTns.size
    })).sort((a, b) => a.name.localeCompare(b.name, undefined, {sensitivity:"base"}) || a.key.localeCompare(b.key));
    const body = document.getElementById("actualScannedRiderBody");
    if (body) body.innerHTML = riders.length ? riders.map(rider => {
      const townRows = [...rider.towns.values()].sort((a, b) =>
        (b.scanned + b.currentTns.size) - (a.scanned + a.currentTns.size) || a.town.localeCompare(b.town));
      const townList = townRows.length
        ? '<div class="actual-scan-town-dropdown-list">' + townRows.map(town =>
          '<div class="actual-scan-town-dropdown-item"><div class="actual-scan-town-dropdown-name">' + esc(town.town) + '</div>' +
          '<strong>' + town.scanned.toLocaleString() + ' scanned parcels</strong>' +
          '<small>Delivered ' + town.delivered.toLocaleString() + ' · Current OnHold ' + town.currentTns.size.toLocaleString() + ' · Mismatch ' + town.mismatch.toLocaleString() + '</small></div>'
        ).join("") + '</div>'
        : '<div class="actual-scan-town-dropdown-empty">No town data for this rider.</div>';
      return '<tr class="actual-scan-rider-row' + (window.__actualScannedSelectedRider === rider.key ? ' is-selected' : '') + '" data-rider-key="' + esc(rider.key) + '">' +
        '<td><strong>' + esc(rider.name) + '</strong><small style="display:block;color:var(--muted);font-size:9px">' + esc(rider.id || "") + '</small></td>' +
        '<td>' + esc(rider.vehicle === "UNKNOWN" ? "Unknown" : rider.vehicle) + '</td>' +
        '<td class="num">' + rider.count.toLocaleString() + '</td><td class="num">' + rider.delivered.toLocaleString() + '</td>' +
        '<td class="num" title="Current OnHold">' + rider.current.toLocaleString() + '</td>' +
        '<td class="num">' + rider.mismatch.toLocaleString() + '</td>' +
        '<td><details class="actual-scan-town-dropdown"><summary>' + rider.towns.size.toLocaleString() + ' towns <span aria-hidden="true">▾</span></summary>' + townList + '</details></td></tr>';
    }).join("") : '<tr><td colspan="7" class="actual-scan-empty">No rider scan or OnHold history for these filters.</td></tr>';

    const actualRiderKeys = new Set(currentRows.filter(record => record.hasScanner).map(record => record.riderKey));
    // A matching OnHold event is also evidence of an actual rider scan, even
    // when the current parcel snapshot has no Driver ID / Driver Name fields.
    historyRows.forEach(record => {
      const riderKey = resolveOnholdAttribution({ tn: record.tn, event: record, date: record.onholdDate }).riderKey;
      if (riderKey) actualRiderKeys.add(riderKey);
    });
    currentRows.filter(record => record.currentOnhold).forEach(record => {
      const riderKey = record.onholdRiderKey || "";
      if (riderKey && riderKey !== UNATTRIBUTED_RIDER_KEY) actualRiderKeys.add(riderKey);
    });
    const actualRiders = riders.filter(rider => actualRiderKeys.has(rider.key));
    setNumber("actualScannedParcels", currentRows.filter(record => record.hasScanner).length);
    setNumber("actualScannedRiders", actualRiders.length);
    setNumber("actualScanned2WH", actualRiders.filter(rider => rider.vehicle === "2WH").length);
    setNumber("actualScanned3WH", actualRiders.filter(rider => rider.vehicle === "3WH").length);
    setNumber("actualScannedFlexi", actualRiders.filter(rider => rider.vehicle === "FLEXI").length);
    setNumber("actualScannedTotalOnhold", currentRows.filter(record => record.currentOnhold).length);
    const note = document.getElementById("actualScannedNote");
    if (note) {
      const currentOnholdRows = currentRows.filter(record => record.currentOnhold);
      const currentCount = currentOnholdRows.length;
      const attributedCurrentCount = currentOnholdRows.filter(record => !!record.onholdRiderKey).length;
      const unattributedCurrentCount = Math.max(0, currentCount - attributedCurrentCount);
      const historyCount = historyRows.length;
      const recoveredAssignmentCount = currentRows.filter(record => record.assignmentRecovered && record.hasScanner).length;
      const unattributedParcelCount = currentRows.filter(record => !record.hasScanner).length;
      note.textContent = currentRows.filter(record => record.hasScanner).length.toLocaleString() +
        ' current Assigned Today parcel(s) linked to a rider; ' + recoveredAssignmentCount.toLocaleString() +
        ' attributed from the shared Planning Board ledger. ' + currentCount.toLocaleString() + ' current OnHold (' +
        attributedCurrentCount.toLocaleString() + ' attributed and ' + unattributedCurrentCount.toLocaleString() +
        ' still unattributed). ' + historyCount.toLocaleString() +
        ' OnHold history event(s) in the selected filters. ' + unattributedParcelCount.toLocaleString() +
        ' Assigned Today parcel(s) still lack rider attribution. Rider mapping comes from Planning Board Assigned Today; it is not proof of a physical scan event.';
    }

    const selectedRider = filters.rider || window.__actualScannedSelectedRider || "";
    const detail = document.getElementById("actualScannedDetail");
    const detailBody = document.getElementById("actualScannedDetailBody");
    if (detailBody) detailBody.querySelectorAll("tr[data-history-event-row]").forEach(row => row.remove());
    const selectedHistory = historyRows.filter(record =>
      (resolveOnholdAttribution({ tn: record.tn, event: record, date: record.onholdDate }).riderKey || UNATTRIBUTED_RIDER_KEY) === selectedRider
    );
    if (detail && detailBody && selectedRider && selectedHistory.length) {
      detail.hidden = false;
      const rider = riderStats.get(selectedRider);
      const heading = document.getElementById("actualScannedDetailTitle");
      if (heading && rider) heading.textContent = rider.name + ' · ' + rider.current.toLocaleString() + ' Current OnHold';
      selectedHistory.forEach(record => {
        const row = document.createElement("tr");
        row.dataset.historyEventRow = "true";
        const resolved = resolveOnholdAttribution({ tn: record.tn, event: record, date: record.onholdDate });
        row.innerHTML = '<td>' + esc(record.orderId || "—") + '</td><td>' + esc(record.tn) + '</td><td>' + esc(record.town || "—") + '</td>' +
          '<td>Historical OnHold · ' + esc(record.onholdDate || "") + '</td><td>' + esc(resolved.riderName || "Unattributed OnHold") + '</td><td>—</td>' +
          '<td><span class="actual-scan-pill unplanned">' + esc(resolved.source) + '</span></td>';
        detailBody.appendChild(row);
      });
      const detailNote = document.getElementById("actualScannedDetailNote");
      if (detailNote) detailNote.textContent = 'Historical OnHold events are shown below the current parcel rows.';
    }


  }

  function patchedRender() {
    const currentManilaDay=todayManilaKey();
    if(lastDailyPruneDayKey&&lastDailyPruneDayKey!==currentManilaDay){
      runDailyActualScannedPrune().catch(error=>console.warn("BADOC Actual Scanned date-change cleanup:",error));
    }
    // Skip hidden-page work and coalesce bursts of cloud/data events into one frame.
    const actualPage = document.getElementById("actualScannedByRiders");
    if(!actualPage||!actualPage.classList.contains("active"))return;
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(()=>{
      renderQueued = false;
      const today = todayManilaKey();
      const dateSelect = document.getElementById("actualScanDate");
      if (lastRenderManilaDayKey && lastRenderManilaDayKey !== today && dateSelect) dateSelect.value = today;
      lastRenderManilaDayKey = today;
      const savedFilters = selectedFilters();
      if (!baseRender || !baseGetData || !historyReady) {
        if (baseRender) baseRender();
        return;
      }
      try {
        captureCurrentStateIfChanged();
        // Build the parcel cohort once. The base module stores the snapshot,
        // while this history renderer owns the DOM and avoids a duplicate paint.
        window.__badocActualScannedHistoryOwnsRender = true;
        baseRender();
        const snapshot = window.__badocActualScannedLastBuiltData;
        if (!snapshot) throw new Error("Actual Scanned parcel snapshot was not built.");
        const data = applyHistory(snapshot);
        refreshVisibleCounts(data, savedFilters);
        window.__badocActualScannedHistoryReady = true;
      } catch (error) {
        console.warn("BADOC Actual Scanned historical OnHold rendering failed:", error);
        window.__badocActualScannedHistoryOwnsRender = false;
        baseRender();
      } finally {
        window.__badocActualScannedHistoryOwnsRender = false;
      }
    });
  }

  // Capture OnHold evidence from the Planning Board Assigned Today export.
  // Rider attribution arrives through the shared cloud ledger event.
  window.addEventListener("message", event => {
    const message = event?.data;
    if (message?.type !== "BADOC_ASSIGNED_ONHOLD_TODAY_COMPLETE") return;
    captureRows(Array.isArray(window.__badocOnholdExportRows) ? window.__badocOnholdExportRows : []);
    captureRows(Array.isArray(message.onholdRows) ? message.onholdRows : []);
  }, true);
  window.addEventListener("badoc:parcel-data-updated", captureCurrentState);
  window.addEventListener("badoc:assigned-today-ledger-updated", function () {
    invalidateAssignedLedgerIndex();
    window.__badocRenderActualScannedByRiders?.();
    if(historyReady)refreshSharedHistoryFromCloud().catch(()=>{});
  });
  window.addEventListener("badoc:riders-data-updated", invalidateRiderRosterIndex);
  window.addEventListener("badoc:actual-scanned-onhold-history-updated", event => {
    mergeSharedHistoryRows(Array.isArray(event?.detail?.rows) ? event.detail.rows : [])
      .catch(error => console.warn("BADOC shared OnHold history merge:", error));
  });

  baseRender = window.__badocRenderActualScannedByRiders || null;
  baseGetData = window.__badocGetActualScannedByRidersData || null;
  if (baseGetData) {
    // Consolidated report contract: mirror the visible Actual Scanned by Riders
    // workload grouping, including current OnHold attribution and roster details.
    window.__badocGetActualScannedByRidersReportRows = async function () {
      // Refresh the dashboard's authoritative Redeliver TN set before building
      // the per-rider export. This keeps the report aligned with the dashboard card.
      if (typeof window.updateOperationProgress === "function") {
        window.updateOperationProgress();
      }
      const dashboardDetails = typeof window.__badocBuildDashboardParcelDetails === "function"
        ? window.__badocBuildDashboardParcelDetails()
        : window.__badocDashboardParcelDetails;
      const redeliveryRows = dashboardDetails?.redelivery?.rows;
      if (!Array.isArray(redeliveryRows)) {
        throw new Error("Dashboard Redeliver data is not ready. Sync SPX data and retry.");
      }
      const redeliveryTnKeys = new Set(
        redeliveryRows.map(row => key(row?.tn)).filter(Boolean)
      );
      await captureCurrentStateIfChanged();
      const snapshot = baseGetData();
      if (!snapshot || !Array.isArray(snapshot.records)) return [];
      const data = applyHistory(snapshot);
      const filters = selectedFilters();
      const currentRows = data.records.filter(record =>
        !record.historicalOnly && currentRowMatches(record, filters)
      );
      const historyRows = [...historyByKey.values()].filter(record =>
        historyRowMatches(record, filters)
      );
      const riderStats = new Map();
      const ensureRider = (riderKey, id, name, vehicle) => {
        if (!riderKey) return null;
        if (!riderStats.has(riderKey)) riderStats.set(riderKey, {
          key: riderKey, id: id || "",
          name: name || (id ? "Driver " + id : "Unidentified"),
          vehicle: normalizedVehicle(vehicle), count: 0, delivered: 0,
          currentTns: new Set(), redeliveryTns: new Set()
        });
        const group = riderStats.get(riderKey);
        if (!group.id && id) group.id = id;
        if ((!group.name || group.name === "Unidentified") && name) group.name = name;
        if (group.vehicle === "UNKNOWN" && vehicle) group.vehicle = normalizedVehicle(vehicle);
        return group;
      };

      currentRows.filter(record => record.hasScanner).forEach(record => {
        const group = ensureRider(record.riderKey, record.actualId, record.actualName, record.vehicle);
        if (!group) return;
        group.count++;
        if (record.delivered) group.delivered++;
      });
      // Attribute each unique Redeliver TN to the rider on the same
      // Assigned Today record used by this consolidated rider report.
      currentRows.forEach(record => {
        const tnKey = key(record.tn);
        if (!tnKey || !redeliveryTnKeys.has(tnKey) || !record.riderKey) return;
        const group = ensureRider(record.riderKey, record.actualId, record.actualName, record.vehicle);
        if (group) group.redeliveryTns.add(tnKey);
      });
      historyRows.forEach(record => {
        const resolved = resolveOnholdAttribution({ tn: record.tn, event: record, date: record.onholdDate });
        const riderKey = resolved.riderKey || UNATTRIBUTED_RIDER_KEY;
        ensureRider(riderKey, resolved.riderId, resolved.riderName || "Unattributed OnHold", resolved.vehicle || record.vehicle);
      });
      currentRows.filter(record => record.currentOnhold).forEach(record => {
        const historical = findHistory(record.tn, record.row, record.date);
        const resolved = resolveOnholdAttribution({
          tn: record.tn, row: record.row, event: historical, date: record.date,
          actualId: record.actualId, actualName: record.actualName,
          hasScanner: record.hasScanner && !record.assignmentRecovered
        });
        const riderKey = resolved.riderKey || UNATTRIBUTED_RIDER_KEY;
        const group = ensureRider(riderKey, resolved.riderId, resolved.riderName || "Unattributed OnHold", resolved.vehicle || historical?.vehicle || record.vehicle);
        if (group) {
          const tnKey = key(record.tn);
          if (tnKey) group.currentTns.add(tnKey);
        }
      });

      ensureRiderRosterIndex();
      const reportDate = filters.date && filters.date !== ALL_DATES_VALUE
        ? filters.date : todayManilaKey();
      return [...riderStats.values()]
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.key.localeCompare(b.key))
        .map(rider => {
          const roster = (rider.id && riderRosterById.get(key(rider.id))) ||
            (rider.name && riderRosterByName.get(key(rider.name))) || null;
          const rosterVehicle = riderVehicle(rider.id, rider.name, rider.vehicle);
          const dispatched = Number(rider.count || 0);
          const delivered = Number(rider.delivered || 0);
          const successRate = dispatched ? ((delivered / dispatched) * 100).toFixed(2) + "%" : "0.00%";
          return {
            "Date": reportDate,
            "Agency": consolidatedAgencyCode(roster?.["Agency"]),
            "Wheel Type": normalizedVehicle(rosterVehicle),
            "Rider ID": rider.id,
            "Rider Name": rider.name,
            "Dispatched": dispatched,
            "Delivered": delivered,
            "On-Hold": rider.currentTns.size,
            "Redeliver": rider.redeliveryTns.size,
            "Success Rate": successRate
          };
        });
    };

    window.__badocGetActualScannedByRidersData = function () {
      captureCurrentState();
      return applyHistory(baseGetData());
    };
  }
  if (baseRender) window.__badocRenderActualScannedByRiders = patchedRender;

  let lastDailyPruneDayKey="";
  let dailyPruneTimer=null;
  let dailyPruneRetryTimer=null;
  async function runDailyActualScannedPrune(){
    const today=todayManilaKey();
    if(lastDailyPruneDayKey===today)return {today,alreadyPruned:true};
    const results=await Promise.all([
      pruneLocalHistoryBeforeToday(today),
      (async()=>{
        const prune=window.__badocCloudPruneActualScannedPreviousDays;
        if(typeof prune!=="function")throw new Error("Shared Actual Scanned daily cleanup is not available yet.");
        return prune(today);
      })()
    ]);
    lastDailyPruneDayKey=today;
    window.__badocActualScannedDailyPrune={date:today,localRemoved:results[0],cloud:results[1],completedAt:Date.now()};
    window.__badocRenderActualScannedByRiders?.();
    return window.__badocActualScannedDailyPrune;
  }
  function scheduleDailyActualScannedPrune(){
    if(dailyPruneTimer)clearTimeout(dailyPruneTimer);
    const now=Date.now();
    // Manila does not observe daylight-saving time; calculate the next midnight
    // using UTC arithmetic shifted by the fixed +08:00 offset.
    const manilaNow=new Date(now+8*60*60*1000);
    const nextMidnightUtc=Date.UTC(manilaNow.getUTCFullYear(),manilaNow.getUTCMonth(),manilaNow.getUTCDate()+1)-8*60*60*1000;
    dailyPruneTimer=setTimeout(async()=>{
      try{await runDailyActualScannedPrune();}
      catch(error){
        console.warn("BADOC Actual Scanned daily cleanup will retry:",error);
        if(dailyPruneRetryTimer)clearTimeout(dailyPruneRetryTimer);
        dailyPruneRetryTimer=setTimeout(()=>runDailyActualScannedPrune().catch(e=>console.warn("BADOC Actual Scanned daily cleanup retry:",e)),60000);
      }finally{scheduleDailyActualScannedPrune();}
    },Math.max(1000,nextMidnightUtc-now+250));
  }
  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden&&lastDailyPruneDayKey!==todayManilaKey()){
      runDailyActualScannedPrune().catch(error=>console.warn("BADOC Actual Scanned date-change cleanup:",error));
    }
  });

  // Load history first, prune older dates in both local IndexedDB and shared cloud,
  // then capture only current-day evidence and keep today's records intact.
  loadHistory().then(async () => {
    try{await runDailyActualScannedPrune();}
    catch(error){
      console.warn("BADOC Actual Scanned daily cleanup could not finish yet:",error);
      if(dailyPruneRetryTimer)clearTimeout(dailyPruneRetryTimer);
      dailyPruneRetryTimer=setTimeout(()=>runDailyActualScannedPrune().catch(e=>console.warn("BADOC Actual Scanned daily cleanup retry:",e)),60000);
    }
    await captureCurrentState();
    // Migrate history captured by older builds from this device into the shared
    // cloud ledger. The cloud writer merges by date + TN, so this is idempotent.
    const pendingRows = localHistoryRowsPendingCloud();
    if (pendingRows.length) await queueCloudHistorySync(pendingRows);
  });
  Promise.resolve(window.__badocOnholdExportsReady).then(() => captureCurrentState()).catch(() => {});
  scheduleDailyActualScannedPrune();
})();
