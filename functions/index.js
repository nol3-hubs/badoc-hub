"use strict";

const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const { gunzipSync } = require("node:zlib");

const githubToken = defineSecret("BADOC_GITHUB_TOKEN");
const OWNER = "nol3-hubs";
const REPOSITORY = "badoc-hub";
const WORKFLOW = "auto-reset.yml";
const BRANCH = "main";
const DATABASE_URL = "https://badoc-hub-dashboard-default-rtdb.asia-southeast1.firebasedatabase.app";

if (!admin.apps.length) {
  admin.initializeApp({ databaseURL: DATABASE_URL });
}

function manilaParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  const values = {};
  for (const part of parts) if (part.type !== "literal") values[part.type] = part.value;
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    hour: Number(values.hour),
    minute: Number(values.minute)
  };
}

function shiftDate(dateKey, amount) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0")
  ].join("-");
}

function resetWindow(now) {
  const parts = manilaParts(now);
  const allowedHour = parts.hour === 23 || parts.hour === 0 || parts.hour === 1;
  return allowedHour && !(parts.hour === 1 && parts.minute > 15);
}

function storageKey(path) {
  return encodeURIComponent(path).replace(/\./g, "%2E");
}

async function readResetMarker(db) {
  const key = storageKey("current/.badoc-daily-reset.json");
  const snapshot = await db.ref(`badoc/meta/exported-files/${key}`).get();
  if (!snapshot.exists()) return null;

  const meta = snapshot.val() || {};
  const blobSnapshot = await db.ref(`badoc/blobs/exported-files/${key}`).get();
  if (!blobSnapshot.exists()) throw new Error("Reset marker metadata exists but its Firebase blob is missing.");

  const blob = blobSnapshot.val() || {};
  if (typeof blob.d !== "string") throw new Error("Reset marker blob has no encoded payload.");
  let bytes = Buffer.from(blob.d, "base64");
  if (blob.z === 1) bytes = gunzipSync(bytes);
  const marker = JSON.parse(bytes.toString("utf8"));
  const date = String(marker && marker.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Firebase reset marker contains an invalid Manila date.");
  return date;
}

async function githubRequest(path, token, options = {}) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GitHub API ${response.status}: ${detail.slice(0, 700)}`);
  }
  if (response.status === 204) return null;
  return response.json();
}

async function dispatchIfNeeded(db, token, now = new Date()) {
  if (!resetWindow(now)) return { status: "outside-window" };

  const parts = manilaParts(now);
  const operationalDate = parts.hour < 2 ? shiftDate(parts.date, -1) : parts.date;
  const resetDate = shiftDate(operationalDate, 1);
  const markerDate = await readResetMarker(db);
  if (markerDate === resetDate) return { status: "already-reset", resetDate };

  const runs = await githubRequest(
    `/repos/${OWNER}/${REPOSITORY}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=20`,
    token
  );
  const active = (runs.workflow_runs || []).find(run =>
    run.status === "queued" || run.status === "in_progress"
  );
  if (active) return { status: "workflow-active", runId: active.id, resetDate };

  const lockRef = db.ref("badoc/locks/firebase-eod-scheduler");
  const owner = `firebase-scheduler-${now.getTime()}`;
  const lockResult = await lockRef.transaction(current => {
    if (current && Number(current.until) > now.getTime()) return;
    return { owner, until: now.getTime() + 120000, at: now.getTime() };
  });
  if (!lockResult.committed) return { status: "another-dispatch-check-active", resetDate };

  try {
    // Recheck the shared marker after obtaining the cross-invocation lock.
    const latestMarker = await readResetMarker(db);
    if (latestMarker === resetDate) return { status: "already-reset", resetDate };

    const latestRuns = await githubRequest(
      `/repos/${OWNER}/${REPOSITORY}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=20`,
      token
    );
    const latestActive = (latestRuns.workflow_runs || []).find(run =>
      run.status === "queued" || run.status === "in_progress"
    );
    if (latestActive) return { status: "workflow-active", runId: latestActive.id, resetDate };

    await githubRequest(
      `/repos/${OWNER}/${REPOSITORY}/actions/workflows/${WORKFLOW}/dispatches`,
      token,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ref: BRANCH,
          inputs: { mode: "eod-reset", confirm: "" }
        })
      }
    );

    await db.ref("badoc/scheduler/eod-reset").update({
      lastDispatchAt: admin.database.ServerValue.TIMESTAMP,
      operationalDate,
      resetDate,
      status: "dispatched",
      source: "firebase-cloud-scheduler",
      workflow: WORKFLOW
    });
    return { status: "dispatched", operationalDate, resetDate };
  } finally {
    await lockRef.transaction(current => current && current.owner === owner ? null : undefined);
  }
}

exports.dispatchBadocEodReset = onSchedule({
  schedule: "*/15 23,0,1 * * *",
  timeZone: "Asia/Manila",
  region: "asia-southeast1",
  timeoutSeconds: 60,
  memory: "256MiB",
  retryCount: 0,
  secrets: [githubToken]
}, async () => {
  const now = new Date();
  const result = await dispatchIfNeeded(admin.database(), githubToken.value(), now);
  console.log("Badoc Firebase EOD scheduler:", JSON.stringify(result));
  return result;
});

exports._test = { manilaParts, shiftDate, resetWindow, storageKey };
