// Firefox uses browser.*; Chrome fallback keeps the source portable.
const extApi = globalThis.browser || globalThis.chrome;
if (!extApi) throw new Error("WebExtensions API is unavailable.");

const SPX_ORIGIN = "https://spx.shopee.ph";
const ASSIGNMENT_TASK_EXPORT_PATH = "/spx_delivery/admin/assignment/assignment_task/export";
const ASSIGNMENT_TASK_EXPORT_BIZ_NAME = "delivery_mgt";
const ASSIGNMENT_TASK_EXPORT_NAME = "feeder_assignment_task";
const ASSIGNMENT_TASK_STATION_ID = 3061;
const TASK_LIST_PATH = "/spxdata/api/export_platform/export_task/list_for_portal";
const SIGNED_URL_PATH = "/spxdata/api/export_platform/export_task/get_signed_download_url";
const EXPORT_NAME = "inbound_to_from_spx";
const STATION_ID = 3061; // legacy Badoc fallback only; not used to validate hub-aware jobs
const VERSION = extApi.runtime.getManifest().version;
const BRIDGE_PROTOCOL_VERSION = "1";
const RIDER_EXPORT_PATH = "/api/driverservice/admin/driver/export";
const RIDER_TASK_LIST_PATH = "/spxdata/api/export_platform/export_task/list_for_portal";
const RIDER_EXPORT_NAME = "spx_driver";
const RIDER_EXPORT_BIZ_NAME = "driver";


const POLL_MS = 3000;
const ASSIGNMENT_TASK_MEDIA_ID_WAIT_MS = 30 * 1000;
const ASSIGNMENT_TASK_MEDIA_ID_POLL_MS = 4000;
const LINEHAUL_POLL_MS = 2000;
const MAX_WAIT_MS = 25 * 60 * 1000;
const FETCH_TIMEOUT_MS = 30000;
const PARCEL_ORDER_TRACKING_ROUTE = "#/orderTracking";
const PARCEL_EXPORT_NAME = "export_forward_order";
const PARCEL_EXPORT_BIZ_NAME = "fleet_order";
// Received Checking-only exports (kept separate from the host app's existing Parcel Count sync).
const PARCEL_SECONDARY_TRANSPORT_STATUS_ID = 36;
const PARCEL_SECONDARY_RETURN_STATUS_ID = 10;
const PARCEL_SECONDARY_TRANSPORT_STATUS_NAME = "SOC_LHTransported";
const PARCEL_SECONDARY_RETURN_STATUS_NAME = "Return_LMHub_Received";
const PARCEL_RETURN_EXPORT_PATH = "/api/admin/tracking/am_hub/return/export";
const PARCEL_STATION_ID = 3061; // legacy Badoc fallback only; not used to validate hub-aware jobs
const PARCEL_INBOUND_STATUS_IDS = [1, 882, 35, 34, 36, 15, 928, 918, 33, 9, 7, 8, 630, 49, 50];
const PARCEL_INBOUND_STATUS_SET = new Set(PARCEL_INBOUND_STATUS_IDS.map(String));
const PARCEL_NATIVE_WAIT_MS = 60000;

// Direct native Forward Order export API.
// This replaces the fragile Order Tracking Export dialog automation for
// Parcel Count inbound sync. The request is the same native endpoint captured
// from SPX's own Forward Order export flow.
const PARCEL_FORWARD_EXPORT_PATH = "/api/admin/tracking/am_hub/forward/export";
const PARCEL_FORWARD_STATUS_NAMES = [
  "LMHub_Received",
  "LMHub_Assigning",
  "LMHub_Assigned",
  "SOC_LHArrived",
  "SOC_LHPacked",
  "SOC_LHPacking",
  "SOC_LHTransported",
  "SOC_LHTransporting",
  "SOC_LHUnloaded",
  "SOC_LHUnloading",
  "SOC_Packed",
  "SOC_Packing",
  "SOC_PendingReceive",
  "SOC_Received",
  "SOC_Staging"
];
const PARCEL_FORWARD_EXPORT_LOOKBACK_DAYS = 14;

// Direct native Forward Order export for today's Filtered Assigned
// Delivering / Delivered / OnHold population.
const PARCEL_DELIVERY_STATUS_IDS = [4, 2, 5];
const PARCEL_DELIVERY_STATUS_NAMES = ["Delivered", "Delivering", "OnHold"];
const PARCEL_DELIVERY_LOOKBACK_DAYS = 14;
const PARCEL_DELIVERY_STATION_ID = 3061; // legacy Badoc fallback only; not used to validate hub-aware jobs

// Current native SPX Inbound -> TO List export endpoint captured from
// the authenticated SPX page. The previous /api/instation/... route now
// returns the SPA HTML shell instead of the export JSON.
const LINEHAUL_EXPORT_PATH = "/api/in-station/receive/to/export";
const LINEHAUL_FORMAT_CONDITION = "Status=Pending Receive;Operator=All";
const LINEHAUL_STATION_ID = 3061; // legacy Badoc fallback only; not used to validate hub-aware jobs
const LINEHAUL_BIZ_NAME = "instation";
const LINEHAUL_EXPORT_NAME = "inbound_to_from_spx";

// SPX's current native request includes these request-security headers.
// They can rotate with the authenticated browser session, so the captured
// values are used as a fallback rather than being treated as permanent API
// credentials. Cookie-derived values are preferred when available.
const LINEHAUL_CAPTURED_HEADERS = {
  "PG-I": "ncZVlzAW7OdXd+GiOQFJwNfieqVj6a5NTeowDIjPJ8FvkQn8ZVIKnWHbAWmWKSzLGM1K16QE+zkGcwrRskQ=",
  "X-CSRFToken": "1dfd58cfabd4476eb07678cd79d99b2e",
  "x-sap-ri": "8282c36afb1f978f0a5a3b330101f1fe7cbf75952de0992d73e4",
  "app": "FMS Portal",
  "device-id": "3364e655404ce13752579f775532ac7f",
  "x-sap-sec": "p9qbfo5imzAjyzAjzRAwyzzjzRAjyzzjyzAfyzAjczXjyjRiyzAzyzAjQC/Eh55jyzA6yAAjbzXjylAbDsxav28gr8sidNCFtWh9EUBP5qPMrQzAVEjxGHv12IhJyWLShjOYuyUSKJCnqMXW371eYH3I27gCUJ6yCfNuhP3L2wbsKIKIeTuYvdopbwvC1Psh80LdSKjXL+MAdv1qc/XWRzcllN820mOjcrDf/4PdwO6681mrblU9ei8DugeQoH3XPOo9QnKjwk0Kh/Ndo4806oZBMyOo7HC2/xS1vM5+J2cGqqvr9oRYGCXztSPKv9XJGKd1dp9uQ3t12N9Zipy8iWOaqBRmdwjYw4uTnfiSB2KBRUFh1AvJtZYmCifx3eFSKUOd5MMRti3Qqh7/ik8wLPEF094xNCG8uwEL+Pt2ccSZTZ+TyK6R2MWqnDxxt3ZpHNZH6anQWAepyol8HwyzAjVQa+YguPwQwjyzAjJCKEh55jyzAVyzAjjzAjyYQFX3uBfFtbbS2fGhePfJfBhTnolzAjyla+Y8jrwM1ByzAjyC=="
};


const badocPorts = new Set();
// Allow only the compatible Sync All exports to overlap: Received, Assigned Today,
// and First Mile start together; Linehaul may join after Received finishes.
// Other SPX jobs remain mutually exclusive to avoid tab/API collisions.
const activeJobs = new Map();
const PARALLEL_JOB_ALLOWLIST = {
  "parcel-inbound": new Set(["parcel-delivery", "parcel-secondary", "first-mile-orders", "first-mile-tasks", "linehaul", "assigned-onhold-today"]),
  "parcel-delivery": new Set(["parcel-inbound", "parcel-secondary", "first-mile-orders", "first-mile-tasks", "linehaul"]),
  "parcel-secondary": new Set(["parcel-inbound", "parcel-delivery", "first-mile-orders", "first-mile-tasks", "linehaul"]),
  "first-mile-orders": new Set(["parcel-inbound", "parcel-delivery", "parcel-secondary", "first-mile-tasks", "linehaul", "assigned-onhold-today"]),
  "first-mile-tasks": new Set(["parcel-inbound", "parcel-delivery", "parcel-secondary", "first-mile-orders", "linehaul", "assigned-onhold-today"]),
  "linehaul": new Set(["parcel-inbound", "parcel-delivery", "parcel-secondary", "first-mile-orders", "first-mile-tasks", "assigned-onhold-today"]),
  "assigned-onhold-today": new Set(["parcel-inbound", "first-mile-orders", "first-mile-tasks", "linehaul"])
};

function sendToPort(port, type, data = {}) {
  if (!port) return false;
  try {
    port.postMessage({ type, ...data });
    return true;
  } catch {
    return false;
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function canStartActiveJob(kind, ownerPort) {
  if (activeJobs.has(kind)) return false;
  const running = [...activeJobs.values()];
  if (!running.length) return true;
  const allowed = PARALLEL_JOB_ALLOWLIST[kind];
  return !!allowed && running.every(job => job.ownerPort === ownerPort && allowed.has(job.kind));
}

function reserveActiveJob(kind, ownerPort, extra = {}) {
  if (!canStartActiveJob(kind, ownerPort)) return null;
  const job = { kind, ownerPort, startedAt: 0, spxTabId: null, cancelled: false, ...extra };
  activeJobs.set(kind, job);
  return job;
}

function releaseActiveJob(job) {
  if (job && activeJobs.get(job.kind) === job) activeJobs.delete(job.kind);
}

function sendToBadoc(type, data = {}) {
  // Compatible parallel jobs are required to come from the same BADOC page.
  // Keep all progress/import results attached to that page, not other tabs.
  const owners = [...new Set([...activeJobs.values()].map(job => job.ownerPort).filter(Boolean))];
  if (owners.length === 1) return sendToPort(owners[0], type, data);
  if (owners.length > 1) return owners.reduce((sent, port) => sendToPort(port, type, data) || sent, false);
  let sent = false;
  for (const port of badocPorts) {
    if (sendToPort(port, type, data)) sent = true;
  }
  return sent;
}

function progress(message, extra = {}) {
  const phase = String(extra.phase || "");
  const kind = extra.kind || (phase.startsWith("parcel-delivery") ? "parcel-delivery" :
    phase.startsWith("parcel-") ? "parcel-inbound" :
    phase.startsWith("linehaul") ? "linehaul" : undefined);
  sendToBadoc("BADOC_SPX_PROGRESS", { message, ...extra, ...(kind ? { kind } : {}) });
}

function riderProgress(message, extra = {}) {
  sendToBadoc("BADOC_SPX_RIDER_PROGRESS", { message, ...extra, kind: "riders" });
}


async function withTimeout(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)} seconds.`)), ms);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSpxFromLoggedInTab(url, init = {}) {
  const tabs = await extApi.tabs.query({ url: SPX_ORIGIN + "/*" });
  const tab = tabs
    .filter(item => Number.isInteger(item?.id))
    .sort((a, b) => Number(b.lastAccessed || 0) - Number(a.lastAccessed || 0))[0];
  if (!tab?.id) {
    throw new Error("No SPX tab is open in Firefox. Open the SPX FMS Portal, sign in, and retry.");
  }

  const requestInit = {
    method: String(init.method || "GET"),
    headers: {
      "Accept": "application/json, text/plain, */*",
      ...(init.headers || {})
    },
    ...(init.body !== undefined ? { body: init.body } : {})
  };

  const injected = await extApi.scripting.executeScript({
    target: { tabId: tab.id },
    world: "MAIN",
    args: [String(url), requestInit],
    func: async (requestUrl, options) => {
      const response = await window.fetch(requestUrl, {
        ...options,
        credentials: "include",
        cache: "no-store",
        redirect: "follow"
      });
      return {
        status: response.status,
        ok: response.ok,
        contentType: response.headers.get("content-type") || "",
        contentDisposition: response.headers.get("content-disposition") || "",
        text: await response.text()
      };
    }
  });

  const response = injected?.[0]?.result;
  if (!response || typeof response.text !== "string") {
    throw new Error("Firefox did not return the SPX page request result. Reload the SPX tab and retry.");
  }
  return response;
}

async function extensionFetchText(url, init = {}) {
  let isSpxOrigin = false;
  try { isSpxOrigin = new URL(url).origin === SPX_ORIGIN; } catch {}
  if (isSpxOrigin) {
    return await withTimeout(
      fetchSpxFromLoggedInTab(url, init),
      FETCH_TIMEOUT_MS,
      "SPX page request"
    );
  }

  return await withTimeout(
    fetch(url, {
      credentials: "include",
      cache: "no-store",
      redirect: "follow",
      ...init,
      headers: {
        "Accept": "application/json, text/plain, */*",
        "Cache-Control": "no-cache",
        "Pragma": "no-cache",
        ...(init.headers || {})
      }
    }),
    FETCH_TIMEOUT_MS,
    "SPX request"
  ).then(async response => {
    const text = await response.text();
    return {
      status: response.status,
      ok: response.ok,
      contentType: response.headers.get("content-type") || "",
      contentDisposition: response.headers.get("content-disposition") || "",
      text
    };
  });
}

function parseJsonResponse(label, response) {
  const raw = String(response?.text || "");
  try {
    return JSON.parse(raw);
  } catch {
    const preview = raw.replace(/\s+/g, " ").slice(0, 260);
    if (/<!doctype|<html/i.test(preview)) {
      throw new Error(`${label}: SPX returned the web app HTML instead of JSON (HTTP ${response?.status || 0}).`);
    }
    throw new Error(`${label}: SPX returned non-JSON data (HTTP ${response?.status || 0}, ${response?.contentType || "unknown"}).`);
  }
}

function getExportTaskId(task, depth = 0) {
  if (task == null || depth > 4) return 0;
  if (Array.isArray(task)) { for (const item of task) { const id = getExportTaskId(item, depth + 1); if (id) return id; } return 0; }
  if (typeof task !== "object") return 0;
  for (const key of ["task_id", "taskId", "export_task_id", "exportTaskId", "id"]) {
    const id = Number(task[key] || 0); if (Number.isFinite(id) && id > 0) return id;
  }
  for (const key of ["task", "export_task", "exportTask", "data", "result"]) { const id = getExportTaskId(task[key], depth + 1); if (id) return id; }
  return 0;
}
function findExportTaskRows(value, depth = 0) {
  if (value == null || depth > 6) return null;
  if (Array.isArray(value)) {
    if (value.some(item => getExportTaskId(item) > 0)) return value;
    for (const item of value) { const nested = findExportTaskRows(item, depth + 1); if (nested) return nested; }
    return null;
  }
  if (typeof value !== "object") return null;
  const entries = Object.entries(value).sort(([a], [b]) => {
    const score = key => /task/i.test(key) ? 0 : /list|record|result|data/i.test(key) ? 1 : 2;
    return score(a) - score(b);
  });
  for (const [, child] of entries) { const nested = findExportTaskRows(child, depth + 1); if (nested) return nested; }
  return null;
}
async function listTasks(startSec, source = "", page = 1, omitStartTime = false, taskId = 0) {
  const sourceParam = source ? `&source=${encodeURIComponent(source)}` : "";
  const startParam = omitStartTime ? "" : `start_time=${encodeURIComponent(startSec)}&`;
  const taskIdParam = taskId ? `&task_ids=${encodeURIComponent(taskId)}` : "";
  const url = `${SPX_ORIGIN}${TASK_LIST_PATH}?${startParam}count=100&pageno=${Math.max(1, Number(page) || 1)}${sourceParam}${taskIdParam}`;
  const response = await extensionFetchText(url);
  const json = parseJsonResponse("SPX export task list", response);
  if (Number(json?.retcode) !== 0) throw new Error(json?.message || "SPX task list request failed.");
  const known = [json?.data?.task_list,json?.data?.list,json?.data?.tasks,json?.task_list,json?.list,json?.tasks,Array.isArray(json?.data)?json.data:null].filter(Array.isArray);
  const populated = known.find(rows => rows.length && rows.some(row => getExportTaskId(row) > 0));
  if (populated) return populated;
  const nested = findExportTaskRows(json?.data) || findExportTaskRows(json);
  if (nested) return nested;
  return known[0] || [];
}

async function getSignedDownloadUrl(taskId, preferredSource = "fms", mediaId = "") {
  let lastError = "";
  const media = String(mediaId || "").trim();
  const sources = [...new Set([preferredSource, "fms", "fm", ""])];
  for (const source of sources) {
    const params = new URLSearchParams();
    if (source) params.set("source", source);
    params.set("task_id", String(taskId));
    if (media) params.set("media_id", media);
    try {
      const response = await extensionFetchText(`${SPX_ORIGIN}${SIGNED_URL_PATH}?${params.toString()}`);
      const json = parseJsonResponse("SPX signed download URL", response);
      if (Number(json?.retcode) !== 0) { lastError = json?.message || "SPX did not return a signed download URL."; continue; }
      const url = String(json?.data?.download_url || json?.data?.url || json?.download_url || "").trim();
      if (url) return url;
      lastError = `SPX returned no signed download URL for the ${source || "default"} queue.`;
    } catch (error) { lastError = error?.message || String(error); }
  }
  throw new Error(lastError || "SPX did not return a signed download URL.");
}

function fileNameFromSignedUrl(signedUrl) {
  let fallback = "inbound_to_from_spx.csv";
  try {
    const u = new URL(signedUrl);
    const disposition = u.searchParams.get("response-content-disposition") || "";
    const match = disposition.match(/filename(?:\*)?=(?:UTF-8''|\"?)([^;\r\n\"]+)/i);
    if (match?.[1]) return decodeURIComponent(match[1].trim());
  } catch {}
  return fallback;
}

async function downloadCsv(signedUrl) {
  const response = await extensionFetchText(signedUrl, {
    headers: { "Accept": "text/csv,text/plain,*/*" }
  });
  if (!response.ok) {
    throw new Error(`CSV download failed (HTTP ${response.status}).`);
  }
  const text = String(response.text || "").replace(/^\uFEFF/, "");
  if (!text.trim()) throw new Error("SPX returned an empty CSV file.");
  return {
    text,
    fileName: fileNameFromSignedUrl(signedUrl)
  };
}


function parseAssignedExportCsvRows(source) {
  const input = String(source || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
      continue;
    }
    if (ch === '"' && field.length === 0) quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      row.push(field);
      if (row.some(value => String(value).trim())) rows.push(row);
      row = []; field = "";
      if (ch === "\r" && input[i + 1] === "\n") i++;
    } else field += ch;
  }
  if (field.length || row.length) {
    row.push(field);
    if (row.some(value => String(value).trim())) rows.push(row);
  }
  return rows;
}

function extractAssignedParcelOidsFromRows(headers, rows) {
  const normalizedHeaders = (Array.isArray(headers) ? headers : [])
    .map(value => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""));
  const orderIdColumns = normalizedHeaders
    .map((header, index) => ({ header, index }))
    .filter(item => /^(oid|orderid|orderno|ordernumber|ordersn|shipmentid|shipmentno)$/.test(item.header))
    .map(item => item.index);
  const oidPattern = /^(?:PH|SPEPH)[A-Z0-9]{8,}$/i;
  const found = new Set();
  const addValues = values => {
    for (const raw of values) {
      const value = String(raw ?? "").trim().replace(/\s+/g, "").toUpperCase();
      if (oidPattern.test(value)) found.add(value);
    }
  };
  for (const row of (Array.isArray(rows) ? rows : [])) {
    if (orderIdColumns.length) addValues(orderIdColumns.map(index => row[index]));
    else addValues(row);
  }
  if (!found.size && orderIdColumns.length) {
    for (const row of rows) addValues(row);
  }
  return [...found];
}

function normalizeAssignedExportHeader(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findAssignedExportColumn(headers, aliases) {
  const wanted = new Set(aliases.map(normalizeAssignedExportHeader));
  return (Array.isArray(headers) ? headers : []).findIndex(header =>
    wanted.has(normalizeAssignedExportHeader(header))
  );
}

function philippineDateKey(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/^\d{10}$/.test(raw) || /^\d{13}$/.test(raw)) {
    const millis = raw.length === 10 ? Number(raw) * 1000 : Number(raw);
    const date = new Date(millis);
    if (!Number.isFinite(date.getTime())) return "";
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(date);
    const part = type => parts.find(item => item.type === type)?.value || "";
    return part("year") + "-" + part("month") + "-" + part("day");
  }

  const iso = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) return iso[1];

  const slash = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (slash) {
    const first = Number(slash[1]), second = Number(slash[2]), year = Number(slash[3]);
    const month = first > 12 ? second : first;
    const day = first > 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
    }
  }

  const parsed = new Date(raw);
  if (!Number.isFinite(parsed.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(parsed);
  const part = type => parts.find(item => item.type === type)?.value || "";
  return part("year") + "-" + part("month") + "-" + part("day");
}

function filterAssignedTodayExportRows(extracted, todayDate, label, rangeCreatedStartDate, includeCreatedDate = true) {
  const headers = Array.isArray(extracted?.headers) ? extracted.headers : [];
  const rows = Array.isArray(extracted?.rows) ? extracted.rows : [];
  const stationIndex = findAssignedExportColumn(headers, [
    "current station", "current station name", "current hub", "current hub name"
  ]);
  const assignedTimeIndex = findAssignedExportColumn(headers, [
    "assigned time", "assigned datetime", "assign time", "assignment time", "assigned at",
    "assigned date", "assign date", "assignment date", "assignment datetime",
    "pick up time", "pickup time", "pick up datetime", "pickup datetime"
  ]);
  const createdDateIndex = includeCreatedDate ? findAssignedExportColumn(headers, [
    "created date", "create date", "order created date", "order create date",
    "created time", "create time", "order created time", "order create time",
    "ctime", "order time"
  ]) : -1;
  const missing = [];
  if (stationIndex < 0) missing.push("Current Station");
  if (missing.length) throw new Error(label + " CSV is missing required filter column(s): " + missing.join(", ") + ".");
  const assignedTimeFilterSource = assignedTimeIndex >= 0 ? "CSV column" : "SPX export request";
  const createdDateFilterSource = !includeCreatedDate ? "Not applied" : (createdDateIndex >= 0 ? "CSV column" : "SPX export request");
  const kept = [];
  const excluded = { otherStation: 0, otherAssignedDate: 0, otherCreatedDate: 0 };
  for (const row of rows) {
    const station = String(row[stationIndex] ?? "").trim().toLowerCase().replace(/\\s+/g, " ");
    if (!station.includes("badoc hub")) { excluded.otherStation++; continue; }
    if (assignedTimeIndex >= 0 && philippineDateKey(row[assignedTimeIndex]) !== todayDate) {
      excluded.otherAssignedDate++; continue;
    }
    if (includeCreatedDate && createdDateIndex >= 0) {
      const createdDate = philippineDateKey(row[createdDateIndex]);
      if (!createdDate || createdDate < rangeCreatedStartDate || createdDate > todayDate) {
        excluded.otherCreatedDate++; continue;
      }
    }
    // These Forward/Return files are On-Hold snapshots. Preserve their status
    // as exported: it may have changed since the parcel was put On-Hold, and
    // the export record must supersede the older uploaded Parcel Count row.
    kept.push(row);
  }
  return {
    headers, rows: kept, rowCount: kept.length, rawRowCount: rows.length,
    oids: extractAssignedParcelOidsFromRows(headers, kept), excluded,
    assignedTimeFilterSource, createdDateFilterSource
  };
}

function extractAssignedParcelOids(csvText) {
  const rows = parseAssignedExportCsvRows(csvText);
  if (!rows.length) throw new Error("SPX returned an empty parcel export.");
  const headers = rows[0].map(value => String(value ?? "").trim());
  const dataRows = rows.slice(1).map(row => row.map(value => String(value ?? "")));
  return {
    oids: extractAssignedParcelOidsFromRows(headers, dataRows),
    rowCount: dataRows.length,
    headers,
    rows: dataRows
  };
}

async function waitForAssignedTodayExportTask(taskId, startSec, job, label) {
  const deadline = Date.now() + 4 * 60 * 1000, sources = ["fms", "fm", ""];
  let lastStatus = null, lastQueue = null, lastMessageAt = 0, lastWideScanAt = 0, lastTaskPreview = "", lookupErrors = [];
  const locate = results => {
    for (const result of results) {
      if (result.status !== "fulfilled") continue;
      const task = (result.value || []).find(item => getExportTaskId(item) === Number(taskId));
      if (task) return { task, source: result.source };
    }
    return null;
  };
  while (Date.now() < deadline) {
    if (job.cancelled) throw new Error("Assigned Parcels Today export cancelled.");
    const exactRaw = await Promise.allSettled(sources.map(source => listTasks(startSec, source, 1, false, taskId)));
    const exact = exactRaw.map((result,index)=>({...result,source:sources[index]}));
    lookupErrors = exact.filter(r=>r.status==="rejected").map(r=>r.reason?.message||"task lookup failed");
    let located = locate(exact);
    if (!located && Date.now()-lastWideScanAt >= 12000) {
      lastWideScanAt=Date.now();
      const firstRaw=await Promise.allSettled(sources.map(source=>listTasks(startSec,source,1,false,0)));
      const first=firstRaw.map((result,index)=>({...result,source:sources[index]}));
      for (const result of first) {
        if(result.status!=="fulfilled"){lookupErrors.push(result.reason?.message||"unfiltered scan failed");continue;}
        let rows=result.value||[];
        let task=rows.find(item=>getExportTaskId(item)===Number(taskId));
        if(task){located={task,source:result.source};break;}
        lastTaskPreview=rows.slice(0,8).map(item=>"#"+(getExportTaskId(item)||"?")+" status "+String(item?.export_status??item?.status??"?")).join(" | ");
        for(let page=2;rows.length>=100&&page<=5;page++){
          try{rows=await listTasks(startSec,result.source,page,false,0);task=rows.find(item=>getExportTaskId(item)===Number(taskId));if(task){located={task,source:result.source};break;}}
          catch(error){lookupErrors.push(error?.message||String(error));break;}
        }
        if(located)break;
      }
    }
    if(!located && Date.now()-lastWideScanAt<3500){
      const raw=await Promise.allSettled(sources.map(source=>listTasks(0,source,1,true,taskId)));
      const results=raw.map((result,index)=>({...result,source:sources[index]}));
      located=locate(results);
      for(const r of results)if(r.status==="rejected")lookupErrors.push(r.reason?.message||"unbounded lookup failed");
    }
    let message="";
    if(located?.task){
      const task=located.task, raw=task?.export_status??task?.status??task?.task_status??"";
      const status=Number(raw), statusText=String(raw).trim().toLowerCase(), queue=String(task?.queue_position||"");
      const complete=status===2||/^(complete|completed|success|succeeded|finished)$/.test(statusText);
      const failed=status===3||/^(failed|failure|error|cancelled|canceled)$/.test(statusText)||!!task?.failed_reason;
      if(complete)return {task,source:located.source};
      if(failed)throw new Error(task?.failed_reason||(label+" SPX export task "+taskId+" failed ("+(statusText||status)+")."));
      const elapsed=Math.floor((Date.now()-job.startedAt)/1000);
      message=label+" export task "+taskId+" is processing"+(queue?" · queue "+queue:"")+" · "+(located.source||"default")+" queue · elapsed "+String(Math.floor(elapsed/60)).padStart(2,"0")+":"+String(elapsed%60).padStart(2,"0")+"…";
      if(status!==lastStatus||queue!==lastQueue||Date.now()-lastMessageAt>=5000){lastStatus=status;lastQueue=queue;lastMessageAt=Date.now();}else message="";
    }else{
      const elapsed=Math.floor((Date.now()-job.startedAt)/1000);
      message="SPX accepted "+label+" task "+taskId+"; searching FMS, FM, and default queues (including unfiltered task rows) · elapsed "+String(Math.floor(elapsed/60)).padStart(2,"0")+":"+String(elapsed%60).padStart(2,"0")+"…";
      if(Date.now()-lastMessageAt<5000)message="";else lastMessageAt=Date.now();
    }
    if(message){if(job.kind==="finance-spx-export")sendToPort(job.ownerPort,"BADOC_SPX_FINANCE_PROGRESS",{taskId,message});else{progress(message,{phase:"pod-assigned-task",kind:job.kind,taskId,source:label});notifyPodCheckerAssignedProgress(message);}}
    await sleep(4000);
  }
  const diagnostic=lastStatus!==null?" Last task status: "+String(lastStatus)+(lastQueue?", queue "+lastQueue:"")+".":" The task ID was not found in returned task rows."+(lastTaskPreview?" Recent task rows: "+lastTaskPreview+".":"");
  const errors=lookupErrors.length?" Lookup errors: "+[...new Set(lookupErrors)].slice(0,3).join("; ")+".":"";
  throw new Error(label+" task "+taskId+" was accepted by SPX but did not become downloadable within 4 minutes."+diagnostic+errors+" Open the SPX export task monitor to confirm its state.");
}

async function runAssignedTodayExportSource({ endpoint, label, range, job, isForward = false, includeCreatedDate = true }) {
  // Match the FMS Order Export dialog: Assigned Time is today's date filter.
  // SPX maps its visible Assigned Time control to pick_up_time; leave On Hold Time unrestricted.
  // Created Date is optional: Planning Board Assigned Today omits it; POD/POOH Checker keeps it.
  // Request all statuses so the Planning Board can classify the latest exported status.
  const body = {
    bulky_type: "1,0,2",
    ...(includeCreatedDate ? {
      ctime: String(range.createdStartSec) + "," + String(range.assignedEndSec)
    } : {}),
    pick_up_time: String(range.assignedStartSec) + "," + String(range.assignedEndSec),
    format_condition:
      "Current Station= Badoc Hub; " +
      "Assigned Time= " + range.todayDate + " 00:00:00," + range.todayDate + " 23:59:59; " +
      (includeCreatedDate ? "Created Date= " + range.createdStartDate + " 00:00:00," + range.todayDate + " 23:59:59; " : "") +
      "Bulky Type= Bulky,N/A,Non-Bulky; " +
      "Driver= All"
  };

  progress("Submitting SPX " + label + " export for " + range.todayDate +
    " (Current Station: Badoc Hub; Assigned Time: today; " +
    (includeCreatedDate ? "Created Date: last 14 days; " : "no Created Date restriction; ") +
    "preserving exported statuses)…", {
    phase: "pod-assigned-today-export", kind: job.kind, source: label,
    dateStart: range.todayDate, dateEnd: range.todayDate,
    currentStation: "Badoc Hub", assignedDate: range.todayDate,
    includeCreatedDate,
    createdDateStart: includeCreatedDate ? range.createdStartDate : null,
    createdDateEnd: includeCreatedDate ? range.todayDate : null,
    preservedExportStatuses: true
  });

  const response = await extensionFetchText(SPX_ORIGIN + endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json, text/plain, */*" },
    body: JSON.stringify(body)
  });
  const json = parseJsonResponse("SPX " + label + " export", response);
  if (!response.ok || Number(json?.retcode) !== 0) {
    throw new Error(label + " export request failed: " +
      (json?.message || "SPX export failed (HTTP " + response.status + ")."));
  }

  const taskId = Number(json?.data?.task_id || json?.task_id || 0);
  if (!taskId) throw new Error("SPX accepted the " + label + " export request but returned no task ID.");

  const waitStartSec = Math.max(0, Math.floor((job.startedAt - 10 * 60 * 1000) / 1000));
  const completedInfo = await waitForAssignedTodayExportTask(taskId, waitStartSec, job, label);
  const completed = completedInfo.task;

  if (isForward) {
    if (String(completed?.export_name || "") !== PARCEL_EXPORT_NAME ||
        String(completed?.biz_name || "") !== PARCEL_EXPORT_BIZ_NAME) {
      throw new Error("The completed SPX task is not a Forward Order export.");
    }
  } else if (Number(completed?.station_id || 0) !== PARCEL_STATION_ID) {
    throw new Error("The Return Order export task station did not match BADOC HUB.");
  }

  progress("SPX " + label + " task " + taskId + " is complete. Downloading the CSV…", {
    phase: "pod-assigned-today-download", kind: job.kind, source: label, taskId
  });
  const signedUrl = await getSignedDownloadUrl(taskId, completedInfo.source);
  const csv = await downloadCsv(signedUrl);
  const raw = extractAssignedParcelOids(csv.text);
  const filtered = filterAssignedTodayExportRows(raw, range.todayDate, label, range.createdStartDate, includeCreatedDate);
  return {
    taskId,
    rowCount: filtered.rowCount,
    rawRowCount: filtered.rawRowCount,
    oids: filtered.oids,
    headers: filtered.headers,
    rows: filtered.rows,
    excluded: filtered.excluded,
    assignedTimeFilterSource: filtered.assignedTimeFilterSource,
    createdDateFilterSource: filtered.createdDateFilterSource,
    fileName: csv.fileName
  };
}

async function exportAssignedParcelsTodayFromSpx(jobOverride = null, options = {}) {
  const range = parcelDeliveryDateRange();
  const job = jobOverride || { kind: "pod-assigned-today", startedAt: Date.now(), cancelled: false };
  const includeCreatedDate = options?.includeCreatedDate !== false;

  // Keep the two SPX export types separate, then merge their OIDs below.
  // Run sequentially to follow the established SPX export-task handling flow.
  const forward = await runAssignedTodayExportSource({
    endpoint: PARCEL_FORWARD_EXPORT_PATH,
    label: "Forward Order",
    range,
    job,
    isForward: true,
    includeCreatedDate
  });
  const returned = await runAssignedTodayExportSource({
    endpoint: PARCEL_RETURN_EXPORT_PATH,
    label: "Return Order",
    range,
    job,
    isForward: false,
    includeCreatedDate
  });

  const onholdByTn = new Map();
  const collectOnholdRows = source => {
    const tnIndex = findAssignedExportColumn(source?.headers || [], [
      "SPX TN", "SLS Tracking Number", "SPX Tracking Number", "Tracking Number",
      "SPX TN/Tracking Number", "SPX Tracking No", "SLS Tracking No"
    ]);
    if (tnIndex < 0) throw new Error(source?.source + " export is missing the SPX Tracking Number column; cannot safely deduplicate On-Hold records.");
    (source?.rows || []).forEach(row => {
      const tn = String(row[tnIndex] ?? "").trim().toUpperCase();
      const key = tn.replace(/[\\s\\-_.]/g, "");
      if (key) onholdByTn.set(key, { ...Object.fromEntries((source.headers || []).map((h,i)=>[h,row[i] ?? ""])), _onholdExportSource: source === returned ? "Return Order" : "Forward Order" });
    });
  };
  collectOnholdRows(forward);
  collectOnholdRows(returned);
  const onholdRows = [...onholdByTn.values()];
  const oids = [...new Set([...forward.oids, ...returned.oids])];
  return {
    ok: true,
    todayDate: range.todayDate,
    taskId: forward.taskId,
    forwardTaskId: forward.taskId,
    returnTaskId: returned.taskId,
    forwardRowCount: forward.rowCount,
    returnRowCount: returned.rowCount,
    forwardRawRowCount: forward.rawRowCount,
    returnRawRowCount: returned.rawRowCount,
    filterCriteria: {
      currentStation: "Badoc Hub",
      assignedDate: range.todayDate,
      includeCreatedDate,
      ...(includeCreatedDate ? {
        createdDateStart: range.createdStartDate,
        createdDateEnd: range.todayDate
      } : {}),
      excludedStatuses: ["all exported statuses"]
    },
    forwardOidCount: forward.oids.length,
    returnOidCount: returned.oids.length,
    duplicateCount: forward.oids.length + returned.oids.length - oids.length,
    oids,
    onholdRows,
    downloadedData: [
      { source: "Forward Order", headers: forward.headers, rows: forward.rows, rawRowCount: forward.rawRowCount, excluded: forward.excluded, assignedTimeFilterSource: forward.assignedTimeFilterSource },
      { source: "Return Order", headers: returned.headers, rows: returned.rows, rawRowCount: returned.rawRowCount, excluded: returned.excluded, assignedTimeFilterSource: returned.assignedTimeFilterSource }],
    fileName: "Forward_and_Return_Assigned_Today.csv"
  };
}

async function exportOnHoldOidsFromSpx(jobOverride = null) {
  const job = jobOverride || {
    kind: "pod-checker-onhold",
    startedAt: Date.now(),
    cancelled: false,
    trackingStatus: "5"
  };
  job.trackingStatus = "5";

  // SPX requires both time-range parameters for a Forward Order export.
  // Use epoch → now so the request does not restrict current OnHold parcels
  // by Created Date or Assigned/OnHold Time.
  const rangeEndSec = Math.floor(Date.now() / 1000);
  const body = {
    tracking_status: "5",
    bulky_type: "1,0,2",
    ctime: "1," + rangeEndSec,
    pick_up_time: "1," + rangeEndSec,
    format_condition:
      "Status Log= OnHold; " +
      "Current Station= Badoc Hub; " +
      "Bulky Type= Bulky,N/A,Non-Bulky; " +
      "Driver= All"
  };

  notifyPodCheckerAssignedProgress("Submitting current OnHold export for Badoc Hub…");
  const response = await extensionFetchText(SPX_ORIGIN + PARCEL_FORWARD_EXPORT_PATH, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Accept": "application/json, text/plain, */*"
    },
    body: JSON.stringify(body)
  });
  const json = parseJsonResponse("SPX OnHold export", response);
  if (!response.ok || Number(json?.retcode) !== 0) {
    throw new Error("OnHold export request failed: " +
      (json?.message || "SPX export failed (HTTP " + response.status + ")."));
  }

  const taskId = Number(json?.data?.task_id || json?.task_id || 0);
  if (!taskId) throw new Error("SPX accepted the OnHold export request but returned no task ID.");

  notifyPodCheckerAssignedProgress("OnHold export task " + taskId + " created. Waiting for completion…");
  const waitStartSec = Math.max(0, Math.floor((job.startedAt - 10 * 60 * 1000) / 1000));
  const completedInfo = await waitForAssignedTodayExportTask(taskId, waitStartSec, job, "OnHold");
  const completed = completedInfo.task;
  if (!isParcelDeliveryTask(completed, job)) {
    throw new Error("The completed SPX task does not match the requested OnHold-only export.");
  }

  notifyPodCheckerAssignedProgress("OnHold export completed. Downloading its CSV…");
  const signedUrl = await getSignedDownloadUrl(taskId, completedInfo.source);
  const csv = await downloadCsv(signedUrl);
  const extracted = extractAssignedParcelOids(csv.text);

  const stationIndex = findAssignedExportColumn(extracted.headers, [
    "current station", "current station name", "current hub", "current hub name"
  ]);
  if (stationIndex < 0) {
    throw new Error("SPX OnHold CSV is missing the Current Station column, so the hub filter cannot be verified.");
  }

  const statusIndex = findAssignedExportColumn(extracted.headers, [
    "status", "current status", "tracking status", "shipment status"
  ]);
  const keptRows = extracted.rows.filter(row => {
    const station = String(row[stationIndex] ?? "").trim().toLowerCase().replace(/[\\s_-]+/g, " ");
    if (!station.includes("badoc hub")) return false;
    if (statusIndex >= 0) {
      const status = String(row[statusIndex] ?? "").trim();
      if (status && !/on[\\s_-]*hold/i.test(status)) return false;
    }
    return true;
  });

  const oids = [...new Set(
    extractAssignedParcelOidsFromRows(extracted.headers, keptRows)
      .map(value => String(value || "").trim().toUpperCase())
      .filter(Boolean)
  )];
  const oidRows = keptRows.reduce((count, row) =>
    count + (extractAssignedParcelOidsFromRows(extracted.headers, [row]).length ? 1 : 0), 0
  );

  return {
    ok: true,
    source: "SPX OnHold export",
    status: "OnHold",
    station: "Badoc Hub",
    taskId,
    rowCount: keptRows.length,
    rawRowCount: extracted.rows.length,
    excludedOtherStation: extracted.rows.length - keptRows.length,
    duplicateCount: Math.max(0, oidRows - oids.length),
    oids,
    fileName: csv.fileName
  };
}

async function ensureToListRoute(tabId) {
  const tab = await extApi.tabs.get(tabId);
  const currentUrl = String(tab?.url || "");

  if (/^https:\/\/spx\.shopee\.ph\/\#\/dcToManagement(?:[/?#]|$)/i.test(currentUrl)) {
    progress("SPX is already on Inbound → TO List.", { phase: "route" });
    return;
  }

  progress("Opening SPX Inbound → TO List automatically…", { phase: "route" });

  await new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;

    const cleanup = () => {
      extApi.tabs.onUpdated.removeListener(onUpdated);
      if (timer) clearTimeout(timer);
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const onUpdated = (updatedTabId, changeInfo, updatedTab) => {
      if (updatedTabId !== tabId) return;

      const url = String(updatedTab?.url || "");
      if (
        changeInfo.status === "complete" &&
        /https:\/\/spx\.shopee\.ph\/\#\/dcToManagement/i.test(url)
      ) {
        finish();
      }
    };

    extApi.tabs.onUpdated.addListener(onUpdated);

    timer = setTimeout(() => {
      fail(new Error("Timed out opening SPX Inbound → TO List."));
    }, 20000);

    extApi.tabs.update(tabId, {
      url: `${SPX_ORIGIN}/#/dcToManagement`
    }).catch(fail);
  });

  // Give the SPX Vue application time to mount the TO List component.
  await sleep(1800);
}

