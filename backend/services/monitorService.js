
const Api = require("../models/Api");
const Incident = require("../models/Incident");

const REQUEST_TIMEOUT = 10000;
const MAX_CHECK_HISTORY = 100;
const MONITOR_INTERVAL = 60 * 1000;

const syncIncident = async (api, previousStatus) => {
  const currentStatus = api.lastStatus;

  if (currentStatus === "Down" || currentStatus === "Degraded") {
    const severity = currentStatus === "Down" ? "Critical" : "Warning";

    const incidentData = {
      apiName: api.name,
      title: `${api.name} is ${currentStatus}`,
      description: `API changed from ${previousStatus || "Unknown"} to ${currentStatus}.`,
      severity,
      statusCode: api.lastStatusCode,
      error: api.lastError || ""
    };

    try {
      await Incident.findOneAndUpdate(
        { api: api._id, status: "Open" },
        {
          $set: incidentData,
          $setOnInsert: {
            api: api._id,
            startedAt: new Date()
          }
        },
        {
          upsert: true,
          returnDocument: "after",
          runValidators: true,
          setDefaultsOnInsert: true
        }
      );
    } catch (error) {
      if (error.code === 11000) {
        await Incident.findOneAndUpdate(
          { api: api._id, status: "Open" },
          { $set: incidentData },
          {
            returnDocument: "after",
            runValidators: true
          }
        );
      } else {
        throw error;
      }
    }

    return;
  }

  if (currentStatus === "Healthy") {
    const openIncidents = await Incident.find({
      api: api._id,
      status: "Open"
    });

    for (const incident of openIncidents) {
      const resolvedAt = new Date();

      incident.status = "Resolved";
      incident.resolvedAt = resolvedAt;
      incident.durationMs = Math.max(
        0,
        resolvedAt.getTime() -
          new Date(incident.startedAt).getTime()
      );
      incident.description =
        "API recovered and is responding successfully.";

      await incident.save();
    }
  }
};

const saveCheck = async (api, check) => {
  api.lastStatus = check.status;
  api.responseTime = check.responseTime;
  api.lastStatusCode = check.statusCode ?? null;
  api.lastError = check.error || "";
  api.lastChecked = new Date();

  if (!Array.isArray(api.checks)) {
    api.checks = [];
  }

  api.checks.push({
    status: check.status,
    responseTime: check.responseTime,
    statusCode: check.statusCode ?? null,
    checkedAt: api.lastChecked
  });

  if (api.checks.length > MAX_CHECK_HISTORY) {
    api.checks = api.checks.slice(-MAX_CHECK_HISTORY);
  }

  await api.save();
};

const checkApi = async (api) => {
  const startedAt = Date.now();
  const previousStatus = api.lastStatus || "Unknown";

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT);

  let check;

  try {
    const response = await fetch(api.url, {
      method: api.method || "GET",
      signal: controller.signal,
      headers: {
        "User-Agent": "ReleaseGuard-Monitor/1.0"
      }
    });

    const responseTime = Date.now() - startedAt;

    let status = "Healthy";

    if (!response.ok) {
      status = response.status >= 500 ? "Down" : "Degraded";
    }

    check = {
      success: response.ok,
      status,
      responseTime,
      statusCode: response.status,
      error: ""
    };
  } catch (error) {
    check = {
      success: false,
      status: "Down",
      responseTime: Date.now() - startedAt,
      statusCode: null,
      error:
        error.name === "AbortError"
          ? "Request timed out"
          : error.message
    };
  } finally {
    clearTimeout(timeout);
  }

  await saveCheck(api, check);
  await syncIncident(api, previousStatus);

  return {
    success: check.success,
    status: check.status,
    responseTime: check.responseTime,
    statusCode: check.statusCode,
    ...(check.error ? { error: check.error } : {})
  };
};

let monitoringInProgress = false;
let monitoringInterval = null;

const runMonitoring = async () => {
  if (monitoringInProgress) {
    console.log(
      "Monitoring skipped: previous cycle is still running."
    );
    return;
  }

  monitoringInProgress = true;

  try {
    const apis = await Api.find({ isActive: true });

    for (const api of apis) {
      try {
        await checkApi(api);
      } catch (error) {
        console.error(
          `Monitoring failed for ${api.name}:`,
          error.message
        );
      }
    }

    if (apis.length > 0) {
      console.log(
        `Monitoring completed: ${apis.length} API(s) checked`
      );
    }
  } catch (error) {
    console.error("Monitoring error:", error.message);
  } finally {
    monitoringInProgress = false;
  }
};

const startMonitoring = () => {
  if (monitoringInterval) {
    console.log("API monitoring scheduler is already running.");
    return;
  }

  console.log("API monitoring scheduler started");

  runMonitoring();

  monitoringInterval = setInterval(
    runMonitoring,
    MONITOR_INTERVAL
  );
};

module.exports = {
  checkApi,
  runMonitoring,
  startMonitoring,
  syncIncident
};