async function invokeSpxNativeExport(tabId) {
  const results = await extApi.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: async () => {
      const visible = el => {
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        const style = getComputedStyle(el);
        return style.display !== "none" && style.visibility !== "hidden";
      };

      const exportButtons = [...document.querySelectorAll("button.ssc-customhook-group-btn")]
        .filter(btn => (btn.innerText || "").trim() === "Export")
        .filter(visible)
        .map(btn => {
          let el = btn;
          for (let i = 0; i < 6 && el; i++, el = el.parentElement) {
            if (el.matches?.(".btns-container.btns-container-left.btns-container-wrapper")) {
              return { btn, score: 100 };
            }
          }
          return { btn, score: 0 };
        })
        .sort((a, b) => b.score - a.score);

      const button = exportButtons[0]?.btn || null;
      if (!button) {
        throw new Error("SPX TO List Export control was not found on the current page.");
      }

      const sButtonVm = button.__vue__;
      const wrapperVm = sButtonVm?.$parent;
      const dropdownVm = wrapperVm?.$parent;

      if (!dropdownVm || typeof dropdownVm.handleCommand !== "function") {
        throw new Error("SPX Export dropdown Vue component was not found.");
      }

      // This is the exact Vue command path used by SDropdown when the
      // "Export" menu item is selected. No DOM/mouse click is performed.
      dropdownVm.handleCommand("Export");

      const deadline = Date.now() + 5000;
      let confirmBtn = null;
      let exportVm = null;

      while (Date.now() < deadline) {
        confirmBtn = [...document.querySelectorAll("button")]
          .filter(b => (b.innerText || "").trim() === "Confirm")
          .filter(visible)
          .pop() || null;

        if (confirmBtn) {
          let vm = confirmBtn.__vue__;
          while (vm) {
            const props = vm.$options?.propsData || {};
            if (
              props.contextName === "dcToManagement" &&
              typeof props.exportFunction === "function" &&
              typeof vm.confirm === "function"
            ) {
              exportVm = vm;
              break;
            }
            vm = vm.$parent;
          }
        }

        if (exportVm) break;
        await new Promise(r => setTimeout(r, 100));
      }

      if (!exportVm) {
        throw new Error("SPX Receive Task Export component did not open.");
      }

      // Exact internal values used by the SPX export component.
      exportVm.form.status = [0];
      exportVm.form.operator_list = [];
      exportVm.form.receive_operator = undefined;
      exportVm.form.receive_time = [];
      exportVm.form.partially_receive_time = [];
      exportVm.formatCondition = "Status=Pending Receive;Operator=All";

      const originalExportFunction = exportVm.exportFunction;
      let apiResult = null;

      exportVm.exportFunction = async function(params) {
        const response = await originalExportFunction(params);
        const body = response?.data ?? response ?? null;

        // Never return/capture the Axios response object itself: Axios may
        // contain circular/non-cloneable properties. Keep only JSON-safe data.
        try {
          apiResult = JSON.parse(JSON.stringify(body));
        } catch {
          apiResult = {
            retcode: body?.retcode,
            message: body?.message,
            data: body?.data && {
              task_id: body.data?.task_id
            }
          };
        }

        return response;
      };

      try {
        await exportVm.confirm();
      } finally {
        exportVm.exportFunction = originalExportFunction;
      }

      const taskId = Number(
        apiResult?.data?.task_id ||
        apiResult?.task_id ||
        0
      );

      return {
        taskId,
        apiResult: taskId ? apiResult : null
      };
    }
  });

  const result = results?.[0]?.result;
  if (!result) throw new Error("SPX returned no export result.");
  return result;
}


function setsEqual(a, b) {
  const aa = new Set((a || []).map(String));
  const bb = new Set((b || []).map(String));
  if (aa.size !== bb.size) return false;
  for (const x of aa) if (!bb.has(x)) return false;
  return true;
}

function parseTaskCondition(task) {
  const raw = task?.condition;
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  try { return JSON.parse(String(raw)); } catch { return {}; }
}

function normalizeHubName(value) {
  return String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, " ");
}

function taskMatchesExpectedHub(task, job) {
  const expected = normalizeHubName(job?.hubName);
  if (!expected) return true;
  const actual = normalizeHubName(task?.station_name || task?.stationName);
  // Some SPX responses omit station_name. The task is already identified by
  // the task_id returned by our own export request, so absence of the display
  // name must not reject a valid task. When SPX does return station_name, use
  // it to prevent an export for a different selected hub from being accepted.
  return !actual || actual === expected;
}

function isParcelDeliveryTask(task, job) {
  if (String(task?.export_name || "") !== PARCEL_EXPORT_NAME) return false;
  if (String(task?.biz_name || "") !== PARCEL_EXPORT_BIZ_NAME) return false;
  if (!taskMatchesExpectedHub(task, job)) return false;
  const condition = parseTaskCondition(task);
  const trackingStatus = String(condition?.tracking_status || "");
  if (!trackingStatus) return false;
  return setsEqual(
    trackingStatus.split(",").map(x => x.trim()).filter(Boolean),
    PARCEL_DELIVERY_STATUS_IDS
  );
}

function isParcelInboundTask(task, job) {
  if (String(task?.export_name || "") !== PARCEL_EXPORT_NAME) return false;
  if (String(task?.biz_name || "") !== PARCEL_EXPORT_BIZ_NAME) return false;
  if (!taskMatchesExpectedHub(task, job)) return false;
  const condition = parseTaskCondition(task);
  const trackingStatus = String(condition?.tracking_status || "");
  if (!trackingStatus) return false;
  const expectedIds = job?.receivedChecking ? [1] : PARCEL_INBOUND_STATUS_IDS;
  return setsEqual(trackingStatus.split(",").map(x => x.trim()).filter(Boolean), expectedIds);
}


function phDateMidnightMs(date) {
  // SPX date fields are Philippine local dates. Avoid browser-local timezone
  // differences by constructing the UTC instant for Asia/Manila midnight.
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const d = date.getUTCDate();
  return Date.UTC(y, m, d) - (8 * 60 * 60 * 1000);
}

function parcelForwardDateRange() {
  const now = new Date();
  // Work from the current Philippine calendar date, not the machine timezone.
  const phNow = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const end = new Date(Date.UTC(phNow.getUTCFullYear(), phNow.getUTCMonth(), phNow.getUTCDate()));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - PARCEL_FORWARD_EXPORT_LOOKBACK_DAYS);

  const startMs = phDateMidnightMs(start);
  const endMs = phDateMidnightMs(end);

  const fmt = d =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}`;

  return {
    startSec: Math.floor(startMs / 1000),
    endSec: Math.floor(endMs / 1000),
    startDate: fmt(start),
    endDate: fmt(end)
  };
}

async function submitParcelForwardExport(job) {
  const range = parcelForwardDateRange();
  const inboundStatusIds = job?.receivedChecking ? [1] : PARCEL_INBOUND_STATUS_IDS;
  const inboundStatusNames = job?.receivedChecking ? ["LMHub_Received"] : PARCEL_FORWARD_STATUS_NAMES;
  const body = {
    tracking_status: inboundStatusIds.join(","),
    bulky_type: "1,0,2",
    ctime: `${range.startSec},${range.endSec}`,
    format_condition:
      `Status Log= ${inboundStatusNames.join(",")}; ` +
      `Bulky Type= Bulky,N/A,Non-Bulky; ` +
      `Created Date= ${range.startDate} 00:00:00,${range.endDate} 00:00:00; ` +
      `Driver= All`
  };

  progress(
    `Submitting direct SPX Forward Order export (${range.startDate} → ${range.endDate})…`,
    { phase: "parcel-api-export", dateStart: range.startDate, dateEnd: range.endDate }
  );

  const response = await extensionFetchText(
    `${SPX_ORIGIN}${PARCEL_FORWARD_EXPORT_PATH}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json, text/plain, */*"
      },
      body: JSON.stringify(body)
    }
  );

  const json = parseJsonResponse("SPX Forward Order export", response);
  if (!response.ok || Number(json?.retcode) !== 0) {
    throw new Error(
      json?.message ||
      `SPX Forward Order export request failed (HTTP ${response.status}).`
    );
  }

  const taskId = Number(
    json?.data?.task_id ||
    json?.task_id ||
    0
  );

  if (!taskId) {
    throw new Error("SPX accepted the Forward Order export request but returned no task ID.");
  }

  progress(`SPX Forward Order export task ${taskId} created directly.`, {
    phase: "parcel-task",
    taskId,
    dateStart: range.startDate,
    dateEnd: range.endDate
  });

  return { taskId, range, requestBody: body, apiResult: json };
}

function parcelDeliveryDateRange() {
  const now = new Date();
  // Always use the Philippine calendar date, regardless of the computer's
  // local timezone.
  const phNow = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const today = new Date(Date.UTC(
    phNow.getUTCFullYear(),
    phNow.getUTCMonth(),
    phNow.getUTCDate()
  ));
  const lookback = new Date(today);
  lookback.setUTCDate(lookback.getUTCDate() - PARCEL_DELIVERY_LOOKBACK_DAYS);

  const startMs = phDateMidnightMs(lookback);
  const todayStartMs = phDateMidnightMs(today);
  const todayEndMs = todayStartMs + (24 * 60 * 60 * 1000) - 1;

  const fmt = d =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}`;

  return {
    createdStartSec: Math.floor(startMs / 1000),
    createdEndSec: Math.floor(todayStartMs / 1000),
    assignedStartSec: Math.floor(todayStartMs / 1000),
    assignedEndSec: Math.floor(todayEndMs / 1000),
    createdStartDate: fmt(lookback),
    todayDate: fmt(today)
  };
}

async function submitParcelDeliveryExport(job) {
  const range = parcelDeliveryDateRange();
  const body = {
    tracking_status: PARCEL_DELIVERY_STATUS_IDS.join(","),
    bulky_type: "1,0,2",
    ctime: `${range.createdStartSec},${range.createdEndSec}`,
    pick_up_time: `${range.assignedStartSec},${range.assignedEndSec}`,
    format_condition:
      `Status Log= ${PARCEL_DELIVERY_STATUS_NAMES.join(",")}; ` +
      `Bulky Type= Bulky,N/A,Non-Bulky; ` +
      `Created Date= ${range.createdStartDate} 00:00:00,${range.todayDate} 00:00:00; ` +
      `Assigned Time= ${range.todayDate} 00:00:00,${range.todayDate} 23:59:59; ` +
      `Driver= All`
  };

  progress(
    `Submitting direct SPX Delivering / Delivered / On-Hold export for ${range.todayDate}…`,
    { phase: "parcel-delivery-api-export", dateStart: range.todayDate, dateEnd: range.todayDate }
  );

  const response = await extensionFetchText(
    `${SPX_ORIGIN}${PARCEL_FORWARD_EXPORT_PATH}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json, text/plain, */*"
      },
      body: JSON.stringify(body)
    }
  );

  const json = parseJsonResponse("SPX Delivering / Delivered / On-Hold export", response);
  if (!response.ok || Number(json?.retcode) !== 0) {
    throw new Error(
      json?.message ||
      `SPX Delivering / Delivered / On-Hold export failed (HTTP ${response.status}).`
    );
  }

  const taskId = Number(json?.data?.task_id || json?.task_id || 0);
  if (!taskId) {
    throw new Error("SPX accepted the delivery export request but returned no task ID.");
  }

  progress(`SPX delivery export task ${taskId} created directly.`, {
    phase: "parcel-delivery-task",
    taskId,
    dateStart: range.todayDate,
    dateEnd: range.todayDate
  });

  return { taskId, range, requestBody: body, apiResult: json };
}


function taskMatchesRiderExport(task) {
  return String(task?.export_name || "") === RIDER_EXPORT_NAME &&
    String(task?.biz_name || "") === RIDER_EXPORT_BIZ_NAME;
}

async function listRiderTask(taskId) {
  const url = `${SPX_ORIGIN}${RIDER_TASK_LIST_PATH}?start_time=${Math.max(0, Math.floor(Date.now()/1000)-3600)}&task_ids=${encodeURIComponent(taskId)}`;
  const response = await extensionFetchText(url);
  const json = parseJsonResponse("SPX rider export task", response);
  if (Number(json?.retcode) !== 0) throw new Error(json?.message || "SPX rider export task lookup failed.");
  const tasks = Array.isArray(json?.data?.task_list) ? json.data.task_list : [];
  return tasks.find(t => Number(t?.task_id || 0) === Number(taskId)) || null;
}

async function submitRiderExport(job) {
  riderProgress(`Submitting SPX Rider export${job?.hubName ? ` for ${job.hubName}` : ""}…`, {
    phase: "rider-api-export",
    kind: "riders",
    hubName: job?.hubName || "",
    hubCode: job?.hubCode || ""
  });

  const csrf = await getSpxCookieValue(["csrftoken", "csrf_token", "csrfToken", "X-CSRFToken"]);
  const deviceId = await getSpxCookieValue(["spx-admin-device-id", "device-id", "device_id", "deviceId"]);
  const response = await extensionFetchText(`${SPX_ORIGIN}${RIDER_EXPORT_PATH}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json;charset=UTF-8",
      "Accept": "application/json, text/plain, */*",
      "Referer": `${SPX_ORIGIN}/`,
      "app": "FMS Portal",
      "X-CSRFToken": csrf,
      "device-id": deviceId
    },
    body: "{}"
  });

  const json = parseJsonResponse("SPX rider export", response);
  if (!response.ok || Number(json?.retcode) !== 0) {
    throw new Error(json?.message || `SPX rider export failed (HTTP ${response.status}).`);
  }

  const taskId = Number(json?.data?.task_id || json?.task_id || 0);
  if (!taskId) throw new Error("SPX accepted the rider export request but returned no task ID.");

  riderProgress(`SPX Rider export task ${taskId} created.`, {
    phase: "rider-task",
    kind: "riders",
    taskId,
    hubName: job?.hubName || "",
    hubCode: job?.hubCode || ""
  });

  return { taskId, apiResult: json };
}

function driverFileNameFromTask(task) {
  const raw = String(task?.file_name || "").trim();
  const name = raw.split("/").pop() || "ph_driver.csv";
  return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, "_") || "ph_driver.csv";
}

async function downloadDriverCsv(task) {
  const rawPath = String(task?.file_name || "").trim().replace(/^\/+/, "");
  if (!rawPath) throw new Error("SPX completed the rider export but returned no file path.");
  const url = `${SPX_ORIGIN}/${rawPath}`;
  riderProgress(`Downloading completed rider CSV ${driverFileNameFromTask(task)}…`, {
    phase: "rider-download",
    kind: "riders",
    taskId: Number(task?.task_id || 0)
  });

  const response = await extensionFetchText(url, {
    headers: {
      "Accept": "text/csv,text/plain,application/octet-stream,*/*",
      "Referer": `${SPX_ORIGIN}/`
    }
  });
  const text = String(response?.text || "").replace(/^\uFEFF/, "");
  if (!response.ok) throw new Error(`SPX rider CSV download failed (HTTP ${response.status}).`);
  if (!text.trim()) throw new Error("SPX returned an empty rider CSV.");
  if (/<!doctype|<html/i.test(text.slice(0,300))) throw new Error("SPX returned the web app HTML instead of the rider CSV.");
  return { text, fileName: driverFileNameFromTask(task), url };
}

async function runRiderJob(job) {
  try {
    job.startedAt = Date.now();
    riderProgress("Starting SPX Rider export…", { phase: "rider-api", kind: "riders", hubName: job.hubName, hubCode: job.hubCode });

    const submitted = await submitRiderExport(job);
    const taskId = submitted.taskId;
    const deadline = Date.now() + MAX_WAIT_MS;
    let lastStatus = null;
    let lastAt = 0;

    while (Date.now() < deadline) {
      if (job.cancelled) throw new Error("Sync cancelled.");
      const task = await listRiderTask(taskId);
      if (task) {
        if (!taskMatchesRiderExport(task)) throw new Error("The completed SPX task does not match the rider export.");
        const status = Number(task?.export_status ?? -1);
        if (status === 2) {
          const condition = parseTaskCondition(task);
          const stationId = Number(condition?.station_id || task?.station_id || 0) || 0;
          const csv = await downloadDriverCsv(task);
          const rowCount = csv.text.split(/\r?\n/).filter(x => x.trim()).length;
          const dataRows = Math.max(0, rowCount - 1);
          riderProgress(`Downloaded ${dataRows.toLocaleString()} riders. Sending to NOL3 Planning…`, {
            phase: "rider-import",
            kind: "riders",
            taskId,
            rowCount: dataRows,
            hubName: job.hubName,
            hubCode: job.hubCode,
            stationId,
            fileName: csv.fileName
          });
          sendToBadoc("BADOC_SPX_RIDER_CSV", {
            taskId,
            rowCount: dataRows,
            fileName: csv.fileName,
            csvText: csv.text,
            hubId: job.hubId,
            hubName: job.hubName,
            hubCode: job.hubCode,
            stationId,
            taskStationName: String(task?.station_name || "")
          });
          return;
        }
        if (status === 3 || task?.failed_reason) throw new Error(task?.failed_reason || "SPX rider export failed.");
        const now = Date.now();
        if (status !== lastStatus || now-lastAt >= 10000) {
          riderProgress(`SPX Rider export task ${taskId} is processing…`, {
            phase: "rider-processing",
            kind: "riders",
            taskId,
            hubName: job.hubName,
            hubCode: job.hubCode
          });
          lastStatus = status;
          lastAt = now;
        }
      } else {
        riderProgress(`SPX Rider export task ${taskId} created. Waiting for task status…`, { phase: "rider-processing", kind: "riders", taskId, hubName: job.hubName, hubCode: job.hubCode });
      }
      await sleep(POLL_MS);
    }
    throw new Error("SPX rider export is still queued after 25 minutes.");
  } catch (error) {
    console.error("BADOC SPX rider auto-import failed:", error);
    sendToBadoc("BADOC_SPX_ERROR", { message: error?.message || String(error), kind: "riders" });
  } finally {
    releaseActiveJob(job);
  }
}

async function createDedicatedSpxTab() {
  // Batch Search is part of Order Management → Order Tracking.
  // Open that route directly so the SPA does not remain on TO List when a
  // hash-only route change fails to trigger tabs.onUpdated(status=complete).
  const tab = await extApi.tabs.create({
    url: `${SPX_ORIGIN}${PARCEL_ORDER_TRACKING_ROUTE}`,
    active: false
  });

  if (!tab?.id) {
    throw new Error("Could not create the temporary SPX tab.");
  }

  progress("Created a dedicated temporary SPX tab…", { phase: "tab", tabId: tab.id });

  await new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;

    const cleanup = () => {
      extApi.tabs.onUpdated.removeListener(onUpdated);
      if (timer) clearTimeout(timer);
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const onUpdated = (updatedTabId, changeInfo, updatedTab) => {
      if (updatedTabId !== tab.id) return;
      const url = String(updatedTab?.url || "");
      if (changeInfo.status === "complete" && /https:\/\/spx\.shopee\.ph\/#\/orderTracking/i.test(url)) {
        finish();
      }
    };

    extApi.tabs.onUpdated.addListener(onUpdated);
    timer = setTimeout(() => fail(new Error("Timed out opening the temporary SPX TO List tab.")), 30000);

    extApi.tabs.get(tab.id).then(current => {
      const url = String(current?.url || "");
      if (current?.status === "complete" && /https:\/\/spx\.shopee\.ph\/#\/orderTracking/i.test(url)) finish();
    }).catch(fail);
  });

  await sleep(2200);
  return tab.id;
}

async function ensureParcelOrderTrackingRoute(tabId) {
  const tab = await extApi.tabs.get(tabId);
  const currentUrl = String(tab?.url || "");
  if (/^https:\/\/spx\.shopee\.ph\/#\/orderTracking(?:[/?#]|$)/i.test(currentUrl)) {
    progress("SPX is on Order Management → Order Tracking.", { phase: "route" });
    return;
  }

  progress("Opening SPX Order Management → Order Tracking automatically…", { phase: "route" });

  await new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    const cleanup = () => {
      extApi.tabs.onUpdated.removeListener(onUpdated);
      if (timer) clearTimeout(timer);
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const onUpdated = (updatedTabId, changeInfo, updatedTab) => {
      if (updatedTabId !== tabId) return;
      const url = String(updatedTab?.url || "");
      if (changeInfo.status === "complete" && /https:\/\/spx\.shopee\.ph\/#\/orderTracking/i.test(url)) finish();
    };
    extApi.tabs.onUpdated.addListener(onUpdated);
    timer = setTimeout(() => fail(new Error("Timed out opening SPX Order Tracking.")), 20000);
    extApi.tabs.update(tabId, { url: `${SPX_ORIGIN}/${PARCEL_ORDER_TRACKING_ROUTE}` }).catch(fail);
  });

  await sleep(2200);
}

async function executeSpxBatchSearch(tabId, trackingNumbers) {
  let injectionResults;
  try {
    injectionResults = await extApi.scripting.executeScript({
      target: { tabId },
      args: [trackingNumbers],
      func: async (tns) => {
        const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
        const visible = el => !!el && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
        const clean = value => String(value || "").trim().toUpperCase().replace(/\s+/g, "");
        let stage = "initialize";
        const normalizeTextForDiagnostics = value => String(value || "").normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
        const diagnostics = () => ({
          url: String(location.href || ""),
          title: String(document.title || ""),
          readyState: document.readyState,
          textareaCount: document.querySelectorAll("textarea").length,
          visibleTextareas: [...document.querySelectorAll("textarea")].filter(visible).map(el => String(el.placeholder || "").slice(0, 160)),
          visibleButtons: [...document.querySelectorAll("button,[role='button'],.ssc-button,[class*=\'ssc-button\']")].filter(visible).map(el => String(el.innerText || el.textContent || "").trim()).filter(Boolean).slice(0, 60),
          batchSearchCandidates: [...document.querySelectorAll("button,[role='button'],a,[tabindex],.ssc-button,[class*=\'ssc-button\'],span,div")].filter(el => visible(el) && normalizeTextForDiagnostics(el.innerText || el.textContent).includes("batchsearch")).slice(0, 10).map(el => ({tag:el.tagName, text:String(el.innerText || el.textContent || "").trim().slice(0,100), className:String(el.className || "").slice(0,120), outerHTML:String(el.outerHTML || "").slice(0,250)})),
          tables: [...document.querySelectorAll("table")].map((table, i) => ({
            index: i,
            headers: [...table.querySelectorAll("thead th")].map(th => String(th.innerText || "").trim()).filter(Boolean).slice(0, 70),
            rows: table.querySelectorAll("tbody tr").length
          })).slice(0, 10)
        });

        try {
          stage = "validate tracking numbers";
          const wanted = new Set((tns || []).map(clean).filter(Boolean));
          if (!wanted.size) return { results: [], message: "No TNs in batch.", diagnostics: diagnostics() };

          const normalizeActionLabel = value => String(value || "")
          .normalize("NFKC")
          .replace(/[\u200B-\u200D\uFEFF]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "");
        const labelVariants = el => [
          el?.innerText,
          el?.textContent,
          el?.getAttribute?.("aria-label"),
          el?.getAttribute?.("title")
        ].map(normalizeActionLabel).filter(Boolean);
        const exactAction = (el, action) => visible(el) && labelVariants(el).includes(action);
        // Prefer exact labels, then use a substring fallback for SPX variants that
        // append icons, hidden labels, or a count to the Batch Search button.
        const containsAction = (el, action) => visible(el) && labelVariants(el).some(label => label.includes(action));
        const isClickableCandidate = el => /^(BUTTON|A)$/.test(el.tagName) ||
          el.getAttribute?.("role") === "button" || /(^|\s)(ssc-button|ssc-btn|el-button|ant-btn)(\s|$)/i.test(String(el.className || "")) ||
          el.hasAttribute?.("tabindex");
        const findActionControl = (action) => {
          const selector = "button,[role='button'],a.el-button,.el-button,.ant-btn,[tabindex],.ssc-button,[class*=\'ssc-button\']";
          const candidates = [...document.querySelectorAll(selector)].filter(visible);
          const exact = candidates.filter(el => exactAction(el, action));
          if (exact.length) {
            exact.sort((a,b) => (isClickableCandidate(b) ? 1 : 0) - (isClickableCandidate(a) ? 1 : 0));
            return exact[0];
          }
          const partial = candidates.filter(el => isClickableCandidate(el) && containsAction(el, action));
          partial.sort((a,b) => {
            const la = labelVariants(a).filter(v => v.includes(action)).map(v => v.length);
            const lb = labelVariants(b).filter(v => v.includes(action)).map(v => v.length);
            return (Math.min(...la, 9999)) - (Math.min(...lb, 9999));
          });
          if (partial.length) return partial[0];
          const labelNodes = [...document.querySelectorAll("span,div,a")].filter(el =>
            visible(el) && normalizeActionLabel(el.innerText || el.textContent) === action
          );
          for (const node of labelNodes) {
            const target = node.closest("button,[role='button'],a.el-button,.el-button,.ant-btn,[tabindex],.ssc-button,[class*=\'ssc-button\']");
            if (target && visible(target)) return target;
            if (typeof node.click === "function") return node;
          }
          return null;
        };
        const findTextarea = () => [...document.querySelectorAll("textarea")]
            .find(el => /SPX Tracking Number/i.test(el.placeholder || "") && visible(el));
          stage = "find or open Batch Search dialog";
          let textarea = findTextarea();
          if (!textarea) {
            const buttonDeadline = Date.now() + 15000;
            let batchButton = null;
            const buttonSelectors = "button,[role='button'],a.el-button,.el-button,.ant-btn,[tabindex],.ssc-button,[class*=\'ssc-button\']";
            // SPX Order Tracking uses this dedicated class on its Batch Search control.
            // Target it first; generic label matching is only a fallback.
            const directSelector = "button.batch-search-button, .batch-search-button";
            const findDirectBatchSearchControl = () => {
              const direct = [...document.querySelectorAll(directSelector)];
              // Never click a hidden placeholder. Only accept an actually visible,
              // enabled control and reject aria-disabled controls.
              return direct.find(el => visible(el) && !el.disabled && el.getAttribute("aria-disabled") !== "true") || null;
            };
            const findBatchByVisibleLabel = () => {
              const candidates = [...document.querySelectorAll(buttonSelectors)].filter(visible);
              return candidates.find(el => !el.disabled && el.getAttribute("aria-disabled") !== "true" &&
                labelVariants(el).some(label => label.includes("batch") && label.includes("search"))) || null;
            };
            while (Date.now() < buttonDeadline && !batchButton) {
              batchButton = findDirectBatchSearchControl() || findBatchByVisibleLabel() || findActionControl("batchsearch");
              if (!batchButton) await sleep(250);
            }
            if (!batchButton) {
              const observed = [...document.querySelectorAll(buttonSelectors)]
                .filter(visible)
                .map(el => ({ text: String(el.innerText || el.textContent || "").trim().slice(0, 100), normalized: labelVariants(el), tag: el.tagName, className: String(el.className || "").slice(0, 100), outerHTML: String(el.outerHTML || "").slice(0, 220) }))
                .filter(x => x.text).slice(0, 35);
              const directControls = [...document.querySelectorAll(directSelector)].map(el => ({
                visible: visible(el), disabled: !!el.disabled, ariaDisabled: el.getAttribute("aria-disabled"),
                text: String(el.innerText || el.textContent || "").trim().slice(0, 100),
                className: String(el.className || "").slice(0, 160),
                outerHTML: String(el.outerHTML || "").slice(0, 320)
              })).slice(0, 8);
              throw new Error("Could not find a visible, enabled Batch Search control. Page URL=" + String(location.href || "") +
                "; title=" + String(document.title || "") + "; direct controls=" + JSON.stringify(directControls) +
                "; visible controls=" + JSON.stringify(observed));
            }
            try { batchButton.scrollIntoView({ block: "center", inline: "nearest" }); } catch {}
            batchButton.click();
            const textareaDeadline = Date.now() + 15000;
            while (Date.now() < textareaDeadline && !textarea) {
              await sleep(250);
              textarea = findTextarea();
            }
          }
          if (!textarea) throw new Error("The Batch Search tracking-number textarea did not open in the temporary SPX tab.");

          stage = "populate Batch Search textarea";
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
          if (setter) setter.call(textarea, tns.join("\n")); else textarea.value = tns.join("\n");
          textarea.dispatchEvent(new Event("input", { bubbles: true }));
          textarea.dispatchEvent(new Event("change", { bubbles: true }));
          await sleep(250);
          if (!String(textarea.value || "").trim()) throw new Error("TN list did not remain in the Batch Search textarea after input events.");

          stage = "locate Submit button";
          let submitButton = null;
          for (let ancestor = textarea.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
            submitButton = [...ancestor.querySelectorAll("button,[role='button'],.ssc-button,[class*=\'ssc-button\']")]
              .find(el => exactAction(el, "submit")) || null;
            if (submitButton) break;
          }
          if (!submitButton) submitButton = findActionControl("submit");
          if (!submitButton) throw new Error("Could not locate the visible Submit button for Batch Search.");

          const getPage = () => [...document.querySelectorAll("table tbody tr")].flatMap(tr => {
            const cells = [...tr.querySelectorAll("td")];
            const cellText = cells.map(cell => String(cell.innerText || cell.textContent || "").replace(/\s+/g, " ").trim());
            // Match requested TNs against every cell; SPX can reorder or prepend columns.
            const table = tr.closest("table");
            const headerRows = [...(table?.querySelectorAll("thead tr") || [])];
            const headerCells = headerRows.length ? [...headerRows[headerRows.length - 1].querySelectorAll("th,td")] : [];
            const headers = headerCells.map(th => String(th.innerText || th.textContent || "")
              .normalize("NFKC").replace(/\s+/g, " ").trim().toUpperCase());
            const statusIndex = headers.findIndex(h => /^(ORDER STATUS|PARCEL STATUS|PARCEL ORDER STATUS|ORDER\/PARCEL STATUS|STATUS)$/.test(h));
            let status = statusIndex >= 0 && statusIndex < cellText.length ? cellText[statusIndex] : "";
            const isPlausibleStatus = value => {
              const v = String(value || "").trim();
              if (!v || v === "-" || /^(VIEW|POUCH)$/i.test(v)) return false;
              // SPX return-flow statuses are explicit status tokens. Never infer a status from Size Type.
              return /^(Return_LMHub_[A-Za-z0-9_]+|[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+)$/.test(v);
            };
            if (!isPlausibleStatus(status)) {
              // Some SPX table layouts render a header row with an extra selection/settings cell.
              // Resolve only by finding an actual status-shaped value in this row; never use Pouch.
              status = cellText.find(isPlausibleStatus) || "";
            }
            const matches = [...new Set(cellText.map(clean).filter(v => v && wanted.has(v)))];
            const identifiers = cellText.filter(v => /^(PH[A-Z0-9]{8,}|[A-Z0-9]{10,})$/i.test(v));
            const spxTN = identifiers[0] || "";
            const slsTN = identifiers[1] || "";
            const thirdTN = identifiers[2] || "";
            return matches.map(matchedTN => ({ tn: matchedTN, matchedTN, spxTN, slsTN, thirdTN, status }));
          }).filter(r => r.matchedTN && r.status && r.status !== "-" && r.status.toUpperCase() !== "VIEW" && r.status.toUpperCase() !== "POUCH");
          const signature = () => [...document.querySelectorAll("table tbody tr")]
            .map(tr => String(tr.innerText || "").replace(/\s+/g, " ").trim()).join("\n");
          const before = signature();
          const started = Date.now();
          stage = "submit Batch Search and wait for results";
          submitButton.click();
          let lastSig = before, stableSince = Date.now(), latestRows = [];
          const deadline = Date.now() + 45000;
          while (Date.now() < deadline) {
            await sleep(350);
            const sig = signature();
            if (sig !== lastSig) { lastSig = sig; stableSince = Date.now(); }
            latestRows = getPage();
            const hadFreshResults = latestRows.length > 0 || (sig !== before && Date.now() - started > 1800);
            if (Date.now() - started >= 2200 && hadFreshResults && Date.now() - stableSince >= 1200) break;
          }
          if (Date.now() >= deadline) throw new Error("Timed out after 45 seconds waiting for the result table to refresh after Submit.");

          stage = "read current results page";
          const output = new Map();
          const addCurrentPage = () => {
            for (const item of getPage()) output.set(clean(item.matchedTN || item.tn), item);
          };
          addCurrentPage();
          for (let page = 0; page < 400; page++) {
            const candidates = [
              document.querySelector(".el-pagination button.btn-next"),
              document.querySelector(".el-pagination .btn-next"),
              document.querySelector(".ant-pagination-next"),
              document.querySelector("button[aria-label='Next page']"),
              document.querySelector("[aria-label='Next page']")
            ].filter(Boolean);
            const next = candidates.find(el => visible(el));
            if (!next) break;
            const disabled = next.disabled || next.getAttribute("aria-disabled") === "true" || /disabled/.test(String(next.className || "")) || next.closest("li")?.classList?.contains("disabled");
            if (disabled) break;
            stage = `paginate results page ${page + 2}`;
            const beforePage = signature();
            next.click();
            let changed = false;
            for (let wait = 0; wait < 40; wait++) {
              await sleep(250);
              if (signature() !== beforePage) { changed = true; break; }
            }
            if (!changed) break;
            addCurrentPage();
          }
          return { results: [...output.values()], requestedCount: tns.length, capturedAt: new Date().toISOString(), diagnostics: diagnostics() };
        } catch (error) {
          return {
            __spxBatchSearchError: true,
            stage,
            error: String(error?.message || error),
            stack: String(error?.stack || "").slice(0, 1200),
            diagnostics: diagnostics()
          };
        }
      }
    });
  } catch (error) {
    throw new Error(`Chrome could not execute the SPX Batch Search script: ${error?.message || error}`);
  }

  const result = injectionResults?.[0]?.result;
  if (!injectionResults?.length) {
    const tab = await extApi.tabs.get(tabId).catch(() => null);
    throw new Error(`Chrome injected no result frame. SPX tab URL: ${tab?.url || "unknown"}; status: ${tab?.status || "unknown"}.`);
  }
  if (!result) {
    const tab = await extApi.tabs.get(tabId).catch(() => null);
    throw new Error(`The SPX script returned no value (frame ${injectionResults[0]?.frameId ?? "unknown"}). Tab URL: ${tab?.url || "unknown"}; status: ${tab?.status || "unknown"}. Check the SPX tab console for a script exception.`);
  }
  if (result.__spxBatchSearchError) {
    const d = result.diagnostics || {};
    const candidates = d.batchSearchCandidates?.length ? JSON.stringify(d.batchSearchCandidates).slice(0, 800) : "none detected";
    const details = `Stage: ${result.stage}. ${result.error}. Batch Search text candidates: ${candidates}. URL: ${d.url || "unknown"}; page: ${d.title || "unknown"}; readyState: ${d.readyState || "unknown"}; visible textarea(s): ${(d.visibleTextareas || []).join(" | ") || "none"}; visible buttons: ${(d.visibleButtons || []).join(" | ") || "none"}; tables: ${(d.tables || []).map(t => `#${t.index} ${t.rows} row(s)`).join(", ") || "none"}.`;
    throw new Error(details.slice(0, 2500));
  }
  return result;
}

const SPX_BATCH_SEARCH_SIZE = 3000;

function normalizeBatchSearchTn(value) {
  return String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, "").toUpperCase();
}

function batchSearchCsv(rows) {
  const headers = ["Input Tracking Number","Matched Tracking Number","SPX TN","SLS TN","Third TN","Status","Search Result","Error"];
  const cell = value => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  return [headers, ...rows.map(row => headers.map(header => row[header] ?? ""))]
    .map(row => row.map(cell).join(",")).join("\r\n");
}

async function runBatchSearchExportJob(job) {
  let tabId = null;
  const allResults = new Map();
  const failedByTn = new Map();
  const rawTns = Array.isArray(job.trackingNumbers) ? job.trackingNumbers : [];
  const tns = [...new Map(rawTns.map(value => {
    const original = String(value ?? "").trim();
    return [normalizeBatchSearchTn(original), original];
  }).filter(([key, value]) => key && value)).values()];

  const sendProgress = message => sendToPort(job.ownerPort, "BADOC_SPX_BATCH_SEARCH_PROGRESS", {
    kind: "batch-search-result", message, selectedDate: job.selectedDate || ""
  });

  try {
    if (!tns.length) throw new Error("No valid SPX Tracking Numbers were supplied from the Assignment Task export.");
    if (tns.length > 50000) throw new Error("Batch Search is limited to 50,000 unique tracking numbers per run.");

    job.startedAt = Date.now();
    sendProgress("Opening SPX Order Tracking for " + tns.length.toLocaleString() + " unique tracking number(s)…");
    tabId = await createDedicatedSpxTab();
    job.spxTabId = tabId;
    await ensureParcelOrderTrackingRoute(tabId);

    const batches = [];
    for (let i = 0; i < tns.length; i += SPX_BATCH_SEARCH_SIZE) batches.push(tns.slice(i, i + SPX_BATCH_SEARCH_SIZE));

    for (let i = 0; i < batches.length; i++) {
      if (job.cancelled) throw new Error("Batch Search was cancelled.");
      const batch = batches[i];
      const batchKeys = new Set(batch.map(normalizeBatchSearchTn));
      sendProgress("SPX Batch Search " + (i + 1) + "/" + batches.length + " · submitting " + batch.length.toLocaleString() + " tracking number(s)…");
      try {
        const response = await executeSpxBatchSearch(tabId, batch);
        if (!response || !Array.isArray(response.results)) throw new Error("SPX Batch Search returned an invalid result payload.");
        for (const item of response.results) {
          const key = normalizeBatchSearchTn(item?.matchedTN || item?.tn || "");
          if (!key || !batchKeys.has(key)) continue;
          allResults.set(key, {
            tn: String(item.tn || item.matchedTN || "").trim(),
            matchedTN: String(item.matchedTN || item.tn || "").trim(),
            spxTN: String(item.spxTN || "").trim(),
            slsTN: String(item.slsTN || "").trim(),
            thirdTN: String(item.thirdTN || "").trim(),
            status: String(item.status || "").trim()
          });
        }
        const foundInBatch = batch.filter(value => allResults.has(normalizeBatchSearchTn(value))).length;
        sendProgress("Batch " + (i + 1) + "/" + batches.length + " complete · " + foundInBatch.toLocaleString() + "/" + batch.length.toLocaleString() + " matched.");
      } catch (error) {
        const message = String(error?.message || error);
        batch.forEach(value => failedByTn.set(normalizeBatchSearchTn(value), message));
        console.error("SPX Batch Search chunk failed:", error);
        sendProgress("Batch " + (i + 1) + "/" + batches.length + " failed · " + message);
      }
    }

    const outputRows = tns.map(inputTn => {
      const key = normalizeBatchSearchTn(inputTn);
      const result = allResults.get(key);
      const error = failedByTn.get(key) || "";
      return {
        "Input Tracking Number": inputTn,
        "Matched Tracking Number": result?.matchedTN || "",
        "SPX TN": result?.spxTN || "",
        "SLS TN": result?.slsTN || "",
        "Third TN": result?.thirdTN || "",
        "Status": result?.status || (error ? "Search Failed" : ""),
        "Search Result": result ? "Found" : (error ? "Search Failed" : "Not Found"),
        "Error": error
      };
    });
    const matchedCount = outputRows.filter(row => row["Search Result"] === "Found").length;
    const failedCount = outputRows.filter(row => row["Search Result"] === "Search Failed").length;
    const notFoundCount = outputRows.length - matchedCount - failedCount;
    const failedBatchCount = [...batches].filter(batch => batch.some(value => failedByTn.has(normalizeBatchSearchTn(value)))).length;

    sendToPort(job.ownerPort, "BADOC_SPX_BATCH_SEARCH_CSV", {
      selectedDate: String(job.selectedDate || ""),
      sourceTaskId: String(job.sourceTaskId || ""),
      csvText: batchSearchCsv(outputRows),
      fileName: "batch_search_result.csv",
      inputCount: tns.length,
      chunkCount: batches.length,
      rowCount: outputRows.length,
      matchedCount,
      notFoundCount,
      failedCount,
      failedBatchCount
    });
  } catch (error) {
    console.error("SPX Batch Search export failed:", error);
    sendToPort(job.ownerPort, "BADOC_SPX_BATCH_SEARCH_ERROR", {
      kind: "batch-search-result",
      message: error?.message || String(error)
    });
  } finally {
    if (tabId) {
      try { await extApi.tabs.remove(tabId); } catch (error) { console.warn("Could not close temporary SPX Batch Search tab:", error); }
    }
    releaseActiveJob(job);
  }
}

function getExportMediaId(value, depth = 0, seen = new Set()) {
  if (value == null || depth > 18) return "";
  if (typeof value === "string") {
    const text = value.trim();
    if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith("[") && text.endsWith("]"))) {
      try { return getExportMediaId(JSON.parse(text), depth + 1, seen); } catch {}
    }
    return "";
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) return "";
    seen.add(value);
    for (const item of value) {
      const found = getExportMediaId(item, depth + 1, seen);
      if (found) return found;
    }
    return "";
  }
  if (typeof value !== "object") return "";
  if (seen.has(value)) return "";
  seen.add(value);
  for (const key of ["media_id", "mediaId", "mediaID"]) {
    const raw = value[key];
    if (raw != null && (typeof raw !== "object" || Array.isArray(raw)) && String(raw).trim()) return String(raw).trim();
  }
  for (const key of ["media", "media_info", "mediaInfo", "media_file", "mediaFile", "export_file", "exportFile", "file_info", "fileInfo", "attachment"]) {
    const child = value[key];
    if (!child || typeof child !== "object") continue;
    for (const idKey of ["media_id", "mediaId", "mediaID", "file_id", "fileId", "id"]) {
      const raw = child[idKey];
      if (raw != null && String(raw).trim()) return String(raw).trim();
    }
  }
  const entries = Object.entries(value).sort(([a], [b]) => {
    const score = key => /media|file|attachment|data|result|task/i.test(key) ? 0 : 1;
    return score(a) - score(b);
  });
  for (const [, child] of entries) {
    const found = getExportMediaId(child, depth + 1, seen);
    if (found) return found;
  }
  return "";
}

async function downloadAssignmentTaskFile(task, taskId) {
  const rawPath = String(task?.file_name || "").trim().replace(/^\/+/, "");
  if (!rawPath) throw new Error("SPX completed the Assignment Task but did not return file_name.");

  // Only allow the known SPX Assignment Task export artifact path and require
  // its embedded task ID to match the task returned by our own export request.
  const match = rawPath.match(/^downloads\/export\/live\/ph\/(\d{4})\/(\d{2})\/(\d{2})\/delivery\/assignment_task\/(\d+)\/([A-Za-z0-9._-]+\.csv)$/i);
  if (!match || Number(match[4]) !== Number(taskId)) {
    throw new Error("SPX Assignment Task file_name is not a recognized task-specific CSV path for task " + taskId + ".");
  }

  const url = new URL(rawPath, SPX_ORIGIN + "/");
  if (url.origin !== SPX_ORIGIN || url.username || url.password || url.search || url.hash) {
    throw new Error("SPX Assignment Task file_name resolved to an unsafe download URL.");
  }

  const response = await extensionFetchText(url.toString(), {
    headers: {
      "Accept": "text/csv,text/plain,application/octet-stream,*/*",
      "Referer": SPX_ORIGIN + "/"
    }
  });
  const text = String(response?.text || "").replace(/^\uFEFF/, "");
  if (!response.ok) throw new Error("SPX direct Assignment Task file download failed (HTTP " + response.status + ").");
  if (!text.trim()) throw new Error("SPX returned an empty direct Assignment Task file.");
  if (/^(?:<!doctype|<html|\{|\[)/i.test(text.trim().slice(0, 300))) {
    throw new Error("SPX direct Assignment Task file path returned HTML or JSON instead of CSV.");
  }
  return {
    text,
    fileName: match[5],
    url: url.toString()
  };
}

async function waitForAssignmentTaskMediaId(taskId, completedInfo, job, label = "Assignment Task") {
  let bestTask = { ...(completedInfo?.task || {}) };
  let bestSource = completedInfo?.source || "fms";
  let mediaId = completedInfo?.mediaId || getExportMediaId(bestTask);
  if (mediaId) return { task: bestTask, source: bestSource, mediaId, lookupErrors: [] };

  const sources = [...new Set([bestSource, "fms", "fm", ""])];
  const startedAt = Date.now();
  const deadline = startedAt + ASSIGNMENT_TASK_MEDIA_ID_WAIT_MS;
  let lastProgressAt = 0;
  const lookupErrors = [];

  while (Date.now() < deadline) {
    if (job?.cancelled) throw new Error(label + " media-ID lookup cancelled.");

    // SPX can mark an export Succeeded before the media/file metadata is
    // visible in list_for_portal. Re-read the full, unfiltered task rows
    // instead of treating the first completed snapshot as final.
    for (const source of sources) {
      let rows = [];
      try {
        rows = await listTasks(0, source, 1, true, 0);
      } catch (error) {
        lookupErrors.push((source || "default") + ": " + (error?.message || String(error)));
        continue;
      }

      let detailed = rows.find(item => getExportTaskId(item) === Number(taskId)) || null;
      for (let page = 2; !detailed && rows.length >= 100 && page <= 5; page++) {
        try {
          rows = await listTasks(0, source, page, true, 0);
          detailed = rows.find(item => getExportTaskId(item) === Number(taskId)) || null;
        } catch (error) {
          lookupErrors.push((source || "default") + " page " + page + ": " + (error?.message || String(error)));
          break;
        }
      }

      if (!detailed) continue;
      bestTask = { ...bestTask, ...detailed };
      bestSource = source;
      mediaId = getExportMediaId(detailed) || getExportMediaId(bestTask);
      if (mediaId) return { task: bestTask, source: bestSource, mediaId, lookupErrors };
    }

    const now = Date.now();
    if (now - lastProgressAt >= 8000) {
      const elapsed = Math.floor((now - startedAt) / 1000);
      const message = "SPX marked " + label + " task " + taskId + " as Succeeded. Waiting for its file media_id to appear in the full task record… (" + elapsed + "s)";
      if (job?.kind === "finance-spx-export") {
        sendToPort(job?.ownerPort, "BADOC_SPX_FINANCE_PROGRESS", { reportKey:job.reportKey||"", message });
      } else if (job?.kind === "batch-search-result") {
        sendToPort(job?.ownerPort, "BADOC_SPX_BATCH_SEARCH_PROGRESS", {
          kind:"batch-search-result", message, selectedDate:job.selectedDate||""
        });
      } else {
        sendToPort(job?.ownerPort, "BADOC_SPX_ASSIGNMENT_TASK_PROGRESS", { message });
      }
      lastProgressAt = now;
    }
    const remaining = deadline - Date.now();
    if (remaining > 0) await sleep(Math.min(ASSIGNMENT_TASK_MEDIA_ID_POLL_MS, remaining));
  }

  return { task: bestTask, source: bestSource, mediaId: "", lookupErrors };
}

function assignmentTaskDateRange(selectedDate) {
  let date = String(selectedDate || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = phDateString();
  const parsed = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    date = phDateString();
  }
  // SPX ctime uses Unix seconds aligned to Asia/Manila midnight.
  const dayStartMs = Date.parse(date + "T00:00:00Z") - 8 * 60 * 60 * 1000;
  const startSec = Math.floor(dayStartMs / 1000);
  const endSec = startSec + 24 * 60 * 60 - 1;
  return {
    date,
    startSec,
    endSec,
    formatCondition: "Created Date= " + date + " 00:00:00," + date + " 23:59:59"
  };
}

function assignmentTaskRowMatches(task, range, submittedAtSec) {
  if (!task || typeof task !== "object") return false;
  if (String(task.biz_name || "") !== ASSIGNMENT_TASK_EXPORT_BIZ_NAME) return false;
  if (String(task.export_name || "") !== ASSIGNMENT_TASK_EXPORT_NAME) return false;
  if (Number(task.station_id || 0) && Number(task.station_id) !== ASSIGNMENT_TASK_STATION_ID) return false;
  const condition = parseTaskCondition(task);
  const conditionStart = Number(condition?.gte?.ctime || 0);
  const conditionEnd = Number(condition?.lte?.ctime || 0);
  const exactDateRange = conditionStart === range.startSec && conditionEnd === range.endSec;
  const createdAt = Number(task.ctime || 0);
  const freshTask = createdAt >= submittedAtSec - 120 && createdAt <= Math.floor(Date.now() / 1000) + 60;
  const hasConditionRange = conditionStart > 0 || conditionEnd > 0;
  return exactDateRange || (!hasConditionRange && freshTask);
}

function findAssignmentTaskIdInResponse(json, range, submittedAtSec) {
  const directTaskId = Number(
    json?.data?.task_id || json?.task_id ||
    json?.data?.task?.task_id || json?.data?.export_task_id || 0
  );
  if (Number.isFinite(directTaskId) && directTaskId > 0) return directTaskId;

  const possibleLists = [
    json?.data?.task_list, json?.data?.tasks, json?.data?.list,
    json?.task_list, json?.tasks, json?.list
  ].filter(Array.isArray);
  for (const rows of possibleLists) {
    const match = rows
      .filter(task => assignmentTaskRowMatches(task, range, submittedAtSec))
      .sort((a, b) => Number(b?.ctime || 0) - Number(a?.ctime || 0))[0];
    const taskId = Number(match?.task_id || match?.taskId || 0);
    if (taskId > 0) return taskId;
  }
  return 0;
}

async function findSubmittedAssignmentTaskId(range, submittedAtSec, job) {
  const sources = ["fms", "fm", ""];
  const startTime = Math.max(0, submittedAtSec - 120);
  const deadline = Date.now() + 45000;
  let lastErrors = [];
  while (Date.now() < deadline) {
    if (job.cancelled) throw new Error("Assignment Task export cancelled.");
    const lookups = await Promise.allSettled(
      sources.map(source => listTasks(startTime, source, 1, false, 0))
    );
    for (let i = 0; i < lookups.length; i++) {
      const lookup = lookups[i];
      if (lookup.status !== "fulfilled") {
        lastErrors.push((sources[i] || "default") + ": " + (lookup.reason?.message || String(lookup.reason)));
        continue;
      }
      const match = (lookup.value || [])
        .filter(task => assignmentTaskRowMatches(task, range, submittedAtSec))
        .sort((a, b) => Number(b?.ctime || 0) - Number(a?.ctime || 0))[0];
      const taskId = Number(match?.task_id || match?.taskId || 0);
      if (taskId > 0) return taskId;
    }
    await sleep(1800);
  }
  const detail = lastErrors.length ? " Task-list lookup errors: " + [...new Set(lastErrors)].slice(0, 3).join("; ") + "." : "";
  throw new Error("SPX received the Assignment Task export request but did not expose its new feeder_assignment_task ID in the response or task list." + detail);
}

async function submitAssignmentTaskExport(job) {
  const range = assignmentTaskDateRange(job.selectedDate);
  const submittedAtSec = Math.floor(Date.now() / 1000);
  const query = fmQuery({
    ctime: String(range.startSec) + "," + String(range.endSec),
    format_condition: range.formatCondition
  });
  const url = SPX_ORIGIN + ASSIGNMENT_TASK_EXPORT_PATH + "?" + query;

  sendToPort(job.ownerPort, "BADOC_SPX_ASSIGNMENT_TASK_PROGRESS", {
    message: "Submitting Assignment Task export directly to SPX for " + range.date + " without opening an SPX tab…"
  });
  const response = await extensionFetchText(url, {
    method: "GET",
    headers: await getLinehaulRequestHeaders()
  });
  const json = parseJsonResponse("SPX Assignment Task export", response);
  if (!response.ok || Number(json?.retcode) !== 0) {
    throw new Error("SPX Assignment Task export request failed: " +
      (json?.message || "SPX export failed (HTTP " + response.status + ")."));
  }

  let taskId = findAssignmentTaskIdInResponse(json, range, submittedAtSec);
  if (!taskId) {
    sendToPort(job.ownerPort, "BADOC_SPX_ASSIGNMENT_TASK_PROGRESS", {
      message: "SPX accepted the Created Date export request. Locating its new feeder_assignment_task in the export task list…"
    });
    taskId = await findSubmittedAssignmentTaskId(range, submittedAtSec, job);
  }

  sendToPort(job.ownerPort, "BADOC_SPX_ASSIGNMENT_TASK_PROGRESS", {
    message: "SPX created Assignment Task export " + taskId + ". Waiting for the CSV…"
  });
  const data = json?.data || json || {};
  return {
    taskId,
    range,
    apiResult: json,
    directUrl: String(data.download_url || data.url || "").trim()
  };
}

async function runAssignmentTaskExportJob(job) {
  const port = job.ownerPort;
  try {
    job.startedAt = Date.now();
    const submitted = await submitAssignmentTaskExport(job);
    let csv = null;
    const taskId = Number(submitted.taskId || 0);

    if (submitted.directUrl) {
      csv = await downloadCsv(submitted.directUrl);
    } else if (taskId) {
      const waitStartSec = Math.max(0, Math.floor((job.startedAt - 10 * 60 * 1000) / 1000));
      let completedInfo = await waitForAssignedTodayExportTask(taskId, waitStartSec, job, "Assignment Task");
      const completedTask = completedInfo.task || {};
      if (completedTask.biz_name && String(completedTask.biz_name) !== ASSIGNMENT_TASK_EXPORT_BIZ_NAME) {
        throw new Error("SPX returned a different export type for Assignment Task " + taskId + ".");
      }
      if (completedTask.export_name && String(completedTask.export_name) !== ASSIGNMENT_TASK_EXPORT_NAME) {
        throw new Error("SPX returned a different export name for Assignment Task " + taskId + ".");
      }
      if (Number(completedTask.station_id || 0) && Number(completedTask.station_id) !== ASSIGNMENT_TASK_STATION_ID) {
        throw new Error("SPX returned an Assignment Task export from a different station.");
      }

      let directFileError = "";
      if (completedTask.file_name) {
        sendToPort(port, "BADOC_SPX_ASSIGNMENT_TASK_PROGRESS", {
          message: "Assignment Task " + taskId + " succeeded. Downloading its authenticated CSV file path…"
        });
        try {
          csv = await downloadAssignmentTaskFile(completedTask, taskId);
        } catch (error) {
          directFileError = error?.message || String(error);
          console.warn("SPX direct Assignment Task file download failed; checking media_id fallback:", directFileError);
        }
      }

      if (!csv) {
        let mediaId = completedInfo.mediaId || getExportMediaId(completedTask) || getExportMediaId(submitted.apiResult);
        if (!mediaId) {
          completedInfo = await waitForAssignmentTaskMediaId(taskId, completedInfo, job, "Assignment Task");
          mediaId = completedInfo.mediaId || getExportMediaId(completedInfo.task) || getExportMediaId(submitted.apiResult);
        }
        if (!mediaId) {
          const task = completedInfo.task || completedTask;
          const taskFields = Object.keys(task).slice(0, 24).join(", ") || "none";
          const diagnosticKeys = ["media_id", "is_mms_gray", "file_name", "export_source", "export_name", "biz_name", "export_status", "queue_position"];
          const diagnosticValues = diagnosticKeys.map(key => {
            const value = task[key];
            const rendered = value === undefined ? "missing" : value === null || value === "" ? "empty" : JSON.stringify(value);
            return key + "=" + rendered;
          }).join(", ");
          const lookupDetail = completedInfo.lookupErrors?.length
            ? " Metadata lookup errors: " + [...new Set(completedInfo.lookupErrors)].slice(0, 3).join("; ") + "."
            : "";
          throw new Error(
            "SPX completed Assignment Task " + taskId + ", but file_name and media_id remained unavailable after " +
            Math.round(ASSIGNMENT_TASK_MEDIA_ID_WAIT_MS / 1000) + " seconds of post-completion full-record checks. " +
            "Queue: " + (completedInfo.source || "default") + ". Task fields: " + taskFields +
            ". Key values: " + diagnosticValues +
            (directFileError ? ". Direct file download: " + directFileError : "") +
            ". The signed-download request was not sent because SPX requires media_id (code 40902)." + lookupDetail
          );
        }
        sendToPort(port, "BADOC_SPX_ASSIGNMENT_TASK_PROGRESS", {
          message: "Assignment Task " + taskId + " completed. Media ID recovered; requesting the signed CSV download…"
        });
        const signedUrl = await getSignedDownloadUrl(taskId, completedInfo.source, mediaId);
        csv = await downloadCsv(signedUrl);
      }
    } else {
      throw new Error("SPX did not return a usable Assignment Task task ID or download URL.");
    }

    const rowCount = Math.max(0, String(csv.text || "").split(/\r?\n/).filter(Boolean).length - 1);
    if (!rowCount) throw new Error("SPX Assignment Task export completed but contained no data rows.");
    sendToPort(port, "BADOC_SPX_ASSIGNMENT_TASK_CSV", {
      taskId: taskId || "direct",
      selectedDate: submitted.range.date,
      fileName: csv.fileName || "assignment_task.csv",
      csvText: csv.text,
      rowCount
    });
  } catch (error) {
    console.error("BADOC SPX Assignment Task export failed:", error);
    sendToPort(port, "BADOC_SPX_ASSIGNMENT_TASK_ERROR", {
      message: error?.message || String(error),
      selectedDate: job.selectedDate
    });
  } finally {
    releaseActiveJob(job);
  }
}

async function runParcelDeliveryJob(job) {
  try {
    job.startedAt = Date.now();
    progress("Starting Delivering / Delivered / On-Hold sync using the direct SPX export API…", {
      phase: "parcel-delivery-api"
    });

    const submitted = await submitParcelDeliveryExport(job);
    const taskId = submitted.taskId;
    const waitStartSec = Math.max(
      0,
      Math.floor((job.startedAt - 10 * 60 * 1000) / 1000)
    );

    const completed = await waitForCompletion(taskId, waitStartSec, job);

    if (!isParcelDeliveryTask(completed, job)) {
      throw new Error("The completed SPX task does not match the expected Delivering / Delivered / On-Hold export.");
    }

    progress(
      `SPX delivery task ${taskId} is complete. Getting a fresh signed download URL…`,
      { phase: "parcel-delivery-download-url", taskId }
    );

    const signedUrl = await getSignedDownloadUrl(taskId);
    progress("Downloading the completed Delivering / Delivered / On-Hold CSV directly…", {
      phase: "parcel-delivery-download",
      taskId
    });

    const csv = await downloadCsv(signedUrl);
    const rowCount = csv.text.split(/\r?\n/).filter(Boolean).length;
    const dataRows = Math.max(0, rowCount - 1);

    progress(
      `Downloaded ${dataRows.toLocaleString()} delivery-status rows. Sending to NOL3 Planning…`,
      { phase: "parcel-delivery-import", taskId }
    );

    sendToBadoc("BADOC_SPX_PARCEL_DELIVERY_CSV", {
      taskId,
      fileName: csv.fileName || "export_forward_order_delivery.csv",
      csvText: csv.text
    });
  } catch (error) {
    console.error("BADOC SPX direct Parcel delivery sync failed:", error);
    sendToBadoc("BADOC_SPX_ERROR", {
      message: error?.message || String(error),
      kind: "parcel-delivery"
    });
  } finally {
    releaseActiveJob(job);
  }
}

async function submitOneSecondaryExport(job, { statusId, statusName, endpoint, label }) {
  const range = parcelForwardDateRange();
  const body = {
    tracking_status: String(statusId),
    bulky_type: "1,0,2",
    ctime: `${range.startSec},${range.endSec}`,
    format_condition:
      `Status Log= ${statusName}; ` +
      `Bulky Type= Bulky,N/A,Non-Bulky; ` +
      `Created Date= ${range.startDate} 00:00:00,${range.endDate} 00:00:00; ` +
      `Driver= All`
  };
  progress(`Submitting SPX ${label} export (${range.startDate} → ${range.endDate})…`, {
    phase: "parcel-api-export", kind: "parcel-secondary", statusName, dateStart: range.startDate, dateEnd: range.endDate
  });
  const response = await extensionFetchText(`${SPX_ORIGIN}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json, text/plain, */*" },
    body: JSON.stringify(body)
  });
  const json = parseJsonResponse(`SPX ${label} export`, response);
  if (!response.ok || Number(json?.retcode) !== 0) {
    throw new Error(json?.message || `SPX ${label} export failed (HTTP ${response.status}).`);
  }
  const taskId = Number(json?.data?.task_id || json?.task_id || 0);
  if (!taskId) throw new Error(`SPX accepted the ${label} export request but returned no task ID.`);
  progress(`SPX ${label} export task ${taskId} created.`, { phase: "parcel-secondary-task", kind: "parcel-secondary", taskId, statusName });
  return { taskId, range, statusName, label };
}

async function downloadSecondaryExport(submitted, job) {
  const waitStartSec = Math.max(0, Math.floor((job.startedAt - 10 * 60 * 1000) / 1000));
  const completed = await waitForCompletion(submitted.taskId, waitStartSec, job);
  if (Number(completed?.station_id || 0) !== PARCEL_STATION_ID) {
    throw new Error(`The ${submitted.label} task station did not match BADOC HUB.`);
  }
  progress(`${submitted.label} export complete. Getting signed download URL…`, { phase: "parcel-secondary-download-url", kind: "parcel-secondary", taskId: submitted.taskId, statusName: submitted.statusName });
  const signedUrl = await getSignedDownloadUrl(submitted.taskId);
  const csv = await downloadCsv(signedUrl);
  sendToBadoc("BADOC_SPX_SECONDARY_PARCEL_CSV", {
    taskId: submitted.taskId, statusName: submitted.statusName,
    fileName: csv.fileName || `export_${submitted.label.toLowerCase().replace(/\s+/g, "_")}.csv`, csvText: csv.text
  });
  return Math.max(0, csv.text.split(/\r?\n/).filter(Boolean).length - 1);
}


const BADOC_FINANCE_SPX_REPORTS = {
  eod: { label:"EOD", route:"shippingFeeReceiptTicket/list", dateLabel:"Update Time", dateTime:true, filters:[["Status","All"]] },
  spp: { label:"SPP", route:"shippingFeeCollection/orderModuleHub", dateLabel:"COD Delivered Time", dateTime:true, filters:[["COD Collection Method","QRPH"],["COD Settlement Method","QRPH"]] },
  spm: { label:"SPM", route:"shippingFeeCollection/driverModuleHub", dateLabel:"Date", dateTime:false, filters:[["Collection Status","Fully Collected"]] }
};

async function financeBufferToCsv(buffer, fallbackName) {
  const bytes=new Uint8Array(buffer);
  if(!bytes.length)throw new Error("SPX returned an empty Finance export file.");
  let text="";
  if(bytes.length>3&&bytes[0]===0x50&&bytes[1]===0x4b){
    if(typeof xlsxToRows!=="function")throw new Error("SPX returned an XLSX workbook, but the extension spreadsheet reader is unavailable.");
    const rows=await xlsxToRows(buffer);
    const cell=value=>{
      const raw=String(value??"");
      return /[",\r\n]/.test(raw)?'"'+raw.replace(/"/g,'""')+'"':raw;
    };
    text=rows.map(row=>row.map(cell).join(",")).join("\r\n");
  }else{
    text=new TextDecoder("utf-8").decode(bytes);
  }
  text=String(text||"").replace(/^\uFEFF/,"");
  const trimmed=text.trim();
  if(!trimmed)throw new Error("SPX Finance export contained no CSV text.");
  if(/^(\{|\[|<!doctype|<html)/i.test(trimmed))throw new Error("SPX returned a JSON or HTML response instead of a Finance export file.");
  const name=String(fallbackName||"spx_finance_export").split(/[\\/]/).pop().replace(/\.(?:xlsx?|csv|txt)$/i,"").replace(/[^a-z0-9._-]+/gi,"_")||"spx_finance_export";
  return {text,fileName:name+".csv"};
}

async function runFinanceSpxExportJob(job) {
  const spec=BADOC_FINANCE_SPX_REPORTS[job.reportKey];
  const date=/^\d{4}-\d{2}-\d{2}$/.test(String(job.selectedDate||""))?job.selectedDate:phDateString();
  const send=(type,data={})=>sendToPort(job.ownerPort,type,{reportKey:job.reportKey,selectedDate:date,...data});
  let tabId=0;
  try {
    if(!spec)throw new Error("Unknown SPX Finance report. Choose EOD, SPP, or SPM.");
    send("BADOC_SPX_FINANCE_PROGRESS",{message:"Using the existing signed-in SPX tab for "+spec.label+" (no new tab)…"});
    const preferredWindowId=Number(job?.ownerPort?.sender?.tab?.windowId);
    const spxTabs=await extApi.tabs.query({url:`${SPX_ORIGIN}/*`});
    const usableTabs=spxTabs.filter(tab=>!tab.discarded&&Number.isInteger(Number(tab.id)));
    const sameWindowTabs=Number.isFinite(preferredWindowId)&&preferredWindowId>=0
      ?usableTabs.filter(tab=>Number(tab.windowId)===preferredWindowId):[];
    const candidates=sameWindowTabs.length?sameWindowTabs:usableTabs;
    // Prefer an inactive signed-in SPX tab so the user can keep working in Badoc Hub.
    candidates.sort((a,b)=>Number(!!a.active)-Number(!!b.active)||(b.lastAccessed||0)-(a.lastAccessed||0));
    const tab=candidates[0];
    tabId=Number(tab?.id||0);
    job.spxTabId=tabId;
    if(!tabId)throw new Error("No signed-in SPX tab was found. Open SPX and sign in first; Finance export will reuse that tab and will not open another one.");
    let loaded=false;
    for(let attempt=0;attempt<60;attempt++){
      if(job.cancelled)throw new Error("SPX Finance export was cancelled.");
      const current=await extApi.tabs.get(tabId);
      if(current?.status==="complete"){loaded=true;break;}
      await sleep(500);
    }
    if(!loaded)throw new Error("The existing SPX tab is still loading. Wait for SPX to finish loading, then retry.");
    send("BADOC_SPX_FINANCE_PROGRESS",{message:"Existing SPX session ready. Installing a live progress receiver in the existing SPX tab…"});
    const progressReceiver=await extApi.scripting.executeScript({
      target:{tabId},
      world:"ISOLATED",
      args:[String(job.startedAt||Date.now()),String(job.reportKey||"")],
      func:(progressToken,reportKey)=>{
        const api=(globalThis.browser||globalThis.chrome);
        if(!api?.runtime?.sendMessage)return {installed:false};
        const key="__BADOC_FINANCE_PROGRESS_RECEIVER_V1__";
        const previous=window[key];
        if(previous?.handler)window.removeEventListener("message",previous.handler);
        const handler=event=>{
          const data=event.data;
          if(event.source!==window||event.origin!==location.origin||!data||
             String(data.token||"")!==String(progressToken||"")||
             String(data.reportKey||"")!==String(reportKey||""))return;
          let message=null;
          if(data.source==="BADOC_FINANCE_SPX_PROGRESS_V1"){
            message={
              type:"BADOC_FINANCE_SPX_STAGE",
              token:String(progressToken||""),
              reportKey:String(reportKey||""),
              stage:String(data.stage||""),
              message:String(data.message||"")
            };
          }else if(data.source==="BADOC_FINANCE_SPX_RESULT_V1"){
            message={
              type:"BADOC_FINANCE_SPX_RESULT",
              token:String(progressToken||""),
              reportKey:String(reportKey||""),
              result:data.result&&typeof data.result==="object"?data.result:null
            };
            window.removeEventListener("message",handler);
            try{delete window[key];}catch(_){}
          }else return;
          try{
            const pending=api.runtime.sendMessage(message);
            if(pending&&typeof pending.catch==="function")pending.catch(()=>{});
          }catch(_){}
        };
        window.addEventListener("message",handler);
        window[key]={token:String(progressToken||""),handler};
        return {installed:true};
      }
    });
    if(!progressReceiver?.[0]?.result?.installed){
      throw new Error("Could not install the live SPX Finance progress receiver in the existing SPX tab. Reload the extension and retry.");
    }
    send("BADOC_SPX_FINANCE_PROGRESS",{message:"Live progress receiver connected. Applying "+spec.label+" date and report filters…"});
    let resolvePageResult;
    job.pageResultPromise=new Promise(resolve=>{resolvePageResult=resolve;});
    job.resolvePageResult=resolvePageResult;
    const injected=await extApi.scripting.executeScript({
      target:{tabId},
      world:"MAIN",
      args:[job.reportKey,date,spec,String(job.startedAt||Date.now())],
      func:async(reportKey,selectedDate,config,progressToken)=>{
        const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        let currentStage="starting";
        let currentProgressMessage="";
        const progress=(stage,message)=>{
          currentStage=String(stage||"").slice(0,64);
          currentProgressMessage=String(message||"").slice(0,320);
          const text=currentProgressMessage;
          try{
            window.postMessage({
              source:"BADOC_FINANCE_SPX_PROGRESS_V1",
              token:String(progressToken||""),
              reportKey:String(reportKey||""),
              selectedDate:String(selectedDate||""),
              stage:String(stage||"").slice(0,64),
              message:text,
              updatedAt:Date.now()
            },location.origin);
          }catch(_){}
        };
        const norm=value=>String(value??"").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
        const visible=el=>{
          if(!el||!el.isConnected)return false;
          const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
          return rect.width>0&&rect.height>0&&style.display!=="none"&&style.visibility!=="hidden";
        };
        const waitFor=async(test,timeout=30000,label="SPX page")=>{
          const start=Date.now();
          let lastProgressAt=0;
          while(Date.now()-start<timeout){
            try{const value=test();if(value)return value;}catch(_){}
            const elapsed=Date.now()-start;
            if(elapsed-lastProgressAt>=5000){
              progress("waiting", "Waiting for "+label+"… "+Math.max(1,Math.ceil((timeout-elapsed)/1000))+"s remaining.");
              lastProgressAt=elapsed;
            }
            await sleep(250);
          }
          throw new Error(label+" was not ready after "+Math.ceil(timeout/1000)+" seconds.");
        };
        if(location.origin!=="https://spx.shopee.ph")throw new Error("The export tab is not on the SPX portal.");
        progress("page", "SPX page detected. Checking that Finance content is ready…");
        await waitFor(()=>document.body&&document.body.innerText.length>20,30000,"SPX Finance content");
        const originalHash=location.hash||"#/";
        const restoreRoute=!location.hash.includes(config.route);
        try{
          progress("route", restoreRoute ? "Opening SPX "+config.label+" Finance page…" : "SPX "+config.label+" Finance page is already open.");
          if(restoreRoute){
            location.hash="#/"+config.route;
            await waitFor(()=>location.hash.includes(config.route),30000,"SPX Finance route "+config.route);
          }
          progress("route-ready", "SPX "+config.label+" Finance page opened. Locating its filters…");
        const findFormItem=label=>{
          const wanted=norm(label);
          const labelNode=Array.from(document.querySelectorAll(".ssc-form-item-label"))
            .find(el=>visible(el)&&norm(el.textContent)===wanted);
          if(!labelNode)return null;
          const node=labelNode.closest(".ssc-form-item");
          if(!node)return null;
          return {node,label:labelNode,content:node.querySelector(".ssc-form-item-content")};
        };
        const setNativeValue=(input,value)=>{
          const descriptor=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value");
          if(descriptor?.set)descriptor.set.call(input,value);else input.value=value;
          input.dispatchEvent(new Event("input",{bubbles:true}));
          input.dispatchEvent(new Event("change",{bubbles:true}));
          input.dispatchEvent(new Event("blur",{bubbles:true}));
        };
        progress("date-filter", "Looking for the SPX "+config.dateLabel+" date filter…");
        const dateGroup=await waitFor(()=>findFormItem(config.dateLabel),25000,config.dateLabel+" date filter");
        const getDateInputs=()=>Array.from(dateGroup.node.querySelectorAll("input")).filter(visible);
        let dateInputs=getDateInputs();
        if(dateInputs.length!==2)throw new Error("Expected two "+config.dateLabel+" date-range fields; found "+dateInputs.length+".");
        progress("date-range", "Reading the "+config.dateLabel+" date range for "+selectedDate+"…");
        const slashDate=selectedDate.replace(/-/g,"/");
        const targetDay=String(Number(selectedDate.slice(8,10)));
        const startTime="00:00:00";
        const endTime="23:59:59";
        const inputDateMatches=input=>String(input.value||"").replace(/-/g,"/").includes(slashDate);
        const extractTime=value=>(String(value||"").match(/\b\d{2}:\d{2}:\d{2}\b/)||[])[0]||"";
        const expectedTimes=[startTime,endTime];
        const needsDate=!dateInputs.every(inputDateMatches);
        const needsTime=!!config.dateTime&&dateInputs.some((input,index)=>extractTime(input.value)!==expectedTimes[index]);
        if(needsDate||needsTime){
          progress("calendar", "Opening the SPX "+config.dateLabel+" calendar…");
          dateInputs[0].click();
          await waitFor(()=>Array.from(document.querySelectorAll("li.ssc-date-table-date-cell-wrap")).some(visible),15000,config.dateLabel+" calendar");
          if(needsDate){
            const dateCells=Array.from(document.querySelectorAll("li.ssc-date-table-date-cell-wrap"))
              .filter(el=>visible(el)&&norm(el.textContent)===targetDay)
              .sort((a,b)=>a.getBoundingClientRect().left-b.getBoundingClientRect().left);
            if(!dateCells.length)throw new Error("SPX calendar does not show day "+targetDay+" for "+selectedDate+".");
            // SPX opens the selected start month on the left and the next month on the right.
            progress("calendar-day", "Selecting "+selectedDate+" in the SPX "+config.dateLabel+" calendar…");
            dateCells[0].click();
            await sleep(300);
          }
          if(config.dateTime){
            const timeInputs=Array.from(document.querySelectorAll("input"))
              .filter(input=>visible(input)&&/^\d{2}:\d{2}:\d{2}$/.test(String(input.value||"")))
              .sort((a,b)=>a.getBoundingClientRect().left-b.getBoundingClientRect().left);
            if(timeInputs.length!==2)throw new Error("Expected two visible "+config.dateLabel+" time fields; found "+timeInputs.length+".");
            progress("date-time", "Setting the full-day "+config.dateLabel+" time range…");
            setNativeValue(timeInputs[0],startTime);
            setNativeValue(timeInputs[1],endTime);
            await sleep(250);
            if(timeInputs[0].value!==startTime||timeInputs[1].value!==endTime){
              throw new Error("SPX did not retain the "+config.dateLabel+" time range.");
            }
          }
          const confirmNode=Array.from(document.querySelectorAll("span,div,button"))
            .filter(el=>visible(el)&&norm(el.textContent)==="matukoy")
            .sort((a,b)=>a.outerHTML.length-b.outerHTML.length)[0];
          if(!confirmNode)throw new Error("SPX "+config.dateLabel+" calendar confirmation control (matukoy) was not found.");
          confirmNode.click();
          await sleep(500);
          dateInputs=getDateInputs();
        }
        if(dateInputs.length!==2||!dateInputs.every(inputDateMatches)){
          throw new Error("SPX did not retain "+config.dateLabel+" = "+selectedDate+". Current values: "+dateInputs.map(x=>x.value).join(" → "));
        }
        if(config.dateTime){
          const retainedTimes=dateInputs.map(input=>extractTime(input.value));
          if(retainedTimes.every(Boolean)&&
             (retainedTimes[0]!==startTime||retainedTimes[1]!==endTime)){
            throw new Error("SPX did not retain the full-day "+config.dateLabel+" time range. Current values: "+retainedTimes.join(" → "));
          }
        }
        progress("date-confirmed", "SPX "+config.dateLabel+" date range confirmed. Applying report filters…");
        const ensureFilter=async(label,value)=>{
          progress("filter", "Setting SPX "+label+" to "+value+"…");
          let group=findFormItem(label);
          if(!group&&reportKey==="spp"&&(label==="COD Collection Method"||label==="COD Settlement Method")){
            const moreNode=Array.from(document.querySelectorAll("span,div,button,a"))
              .filter(el=>visible(el)&&norm(el.textContent)==="more")
              .sort((a,b)=>a.outerHTML.length-b.outerHTML.length)[0];
            if(!moreNode)throw new Error("SPX More filter control was not found before "+label+".");
            (moreNode.closest("button,[role=button],a")||moreNode).click();
            await waitFor(()=>findFormItem(label),10000,"SPX expanded "+label+" filter");
            group=findFormItem(label);
          }
          if(!group)throw new Error("Could not locate the SPX "+label+" filter.");
          const control=group.node.querySelector(".ssc-select-reference");
          if(!control)throw new Error("SPX "+label+" is not an available custom dropdown.");
          if(norm(control.textContent)===norm(value))return;
          const controlRect=control.getBoundingClientRect();
          control.click();
          await sleep(300);
          const wanted=norm(value);
          const option=Array.from(document.querySelectorAll("span,li,div"))
            .filter(el=>visible(el)&&norm(el.textContent)===wanted&&
              !Array.from(el.children).some(child=>norm(child.textContent)===wanted))
            .map(el=>{
              const rect=el.getBoundingClientRect();
              const dx=Math.max(controlRect.left-rect.right,0,rect.left-controlRect.right);
              const dy=Math.max(controlRect.top-rect.bottom,0,rect.top-controlRect.bottom);
              return {el,dx,dy,distance:dx+dy};
            })
            .filter(item=>item.dx<=180&&item.dy<=380)
            .sort((a,b)=>a.distance-b.distance)[0];
          if(!option)throw new Error("SPX "+label+" dropdown did not show the exact option "+value+".");
          option.el.click();
          await waitFor(()=>norm(control.textContent)===wanted,5000,"SPX "+label+" = "+value);
        };
        for(const [label,value] of (config.filters||[]))await ensureFilter(label,value);
        progress("search-button", "Finding the SPX Search button…");
        const searchButton=await waitFor(()=>{
          return Array.from(document.querySelectorAll("button,[role=button],input[type=button]"))
            .filter(visible)
            .find(el=>norm(el.innerText||el.value||el.getAttribute("aria-label"))==="search");
        },15000,"SPX Search button");
        // Watch the actual request lifecycle. A quiet-looking empty table is not
        // a search result until SPX has completed its Search request and rendered it.
        const searchRequests=[];
        let searchTracking=true;
        let searchRequestStarted=false;
        let pendingSearchRequests=0;
        let searchLastActivity=Date.now();
        const isFinanceListPath=value=>/\/api\/spx\/financev2\/adminapi\/ticket\/list(?:\/|$)/i.test(String(value||""));
        // Only the Finance ticket-list request represents completion of this Search.
        // SPX also sends telemetry, device-report, and notification traffic in parallel;
        // those unrelated requests may remain pending and must not block the export.
        const beginSearchRequest=(method,url)=>{
          if(!searchTracking)return null;
          let path=String(url||"");
          try{path=new URL(path,location.href).pathname;}catch(_){}
          if(!isFinanceListPath(path))return null;
          searchRequestStarted=true;
          pendingSearchRequests++;
          searchLastActivity=Date.now();
          const request={method:String(method||"GET").toUpperCase(),path,status:0,finished:false};
          searchRequests.push(request);
          if(searchRequests.length>12)searchRequests.shift();
          return request;
        };
        const summarizeFinanceSearchPayload=bodyText=>{
          const raw=String(bodyText||"");
          if(!raw.trim())return {json:false,reason:"empty response body"};
          if(raw.length>8*1024*1024)return {json:false,reason:"response body exceeds 8 MB inspection limit",bytes:raw.length};
          let payload;
          try{payload=JSON.parse(raw);}
          catch(_){return {json:false,reason:"response was not valid JSON",preview:raw.slice(0,220).replace(/\s+/g," ")};}
          const candidates=[];
          const totals=[];
          const rootMessages=[];
          const walk=(value,path,depth)=>{
            if(value==null||depth>8)return;
            if(Array.isArray(value)){
              const objectRows=value.filter(item=>item&&typeof item==="object"&&!Array.isArray(item));
              if(objectRows.length||value.length===0){
                const first=objectRows[0]||null;
                candidates.push({
                  path,count:objectRows.length,arrayLength:value.length,
                  keys:first?Object.keys(first).slice(0,40):[]
                });
              }
              value.slice(0,4).forEach((item,index)=>walk(item,path+"["+index+"]",depth+1));
              return;
            }
            if(typeof value!=="object")return;
            for(const [key,child] of Object.entries(value)){
              if(typeof child==="number"&&Number.isFinite(child)&&/(?:^total$|total.?count|total.?num|record.?count|row.?count|total.?records)/i.test(key)){
                totals.push({path:path+"."+key,value:child});
              }else if(typeof child==="string"&&/(?:^message$|^msg$|^error$)/i.test(key)&&child.trim()){
                rootMessages.push(child.trim().slice(0,240));
              }
              if(child&&typeof child==="object")walk(child,path+"."+key,depth+1);
            }
          };
          walk(payload,"$",0);
          const ranked=candidates.sort((left,right)=>{
            const score=item=>(
              (/(?:^\$\.data|\.data\.|\.list|\.rows|\.records|\.items)/i.test(item.path)?100:0)+
              Math.min(item.count,1000)
            );
            return score(right)-score(left);
          });
          const total=totals.sort((left,right)=>{
            const score=item=>(/total.?count|total.?num|total.?records/i.test(item.path)?10:0)+(/\.data\./i.test(item.path)?5:0);
            return score(right)-score(left);
          })[0]||null;
          const retcode=payload&&typeof payload==="object"&&!Array.isArray(payload)
            ?(payload.retcode??payload.ret_code??payload.code??payload.errno??null):null;
          return {
            json:true,
            topLevelKeys:payload&&typeof payload==="object"&&!Array.isArray(payload)?Object.keys(payload).slice(0,40):[],
            retcode:retcode==null?null:String(retcode).slice(0,60),
            message:rootMessages[0]||"",
            recordCount:total?Number(total.value):(ranked[0]?.count??null),
            recordArrayPath:ranked[0]?.path||"",
            declaredTotal:total?Number(total.value):null,
            recordKeys:ranked[0]?.keys||[],
            candidates:ranked.slice(0,5).map(item=>({path:item.path,count:item.count,arrayLength:item.arrayLength,keys:item.keys}))
          };
        };
        const finishSearchRequest=(request,status,bodyText)=>{
          if(!request||request.finished)return;
          request.finished=true;
          request.status=Number(status||0);
          if(isFinanceListPath(request.path)){
            request.payloadSummary=summarizeFinanceSearchPayload(bodyText);
          }
          pendingSearchRequests=Math.max(0,pendingSearchRequests-1);
          searchLastActivity=Date.now();
        };
        const nativeSearchFetch=window.fetch;
        const nativeSearchXhrOpen=XMLHttpRequest.prototype.open;
        const nativeSearchXhrSend=XMLHttpRequest.prototype.send;
        window.fetch=function(input,init){
          const url=String(input&&input.url?input.url:input||"");
          const method=String(init?.method||(input&&input.method)||"GET").toUpperCase();
          const request=beginSearchRequest(method,url);
          let pending;
          try{pending=nativeSearchFetch.apply(this,arguments);}
          catch(error){finishSearchRequest(request,0);throw error;}
          if(!request)return pending;
          return pending.then(async response=>{
            if(isFinanceListPath(request.path)){
              try{
                const responseBody=await response.clone().text();
                finishSearchRequest(request,response.status,responseBody);
              }catch(_){finishSearchRequest(request,response.status,"");}
            }else finishSearchRequest(request,response.status);
            return response;
          },error=>{
            finishSearchRequest(request,0);
            throw error;
          });
        };
        XMLHttpRequest.prototype.open=function(method,url){
          this.__badocFinanceSearchRequest={method:String(method||"GET").toUpperCase(),url:String(url||"")};
          return nativeSearchXhrOpen.apply(this,arguments);
        };
        XMLHttpRequest.prototype.send=function(){
          const meta=this.__badocFinanceSearchRequest||{};
          const request=beginSearchRequest(meta.method,meta.url);
          if(request){
            const xhr=this;
            this.addEventListener("loadend",()=>{
              let responseBody="";
              if(isFinanceListPath(request.path)){
                try{
                  if(xhr.responseType==="json")responseBody=JSON.stringify(xhr.response??null);
                  else if(!xhr.responseType||xhr.responseType==="text")responseBody=String(xhr.responseText||"");
                  else if(xhr.response&&typeof xhr.response==="object")responseBody=JSON.stringify(xhr.response);
                }catch(_){}
              }
              finishSearchRequest(request,xhr.status,responseBody);
            },{once:true});
          }
          try{return nativeSearchXhrSend.apply(this,arguments);}
          catch(error){finishSearchRequest(request,0);throw error;}
        };
        const getResultsTable=()=>Array.from(document.querySelectorAll("table"))
          .find(table=>visible(table)&&table.querySelectorAll("thead th").length>0)||null;
        const getResultRows=table=>Array.from(table?.querySelectorAll("tbody tr")||[])
          .filter(row=>{
            if(!visible(row))return false;
            const cells=Array.from(row.querySelectorAll("td"));
            if(!cells.length)return false;
            const rowText=norm(row.innerText||row.textContent);
            if(!rowText||/^(no data|no records|no results|暂无数据|没有数据)$/.test(rowText))return false;
            return cells.some(cell=>norm(cell.innerText||cell.textContent)!=="");
          });
        let table=null;
        let visibleRows=0;
        try{
          progress("search", "SPX filters are set. Running Search for "+selectedDate+"…");
          const searchClickedAt=Date.now();
          searchButton.click();
          let lastProgressAt=searchClickedAt;
          let lastRowsSignature=null;
          let rowsStableSince=Date.now();
          let settled=false;
          while(Date.now()-searchClickedAt<90000){
            const now=Date.now();
            const loading=Array.from(document.querySelectorAll(".ant-spin-spinning,.el-loading-mask,.ssc-spin-spinning,[aria-busy=true]"))
              .some(visible);
            const currentTable=getResultsTable();
            const currentRows=getResultRows(currentTable);
            const rowsSignature=currentTable
              ?currentRows.slice(0,25).map(row=>norm(row.innerText||row.textContent)).join("|")
              :"<table-not-ready>";
            if(rowsSignature!==lastRowsSignature){
              lastRowsSignature=rowsSignature;
              rowsStableSince=now;
            }
            const requestQuiet=searchRequestStarted&&pendingSearchRequests===0&&now-searchLastActivity>=1800;
            const domQuiet=now-rowsStableSince>=1600;
            if(searchRequestStarted&&requestQuiet&&domQuiet&&!loading&&now-searchClickedAt>=2200){
              table=currentTable;
              visibleRows=currentRows.length;
              settled=true;
              break;
            }
            if(!searchRequestStarted&&now-searchClickedAt>=15000){
              const currentCount=currentRows.length;
              throw new Error("SPX Search was clicked, but no Search network request was detected within 15 seconds. The table currently shows "+currentCount+" row(s), which is not treated as a confirmed result. Check whether SPX accepted the Search action and whether the page is responsive.");
            }
            if(now-lastProgressAt>=5000){
              const pendingText=pendingSearchRequests+" request(s) still active";
              const rowText=currentRows.length
                ?currentRows.length.toLocaleString()+" visible data row(s) so far"
                :"no data rows rendered yet; result count is not final";
              progress("search",searchRequestStarted
                ?"Waiting for SPX Search to finish… "+pendingText+"; "+rowText+"."
                :"Waiting for SPX to start its Search request…");
              lastProgressAt=now;
            }
            await sleep(250);
          }
          if(!settled){
            const recent=searchRequests.slice(-6).map(item=>item.method+" "+item.path+" [HTTP "+item.status+"]").join("; ");
            throw new Error("SPX Search did not settle within 90 seconds. Pending requests: "+pendingSearchRequests+". Recent requests: "+(recent||"none captured")+".");
          }
        }finally{
          searchTracking=false;
          window.fetch=nativeSearchFetch;
          XMLHttpRequest.prototype.open=nativeSearchXhrOpen;
          XMLHttpRequest.prototype.send=nativeSearchXhrSend;
        }
        progress("results", "SPX Search request completed. Confirming the rendered results…");
        table=table||getResultsTable();
        visibleRows=table?getResultRows(table).length:0;
        const financeListRequest=[...searchRequests].reverse().find(item=>isFinanceListPath(item.path));
        const financePayload=financeListRequest?.payloadSummary||null;
        const financeRetcode=financePayload?.retcode;
        if(financeRetcode!==null&&financeRetcode!==undefined&&financeRetcode!==""&&!/^(?:0|200|success)$/i.test(String(financeRetcode))){
          throw new Error("SPX Finance Search API rejected the query despite HTTP "+financeListRequest.status+". API code: "+financeRetcode+". "+String(financePayload?.message||"").slice(0,240)+" Response keys: "+(financePayload?.topLevelKeys||[]).join(", ")+".");
        }
        if(!visibleRows){
          const apiCount=financePayload?.recordCount;
          if(apiCount!==null&&apiCount!==undefined&&Number.isFinite(Number(apiCount))&&Number(apiCount)>0){
            visibleRows=Number(apiCount);
            progress("results","SPX Finance API returned "+visibleRows.toLocaleString()+" record(s) at "+(financePayload.recordArrayPath||"its data array")+". The page did not render standard table rows; continuing with the SPX export action.");
          }else if(apiCount!==null&&apiCount!==undefined&&Number.isFinite(Number(apiCount))&&Number(apiCount)===0){
            throw new Error("SPX Finance API confirmed 0 records for "+config.label+" on "+selectedDate+". API response: "+String(financePayload?.message||"").slice(0,240)+". Data array: "+(financePayload.recordArrayPath||"not identified")+". Declared total: "+String(financePayload.declaredTotal??"not provided")+". Check the SPX date range and report filters.");
          }else{
            const responseDetails=financePayload
              ?"HTTP "+financeListRequest.status+" JSON="+financePayload.json+"; top-level keys: "+(financePayload.topLevelKeys||[]).join(", ")+"; message: "+String(financePayload.message||"none")+"; candidate arrays: "+(financePayload.candidates||[]).map(item=>item.path+" ("+item.count+")").join(", ")
              :"No JSON body was captured from "+(financeListRequest?.method||"the Search")+" "+(financeListRequest?.path||"/api/spx/financev2/adminapi/ticket/list")+".";
            const recent=searchRequests.slice(-8).map(item=>item.method+" "+item.path+" [HTTP "+item.status+"]").join("; ");
            throw new Error("SPX Search returned no visible table rows and the Finance API payload could not confirm a record count. "+responseDetails+". Other Search requests: "+recent+". Export was not started.");
          }
        }
        const confirmedDateGroup=findFormItem(config.dateLabel);
        const confirmedDateInputs=confirmedDateGroup
          ?Array.from(confirmedDateGroup.node.querySelectorAll("input")).filter(visible)
          :[];
        if(confirmedDateInputs.length!==2||!confirmedDateInputs.every(inputDateMatches)){
          throw new Error("SPX "+config.dateLabel+" changed after Search. Expected "+selectedDate+" for both date-range fields; current values: "+confirmedDateInputs.map(input=>input.value).join(" → ")+".");
        }
        const startValue=String(confirmedDateInputs[0].value||"").trim();
        const endValue=String(confirmedDateInputs[1].value||"").trim();
        const filterSummary=config.dateLabel+" "+startValue+" → "+endValue+"; "+(config.filters||[]).map(item=>item.join(" = ")).join("; ");

        const capturedResponses=[];
        const pendingCaptures=[];
        const observedRequests=[];
        let captureEnabled=false;
        let capturedBlob=null;
        let capturedBlobName="";
        let capturedHref="";
        const nativeFetch=window.fetch;
        const nativeXhrOpen=XMLHttpRequest.prototype.open;
        const nativeXhrSend=XMLHttpRequest.prototype.send;
        const nativeCreateObjectURL=URL.createObjectURL;
        const nativeAnchorClick=HTMLAnchorElement.prototype.click;
        const nativeWindowOpen=window.open;
        const isExportPath=value=>{
          try{return /export|download/i.test(new URL(String(value||""),location.href).pathname);}
          catch(_){return /export|download/i.test(String(value||""));}
        };
        const getTaskId=(value,depth=0,allowGenericId=false)=>{
          if(value==null||depth>7)return 0;
          if(Array.isArray(value)){for(const item of value){const id=getTaskId(item,depth+1,allowGenericId);if(id)return id;}return 0;}
          if(typeof value!=="object")return 0;
          const keys=["task_id","taskId","export_task_id","exportTaskId","export_id","exportId","export_task"];
          if(allowGenericId)keys.push("id");
          for(const key of keys){
            const id=Number(value[key]||0);
            if(Number.isSafeInteger(id)&&id>0)return id;
          }
          for(const key of ["task","export_task","exportTask","data","result"]){
            const id=getTaskId(value[key],depth+1,allowGenericId);
            if(id)return id;
          }
          return 0;
        };
        const getDownloadUrl=(value,depth=0,parentKey="")=>{
          if(value==null||depth>7||typeof value!=="object")return "";
          const keys=["download_url","signed_download_url","file_url","downloadUrl","signedUrl","fileUrl"];
          if(/download|file|export/i.test(parentKey))keys.push("url");
          for(const key of keys){
            const url=String(value[key]||"").trim();
            if(/^https?:\/\//i.test(url))return url;
          }
          for(const key of ["data","result","task","export_task","exportTask","download","file"]){
            const url=getDownloadUrl(value[key],depth+1,key);
            if(url)return url;
          }
          return "";
        };
        const summarizeExportPayload=(value)=>{
          if(!value||typeof value!=="object")return {json:false,topLevelKeys:[]};
          const interesting=[];
          const visit=(node,path,depth)=>{
            if(node==null||depth>6)return;
            if(Array.isArray(node)){node.slice(0,4).forEach((item,index)=>visit(item,path+"["+index+"]",depth+1));return;}
            if(typeof node!=="object")return;
            for(const [key,child] of Object.entries(node)){
              if(/task.?id|export.?id|download.?url|file.?url|signed.?url/i.test(key)){
                interesting.push(path+"."+key);
              }
              if(child&&typeof child==="object")visit(child,path+"."+key,depth+1);
            }
          };
          visit(value,"$",0);
          const data=value.data&&typeof value.data==="object"?value.data:null;
          const retcode=value.retcode??value.ret_code??value.code??value.errno??null;
          return {
            json:true,
            topLevelKeys:Object.keys(value).slice(0,24),
            dataKeys:data&&!Array.isArray(data)?Object.keys(data).slice(0,24):[],
            retcode:retcode==null?"":String(retcode).slice(0,60),
            message:String(value.message||value.msg||value.error||"").slice(0,180),
            taskAndFileKeys:interesting.slice(0,16),
            taskId:getTaskId(value,0,true),
            downloadUrl:!!getDownloadUrl(value)
          };
        };
        const toBase64=buffer=>{
          const bytes=new Uint8Array(buffer);
          let binary="";
          for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,offset+0x8000));
          return btoa(binary);
        };
        const parseDispositionName=value=>{
          const match=String(value||"").match(/filename\*?=(?:UTF-8''|")?([^;"\r\n]+)/i);
          return match?.[1]?decodeURIComponent(match[1].replace(/["']/g,"").trim()):"";
        };
        const recordResponse=async(meta,body)=>{
          if(!captureEnabled)return;
          const url=String(meta.url||"");
          let path=url, sameOrigin=false;
          try{
            const parsedUrl=new URL(url,location.href);
            path=parsedUrl.pathname;
            sameOrigin=parsedUrl.origin===location.origin;
          }catch(_){}
          let parsed=null;
          const bodyText=typeof body.text==="string"?body.text:"";
          if(bodyText&&bodyText.length<=2*1024*1024){
            try{parsed=JSON.parse(bodyText);}catch(_){}
          }
          const exportPath=isExportPath(url);
          const taskId=getTaskId(parsed,0,exportPath);
          const downloadUrl=getDownloadUrl(parsed);
          const type=String(meta.contentType||"").toLowerCase();
          const isFile=/csv|excel|spreadsheet|octet-stream|application\/zip|application\/vnd|application\/pdf/i.test(type);
          const apiRequest=sameOrigin&&/^\/api\//i.test(path);
          const summary=summarizeExportPayload(parsed);
          if(apiRequest||exportPath||taskId||downloadUrl||isFile){
            observedRequests.push({
              path,method:String(meta.method||"GET").toUpperCase(),status:Number(meta.status||0),
              contentType:type,observedAt:Date.now(),summary
            });
            if(observedRequests.length>40)observedRequests.shift();
          }
          if(!exportPath&&!taskId&&!downloadUrl&&!isFile)return;
          capturedResponses.push({
            path,method:String(meta.method||"GET"),status:Number(meta.status||0),
            ok:!!meta.ok,contentType:type,contentDisposition:String(meta.contentDisposition||""),
            fileName:parseDispositionName(meta.contentDisposition)||capturedBlobName,
            text:bodyText.slice(0,2*1024*1024),
            base64:typeof body.base64==="string"?body.base64:"",
            taskId,downloadUrl,summary
          });
        };
        window.fetch=function(input,init){
          const requestUrl=String(input&&input.url?input.url:input||"");
          const requestMethod=String(init?.method||(input&&input.method)||"GET").toUpperCase();
          const promise=nativeFetch.apply(this,arguments);
          if(captureEnabled){
            const capture=promise.then(async response=>{
              try{
                const clone=response.clone();
                const contentType=clone.headers.get("content-type")||"";
                const disposition=clone.headers.get("content-disposition")||"";
                const type=contentType.toLowerCase();
                if(/csv|excel|spreadsheet|octet-stream|application\/zip|application\/vnd/i.test(type)){
                  await recordResponse({url:response.url||requestUrl,method:requestMethod,status:response.status,ok:response.ok,contentType,contentDisposition:disposition},{base64:toBase64(await clone.arrayBuffer())});
                }else{
                  await recordResponse({url:response.url||requestUrl,method:requestMethod,status:response.status,ok:response.ok,contentType,contentDisposition:disposition},{text:await clone.text()});
                }
              }catch(_){}
            }).catch(()=>{});
            pendingCaptures.push(capture);
          }
          return promise;
        };
        XMLHttpRequest.prototype.open=function(method,url){
          this.__badocFinanceMeta={method:String(method||"GET").toUpperCase(),url:String(url||"")};
          return nativeXhrOpen.apply(this,arguments);
        };
        XMLHttpRequest.prototype.send=function(body){
          if(captureEnabled){
            const xhr=this,meta=xhr.__badocFinanceMeta||{method:"GET",url:""};
            const capture=new Promise(resolve=>{
              xhr.addEventListener("loadend",async()=>{
                try{
                  const contentType=xhr.getResponseHeader("content-type")||"";
                  const disposition=xhr.getResponseHeader("content-disposition")||"";
                  let payload={};
                  if(xhr.response instanceof Blob)payload.base64=toBase64(await xhr.response.arrayBuffer());
                  else if(xhr.response instanceof ArrayBuffer)payload.base64=toBase64(xhr.response);
                  else if(xhr.responseType==="json")payload.text=JSON.stringify(xhr.response??{});
                  else{
                    try{payload.text=String(xhr.responseText||"");}
                    catch(_){payload.text=typeof xhr.response==="string"?xhr.response:"";}
                  }
                  await recordResponse({url:xhr.responseURL||meta.url,method:meta.method,status:xhr.status,ok:xhr.status>=200&&xhr.status<300,contentType,contentDisposition:disposition},payload);
                }catch(_){}
                resolve();
              },{once:true});
            });
            pendingCaptures.push(capture);
          }
          return nativeXhrSend.apply(this,arguments);
        };
        URL.createObjectURL=function(blob){
          if(captureEnabled&&blob instanceof Blob){
            capturedBlob=blob;
            capturedBlobName=String(blob.name||capturedBlobName||"");
          }
          return nativeCreateObjectURL.apply(this,arguments);
        };
        HTMLAnchorElement.prototype.click=function(){
          if(captureEnabled){
            capturedBlobName=this.download||capturedBlobName;
            capturedHref=this.href||capturedHref;
          }
          return nativeAnchorClick.apply(this,arguments);
        };
        window.open=function(url){
          if(captureEnabled&&url){capturedHref=String(url);return null;}
          return nativeWindowOpen.apply(this,arguments);
        };
        try{
          progress("export-button","SPX results are ready. Locating the Finance Export dropdown…");
          const textOf=el=>String(el?.innerText||el?.textContent||"").replace(/\s+/g," ").trim();
          const normKey=value=>String(value||"").normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"").trim();
          const attrValues=el=>[el?.getAttribute?.("aria-label"),el?.getAttribute?.("title"),el?.getAttribute?.("data-testid"),el?.getAttribute?.("data-test"),el?.getAttribute?.("data-tooltip"),el?.getAttribute?.("aria-description")].filter(Boolean).map(String);
          const labelsOf=el=>[textOf(el),...attrValues(el)].filter(Boolean);
          const deepVisible=el=>{
            if(!el||el.isConnected===false)return false;
            const doc=el.ownerDocument||document,view=doc.defaultView||window,rect=el.getBoundingClientRect();
            if(!(rect.width>0&&rect.height>0))return false;
            for(let node=el;node&&node!==doc.documentElement;node=node.parentElement){
              const style=view.getComputedStyle(node);
              if(style.display==="none"||style.visibility==="hidden"||Number(style.opacity)===0||node.hidden||node.getAttribute?.("aria-hidden")==="true")return false;
            }
            return true;
          };
          const isDisabled=el=>!!el?.disabled||el?.getAttribute?.("aria-disabled")==="true"||el?.hasAttribute?.("disabled")||/(^|\s)(disabled|is-disabled)(\s|$)/i.test(String(el?.className||""));
          const isActionable=el=>{
            if(!el)return false;
            const tag=String(el.tagName||"").toLowerCase(),role=String(el.getAttribute?.("role")||""),cls=String(el.className?.baseVal||el.className||"");
            const view=el.ownerDocument?.defaultView||window,style=view.getComputedStyle(el);
            return tag==="button"||tag==="a"||role==="button"||role==="menuitem"||el.hasAttribute?.("tabindex")||el.hasAttribute?.("aria-haspopup")||el.hasAttribute?.("aria-controls")||typeof el.onclick==="function"||/button|dropdown|caret|trigger|action|menu-item/i.test(cls)||style.cursor==="pointer";
          };
          const allElements=()=>{
            const roots=[document],out=[],seen=new Set();
            for(const frame of document.querySelectorAll("iframe")){try{if(frame.contentDocument)roots.push(frame.contentDocument);}catch(_){}}
            const walk=root=>{
              if(!root?.querySelectorAll)return;
              for(const el of root.querySelectorAll("*")){
                if(seen.has(el))continue;seen.add(el);out.push(el);
                if(el.shadowRoot)walk(el.shadowRoot);
              }
            };
            roots.forEach(walk);return out;
          };
          const elements=allElements();
          const isExportLabel=el=>labelsOf(el).some(value=>/^(?:export|exportmenu|exportdropdown|exportoptions|exportbutton|exporttrigger|exportcaret)$/i.test(normKey(value)));
          const exportTextNodes=elements.filter(el=>deepVisible(el)&&!isDisabled(el)&&isExportLabel(el));
          const nearbyExportDiagnostics=elements.filter(el=>deepVisible(el)&&labelsOf(el).some(value=>/export/i.test(value))).slice(0,35).map(el=>({
            tag:String(el.tagName||"").toLowerCase(),text:textOf(el).slice(0,90),aria:String(el.getAttribute?.("aria-label")||""),title:String(el.getAttribute?.("title")||""),
            testid:String(el.getAttribute?.("data-testid")||""),role:String(el.getAttribute?.("role")||""),className:String(el.className?.baseVal||el.className||"").slice(0,120)
          }));
          const triggerMap=new Map();
          for(const labelNode of exportTextNodes){
            let wrapper=null;
            for(let node=labelNode;node&&node!==document.body;node=node.parentElement){
              const cls=String(node.className?.baseVal||node.className||"");
              if(/ssc-dropdown|dropdown-reference|el-dropdown|ant-dropdown|dropdown|button.?group/i.test(cls)||node.hasAttribute?.("aria-haspopup")||node.hasAttribute?.("aria-controls")){wrapper=node;break;}
              if(textOf(node).length>140)break;
            }
            if(!wrapper)wrapper=labelNode.parentElement||labelNode;
            const handles=[wrapper,...(wrapper.querySelectorAll?[...wrapper.querySelectorAll("button,a,[role='button'],[tabindex],[aria-haspopup],[aria-controls],[class*='caret'],[class*='dropdown'],[class*='trigger']")]:[])];
            const hoverTargets=[];
            for(let node=wrapper,depth=0;node&&node!==document.body&&depth<5;node=node.parentElement,depth++){
              hoverTargets.push(node);
              if(/ssc-dropdown|el-dropdown|ant-dropdown|dropdown/i.test(String(node.className?.baseVal||node.className||"")))break;
            }
            if(!hoverTargets.includes(labelNode))hoverTargets.push(labelNode);
            for(const handle of handles){
              if(!deepVisible(handle)||isDisabled(handle)||!isActionable(handle))continue;
              const cls=String(handle.className?.baseVal||handle.className||""),tag=String(handle.tagName||"").toLowerCase(),handleKey=normKey(textOf(handle)),attrs=attrValues(handle).map(normKey);
              const caret=/caret|dropdown|drop-down|more-options/i.test(cls)||/menu|listbox/i.test(handle.getAttribute?.("aria-haspopup")||"")||handle.hasAttribute?.("aria-controls")||(handle.hasAttribute?.("aria-haspopup")&&handle.getAttribute?.("role")!=="menuitem");
              const directExport=handleKey==="export"||attrs.includes("export")||isExportLabel(handle);
              if(!caret&&!directExport&&handle!==wrapper)continue;
              let score=caret?300:100;
              if(handle.hasAttribute("aria-haspopup"))score+=65;if(handle.hasAttribute("aria-controls"))score+=55;if(tag==="button")score+=25;if(/caret|dropdown/i.test(cls))score+=50;if(/primary/i.test(cls))score-=35;
              const item={element:handle,hoverTargets,label:textOf(handle)||attrValues(handle)[0]||"Export dropdown",tag,score,className:cls.slice(0,120),wrapper:String(wrapper.className?.baseVal||wrapper.className||"").slice(0,120),ariaHaspopup:handle.getAttribute("aria-haspopup")||"",ariaControls:handle.getAttribute("aria-controls")||""};
              const prior=triggerMap.get(handle);if(!prior||item.score>prior.score)triggerMap.set(handle,item);
            }
          }
          const triggerList=[...triggerMap.values()].sort((a,b)=>b.score-a.score);
          const exportButtonPick=triggerList.find(item=>item.tag==="button"&&normKey(item.label)==="export")||triggerList.find(item=>normKey(item.label)==="export")||triggerList[0]||null;
          if(!exportButtonPick)throw new Error("SPX Finance Export button could not be located. Visible Export elements: "+JSON.stringify(nearbyExportDiagnostics.slice(0,12)));
          const exportButton=exportButtonPick.element;
          const exportDropdownReference=exportButton.closest(".ssc-dropdown-reference")||exportButtonPick.hoverTargets.find(el=>/ssc-dropdown-reference/i.test(String(el.className||"")))||exportButton.parentElement||exportButton;
          const exportDropdownRoot=exportButton.closest(".ssc-dropdown")||exportDropdownReference.closest?.(".ssc-dropdown")||null;
          // SPX renders Export as a split dropdown button; its arrow SVG is the menu trigger.
          const dropdownIcon=exportButton.querySelector?.("svg.dropdown-btn-line-icon,.dropdown-btn-line-icon")||
            exportDropdownReference.querySelector?.("svg.dropdown-btn-line-icon,.dropdown-btn-line-icon")||null;
          const exportButtonDiagnostics=triggerList.slice(0,10).map(item=>({score:item.score,tag:item.tag,label:item.label,className:item.className,wrapper:item.wrapper,ariaHasPopup:item.ariaHaspopup,ariaControls:item.ariaControls}));
          const menuContext=el=>{
            for(let node=el,depth=0;node&&node!==document.body&&depth<6;node=node.parentElement,depth++){
              const role=String(node.getAttribute?.("role")||""),cls=String(node.className?.baseVal||node.className||"");
              if(role==="menu"||role==="listbox"||role==="menuitem"||role==="option"||/menu-item|dropdown-item|ssc-dropdown-item|ssc-menu-item|dropdown-menu|menu-list|menu__item/i.test(cls))return true;
            }
            return String(el.tagName||"").toLowerCase()==="li";
          };
          const exportMenuLabel=el=>{
            const key=normKey(textOf(el));
            return key.length>0&&key.length<=70&&(/^export(?:all|data|report|results?|searchresults?|batchsearchresults?|excel|csv|xlsx?|xls|toexcel|tocsv|asexcel|ascsv).*$/.test(key)||/^(?:excel|csv|xlsx?|xls|download(?:all|data|excel|csv|xlsx?|xls|report)?)$/.test(key));
          };
          const triggerElements=new Set([exportButton,exportDropdownReference,exportDropdownRoot].filter(Boolean));
          const collectExportOptions=()=>allElements().filter(el=>{
            if(!deepVisible(el)||isDisabled(el)||!menuContext(el)||!exportMenuLabel(el))return false;
            if(triggerElements.has(el)||el===exportButton||exportButton.contains?.(el)||el.contains?.(exportButton))return false;
            return true;
          }).sort((a,b)=>{
            const depth=el=>{let n=0;for(let x=el;x&&x!==document.body;x=x.parentElement)n++;return n;};
            return depth(b)-depth(a)||textOf(a).length-textOf(b).length;
          });
          const popupDiagnostics=()=>{
            const result=[];
            for(const el of allElements()){
              if(!deepVisible(el))continue;
              const role=String(el.getAttribute?.("role")||""),cls=String(el.className?.baseVal||el.className||"");
              if(!/menu|dropdown|popover|popper|overlay|listbox/i.test(role+" "+cls))continue;
              const value=textOf(el);
              if(value){const rect=el.getBoundingClientRect();result.push({tag:String(el.tagName||"").toLowerCase(),id:String(el.id||"").slice(0,80),className:cls.replace(/\s+/g," ").slice(0,120),role,text:value.slice(0,160),rect:{x:Math.round(rect.x),y:Math.round(rect.y),width:Math.round(rect.width),height:Math.round(rect.height)},childLabels:Array.from(el.querySelectorAll?.("[role='menuitem'],[role='option'],[class*='menu-item'],[class*='dropdown-item'],li")||[]).filter(deepVisible).slice(0,8).map(textOf)});}
            }
            return result.slice(0,18);
          };
          const describeDropdownStructure=root=>!root?[]:[root,...Array.from(root.querySelectorAll("*"))].slice(0,40).map(el=>({tag:String(el.tagName||"").toLowerCase(),className:String(el.className?.baseVal||el.className||"").replace(/\s+/g," ").slice(0,100),role:String(el.getAttribute?.("role")||"").slice(0,32),visible:deepVisible(el),text:textOf(el).slice(0,72)}));
          const getButtonState=el=>el?{ariaExpanded:el.getAttribute("aria-expanded"),ariaHasPopup:el.getAttribute("aria-haspopup"),ariaControls:el.getAttribute("aria-controls")||el.getAttribute("aria-owns")||"",className:String(el.className?.baseVal||el.className||"").slice(0,140)}:null;
          const initialButtonState={button:getButtonState(exportButton),reference:getButtonState(exportDropdownReference),dropdown:getButtonState(exportDropdownRoot),icon:getButtonState(dropdownIcon)};
          const eventCountSet=()=>({click:0,mouseover:0,mouseenter:0,pointerover:0,pointerenter:0,pointerdown:0,pointerup:0,mousedown:0,mouseup:0});
          const exportEventCounts={button:eventCountSet(),reference:eventCountSet(),dropdown:eventCountSet(),icon:eventCountSet()};
          const eventTargets=[["button",exportButton],["reference",exportDropdownReference],["dropdown",exportDropdownRoot],["icon",dropdownIcon]].filter(([,el],index,array)=>el&&array.findIndex(([,candidate])=>candidate===el)===index);
          const exportEventHandlers=[];
          for(const [kind,el] of eventTargets)for(const type of ["click","mouseover","mouseenter","pointerover","pointerenter","pointerdown","pointerup","mousedown","mouseup"]){
            const handler=event=>{if(Object.prototype.hasOwnProperty.call(exportEventCounts[kind],event.type))exportEventCounts[kind][event.type]++;};
            el.addEventListener(type,handler,true);exportEventHandlers.push({el,type,handler});
          }
          const dispatchHover=target=>{
            if(!target||!target.isConnected)return;
            const rect=target.getBoundingClientRect(),view=target.ownerDocument?.defaultView||window;
            const init={bubbles:true,cancelable:true,composed:true,view,clientX:rect.left+Math.max(1,rect.width/2),clientY:rect.top+Math.max(1,rect.height/2),button:0,buttons:0};
            try{
              if(view.PointerEvent){target.dispatchEvent(new view.PointerEvent("pointerover",{...init,pointerType:"mouse",isPrimary:true}));target.dispatchEvent(new view.PointerEvent("pointerenter",{...init,bubbles:false,pointerType:"mouse",isPrimary:true}));}
              target.dispatchEvent(new view.MouseEvent("mouseover",init));target.dispatchEvent(new view.MouseEvent("mouseenter",{...init,bubbles:false}));
            }catch(_){}
          };
          const dispatchPointerActivation=target=>{
            if(!target||!target.isConnected)return;
            const rect=target.getBoundingClientRect(),view=target.ownerDocument?.defaultView||window;
            const common={bubbles:true,cancelable:true,composed:true,view,clientX:rect.left+Math.max(1,rect.width/2),clientY:rect.top+Math.max(1,rect.height/2),button:0};
            try{
              if(view.PointerEvent)target.dispatchEvent(new view.PointerEvent("pointerdown",{...common,pointerId:1,pointerType:"mouse",isPrimary:true,buttons:1}));
              target.dispatchEvent(new view.MouseEvent("mousedown",{...common,buttons:1}));
              if(view.PointerEvent)target.dispatchEvent(new view.PointerEvent("pointerup",{...common,pointerId:1,pointerType:"mouse",isPrimary:true,buttons:0}));
              target.dispatchEvent(new view.MouseEvent("mouseup",{...common,buttons:0}));
              target.dispatchEvent(new view.MouseEvent("click",{...common,detail:1,buttons:0}));
            }catch(_){}
          };
          const menuDiagnosticsBefore=popupDiagnostics(),menuTextBefore=new Set(menuDiagnosticsBefore.map(item=>item.text));
          const waitForMenu=async timeout=>{
            const deadline=Date.now()+timeout;
            while(Date.now()<deadline){const options=collectExportOptions();if(options.length)return options;await sleep(120);}
            return collectExportOptions();
          };
          progress("export-hover","Hovering the SPX SSC Export dropdown wrapper…");
          try{exportButton.scrollIntoView({block:"center",inline:"nearest"});}catch(_){}
          try{exportButton.focus?.({preventScroll:true});}catch(_){}
          dispatchHover(exportDropdownReference);
          let exportOptions=await waitForMenu(1800);
          const newMenusAfterHover=popupDiagnostics().filter(item=>!menuTextBefore.has(item.text));
          if(!exportOptions.length&&!newMenusAfterHover.length&&![exportButton,exportDropdownReference,exportDropdownRoot].some(el=>String(el?.getAttribute?.("aria-expanded")||"").toLowerCase()==="true")){
            const activationTarget=dropdownIcon||exportButton;
            progress("export-click",dropdownIcon
              ?"Hover did not open the Finance Export menu. Activating the SVG dropdown arrow with one pointer click…"
              :"Hover did not open the Finance Export menu. Activating the Export button with one pointer click…");
            dispatchPointerActivation(activationTarget);
            exportOptions=await waitForMenu(4500);
          }else if(!exportOptions.length&&newMenusAfterHover.length){
            throw new Error("SPX opened a dropdown, but no Finance Export option label was recognized. Visible menus: "+JSON.stringify(newMenusAfterHover.slice(0,10))+". Visible Export elements: "+JSON.stringify(nearbyExportDiagnostics.slice(0,12)));
          }
          if(!exportOptions.length){
            try{
              const view=exportButton.ownerDocument?.defaultView||window;
              for(const [key,code] of [["Enter","Enter"],[" ","Space"],["ArrowDown","ArrowDown"]]){
                exportButton.dispatchEvent(new view.KeyboardEvent("keydown",{key,code,bubbles:true,cancelable:true}));
                exportButton.dispatchEvent(new view.KeyboardEvent("keyup",{key,code,bubbles:true,cancelable:true}));
                exportOptions=await waitForMenu(650);if(exportOptions.length)break;
                if(popupDiagnostics().some(item=>!menuTextBefore.has(item.text)))break;
              }
            }catch(_){}
          }
          const exportOptionLabels=exportOptions.slice(0,12).map(textOf),exportPopupDiagnostics=popupDiagnostics();
          let selectedExportOption="";
          if(exportOptions.length){
            const unique=new Map();
            for(const option of exportOptions){const label=textOf(option),key=normKey(label);if(!unique.has(key))unique.set(key,option);}
            const options=[...unique.entries()];
            const preferred=options.find(([key])=>/export(?:all|data|results|searchresults|report)/.test(key))||
              options.find(([key])=>/export(?:excel|csv|xlsx|xls|toexcel|tocsv|asexcel|ascsv)/.test(key))||
              options.find(([key])=>/^(?:excel|csv|xlsx|xls|download)$/.test(key))||(options.length===1?options[0]:null);
            if(!preferred)throw new Error("SPX Finance Export menu is open, but its options are ambiguous: "+exportOptionLabels.join(" | ")+". No option was clicked. Visible menus: "+JSON.stringify(exportPopupDiagnostics.slice(0,8)));
            const chosen=preferred[1];selectedExportOption=textOf(chosen).slice(0,90);
            let clickTarget=chosen;
            for(let node=chosen;node&&node!==document.body;node=node.parentElement){
              const role=String(node.getAttribute?.("role")||""),cls=String(node.className?.baseVal||node.className||"");
              if(role==="menuitem"||role==="option"||/menu-item|dropdown-item|ssc-dropdown-item|ssc-menu-item/i.test(cls)||String(node.tagName||"").toLowerCase()==="button"){clickTarget=node;break;}
              if(textOf(node)&&normKey(textOf(node))!==normKey(textOf(chosen)))break;
            }
            progress("export-menu","Finance Export menu opened. Selecting "+selectedExportOption+"…");
            try{clickTarget.scrollIntoView({block:"center",inline:"nearest"});}catch(_){}
            clickTarget.click();await sleep(350);
          }else{
            progress("export-menu","No Finance Export menu option appeared. Monitoring for a direct export response from the toolbar action…");
          }
          for(const {el,type,handler} of exportEventHandlers)el.removeEventListener(type,handler,true);
          const postClickButtonState={button:getButtonState(exportButton),reference:getButtonState(exportDropdownReference),dropdown:getButtonState(exportDropdownRoot),icon:getButtonState(dropdownIcon)};
          const describeDropdownStructureFinal=describeDropdownStructure(exportDropdownRoot);
          const exportActionStartedAt=Date.now();
          progress("download", "Export action triggered. Monitoring SPX Finance export requests and file downloads…");
          const captureStart=Date.now();
          let lastCaptureProgressAt=0;
          while(Date.now()-captureStart<65000&&!capturedResponses.length&&!capturedBlob&&!capturedHref){
            const elapsed=Date.now()-captureStart;
            if(elapsed-lastCaptureProgressAt>=5000){
              progress("download", "Waiting for SPX to return the export file… "+Math.floor(elapsed/1000)+"s.");
              lastCaptureProgressAt=elapsed;
            }
            await sleep(250);
          }
          await Promise.race([Promise.allSettled(pendingCaptures),sleep(1500)]);
          const ranked=capturedResponses.filter(item=>!/(?:export_task\/list|list_for_portal)/i.test(item.path))
            .sort((a,b)=>Number(!!b.taskId)-Number(!!a.taskId)||Number(b.method==="POST")-Number(a.method==="POST"));
          const item=ranked[0]||capturedResponses[capturedResponses.length-1]||null;
          let taskId=Number(item?.taskId||0);
          let downloadUrl=String(item?.downloadUrl||"");
          let base64=String(item?.base64||"");
          const fileName=String(item?.fileName||capturedBlobName||("spx_"+reportKey+"_"+selectedDate));
          const responseText=String(item?.text||"");
          if(!taskId&&responseText){
            try{
              const json=JSON.parse(responseText);
              taskId=getTaskId(json);
              downloadUrl=downloadUrl||getDownloadUrl(json);
              const detail=String(json?.message||json?.msg||json?.error||"").trim();
              if(!taskId&&!downloadUrl&&(json?.retcode!==undefined&&Number(json.retcode)!==0)){
                throw new Error("SPX export request failed: "+(detail||("retcode "+json.retcode))+".");
              }
            }catch(error){
              if(error instanceof Error&&/SPX export request failed/.test(error.message))throw error;
            }
          }
          if(!base64&&capturedBlob){
            if(capturedBlob.size>35*1024*1024)throw new Error("SPX export is "+Math.round(capturedBlob.size/1024/1024)+" MB; the 35 MB safe transfer limit was reached.");
            base64=toBase64(await capturedBlob.arrayBuffer());
          }
          if(!downloadUrl&&capturedHref&&/^https?:\/\//i.test(capturedHref))downloadUrl=capturedHref;
          if(!taskId&&!downloadUrl&&!base64&&responseText&&!/^\s*(\{|\[|<!doctype|<html)/i.test(responseText)){
            base64=toBase64(new TextEncoder().encode(responseText).buffer);
          }
          if(!taskId&&!downloadUrl&&!base64){
            const requests=observedRequests.filter(item=>Number(item.observedAt||0)>=exportActionStartedAt-750)
              .slice(-12).map(item=>{
                const summary=item.summary||{};
                const keys=(summary.taskAndFileKeys||[]).join(",");
                return item.method+" "+item.path+" [HTTP "+item.status+"; "+(item.contentType||"unknown content type")+
                  (summary.topLevelKeys?.length?"; keys="+summary.topLevelKeys.join(","):"")+
                  (summary.dataKeys?.length?"; data="+summary.dataKeys.join(","):"")+
                  (summary.retcode?"; code="+summary.retcode:"")+
                  (summary.message?"; message="+summary.message:"")+
                  (keys?"; task/file keys="+keys:"")+"]";
              }).join("; ");
            const menuText=exportOptions.length
              ?" Associated menu options: "+exportOptionLabels.join(" | ")+". Selected: "+(selectedExportOption||"none")+"."
              :" No new associated Export dropdown option appeared.";
            const safeButtonDetails=exportButtonDiagnostics.map(item=>
              item.tag+" label="+JSON.stringify(item.label)+" class="+JSON.stringify(item.className)+
              " role="+JSON.stringify(item.role)+" haspopup="+JSON.stringify(item.ariaHasPopup)+
              " expanded="+JSON.stringify(item.ariaExpanded)+" controls="+JSON.stringify(item.ariaControls)+
              " parents="+JSON.stringify(item.parentChain)
            ).join(" || ");
            const safePopupDetails=exportPopupDiagnostics.map(item=>
              item.tag+"."+item.className+" role="+item.role+" id="+item.id+
              " items="+JSON.stringify(item.childLabels)+" at="+item.rect.x+","+item.rect.y
            ).join(" || ");
            const dropdownTree=describeDropdownStructure(exportDropdownRoot);
            const clickDetails=" Export events observed: "+JSON.stringify(exportEventCounts)+
              "; initial state="+JSON.stringify(initialButtonState)+
              "; after-click state="+JSON.stringify(postClickButtonState)+".";
            const domDetails=" Export button candidates: "+(safeButtonDetails||"none")+
              ". Visible popup diagnostics: "+(safePopupDetails||"none")+
              ". Selected SSC dropdown structure: "+JSON.stringify(dropdownTree)+".";
            throw new Error("SPX Export action produced no recognized file or export task. "+
              (requests?"Requests started after Export: "+requests+". ":"No SPX API request was observed after the Export action. ")+
              menuText+clickDetails+domDetails+
              " The extension did not detect a Finance export request. No unrelated page menu item was clicked.");
          }
          progress("file-captured", taskId>0 ? "SPX export task "+taskId+" was received." : "SPX export file response was received. Preparing the download…");
          const pageResult={
            ok:true,taskId,downloadUrl,base64,responseText,fileName,
            contentType:item?.contentType||capturedBlob?.type||"",
            contentDisposition:item?.contentDisposition||"",
            endpointPath:item?.path||"",httpStatus:Number(item?.status||0),
            visibleRows,filtersApplied:filterSummary,reportKey,selectedDate
          };
          // Relay a completion envelope through the isolated-world receiver as a
          // fallback when Chrome does not return the MAIN-world executeScript value.
          const relayResult={...pageResult};
          if(relayResult.base64&&relayResult.base64.length>2*1024*1024){
            relayResult.base64="";
            relayResult.base64Omitted=true;
          }
          try{
            window.postMessage({
              source:"BADOC_FINANCE_SPX_RESULT_V1",
              token:String(progressToken||""),
              reportKey:String(reportKey||""),
              result:relayResult
            },location.origin);
          }catch(_){}
          return pageResult;
        }finally{
          captureEnabled=false;
          window.fetch=nativeFetch;
          XMLHttpRequest.prototype.open=nativeXhrOpen;
          XMLHttpRequest.prototype.send=nativeXhrSend;
          URL.createObjectURL=nativeCreateObjectURL;
          HTMLAnchorElement.prototype.click=nativeAnchorClick;
          window.open=nativeWindowOpen;
        }

        }catch(error){
          const failure={
            ok:false,
            error:String(error?.message||error||"Unknown SPX Finance page error").slice(0,7000),
            stage:currentStage,
            progressMessage:currentProgressMessage,
            reportKey:String(reportKey||""),
            selectedDate:String(selectedDate||"")
          };
          progress("failed","SPX Finance failed during "+(currentStage||"page execution")+": "+failure.error);
          try{
            window.postMessage({
              source:"BADOC_FINANCE_SPX_RESULT_V1",
              token:String(progressToken||""),
              reportKey:String(reportKey||""),
              result:failure
            },location.origin);
          }catch(_){}
          return failure;
        }finally{
          // Restore the SPX page the user had open before the Finance export.
          if(restoreRoute&&location.hash!==originalHash){
            location.hash=originalHash;
            await sleep(350);
          }
        }
      }
    });
    const directResult=Array.isArray(injected)
      ?(injected.find(entry=>Number(entry?.frameId)===0)?.result??injected[0]?.result??null)
      :null;
    let result=directResult&&typeof directResult==="object"&&typeof directResult.ok==="boolean"
      ?directResult:null;
    if(!result&&job.pageResultPromise){
      send("BADOC_SPX_FINANCE_PROGRESS",{message:"SPX page is still processing Search/results. Waiting for its explicit completion response…"});
      const resultDeadline=Date.now()+180000;
      let lastWaitNotice=Date.now();
      while(!result&&Date.now()<resultDeadline&&!job.cancelled){
        const remaining=Math.max(1,resultDeadline-Date.now());
        result=await Promise.race([
          job.pageResultPromise,
          sleep(Math.min(10000,remaining)).then(()=>null)
        ]);
        if(!result&&Date.now()-lastWaitNotice>=9000){
          const elapsed=Math.round((180000-remaining)/1000);
          send("BADOC_SPX_FINANCE_PROGRESS",{
            message:"Still waiting for the SPX page result… "+elapsed+"s elapsed. Last SPX step: "+String(job.lastProgressMessage||"No page progress received.")
          });
          lastWaitNotice=Date.now();
        }
      }
    }
    job.resolvePageResult=null;
    job.pageResultPromise=null;
    if(!result?.ok){
      const frameSummary=Array.isArray(injected)
        ?injected.map(entry=>{
          const value=entry?.result;
          const type=value===undefined?"no returned value":value===null?"null":typeof value;
          const flag=value&&typeof value==="object"?" · ok="+String(value.ok):"";
          return "frame "+String(entry?.frameId)+": "+type+flag;
        }).join(", ")
        :"executeScript returned no frame results";
      const lastStep=String(job.lastProgressMessage||result?.progressMessage||"No page progress was received.");
      const pageError=String(result?.error||"").trim();
      const pageStage=String(result?.stage||"").trim();
      const detail=pageError
        ?" SPX page error"+(pageStage?" at "+pageStage:"")+": "+pageError
        :result?.base64Omitted
          ?" SPX captured a file larger than the fallback message limit; the direct page result was unavailable."
          :" No explicit success or failure result arrived from the SPX page within 180 seconds.";
      throw new Error("SPX Finance page did not complete successfully."+detail+" Execution: "+frameSummary+". Last SPX step: "+lastStep);
    }
    let converted=null;
    let sourceFileName=String(result.fileName||("spx_"+job.reportKey+"_"+date+".csv"));
    if(Number(result.taskId)>0){
      const taskId=Number(result.taskId);
      send("BADOC_SPX_FINANCE_PROGRESS",{message:"SPX accepted "+spec.label+" export task "+taskId+". Waiting for the signed export file…",taskId});
      const waitStartSec=Math.max(0,Math.floor((job.startedAt-10*60*1000)/1000));
      const completedInfo=await waitForAssignedTodayExportTask(taskId,waitStartSec,job,"Finance "+spec.label);
      const mediaInfo=await waitForAssignmentTaskMediaId(taskId,completedInfo,job,"Finance "+spec.label);
      if(!mediaInfo.mediaId)throw new Error("SPX Finance "+spec.label+" export task "+taskId+" completed, but SPX did not publish media_id in its full task record after 30 seconds. The signed download was not requested because SPX rejects requests without media_id (40902).");
      const signedUrl=await getSignedDownloadUrl(taskId,mediaInfo.source,mediaInfo.mediaId);
      send("BADOC_SPX_FINANCE_PROGRESS",{message:"SPX "+spec.label+" export task "+taskId+" is complete. Downloading the signed file…",taskId});
      const downloaded=await extensionFetchBuffer(signedUrl,{headers:{"Accept":"*/*"}});
      if(!downloaded.ok)throw new Error("SPX Finance signed download failed (HTTP "+downloaded.status+").");
      sourceFileName=fileNameFromSignedUrl(signedUrl)||sourceFileName;
      converted=await financeBufferToCsv(downloaded.buffer,sourceFileName);
    }else if(String(result.downloadUrl||"").trim()){
      const downloadUrl=new URL(String(result.downloadUrl),SPX_ORIGIN);
      if(downloadUrl.protocol!=="https:")throw new Error("SPX Finance returned an unsafe download URL.");
      send("BADOC_SPX_FINANCE_PROGRESS",{message:"Downloading the SPX "+spec.label+" export file…"});
      const downloaded=await extensionFetchBuffer(downloadUrl.href,{headers:{"Accept":"*/*"}});
      if(!downloaded.ok)throw new Error("SPX Finance download failed (HTTP "+downloaded.status+").");
      converted=await financeBufferToCsv(downloaded.buffer,sourceFileName);
    }else if(String(result.base64||"")){
      const binary=atob(result.base64),bytes=new Uint8Array(binary.length);
      for(let index=0;index<binary.length;index++)bytes[index]=binary.charCodeAt(index);
      converted=await financeBufferToCsv(bytes.buffer,sourceFileName);
    }else if(String(result.responseText||"")){
      const raw=String(result.responseText);
      const parsed=parseJsonResponse("SPX "+spec.label+" export response",{status:result.httpStatus,text:raw,contentType:result.contentType});
      const taskId=getExportTaskId(parsed);
      if(taskId>0){
        const waitStartSec=Math.max(0,Math.floor((job.startedAt-10*60*1000)/1000));
        const completedInfo=await waitForAssignedTodayExportTask(taskId,waitStartSec,job,"Finance "+spec.label);
        const mediaInfo=await waitForAssignmentTaskMediaId(taskId,completedInfo,job,"Finance "+spec.label);
        if(!mediaInfo.mediaId)throw new Error("SPX Finance "+spec.label+" export task "+taskId+" completed, but SPX did not publish media_id in its full task record after 30 seconds. The signed download was not requested because SPX rejects requests without media_id (40902).");
        const signedUrl=await getSignedDownloadUrl(taskId,mediaInfo.source,mediaInfo.mediaId);
        const downloaded=await extensionFetchBuffer(signedUrl,{headers:{"Accept":"*/*"}});
        if(!downloaded.ok)throw new Error("SPX Finance signed download failed (HTTP "+downloaded.status+").");
        converted=await financeBufferToCsv(downloaded.buffer,fileNameFromSignedUrl(signedUrl)||sourceFileName);
      }else{
        throw new Error("SPX "+spec.label+" export response did not contain a downloadable task ID.");
      }
    }
    if(!converted?.text)throw new Error("SPX "+spec.label+" export response did not contain a readable file.");
    const rowCount=Math.max(0,converted.text.split(/\r?\n/).filter(Boolean).length-1);
    if(!rowCount)throw new Error("SPX "+spec.label+" export file contained no data rows for "+date+".");
    send("BADOC_SPX_FINANCE_CSV",{
      csvText:converted.text,fileName:converted.fileName,rowCount,
      endpointPath:String(result.endpointPath||""),httpStatus:Number(result.httpStatus||0),
      visibleRows:Number(result.visibleRows||0),filtersApplied:String(result.filtersApplied||"")
    });
    send("BADOC_SPX_FINANCE_PROGRESS",{message:"SPX "+spec.label+" export ready · "+rowCount.toLocaleString()+" data row(s)."});
  } catch(error) {
    console.error("BADOC SPX Finance export failed:",error);
    send("BADOC_SPX_FINANCE_ERROR",{message:error?.message||String(error)});
  } finally {
    // The SPX tab belongs to the user. Never close or remove it.
    releaseActiveJob(job);
  }
}

async function runParcelSecondaryJob(job) {
  try {
    job.startedAt = Date.now();
    progress("Starting separate transported and returned parcel sync…", { phase: "parcel-secondary-api", kind: "parcel-secondary" });
    // These are two distinct SPX exports: Forward Order for SOC_LHTransported,
    // and the Return export endpoint for Return_LMHub_Received.
    const transported = await submitOneSecondaryExport(job, {
      statusId: PARCEL_SECONDARY_TRANSPORT_STATUS_ID,
      statusName: PARCEL_SECONDARY_TRANSPORT_STATUS_NAME,
      endpoint: PARCEL_FORWARD_EXPORT_PATH,
      label: "SOC_LHTransported"
    });
    const transportedRows = await downloadSecondaryExport(transported, job);
    const returned = await submitOneSecondaryExport(job, {
      statusId: PARCEL_SECONDARY_RETURN_STATUS_ID,
      statusName: PARCEL_SECONDARY_RETURN_STATUS_NAME,
      endpoint: PARCEL_RETURN_EXPORT_PATH,
      label: "Return_LMHub_Received"
    });
    const returnRows = await downloadSecondaryExport(returned, job);
    sendToBadoc("BADOC_SPX_SECONDARY_PARCEL_DONE", {
      rowCount: transportedRows + returnRows,
      transportedRows, returnRows,
      fileName: "SPX transported and returned exports"
    });
  } catch (error) {
    console.error("BADOC SPX secondary parcel sync failed:", error);
    sendToBadoc("BADOC_SPX_ERROR", { message: error?.message || String(error), kind: "parcel-secondary" });
  } finally {
    releaseActiveJob(job);
  }
}


async function runParcelInboundJob(job) {
  try {
    job.startedAt = Date.now();
    progress("Starting Parcel Count inbound sync using the direct SPX export API…", {
      phase: "parcel-api"
    });

    // No temporary Order Tracking tab, Vue component, dialog, or Confirm
    // button is needed. The extension service worker already has authenticated
    // SPX access and host permissions for the native API.
    const submitted = await submitParcelForwardExport(job);
    const taskId = submitted.taskId;

    const waitStartSec = Math.max(
      0,
      Math.floor((job.startedAt - 10 * 60 * 1000) / 1000)
    );

    const completed = await waitForCompletion(taskId, waitStartSec, job);

    if (!isParcelInboundTask(completed, job)) {
      throw new Error("The completed SPX task does not match the expected Forward Order export.");
    }

    progress(
      `SPX Parcel Count task ${taskId} is complete. Getting a fresh signed download URL…`,
      { phase: "parcel-download-url", taskId }
    );

    const signedUrl = await getSignedDownloadUrl(taskId);

    progress("Downloading the completed Parcel Count CSV directly…", {
      phase: "parcel-download",
      taskId
    });

    const csv = await downloadCsv(signedUrl);
    const rowCount = csv.text.split(/\r?\n/).filter(Boolean).length;
    const dataRows = Math.max(0, rowCount - 1);

    progress(
      `Downloaded ${dataRows.toLocaleString()} Parcel Count rows. Sending to NOL3 Planning…`,
      { phase: "parcel-import", taskId }
    );

    sendToBadoc("BADOC_SPX_PARCEL_CSV", {
      taskId,
      fileName: csv.fileName,
      csvText: csv.text
    });

    sendToBadoc("BADOC_SPX_PARCEL_DONE", {
      taskId,
      rowCount: dataRows,
      fileName: csv.fileName
    });
  } catch (error) {
    console.error("BADOC SPX direct Parcel inbound sync failed:", error);
    sendToBadoc("BADOC_SPX_ERROR", {
      message: error?.message || String(error),
      kind: "parcel-inbound"
    });
  } finally {
    // Direct API mode does not create a temporary SPX tab/window.
    releaseActiveJob(job);
  }
}

function isTargetTask(task, job) {
  if (String(task?.export_name || "") !== LINEHAUL_EXPORT_NAME) return false;
  if (String(task?.biz_name || "") !== LINEHAUL_BIZ_NAME) return false;
  if (!taskMatchesExpectedHub(task, job)) return false;

  const condition = parseTaskCondition(task);
  // SPX currently returns current_station_id=0 for the completed Inbound ->
  // TO List export task, so do not hardcode Badoc's 3061 here. The task_id was
  // returned by the export request we just submitted, which is the primary
  // identity check; station_name is an optional hub-aware guard.
  return String(condition?.status ?? "") === "0" || Object.keys(condition).length === 0;
}

function notifyPodCheckerAssignedProgress(message) {
  // Send progress over the dashboard's already-connected BADOC_PAGE port.
  // runtime.sendMessage cannot deliver a push notification to a hosted page shim.
  sendToBadoc("BADOC_POD_CHECKER_ASSIGNED_PROGRESS", {
    message: String(message || "")
  });
}

async function waitForCompletion(taskId, startSec, job, pollIntervalMs = POLL_MS) {
  const deadline = Date.now() + MAX_WAIT_MS;
  let lastStatus = null;
  let lastQueue = null;
  let lastAt = 0;

  while (Date.now() < deadline) {
    if (job.cancelled) throw new Error("Sync cancelled.");

    const tasks = await listTasks(startSec);
    const task = tasks.find(t => Number(t?.task_id || 0) === taskId);

    if (task) {
      const status = Number(task?.export_status ?? -1);
      const queue = String(task?.queue_position || "");

      if (status === 2) return task;
      if (status === 3 || task?.failed_reason) {
        throw new Error(task?.failed_reason || "SPX export failed.");
      }

      const now = Date.now();
      if (status !== lastStatus || queue !== lastQueue || now - lastAt >= 10000) {
        const elapsed = Math.floor((now - job.startedAt) / 1000);
        const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
        const ss = String(elapsed % 60).padStart(2, "0");
        progress(
          `SPX export task ${taskId} is processing${queue ? ` · queue ${queue}` : ""} · elapsed ${mm}:${ss}…`,
          { phase: "processing", taskId, queuePosition: queue, kind: job.kind }
        );
        lastStatus = status;
        lastQueue = queue;
        lastAt = now;
      }
    } else {
      progress(`SPX export task ${taskId} created. Waiting for task status…`, {
        phase: "processing",
        taskId,
        kind: job.kind
      });
    }

    await sleep(Math.max(1000, Number(pollIntervalMs)||POLL_MS));
  }

  throw new Error("SPX export is still queued after 25 minutes.");
}

async function getSpxCookieValue(names) {
  for (const name of names) {
    try {
      const cookie = await extApi.cookies.get({
        url: SPX_ORIGIN,
        name
      });
      if (cookie?.value) return cookie.value;
    } catch {}
  }
  return "";
}

async function getLinehaulRequestHeaders() {
  const csrf = await getSpxCookieValue(["csrftoken", "csrf_token", "csrfToken", "X-CSRFToken"]);
  const deviceId = await getSpxCookieValue(["device-id", "device_id", "deviceId"]);

  return {
    "Accept": "application/json, text/plain, */*",
    "Referer": `${SPX_ORIGIN}/`,
    "app": LINEHAUL_CAPTURED_HEADERS.app,
    "PG-I": LINEHAUL_CAPTURED_HEADERS["PG-I"],
    "X-CSRFToken": csrf || LINEHAUL_CAPTURED_HEADERS["X-CSRFToken"],
    "x-sap-ri": LINEHAUL_CAPTURED_HEADERS["x-sap-ri"],
    "device-id": deviceId || LINEHAUL_CAPTURED_HEADERS["device-id"],
    "x-sap-sec": LINEHAUL_CAPTURED_HEADERS["x-sap-sec"]
  };
}

async function submitLinehaulExport(job) {
  const formatCondition = LINEHAUL_FORMAT_CONDITION;
  const url = `${SPX_ORIGIN}${LINEHAUL_EXPORT_PATH}?status=0&format_condition=${encodeURIComponent(formatCondition)}`;

  progress("Creating Pending Receive Linehaul export directly through the current SPX API…", {
    phase: "linehaul-api-export"
  });

  const response = await extensionFetchText(url, {
    method: "GET",
    headers: await getLinehaulRequestHeaders()
  });

  const json = parseJsonResponse("SPX Pending Receive Linehaul export", response);
  if (!response.ok || Number(json?.retcode) !== 0) {
    throw new Error(
      json?.message ||
      `SPX Pending Receive Linehaul export failed (HTTP ${response.status}).`
    );
  }

  const taskId = Number(json?.data?.task_id || json?.task_id || 0);
  if (!taskId) {
    throw new Error("SPX accepted the Linehaul export request but returned no task ID.");
  }

  progress(`SPX Linehaul export task ${taskId} created directly.`, {
    phase: "linehaul-task",
    taskId
  });

  return { taskId, formatCondition, apiResult: json };
}

async function runJob(job) {
  try {
    job.startedAt = Date.now();

    progress("Starting Linehaul sync using the direct SPX export API — no SPX tab will be opened…", {
      phase: "linehaul-api"
    });

    const submitted = await submitLinehaulExport(job);
    const taskId = submitted.taskId;
    const waitStartSec = Math.max(
      0,
      Math.floor((job.startedAt - 10 * 60 * 1000) / 1000)
    );

    const completed = await waitForCompletion(taskId, waitStartSec, job, LINEHAUL_POLL_MS);

    if (!isTargetTask(completed, job)) {
      throw new Error("The completed SPX task does not match the expected Linehaul export.");
    }

    progress(`SPX Linehaul task ${taskId} is complete. Getting a fresh signed download URL…`, {
      phase: "linehaul-download-url",
      taskId
    });

    const signedUrl = await getSignedDownloadUrl(taskId);

    progress("Downloading the completed Linehaul CSV directly…", {
      phase: "linehaul-download",
      taskId
    });

    const csv = await downloadCsv(signedUrl);
    const rowCount = csv.text.split(/\r?\n/).filter(Boolean).length;
    const dataRows = Math.max(0, rowCount - 1);

    progress(
      `Downloaded ${dataRows.toLocaleString()} Linehaul rows. Sending to NOL3 Planning…`,
      { phase: "linehaul-import", taskId }
    );

    sendToBadoc("BADOC_SPX_CSV", {
      taskId,
      fileName: csv.fileName || "inbound_to_from_spx.csv",
      csvText: csv.text
    });

    sendToBadoc("BADOC_SPX_DONE", {
      taskId,
      rowCount: dataRows,
      fileName: csv.fileName || "inbound_to_from_spx.csv"
    });
  } catch (error) {
    console.error("BADOC SPX direct Linehaul sync failed:", error);
    sendToBadoc("BADOC_SPX_ERROR", {
      message: error?.message || String(error),
      kind: "linehaul"
    });
  } finally {
    // Direct API mode does not create or manage a temporary SPX tab/window.
    releaseActiveJob(job);
  }
}

function isBadocPageUrl(url) {
  const u = String(url || "");
  if (u.startsWith("file://") || /^https?:\/\/(localhost|127\.0\.0\.1)(?::\d+)?\//i.test(u)) return true;
  try {
    const parsed = new URL(u);
    return parsed.protocol === "https:" &&
      (parsed.hostname === "github.io" || parsed.hostname.endsWith(".github.io"));
  } catch (_) { return false; }
}

async function runBadocPickupInfoLookup(port,message){
  const reqId=String(message?.reqId||"");
  const orderId=String(message?.orderId||"").trim();
  const reply=(ok,item,error)=>sendToPort(port,"BADOC_PICKUP_INFO_RESULT",{reqId,ok,item:item||null,error:error||""});
  if(!reqId||!/^[A-Za-z0-9_-]{6,48}$/.test(orderId)){reply(false,null,"A valid Order ID is required.");return;}
  try{
    const tabs=await extApi.tabs.query({url:SPX_ORIGIN+"/*"});
    const tab=tabs.filter(item=>Number.isInteger(item?.id)&&!item.discarded)
      .sort((a,b)=>Number(b.lastAccessed||0)-Number(a.lastAccessed||0))[0];
    if(!tab?.id)throw new Error("No SPX tab is open in Firefox. Open SPX, sign in, and retry Pickup Info.");
    const injected=await extApi.scripting.executeScript({
      target:{tabId:tab.id},world:"MAIN",args:[orderId],
      func:async id=>{
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
        try{
          const response=await window.fetch("/api/fleet_order/order/detail/pickup_info?shipment_id="+encodeURIComponent(id),{
            credentials:"include",cache:"no-store",signal:controller.signal,
            headers:{"Accept":"application/json","Cache-Control":"no-cache"}
          });
          if(!response.ok)throw new Error("SPX returned HTTP "+response.status+".");
          const json=await response.json();
          if(json?.retcode!==undefined&&Number(json.retcode)!==0)throw new Error(String(json.message||json.msg||"SPX rejected this Pickup Info request."));
          const list=Array.isArray(json?.data?.pickup_info_list)?json.data.pickup_info_list:[];
          const first=list[0]||{},attempts=[];
          list.forEach(entry=>(Array.isArray(entry?.pickup_order_tracking)?entry.pickup_order_tracking:[]).forEach(attempt=>{
            attempts.push({res:attempt?.pickup_result||"",t:attempt?.ctime||0,task:attempt?.pickup_task_id||"",
              drv:attempt?.pickup_driver_name||"",drvId:attempt?.pickup_driver||"",
              gf:attempt?.with_geofence==null?"":String(attempt.with_geofence),
              rm:String(attempt?.remark||"").slice(0,90),
              pl:(Array.isArray(attempt?.photo_list)?attempt.photo_list:[]).slice(0,6),sig:attempt?.seller_signature?1:0});
          }));
          attempts.sort((a,b)=>(Number(b.t)||0)-(Number(a.t)||0));
          return {id,pk:{st:first?.pickup_status||"",eta:first?.eta||0,s0:first?.pickup_start_time||0,
            s1:first?.pickup_end_time||0,as:first?.assigned_time||0,picked:first?.pickedup_time||0,
            tag:first?.tag_list?.[0]?.tag_name||"",pp:first?.pickup_point_id||"",
            drv:Array.isArray(first?.driver_name)?(first.driver_name[0]||""):first?.driver_name||"",att:attempts}};
        }finally{clearTimeout(timer);}
      }
    });
    const item=injected?.[0]?.result;
    if(!item)throw new Error("SPX returned no Pickup Info data for this Order ID.");
    reply(true,item,"");
  }catch(error){
    reply(false,null,error?.name==="AbortError"?"SPX Pickup Info request timed out.":(error?.message||String(error)));
  }
}

function isBadocPageSender(sender) {
  // Firefox/Android and Chrome can populate different sender fields for
  // extension content-script ports. Validate all available page identifiers.
  const candidates = [
    sender?.url,
    sender?.origin,
    sender?.tab?.url
  ].map(value => String(value || "").trim()).filter(Boolean);
  for (const candidate of candidates) {
    if (isBadocPageUrl(candidate)) return true;
    if (candidate.startsWith("about:")) {
      const origin = String(sender?.origin || sender?.tab?.url || "").trim();
      if (origin && isBadocPageUrl(origin.endsWith("/") ? origin : origin + "/")) return true;
    }
  }
  return false;
}

extApi.runtime.onConnect.addListener(port => {
  if (port.name !== "BADOC_PAGE") return;

  const senderUrl = String(port.sender?.url || "");
  if (!isBadocPageSender(port.sender)) {
    console.warn("Badoc Hub Extesion rejected BADOC page origin:", senderUrl);
    try { port.disconnect(); } catch {}
    return;
  }

  badocPorts.add(port);
  sendToPort(port, "BADOC_BRIDGE_READY", { version: BRIDGE_PROTOCOL_VERSION });

  port.onMessage.addListener(message => {
    const type = message?.type;
    if(type==="BADOC_LOOKUP_PICKUP_INFO"){void runBadocPickupInfoLookup(port,message);return;}
    const failBusy = (kind, text = "A BADOC SPX sync is already running.") =>
      sendToPort(port, "BADOC_SPX_ERROR", { message: text, ...(kind ? { kind } : {}) });

    if (type === "BADOC_START_FINANCE_SPX_EXPORT") {
      const reportKey=String(message?.reportKey||"").trim().toLowerCase();
      const selectedDate=String(message?.selectedDate||"").trim();
      if(!BADOC_FINANCE_SPX_REPORTS[reportKey]||!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)){
        sendToPort(port,"BADOC_SPX_FINANCE_ERROR",{reportKey,message:"Choose a valid EOD, SPP, or SPM report date."});
        return;
      }
      const job=reserveActiveJob("finance-spx-export",port,{reportKey,selectedDate,startedAt:Date.now()});
      if(!job){
        sendToPort(port,"BADOC_SPX_FINANCE_ERROR",{reportKey,message:"Another SPX export is already running. Wait for it to finish and retry."});
        return;
      }
      sendToPort(port,"BADOC_SPX_FINANCE_PROGRESS",{reportKey,message:"Extension accepted the "+reportKey.toUpperCase()+" Finance export request…"});
      void runFinanceSpxExportJob(job);
      return;
    }

    if (type === "BADOC_START_PARCEL_SECONDARY_SYNC") {
      const job = reserveActiveJob("parcel-secondary", port);
      if (!job) { failBusy("parcel-secondary"); return; }
      sendToPort(port, "BADOC_SPX_COMMAND_ACCEPTED", {
        kind: "parcel-secondary",
        message: "Extension background accepted Received / Transported export. Preparing SPX requests…"
      });
      void runParcelSecondaryJob(job);
      return;
    }

    if (type === "BADOC_START_RECEIVED_CHECKING_INBOUND_SYNC") {
      const job = reserveActiveJob("parcel-inbound", port, { receivedChecking: true });
      if (!job) { failBusy("parcel-inbound"); return; }
      void runParcelInboundJob(job);
      return;
    }

    if (type === "BADOC_START_RIDER_SYNC") {
      const job = reserveActiveJob("riders", port, {
        hubName: String(message?.hubName || "").trim(),
        hubCode: String(message?.hubCode || "").trim(),
        hubId: Number(message?.hubId || 0) || 0
      });
      if (!job) { failBusy("riders"); return; }
      void runRiderJob(job);
      return;
    }

    if (type === "BADOC_START_LINEHAUL_SYNC") {
      const job = reserveActiveJob("linehaul", port, {
        hubName: String(message?.hubName || "").trim(),
        hubCode: String(message?.hubCode || "").trim(),
        hubId: Number(message?.hubId || 0) || 0
      });
      if (!job) { failBusy("linehaul"); return; }
      void runJob(job);
      return;
    }

    if (type === "BADOC_START_ASSIGNMENT_TASK_EXPORT") {
      const selectedDate = String(message?.selectedDate || "").trim();
      sendToPort(port, "BADOC_SPX_ASSIGNMENT_TASK_PROGRESS", {
        stage: "command-received", selectedDate,
        message: "Extension background received the Assignment Task command. Preparing the direct SPX export…"
      });
      const job = reserveActiveJob("assignment-task", port, {
        selectedDate: /^\d{4}-\d{2}-\d{2}$/.test(selectedDate) ? selectedDate : phDateString(),
        startedAt: Date.now()
      });
      if (!job) {
        sendToPort(port, "BADOC_SPX_ASSIGNMENT_TASK_ERROR", {
          message: "Another SPX export is already running. Retry Assignment Task after it finishes."
        });
        return;
      }
      sendToPort(port, "BADOC_SPX_ASSIGNMENT_TASK_PROGRESS", {
        stage: "job-accepted", selectedDate: job.selectedDate,
        message: "Extension accepted the Assignment Task export request…"
      });
      void runAssignmentTaskExportJob(job);
      return;
    }

    if (type === "BADOC_START_BATCH_SEARCH_EXPORT") {
      const trackingNumbers = [...new Set((Array.isArray(message?.trackingNumbers) ? message.trackingNumbers : [])
        .map(value => String(value ?? "").trim())
        .filter(value => normalizeBatchSearchTn(value) && /^[A-Za-z0-9_-]{6,60}$/.test(value.replace(/\s+/g, ""))))];
      if (!trackingNumbers.length) {
        sendToPort(port, "BADOC_SPX_BATCH_SEARCH_ERROR", {
          kind: "batch-search-result",
          message: "No usable SPX Tracking Numbers were received from Reports. Run Assignment Task first and check its SPX Tracking Number column."
        });
        return;
      }
      const job = reserveActiveJob("batch-search-result", port, {
        trackingNumbers,
        selectedDate: String(message?.selectedDate || "").trim(),
        sourceTaskId: String(message?.sourceTaskId || "").trim()
      });
      if (!job) {
        sendToPort(port, "BADOC_SPX_BATCH_SEARCH_ERROR", {
          kind: "batch-search-result",
          message: "Another SPX export is currently running. Wait for it to finish, then retry Batch Search Result."
        });
        return;
      }
      void runBatchSearchExportJob(job);
      return;
    }

    if (type === "BADOC_START_PARCEL_DELIVERY_SYNC") {
      const job = reserveActiveJob("parcel-delivery", port, {
        hubName: String(message?.hubName || "").trim(),
        hubCode: String(message?.hubCode || "").trim(),
        hubId: Number(message?.hubId || 0) || 0,
        trackingStatus: message?.trackingStatus,
        bulkyType: message?.bulkyType,
        assignedStartUnix: message?.assignedStartUnix,
        assignedEndUnix: message?.assignedEndUnix,
        assignedStart: message?.assignedStart,
        assignedEnd: message?.assignedEnd,
        assignedLabel: message?.assignedLabel,
        createdEndUnix: message?.createdEndUnix
      });
      if (!job) { failBusy("parcel-delivery"); return; }
      void runParcelDeliveryJob(job);
      return;
    }

    if (type === "BADOC_START_PARCEL_INBOUND_SYNC") {
      // Acknowledge receipt immediately, before reserving/starting the export job.
      // The dashboard can now distinguish a port-delivery failure from a job-start failure.
      sendToPort(port, "BADOC_SPX_COMMAND_ACCEPTED", { kind: "parcel-inbound", message: "Extension background received the Received sync request. Preparing SPX export…" });
      const job = reserveActiveJob("parcel-inbound", port, {
        hubName: String(message?.hubName || "").trim(),
        hubCode: String(message?.hubCode || "").trim(),
        hubId: Number(message?.hubId || 0) || 0
      });
      if (!job) { failBusy("parcel-inbound"); return; }
      void runParcelInboundJob(job);
      return;
    }

    if (type === "BADOC_START_ASSIGNED_ONHOLD_TODAY") {
      const job = reserveActiveJob("assigned-onhold-today", port);
      if (!job) {
        sendToPort(port, "BADOC_ASSIGNED_ONHOLD_TODAY_ERROR", {
          kind: "assigned-onhold-today",
          message: "Assigned Today cannot start because an incompatible SPX job is already running. Try again after it finishes."
        });
        return;
      }
      sendToPort(port, "BADOC_SPX_COMMAND_ACCEPTED", {
        kind: "assigned-onhold-today",
        message: "Extension accepted Assigned Today. Preparing Forward and Return exports…"
      });
      void (async () => {
        job.startedAt = Date.now();
        try {
          const result = await exportAssignedParcelsTodayFromSpx(job, { includeCreatedDate: false });
          if (job.cancelled) throw new Error("Assigned Today sync was stopped.");
          const forward = result.downloadedData?.find(item => item.source === "Forward Order") || {};
          const returned = result.downloadedData?.find(item => item.source === "Return Order") || {};
          const excludedTotal = value => Object.values(value || {}).reduce((sum,n) => sum + Number(n || 0), 0);
          sendToPort(port, "BADOC_ASSIGNED_ONHOLD_TODAY_COMPLETE", {
            todayDate: result.todayDate,
            forwardRowCount: result.forwardRowCount,
            returnRowCount: result.returnRowCount,
            assignedTodayCount: Array.isArray(result.oids)?result.oids.length:0,
            duplicateCount: Number(result.duplicateCount||0),
            onholdRows: Array.isArray(result.onholdRows)?result.onholdRows:[],
            excludedForward: excludedTotal(forward.excluded),
            excludedReturn: excludedTotal(returned.excluded)
          });
        } catch (error) {
          sendToPort(port, "BADOC_ASSIGNED_ONHOLD_TODAY_ERROR", {
            kind: "assigned-onhold-today",
            message: error?.message || String(error)
          });
        } finally {
          releaseActiveJob(job);
        }
      })();
      return;
    }

    if (type === "BADOC_ABORT_SYNC") {
      for (const job of activeJobs.values()) if (job.ownerPort === port) job.cancelled = true;
    }
  });
  port.onDisconnect.addListener(() => {
    badocPorts.delete(port);
    for (const job of activeJobs.values()) if (job.ownerPort === port) job.cancelled = true;
  });
});

extApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "BADOC_FINANCE_SPX_RESULT") {
    const tabId=Number(sender?.tab?.id)||0;
    const token=String(message.token||"");
    const job=[...activeJobs.values()].find(item =>
      item.kind==="finance-spx-export" &&
      Number(item.spxTabId)===tabId &&
      String(item.startedAt||"")===token &&
      String(item.reportKey||"")===String(message.reportKey||"")
    );
    if(job&&message.result&&typeof message.result==="object"){
      job.pageResult=message.result;
      try{job.resolvePageResult?.(message.result);}catch(_){}
    }
    return false;
  }
  if (message?.type === "BADOC_FINANCE_SPX_STAGE") {
    const tabId = Number(sender?.tab?.id) || 0;
    const token=String(message.token||"");
    const job=[...activeJobs.values()].find(item =>
      item.kind === "finance-spx-export" &&
      Number(item.spxTabId) === tabId &&
      String(item.startedAt||"") === token &&
      String(item.reportKey||"") === String(message.reportKey||"")
    );
    if(job){
      const stageText=String(message.message||"SPX Finance export is running…").slice(0,320);
      job.lastProgressStage=String(message.stage||"").slice(0,64);
      job.lastProgressMessage=stageText;
      sendToPort(job.ownerPort,"BADOC_SPX_FINANCE_PROGRESS",{
        reportKey:job.reportKey,selectedDate:job.selectedDate||"",
        stage:job.lastProgressStage,message:stageText
      });
    }
    return false;
  }
  if (message?.type === "BADOC_OPEN_EXTENSIONS") {
    extApi.tabs.create({ url: "about:addons" })
      .then(() => sendResponse({ ok: true }))
      .catch(error => sendResponse({ ok: false, message: error?.message || String(error) }));
    return true;
  }

  if (message?.type !== "BADOC_PING") return;
  sendResponse({
    ok: true,
    version: VERSION,
    connected: badocPorts.size > 0,
    active: activeJobs.size > 0
  });
});


// ───────── Integrated POD/POOH Checker background actions ─────────
extApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.target !== "POD_CHECKER_BACKGROUND") return false;

  if (message.action === "EXPORT_ONHOLD_OIDS_FROM_SPX") {
    (async () => {
      try { sendResponse(await exportOnHoldOidsFromSpx()); }
      catch (error) { sendResponse({ ok: false, error: error?.message || String(error) }); }
    })();
    return true;
  }

  if (message.action === "EXPORT_ASSIGNED_PARCELS_TODAY") {
    (async () => {
      try {
        sendResponse(await exportAssignedParcelsTodayFromSpx());
      } catch (error) {
        sendResponse({ ok: false, error: error?.message || String(error) });
      }
    })();
    return true;
  }


  // Run Google Sheets requests from the MV3 service worker. This avoids the
  // extension-page CORS failure seen when calling docs.google.com directly.
  if (message.action === "FETCH_GOOGLE_TEXT") {
    (async () => {
      let requested;
      try {
        requested = new URL(String(message.url || ""));
        if (requested.protocol !== "https:" || requested.hostname !== "docs.google.com" || !requested.pathname.startsWith("/spreadsheets/")) {
          throw new Error("Blocked Google request: only Google Sheets spreadsheet URLs are allowed.");
        }
        const response = await fetch(requested.href, {
          method: "GET",
          credentials: "include",
          redirect: "follow",
          cache: "no-store"
        });
        const text = await response.text();
        if (!response.ok) {
          const diagnostic = text
            .replace(/<script[\s\S]*?<\/script>/gi, " ")
            .replace(/<style[\s\S]*?<\/style>/gi, " ")
            .replace(/<[^>]+>/g, " ")
            .replace(/&nbsp;|&#160;/gi, " ")
            .replace(/&amp;/gi, "&")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 260);
          if (response.status === 401 || response.status === 403) {
            throw new Error(`Google returned HTTP ${response.status}. Confirm this Chrome profile is signed in and has Viewer access to the selected Daily Ops Dashboard.${diagnostic ? ` Google detail: ${diagnostic}` : ""}`);
          }
          throw new Error(`Google returned HTTP ${response.status} while reading the selected dashboard.${diagnostic ? ` Google detail: ${diagnostic}` : ""}`);
        }
        sendResponse({ ok: true, status: response.status, finalUrl: response.url, text });
      } catch (error) {
        const messageText = error?.message || String(error);
        if (/Failed to fetch|NetworkError|fetch failed/i.test(messageText)) {
          sendResponse({ ok: false, error: "Google Sheets could not be reached from the extension. Check your internet connection, sign-in, and Google access, then reload the extension and try again." });
        } else {
          sendResponse({ ok: false, error: messageText });
        }
      }
    })();
    return true;
  }

  if (message.action !== "OPEN_SPX_PORTAL") return false;

  (async () => {
    const proofOfOnHoldUrl = "https://spx.shopee.ph/#/orderDetail/PROOF_OF_ONHOLD/proof_of_onhold?originUrl=%2ForderTracking&module=am_hubDeliveryManagement&stationType=AM_HUB";
    const isProofPage = url => /PROOF_OF_ONHOLD/i.test(String(url || "")) && /proof_of_onhold/i.test(String(url || ""));

    // Reuse a Proof of On Hold tab if it already exists. Otherwise reuse another
    // SPX tab and route it to the required page. Create a background tab only
    // when SPX is completely closed; never activate the tab or switch the user away.
    const spxTabs = await extApi.tabs.query({ url: `${SPX_ORIGIN}/*` });
    const preferredWindowId = sender?.tab?.windowId;
    const sortTabs = (a, b) => {
      const aSameWindow = a.windowId === preferredWindowId ? 1 : 0;
      const bSameWindow = b.windowId === preferredWindowId ? 1 : 0;
      if (aSameWindow !== bSameWindow) return bSameWindow - aSameWindow;
      return (b.lastAccessed || 0) - (a.lastAccessed || 0);
    };
    const existingProofTabs = spxTabs.filter(tab => isProofPage(tab.url)).sort(sortTabs);
    const otherSpxTabs = spxTabs.filter(tab => !isProofPage(tab.url)).sort(sortTabs);
    let tab = existingProofTabs[0] || otherSpxTabs[0] || null;
    let created = false;
    let navigated = false;

    if (!tab) {
      tab = await extApi.tabs.create({ url: proofOfOnHoldUrl, active: false });
      created = true;
    } else if (!isProofPage(tab.url)) {
      tab = await extApi.tabs.update(tab.id, { url: proofOfOnHoldUrl, active: false });
      navigated = true;
    }
    if (!tab?.id) throw new Error("Chrome could not prepare an SPX tab.");

    // Wait for navigation to finish without activating the background tab.
    const navDeadline = Date.now() + 60000;
    let tabState = await extApi.tabs.get(tab.id);
    while (tabState.status !== "complete" && Date.now() < navDeadline) {
      await new Promise(resolve => setTimeout(resolve, 300));
      tabState = await extApi.tabs.get(tab.id);
    }
    if (tabState.status !== "complete") throw new Error("SPX navigation timed out. The background tab is still loading.");

    // A tab may have been open before Badoc Hub Extesion was reloaded. Chrome
    // does not retroactively run manifest content_scripts in an existing tab.
    // Inject both POD bridge halves explicitly. Each has an installation guard,
    // so this is safe for newly opened tabs and repeat checks too.
    const injectPodCheckerBridge = async () => {
      // Install the MAIN-world receiver first, then its isolated-world Chrome
      // message relay. Both scripts are safe to reinject by design.
      await extApi.scripting.executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        files: ["pod-checker/page_bridge.js"]
      });
      await extApi.scripting.executeScript({
        target: { tabId: tab.id },
        world: "ISOLATED",
        files: ["pod-checker/content.js"]
      });
    };

    try {
      await injectPodCheckerBridge();
    } catch (injectionError) {
      const detail = injectionError?.message || String(injectionError);
      throw new Error(`Badoc Hub Extesion could not attach its SPX checker scripts to this tab: ${detail}. Check that the extension has site access to https://spx.shopee.ph, then reload SPX and try again.`);
    }

    // Confirm the receiver before requesting SPA route readiness. If its first
    // handshake fails, reinject both bridge halves once to replace stale
    // listeners left behind by an extension reload, then retry the quick PING.
    let bridgePing = null;
    let bridgeError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt === 1) {
        try {
          await injectPodCheckerBridge();
        } catch (repairError) {
          const detail = repairError?.message || String(repairError);
          bridgeError = new Error(`SPX bridge recovery injection failed: ${detail}`);
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      try {
        bridgePing = await extApi.tabs.sendMessage(tab.id, { target: "pood-page-v19", command: "PING" });
        if (bridgePing?.ok && String(bridgePing.bridgeVersion || "") === "19") break;
        bridgeError = new Error(bridgePing?.error || (bridgePing?.ok
          ? "A stale SPX POD receiver answered instead of receiver v19."
          : "SPX page bridge did not answer its readiness ping."));
      } catch (error) {
        bridgeError = error;
      }
    }
    if (!bridgePing?.ok || String(bridgePing.bridgeVersion || "") !== "19") {
      throw new Error(`Could not connect to the SPX POD receiver v19 after automatic recovery. ${bridgeError?.message || "The SPX tab did not return a receiver response."} Check SPX site access and sign-in, then reload the SPX tab once.`);
    }

    // SPX is a SPA. Ask once for bounded route/content readiness.
    let readiness;
    try {
      readiness = await extApi.tabs.sendMessage(tab.id, { target: "pood-page-v19", command: "WAIT_FMS_READY" });
    } catch (error) {
      throw new Error(error?.message || "SPX Proof of On Hold page did not respond. Reload SPX and try again.");
    }
    if (!readiness?.ok) {
      throw new Error(readiness?.error || "SPX Proof of On Hold page is not ready. Check your SPX sign-in and try again.");
    }

    sendResponse({
      ok: true,
      created,
      reused: !created,
      navigated,
      loaded: true,
      pageReady: true,
      waitedMs: readiness.waitedMs,
      background: true,
      tabId: tab.id,
      windowId: tab.windowId,
      url: proofOfOnHoldUrl
    });
  })().catch(error => {
    console.error("POD Checker could not prepare the SPX Proof of On Hold page:", error);
    sendResponse({ ok: false, error: error?.message || String(error) });
  });

  return true;
});

// Dashboard-hosted POD/POOH Checker RPC. The website UI never receives Chrome APIs
// directly; its content-script bridge requests these tightly-scoped operations.
async function podDiscoverWorksheetGidsOnPage() {
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const labelOf = el => String(el.getAttribute('aria-label') || el.getAttribute('data-tooltip') || el.getAttribute('title') || el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const getTabs = () => {
    const selectors = ['.docs-sheet-tab', '[role="tab"]', '[data-sheet-id]', '[data-sheetid]'];
    const raw = selectors.flatMap(selector => Array.from(document.querySelectorAll(selector)));
    const seen = new Set();
    const nodes = raw.filter(el => {
      const target = el.closest('.docs-sheet-tab,[role="tab"]') || el;
      if (seen.has(target)) return false;
      seen.add(target);
      const rect = target.getBoundingClientRect();
      if (rect.height < 8) return false;
      const cls = String(target.className || '');
      const isSheetClass = /docs-sheet-tab/i.test(cls);
      const isBottomRole = target.getAttribute('role') === 'tab' && rect.top > window.innerHeight * 0.55;
      const hasSheetId = target.hasAttribute('data-sheet-id') || target.hasAttribute('data-sheetid');
      if (!isSheetClass && !isBottomRole && !hasSheetId) return false;
      const label = labelOf(target);
      return !!label && label.length < 100;
    });
    if (nodes.length) return nodes;
    return Array.from(document.querySelectorAll('button,[role="button"],[aria-label]')).filter(el => {
      const rect = el.getBoundingClientRect();
      if (rect.height < 8 || rect.top < window.innerHeight * 0.68) return false;
      const label = labelOf(el);
      return !!label && label.length < 70 && !/add sheet|all sheets|explore|keyboard|status|comments|share/i.test(label);
    });
  };
  const gidFromUrl = () => {
    const url = new URL(location.href);
    return url.hash.match(/(?:^|[&#])gid=(\d+)/)?.[1] || url.search.match(/[?&]gid=(\d+)/)?.[1] || '';
  };
  const directGid = el => {
    const values = [el.getAttribute('data-sheet-id'), el.getAttribute('data-sheetid'), el.getAttribute('data-gid')];
    for (const value of values) if (value && /^\d+$/.test(value)) return value;
    const html = String(el.outerHTML || '');
    return html.match(/(?:sheetId|sheet_id|gridId|data-sheet-id|data-sheetid|data-gid)["'\s:=]+(\d+)/i)?.[1] || '';
  };
  const beforeGid = gidFromUrl();
  const initialTabs = getTabs();
  if (!initialTabs.length) return { gids: beforeGid ? [beforeGid] : [], labels: [], activeGid: beforeGid, method: 'url-only', error: 'Google Sheets worksheet tabs were not exposed in the page DOM.' };
  const labels = initialTabs.map(labelOf);
  const direct = initialTabs.map(directGid);
  const inventoryIndex = labels.findIndex(label => /\binventory\b/i.test(label));
  let activeIndex = initialTabs.findIndex(el => el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' || /selected|active/i.test(String(el.className || '')));
  if (activeIndex < 0) activeIndex = initialTabs.findIndex(el => el.getAttribute('tabindex') === '0');
  if (activeIndex < 0 && beforeGid) activeIndex = initialTabs.findIndex(el => directGid(el) === beforeGid);
  const gids = new Set(direct.filter(Boolean));
  if (beforeGid) gids.add(beforeGid);
  let inventoryGid = inventoryIndex >= 0 ? (direct[inventoryIndex] || '') : '';
  const order = inventoryIndex >= 0 ? [inventoryIndex] : initialTabs.map((_, index) => index);
  for (const index of order) {
    const current = getTabs();
    const el = current[index];
    if (!el) continue;
    const knownGid = directGid(el);
    if (knownGid) gids.add(knownGid);
    if (index === activeIndex) {
      if (index === inventoryIndex) inventoryGid = beforeGid || knownGid || inventoryGid;
      continue;
    }
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); el.click(); } catch (_) { continue; }
    let gid = '';
    for (let attempt = 0; attempt < 12; attempt++) {
      await sleep(80);
      gid = gidFromUrl();
      if (gid && gid !== beforeGid) break;
    }
    if (!gid) gid = gidFromUrl();
    if (gid) gids.add(gid);
    const now = getTabs()[index];
    const attrGid = now ? directGid(now) : knownGid;
    if (attrGid) gids.add(attrGid);
    if (index === inventoryIndex) inventoryGid = gid || attrGid || inventoryGid;
  }
  const restoreTabs = getTabs();
  let restore = activeIndex >= 0 ? restoreTabs[activeIndex] : null;
  if (!restore && beforeGid) restore = restoreTabs.find(el => directGid(el) === beforeGid) || null;
  if (restore) { try { restore.click(); await sleep(220); } catch (_) {} }
  const restoredGid = gidFromUrl();
  return { gids: [...gids], labels, activeGid: beforeGid || restoredGid, inventoryGid, method: 'tab-strip-scan', restored: !beforeGid || restoredGid === beforeGid };
}

extApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.target !== "POD_CHECKER_RPC") return false;
  (async () => {
    const args = Array.isArray(message.args) ? message.args : [];
    if (message.method === "tabs.query") return await extApi.tabs.query(args[0] || {});
    if (message.method === "tabs.sendMessage") {
      const tabId = Number(args[0]);
      if (!Number.isInteger(tabId)) throw new Error("Invalid SPX tab ID.");
      return await extApi.tabs.sendMessage(tabId, args[1] || {});
    }
    if (message.method === "scripting.discoverWorksheetGids") {
      const tabId = Number(args[0]);
      if (!Number.isInteger(tabId)) throw new Error("Invalid Google Sheets tab ID.");
      const tab = await extApi.tabs.get(tabId);
      const url = new URL(String(tab.url || ""));
      if (url.protocol !== "https:" || !["docs.google.com", "sheets.google.com"].includes(url.hostname) || !/\/spreadsheets(?:\/|$)/i.test(url.pathname)) {
        throw new Error("Selected tab is not a Google Sheets spreadsheet.");
      }
      const injected = await extApi.scripting.executeScript({ target: { tabId }, world: "ISOLATED", func: podDiscoverWorksheetGidsOnPage });
      const result = injected?.[0]?.result;
      if (!result) throw new Error("The Google Sheets page did not return worksheet information.");
      return result;
    }
    throw new Error(`Unsupported POD Checker RPC method: ${String(message.method || "")}`);
  })().then(result => sendResponse({ ok: true, result })).catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
  return true;
});


// ───────── Pickup Info detail lookup (read-only, on demand from the Pickup menu) ─────────
extApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.target !== "BADOC_PICKUP_LOOKUP") return false;
  const orderId = String(message.orderId || "").trim();
  if (!/^[A-Za-z0-9_-]{6,48}$/.test(orderId)) {
    sendResponse({ ok:false, error:"Invalid Order ID." });
    return false;
  }
  (async () => {
    const tabs = await extApi.tabs.query({ url:"https://spx.shopee.ph/*" });
    const preferredWindowId = sender?.tab?.windowId;
    const usable = tabs.filter(tab => !tab.discarded);
    usable.sort((a,b) => {
      const aw = a.windowId === preferredWindowId ? 1 : 0;
      const bw = b.windowId === preferredWindowId ? 1 : 0;
      if (aw !== bw) return bw-aw;
      return (b.lastAccessed||0)-(a.lastAccessed||0);
    });
    const tab = usable[0] || tabs[0];
    if (!tab?.id) throw new Error("Open an SPX page in Firefox and sign in, then retry Pickup Info.");
    const injected = await extApi.scripting.executeScript({
      target:{tabId:tab.id},
      world:"MAIN",
      args:[orderId],
      func:async id => {
        const controller = new AbortController();
        const timer = setTimeout(()=>controller.abort(),25000);
        try {
          const response = await fetch(
            "/api/fleet_order/order/detail/pickup_info?shipment_id="+encodeURIComponent(id),
            {method:"GET",credentials:"include",cache:"no-store",
             headers:{"Accept":"application/json, text/plain, */*"},signal:controller.signal}
          );
          const text = await response.text();
          if (!response.ok) throw new Error("SPX returned HTTP "+response.status+".");
          let payload;
          try { payload=JSON.parse(text); }
          catch (_) { throw new Error("SPX did not return Pickup Info JSON. Confirm the SPX tab is signed in."); }
          if (!payload?.data) throw new Error("SPX did not return Pickup Info for this Order ID.");
          const list=Array.isArray(payload.data.pickup_info_list)?payload.data.pickup_info_list:[];
          if (!list.length) throw new Error("No Pickup Info record was returned for this Order ID.");
          const first=list[0]||{},attempts=[];
          list.forEach(row=>{
            (Array.isArray(row.pickup_order_tracking)?row.pickup_order_tracking:[]).forEach(attempt=>{
              attempts.push({
                res:attempt.pickup_result||"",t:attempt.ctime||0,task:attempt.pickup_task_id||"",
                drv:attempt.pickup_driver_name||"",drvId:attempt.pickup_driver||"",
                gf:attempt.with_geofence==null?"":String(attempt.with_geofence),
                rm:String(attempt.remark||"").slice(0,90),
                pl:(Array.isArray(attempt.photo_list)?attempt.photo_list:[]).slice(0,6),
                sig:attempt.seller_signature?1:0
              });
            });
          });
          attempts.sort((a,b)=>(Number(b.t)||0)-(Number(a.t)||0));
          return {id,pk:{
            st:first.pickup_status||"",eta:first.eta||0,s0:first.pickup_start_time||0,
            s1:first.pickup_end_time||0,as:first.assigned_time||0,picked:first.pickedup_time||0,
            tag:((first.tag_list||[])[0]||{}).tag_name||"",pp:first.pickup_point_id||"",
            drv:(first.driver_name||[])[0]||"",att:attempts
          }};
        } finally { clearTimeout(timer); }
      }
    });
    const item=injected?.[0]?.result;
    if(!item?.pk)throw new Error("The SPX tab did not return Pickup Info. Reload SPX and retry.");
    sendResponse({ok:true,item});
  })().catch(error=>sendResponse({ok:false,error:String(error?.message||error).slice(0,220)}));
  return true;
});
