
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent
} from "react";

import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Code2,
  FileCode,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  Plus,
  Play,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  Zap
} from "lucide-react";

import "./App.css";

/* =========================
   TYPES
========================= */

type ApiService = {
  _id: string;
  name: string;
  url: string;
  method: string;
  description?: string;
  lastStatus: string;
  responseTime: number;
  lastStatusCode?: number | null;
  lastError?: string;
  lastChecked?: string | null;
};

type Analytics = {
  total: number;
  healthy: number;
  degraded: number;
  down: number;
  unknown: number;
  averageResponseTime: number;
  uptime: number;
  totalChecks: number;
  successfulChecks: number;
  failureRate: number;
  riskScore: number;
  riskLevel: string;
  riskFactors: string[];
  openIncidents: number;
};

type Incident = {
  _id: string;
  apiName: string;
  title: string;
  description: string;
  severity: string;
  status: string;
  startedAt: string;
  resolvedAt?: string | null;
  durationMs?: number;
  statusCode?: number | null;
  error?: string;
};

type ApiAnalytics = {
  id: string;
  name: string;
  status: string;
  uptime: number;
  totalChecks: number;
  responseTime: number;
  history: {
    status: string;
    responseTime: number;
    checkedAt: string;
  }[];
};

type CompatibilityChange = {
  type?: string;
  code?: string;
  method?: string;
  path?: string;
  message?: string;
  description?: string;
  severity?: string;
  breaking: boolean;
};

type CompatibilityResult = {
  breakingChanges: CompatibilityChange[];
  nonBreakingChanges: CompatibilityChange[];
  changes: CompatibilityChange[];
  breakingCount: number;
  nonBreakingCount: number;
  riskScore: number;
  riskLevel: string;
  safeToRelease: boolean;
  [key: string]: any;
};

type ReleaseAssessment = {
  _id: string;
  decision: "APPROVED" | "BLOCKED";
  regression: any;
  compatibility: any;
  summary: {
    totalTests: number;
    passedTests: number;
    failedTests: number;
    breakingChanges: number;
    nonBreakingChanges: number;
    riskScore: number;
    riskLevel: string;
    regressionPassed: boolean;
    compatibilityPassed: boolean;
  };
  assessedAt: string;
  createdAt?: string;
};

/* =========================
   DEFAULT DATA
========================= */

const emptyAnalytics: Analytics = {
  total: 0,
  healthy: 0,
  degraded: 0,
  down: 0,
  unknown: 0,
  averageResponseTime: 0,
  uptime: 0,
  totalChecks: 0,
  successfulChecks: 0,
  failureRate: 0,
  riskScore: 0,
  riskLevel: "Low",
  riskFactors: ["No monitoring data available"],
  openIncidents: 0
};

const defaultTests = JSON.stringify(
  [
    {
      name: "Get first post",
      url: "https://jsonplaceholder.typicode.com/posts/1",
      method: "GET",
      expectedStatus: 200,
      expectedBody: { id: 1 }
    },
    {
      name: "Check invalid endpoint",
      url: "https://jsonplaceholder.typicode.com/invalid-endpoint",
      method: "GET",
      expectedStatus: 200
    }
  ],
  null,
  2
);

const defaultOldSpec = JSON.stringify(
  {
    openapi: "3.0.0",
    info: {
      title: "Demo API",
      version: "1.0.0"
    },
    paths: {
      "/users": {
        get: {
          parameters: [
            {
              name: "id",
              in: "query",
              required: false,
              schema: { type: "string" }
            }
          ],
          responses: {
            "200": { description: "Success" },
            "404": { description: "Not found" }
          }
        }
      }
    }
  },
  null,
  2
);

const defaultNewSpec = JSON.stringify(
  {
    openapi: "3.0.0",
    info: {
      title: "Demo API",
      version: "2.0.0"
    },
    paths: {
      "/users": {
        get: {
          parameters: [],
          responses: {
            "200": { description: "Success" }
          }
        }
      }
    }
  },
  null,
  2
);

/* =========================
   HELPERS
========================= */

const formatDate = (date?: string | null) => {
  if (!date) return "Never";

  const parsed = new Date(date);

  return Number.isNaN(parsed.getTime())
    ? "Unknown"
    : parsed.toLocaleString();
};

const formatDuration = (milliseconds?: number) => {
  if (!milliseconds) return "—";

  const minutes = Math.floor(milliseconds / 60000);

  if (minutes < 60) return `${minutes} min`;

  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
};

function normalizeCompatibility(input: any): CompatibilityResult {
  const source = input?.data ?? input ?? {};
  const summary = source?.summary ?? source;

  const rawBreaking = Array.isArray(source?.breakingChanges)
    ? source.breakingChanges
    : [];

  const rawNonBreaking = Array.isArray(source?.nonBreakingChanges)
    ? source.nonBreakingChanges
    : [];

  const rawChanges = Array.isArray(source?.changes)
    ? source.changes
    : [];

  let breakingChanges: CompatibilityChange[] = rawBreaking.map(
    (change: any) => ({
      ...change,
      breaking: true
    })
  );

  let nonBreakingChanges: CompatibilityChange[] = rawNonBreaking.map(
    (change: any) => ({
      ...change,
      breaking: false
    })
  );

  if (
    breakingChanges.length === 0 &&
    nonBreakingChanges.length === 0 &&
    rawChanges.length > 0
  ) {
    breakingChanges = rawChanges
      .filter((change: any) =>
        change.breaking === true ||
        String(change.severity || "").toLowerCase() === "breaking"
      )
      .map((change: any) => ({
        ...change,
        breaking: true
      }));

    nonBreakingChanges = rawChanges
      .filter((change: any) =>
        !(
          change.breaking === true ||
          String(change.severity || "").toLowerCase() === "breaking"
        )
      )
      .map((change: any) => ({
        ...change,
        breaking: false
      }));
  }

  const breakingCount = Number(
    summary?.breakingCount ?? breakingChanges.length
  );

  const nonBreakingCount = Number(
    summary?.nonBreakingCount ?? nonBreakingChanges.length
  );

  const riskScore = Number(summary?.riskScore ?? 0);
  const riskLevel = String(summary?.riskLevel ?? "Unknown");

  const safeToRelease =
    breakingCount === 0 &&
    summary?.safeToRelease === true;

  const changes = [
    ...breakingChanges,
    ...nonBreakingChanges
  ];

  return {
    ...source,
    breakingChanges,
    nonBreakingChanges,
    changes,
    breakingCount,
    nonBreakingCount,
    riskScore,
    riskLevel,
    safeToRelease
  };
}

function getRegressionCounts(regression: any) {
  const results = Array.isArray(regression?.results)
    ? regression.results
    : [];

  const total = Number(
    regression?.total ?? results.length
  );

  const passed = Number(
    regression?.passed ??
      results.filter((item: any) => item.status === "PASS").length
  );

  const failed = Number(
    regression?.failed ??
      results.filter((item: any) => item.status !== "PASS").length
  );

  return {
    total,
    passed,
    failed
  };
}

function StatusBadge({ status }: { status: string }) {
  const normalized = (status || "unknown").toLowerCase();

  return (
    <span className={`status-badge ${normalized}`}>
      <span className="status-dot" />
      {status || "Unknown"}
    </span>
  );
}

function MetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: typeof Activity;
  tone: string;
}) {
  return (
    <div className="metric-card">
      <div className="metric-top">
        <span className="metric-title">{title}</span>
        <span className={`metric-icon ${tone}`}>
          <Icon size={19} />
        </span>
      </div>

      <div className="metric-value">{value}</div>
      <div className="metric-subtitle">{subtitle}</div>
    </div>
  );
}

function ResultJson({ value }: { value: unknown }) {
  return (
    <pre className="result-json">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

/* =========================
   MAIN APP
========================= */

 const API_BASE_URL = "https://releaseguard-24fm.onrender.com"; 

function App() {
  const [activePage, setActivePage] = useState("Overview");

  const [services, setServices] = useState<ApiService[]>([]);
  const [analytics, setAnalytics] = useState<Analytics>(emptyAnalytics);
  const [apiAnalytics, setApiAnalytics] = useState<ApiAnalytics[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);

  const [backendOnline, setBackendOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [actionError, setActionError] = useState("");

  const [form, setForm] = useState({
    name: "",
    url: "",
    method: "GET",
    description: ""
  });

  /* Regression testing */

  const [regressionInput, setRegressionInput] =
    useState(defaultTests);

  const [regressionResult, setRegressionResult] =
    useState<any>(null);

  const [regressionLoading, setRegressionLoading] =
    useState(false);

  const [regressionError, setRegressionError] =
    useState("");

  /* OpenAPI analyzer */

  const [oldSpec, setOldSpec] = useState(defaultOldSpec);
  const [newSpec, setNewSpec] = useState(defaultNewSpec);

  const [openApiResult, setOpenApiResult] =
    useState<CompatibilityResult | null>(null);

  const [openApiLoading, setOpenApiLoading] =
    useState(false);

  const [openApiError, setOpenApiError] =
    useState("");

  /* Release Gate */

  const [gateResult, setGateResult] =
    useState<any>(null);

  const [gateLoading, setGateLoading] =
    useState(false);

  const [gateError, setGateError] =
    useState("");

  /* Release History */

  const [releaseHistory, setReleaseHistory] =
    useState<ReleaseAssessment[]>([]);

  const [historyLoading, setHistoryLoading] =
    useState(false);

  const [historyError, setHistoryError] =
    useState("");

  const [historyFilter, setHistoryFilter] =
    useState("ALL");

  const [selectedAssessment, setSelectedAssessment] =
    useState<ReleaseAssessment | null>(null);

  const [historyDetailsLoading, setHistoryDetailsLoading] =
    useState(false);

  /* =========================
     API REQUEST HELPER
  ========================= */

   const request = useCallback(
  async (url: string, options?: RequestInit) => {
    const response = await fetch(`${API_BASE_URL}${url}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options?.headers || {})
      }
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
      throw new Error(
        result.message || `Request failed (${response.status})`
      );
    }

    return result;
  },
  []
);

  /* =========================
     LOAD DASHBOARD
  ========================= */

  const loadDashboard = useCallback(
    async (showLoader = false) => {
      if (showLoader) setRefreshing(true);

      try {
        const [
          serviceResult,
          analyticsResult,
          incidentResult,
          apiAnalyticsResult
        ] = await Promise.all([
          request("/api/services"),
          request("/api/services/analytics/summary"),
          request("/api/services/incidents"),
          request("/api/services/analytics/apis")
        ]);

        setServices(serviceResult.data || []);

        setAnalytics({
          ...emptyAnalytics,
          ...(analyticsResult.data || {})
        });

        setIncidents(incidentResult.data || []);
        setApiAnalytics(apiAnalyticsResult.data || []);

        setBackendOnline(true);
        setActionError("");
      } catch (error) {
        setBackendOnline(false);

        setActionError(
          error instanceof Error
            ? error.message
            : "Unable to connect to backend"
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [request]
  );

  /* =========================
     RELEASE HISTORY FUNCTIONS
  ========================= */

  const loadReleaseHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError("");

    try {
      const query =
        historyFilter === "ALL"
          ? ""
          : `?decision=${historyFilter}`;

      const result = await request(`/api/releases${query}`);

      setReleaseHistory(
        Array.isArray(result.data) ? result.data : []
      );
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : "Unable to load release history"
      );
    } finally {
      setHistoryLoading(false);
    }
  }, [request, historyFilter]);

  const viewAssessment = async (id: string) => {
    setHistoryDetailsLoading(true);
    setHistoryError("");
    setSelectedAssessment(null);

    try {
      const result = await request(`/api/releases/${id}`);

      const assessment =
        result.data?.assessment ?? result.data;

      setSelectedAssessment(assessment);
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : "Unable to load assessment details"
      );
    } finally {
      setHistoryDetailsLoading(false);
    }
  };

  const deleteAssessment = async (id: string) => {
    if (
      !window.confirm(
        "Are you sure you want to delete this release assessment?"
      )
    ) {
      return;
    }

    setHistoryError("");

    try {
      await request(`/api/releases/${id}`, {
        method: "DELETE"
      });

      if (selectedAssessment?._id === id) {
        setSelectedAssessment(null);
      }

      await loadReleaseHistory();
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : "Unable to delete assessment"
      );
    }
  };

  /* =========================
     EFFECTS
  ========================= */

  useEffect(() => {
    void loadDashboard();

    const timer = window.setInterval(
      () => void loadDashboard(),
      30000
    );

    return () => window.clearInterval(timer);
  }, [loadDashboard]);

  useEffect(() => {
    if (activePage === "Release History") {
      void loadReleaseHistory();
    }
  }, [activePage, loadReleaseHistory]);

  /* =========================
     ADD API
  ========================= */

  const addService = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setActionError("");

    try {
      await request("/api/services", {
        method: "POST",
        body: JSON.stringify(form)
      });

      setForm({
        name: "",
        url: "",
        method: "GET",
        description: ""
      });

      setShowModal(false);
      await loadDashboard();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Unable to add API"
      );
    }
  };

  /* =========================
     CHECK API
  ========================= */

  const checkService = async (id: string) => {
    setActionError("");

    try {
      await request(`/api/services/${id}/check`, {
        method: "POST"
      });

      await loadDashboard();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "API check failed"
      );
    }
  };

  /* =========================
     DELETE API
  ========================= */

  const deleteService = async (id: string) => {
    if (
      !window.confirm(
        "Delete this monitored API and its incidents?"
      )
    ) {
      return;
    }

    try {
      await request(`/api/services/${id}`, {
        method: "DELETE"
      });

      await loadDashboard();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Unable to delete API"
      );
    }
  };

  /* =========================
     REGRESSION TESTING
  ========================= */

  const runRegression = async () => {
    setRegressionError("");
    setRegressionResult(null);
    setRegressionLoading(true);

    try {
      const tests = JSON.parse(regressionInput);

      if (
        !Array.isArray(tests) ||
        tests.length < 1 ||
        tests.length > 20
      ) {
        throw new Error(
          "Enter an array containing 1 to 20 test cases."
        );
      }

      const result = await request(
        "/api/services/regression/run",
        {
          method: "POST",
          body: JSON.stringify({ tests })
        }
      );

      setRegressionResult(result.data ?? result);
    } catch (error) {
      setRegressionError(
        error instanceof Error
          ? error.message
          : "Regression tests failed"
      );
    } finally {
      setRegressionLoading(false);
    }
  };

  /* =========================
     OPENAPI COMPARISON
  ========================= */

  const compareOpenApi = async () => {
    setOpenApiError("");
    setOpenApiResult(null);
    setOpenApiLoading(true);

    try {
      const oldParsed = JSON.parse(oldSpec);
      const newParsed = JSON.parse(newSpec);

      const result = await request(
        "/api/openapi/compare",
        {
          method: "POST",
          body: JSON.stringify({
            oldSpec: oldParsed,
            newSpec: newParsed
          })
        }
      );

      const compatibility = normalizeCompatibility(
        result.data ?? result
      );

      setOpenApiResult(compatibility);
    } catch (error) {
      setOpenApiError(
        error instanceof Error
          ? error.message
          : "OpenAPI comparison failed"
      );
    } finally {
      setOpenApiLoading(false);
    }
  };

  /* =========================
     RELEASE GATE + AUTO SAVE
  ========================= */

  const runReleaseGate = async () => {
    setGateError("");
    setGateResult(null);
    setGateLoading(true);

    try {
      const tests = JSON.parse(regressionInput);
      const previousSpec = JSON.parse(oldSpec);
      const proposedSpec = JSON.parse(newSpec);

      if (
        !Array.isArray(tests) ||
        tests.length < 1 ||
        tests.length > 20
      ) {
        throw new Error(
          "Regression suite must contain 1 to 20 tests."
        );
      }

      /* Step 1: Run regression tests */

      const regressionResponse = await request(
        "/api/services/regression/run",
        {
          method: "POST",
          body: JSON.stringify({ tests })
        }
      );

      const regression =
        regressionResponse.data ?? regressionResponse;

      const regressionCounts = getRegressionCounts(regression);

      const normalizedRegression = {
        ...regression,
        ...regressionCounts
      };

      /* Step 2: Compare OpenAPI contracts */

      const openApiResponse = await request(
        "/api/openapi/compare",
        {
          method: "POST",
          body: JSON.stringify({
            oldSpec: previousSpec,
            newSpec: proposedSpec
          })
        }
      );

      const compatibility = normalizeCompatibility(
        openApiResponse.data ?? openApiResponse
      );

      /* Step 3: Evaluate both conditions */

      const regressionPassed =
        normalizedRegression.total > 0 &&
        normalizedRegression.failed === 0;

      const compatibilityPassed =
        compatibility.safeToRelease === true &&
        compatibility.breakingCount === 0;

      const safe =
        regressionPassed && compatibilityPassed;

      /* Step 4: Build report */

      const report = {
        decision: safe
          ? "SAFE TO RELEASE"
          : "BLOCKED",

        safe,

        regressionPassed,
        compatibilityPassed,

        regression: normalizedRegression,
        compatibility,

        completedAt: new Date().toISOString(),
        saved: null
      };

      setGateResult(report);
      setRegressionResult(normalizedRegression);
      setOpenApiResult(compatibility);

      /* Step 5: Save assessment to MongoDB */

      try {
        const saveResult = await request("/api/releases", {
          method: "POST",
          body: JSON.stringify({
            regression: normalizedRegression,
            compatibility: {
              ...compatibility,
              safeToRelease: compatibilityPassed
            }
          })
        });

        const savedAssessment =
          saveResult.data?.assessment ??
          saveResult.data;

        setGateResult((previous: any) => ({
          ...previous,
          saved: true,
          assessmentId: savedAssessment?._id ?? null
        }));

      } catch (saveError) {
        setGateResult((previous: any) => ({
          ...previous,
          saved: false,
          saveError:
            saveError instanceof Error
              ? saveError.message
              : "Unable to save assessment"
        }));
      }

    } catch (error) {
      setGateError(
        error instanceof Error
          ? error.message
          : "Release assessment failed"
      );
    } finally {
      setGateLoading(false);
    }
  };

  /* =========================
     DOWNLOAD RELEASE REPORT
  ========================= */

   
  const downloadReleaseReport = () => {
    if (!gateResult) return;

    const escapeHtml = (value: unknown) =>
      String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

    const regressionRows = (
      gateResult.regression?.results || []
    ).map((item: any) => `
      <tr>
        <td>${escapeHtml(item.name || "Test")}</td>
        <td>${escapeHtml(item.status || "UNKNOWN")}</td>
        <td>${escapeHtml(item.httpStatus ?? "N/A")}</td>
        <td>${escapeHtml(item.responseTime ?? 0)} ms</td>
        <td>${escapeHtml((item.failures || []).join(", "))}</td>
      </tr>
    `).join("");

    const changes = (
      gateResult.compatibility?.changes || []
    ).map((item: any) => `
      <tr>
        <td>${escapeHtml(item.type || item.code || "API change")}</td>
        <td>${escapeHtml(item.method || "—")}</td>
        <td>${escapeHtml(item.path || "—")}</td>
        <td>${item.breaking ? "BREAKING" : "COMPATIBLE"}</td>
        <td>${escapeHtml(item.message || item.description || "—")}</td>
      </tr>
    `).join("");

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>ReleaseGuard Assessment Report</title>
        <meta charset="UTF-8" />
        <style>
          * { box-sizing: border-box; }
          body {
            font-family: Arial, sans-serif;
            color: #1e293b;
            padding: 35px;
            line-height: 1.5;
          }
          h1 { color: #176b52; margin-bottom: 4px; }
          h2 {
            color: #173b31;
            border-bottom: 1px solid #dce5df;
            padding-bottom: 8px;
            margin-top: 30px;
          }
          .subtitle { color: #64748b; }
          .decision {
            padding: 18px;
            margin: 24px 0;
            border-radius: 8px;
            background: ${gateResult.safe ? "#e5f5eb" : "#fff0ef"};
            color: ${gateResult.safe ? "#176b52" : "#b42318"};
            font-size: 23px;
            font-weight: bold;
          }
          .grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 12px;
            margin: 20px 0;
          }
          .metric {
            border: 1px solid #dce5df;
            border-radius: 8px;
            padding: 14px;
          }
          .metric span {
            display: block;
            color: #64748b;
            font-size: 12px;
          }
          .metric strong { font-size: 22px; }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 12px;
            font-size: 11px;
          }
          th, td {
            border: 1px solid #dce5df;
            padding: 9px;
            text-align: left;
            overflow-wrap: anywhere;
          }
          th { background: #edf5ef; }
          .footer {
            margin-top: 35px;
            color: #64748b;
            font-size: 11px;
          }
          @media print {
            body { padding: 10px; }
            .no-print { display: none; }
            tr { break-inside: avoid; }
          }
        </style>
      </head>
      <body>
        <h1>ReleaseGuard</h1>
        <div class="subtitle">
          API Reliability & Release Intelligence Platform
        </div>

        <div class="decision">
          ${escapeHtml(gateResult.decision)}
        </div>

        <p>
          <b>Assessment date:</b>
          ${escapeHtml(formatDate(gateResult.completedAt))}
        </p>

        <h2>Assessment Summary</h2>

        <div class="grid">
          <div class="metric">
            <span>Total Tests</span>
            <strong>${escapeHtml(gateResult.regression?.total ?? 0)}</strong>
          </div>
          <div class="metric">
            <span>Passed Tests</span>
            <strong>${escapeHtml(gateResult.regression?.passed ?? 0)}</strong>
          </div>
          <div class="metric">
            <span>Failed Tests</span>
            <strong>${escapeHtml(gateResult.regression?.failed ?? 0)}</strong>
          </div>
          <div class="metric">
            <span>Breaking Changes</span>
            <strong>${escapeHtml(gateResult.compatibility?.breakingCount ?? 0)}</strong>
          </div>
        </div>

        <h2>Validation Results</h2>
        <p>
          Regression:
          <b>${gateResult.regressionPassed ? "PASS" : "FAIL"}</b>
        </p>
        <p>
          API Compatibility:
          <b>${gateResult.compatibilityPassed ? "PASS" : "FAIL"}</b>
        </p>
        <p>
          Risk Score:
          <b>${escapeHtml(gateResult.compatibility?.riskScore ?? 0)}/100</b>
        </p>
        <p>
          Risk Level:
          <b>${escapeHtml(gateResult.compatibility?.riskLevel ?? "Unknown")}</b>
        </p>

        <h2>Regression Test Details</h2>
        <table>
          <thead>
            <tr>
              <th>Test</th>
              <th>Status</th>
              <th>HTTP</th>
              <th>Response Time</th>
              <th>Failures</th>
            </tr>
          </thead>
          <tbody>
            ${regressionRows || "<tr><td colspan='5'>No individual test details available.</td></tr>"}
          </tbody>
        </table>

        <h2>API Compatibility Changes</h2>
        <table>
          <thead>
            <tr>
              <th>Change</th>
              <th>Method</th>
              <th>Path</th>
              <th>Classification</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            ${changes || "<tr><td colspan='5'>No API changes detected.</td></tr>"}
          </tbody>
        </table>

        <div class="footer">
          Generated by ReleaseGuard ·
          This report reflects the configured automated checks.
          It is not a guarantee of production safety.
        </div>

        <script>
          window.onload = () => {
            window.print();
          };
        </script>
      </body>
      </html>
    `;

    const printWindow = window.open("", "_blank");

    if (!printWindow) {
      setGateError(
        "Popup blocked. Allow popups for this application and try again."
      );
      return;
    }

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  };


  /* =========================
     FILTER SERVICES
  ========================= */

  const filteredServices = useMemo(
    () =>
      services.filter(service =>
        `${service.name} ${service.url}`
          .toLowerCase()
          .includes(search.toLowerCase())
      ),
    [services, search]
  );

  /* =========================
     NAVIGATION
  ========================= */

  const pages = [
    { name: "Overview", icon: LayoutDashboard },
    { name: "Analytics", icon: BarChart3 },
    { name: "Incidents", icon: AlertTriangle },
    { name: "Regression Testing", icon: FlaskConical },
    { name: "OpenAPI Analyzer", icon: FileCode },
    { name: "Release Gate", icon: ShieldCheck },
    { name: "Release History", icon: Clock3 }
  ];

  const riskTone =
    analytics.riskScore >= 70
      ? "critical"
      : analytics.riskScore >= 40
        ? "high"
        : analytics.riskScore >= 20
          ? "medium"
          : "low";

  /* =========================
     RENDER
  ========================= */

  return (
    <div className="app-shell">

      {/* SIDEBAR */}

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Shield size={23} />
          </div>

          <div>
            <h1>ReleaseGuard</h1>
            <span>API RELIABILITY PLATFORM</span>
          </div>
        </div>

        <div className="workspace-label">
          WORKSPACE
        </div>

        <nav className="sidebar-nav">
          {pages.map(page => {
            const Icon = page.icon;

            return (
              <button
                key={page.name}
                className={`nav-item ${
                  activePage === page.name ? "active" : ""
                }`}
                onClick={() => setActivePage(page.name)}
              >
                <Icon size={18} />
                <span>{page.name}</span>

                {activePage === page.name && (
                  <ChevronRight size={16} />
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span
              className={`connection-dot ${
                backendOnline ? "online" : ""
              }`}
            />

            <div>
              <strong>
                {backendOnline
                  ? "System connected"
                  : "Backend offline"}
              </strong>

              <span>MongoDB connection status</span>
            </div>
          </div>

          <div className="sidebar-version">
            ReleaseGuard v1.2.0
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}

      <main className="main-content">

        {/* TOPBAR */}

        <header className="topbar">
          <div>
            <div className="breadcrumb">
              Workspace / {activePage}
            </div>

            <h2>{activePage}</h2>
          </div>

          <div className="topbar-actions">
            <span
              className={`connection-label ${
                backendOnline ? "connected" : ""
              }`}
            >
              <span className="status-dot" />

              {backendOnline
                ? "Backend connected"
                : "Backend disconnected"}
            </span>

            <button
              className="icon-button"
              onClick={() => void loadDashboard(true)}
              title="Refresh dashboard"
            >
              <RefreshCw
                size={17}
                className={refreshing ? "spin" : ""}
              />
            </button>

            <button
              className="primary-button"
              onClick={() => setShowModal(true)}
            >
              <Plus size={17} />
              Add API
            </button>
          </div>
        </header>

        {/* GLOBAL ERROR */}

        {actionError && (
          <div className="error-banner">
            <AlertTriangle size={17} />
            <span>{actionError}</span>

            <button onClick={() => setActionError("")}>
              <X size={16} />
            </button>
          </div>
        )}

        {!backendOnline && !loading && (
  <div className="warning-banner">
    Backend is not reachable. Please check the backend
    server or deployment status.
  </div>
)}


        {loading ? (
          <div className="loading-state">
            <RefreshCw className="spin" size={25} />
            <p>Loading ReleaseGuard data...</p>
          </div>
        ) : (
          <>

            {/* =========================
                OVERVIEW
            ========================= */}

            {activePage === "Overview" && (
              <section className="page-section">
                <div className="welcome-row">
                  <div>
                    <h3>System overview</h3>
                    <p>
                      Monitor APIs, inspect reliability and identify
                      release risks.
                    </p>
                  </div>

                  <span className="live-indicator">
                    <span className="status-dot" />
                    AUTO REFRESH · 30 SEC
                  </span>
                </div>

                <div className="metrics-grid">
                  <MetricCard
                    title="Total APIs"
                    value={analytics.total}
                    subtitle="Registered services"
                    icon={Server}
                    tone="blue"
                  />

                  <MetricCard
                    title="Healthy"
                    value={analytics.healthy}
                    subtitle="Currently operational"
                    icon={CheckCircle2}
                    tone="green"
                  />

                  <MetricCard
                    title="Degraded / Down"
                    value={analytics.degraded + analytics.down}
                    subtitle={`${analytics.down} currently down`}
                    icon={AlertTriangle}
                    tone="red"
                  />

                  <MetricCard
                    title="Avg. response"
                    value={`${analytics.averageResponseTime} ms`}
                    subtitle="Latest API measurements"
                    icon={Zap}
                    tone="purple"
                  />
                </div>

                <div className="content-grid">
                  <div className="panel service-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Monitored APIs</h3>
                        <p>Your registered API endpoints</p>
                      </div>

                      <div className="search-box">
                        <Search size={16} />

                        <input
                          value={search}
                          onChange={event =>
                            setSearch(event.target.value)
                          }
                          placeholder="Search APIs..."
                        />
                      </div>
                    </div>

                    {filteredServices.length === 0 ? (
                      <div className="empty-state">
                        <Server size={30} />
                        <strong>No APIs found</strong>

                        <p>
                          Add an endpoint to start monitoring.
                        </p>

                        <button
                          className="secondary-button"
                          onClick={() => setShowModal(true)}
                        >
                          <Plus size={15} />
                          Add your first API
                        </button>
                      </div>
                    ) : (
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Service</th>
                              <th>Status</th>
                              <th>Response</th>
                              <th>Last checked</th>
                              <th>Actions</th>
                            </tr>
                          </thead>

                          <tbody>
                            {filteredServices.map(service => (
                              <tr key={service._id}>
                                <td>
                                  <div className="service-name">
                                    <span className="service-avatar">
                                      <Code2 size={17} />
                                    </span>

                                    <div>
                                      <strong>{service.name}</strong>
                                      <span>
                                        {service.method} · {service.url}
                                      </span>
                                    </div>
                                  </div>
                                </td>

                                <td>
                                  <StatusBadge
                                    status={service.lastStatus}
                                  />
                                </td>

                                <td>
                                  {service.responseTime || 0} ms
                                </td>

                                <td className="muted-cell">
                                  {formatDate(service.lastChecked)}
                                </td>

                                <td>
                                  <div className="table-actions">
                                    <button
                                      className="small-action"
                                      title="Check now"
                                      onClick={() =>
                                        void checkService(service._id)
                                      }
                                    >
                                      <RefreshCw size={15} />
                                    </button>

                                    <button
                                      className="small-action danger-action"
                                      title="Delete API"
                                      onClick={() =>
                                        void deleteService(service._id)
                                      }
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="side-panels">
                    <div className="panel health-panel">
                      <div className="panel-heading">
                        <div>
                          <h3>Service health</h3>
                          <p>Current status distribution</p>
                        </div>

                        <Activity size={19} />
                      </div>

                      <div className="health-total">
                        {analytics.total}
                      </div>

                      <span className="muted-cell">
                        Total monitored APIs
                      </span>

                      <div className="health-bar">
                        {analytics.total > 0 && (
                          <>
                            <span
                              className="bar-healthy"
                              style={{
                                width: `${
                                  analytics.healthy /
                                  analytics.total *
                                  100
                                }%`
                              }}
                            />

                            <span
                              className="bar-degraded"
                              style={{
                                width: `${
                                  analytics.degraded /
                                  analytics.total *
                                  100
                                }%`
                              }}
                            />

                            <span
                              className="bar-down"
                              style={{
                                width: `${
                                  analytics.down /
                                  analytics.total *
                                  100
                                }%`
                              }}
                            />

                            <span
                              className="bar-unknown"
                              style={{
                                width: `${
                                  analytics.unknown /
                                  analytics.total *
                                  100
                                }%`
                              }}
                            />
                          </>
                        )}
                      </div>

                      <div className="health-legend">
                        <span>
                          <i className="legend-green" />
                          Healthy <b>{analytics.healthy}</b>
                        </span>

                        <span>
                          <i className="legend-yellow" />
                          Degraded <b>{analytics.degraded}</b>
                        </span>

                        <span>
                          <i className="legend-red" />
                          Down <b>{analytics.down}</b>
                        </span>

                        <span>
                          <i className="legend-gray" />
                          Unknown <b>{analytics.unknown}</b>
                        </span>
                      </div>
                    </div>

                    <div className="panel risk-panel">
                      <div className="panel-heading">
                        <div>
                          <h3>Release risk</h3>
                          <p>Current reliability risk estimate</p>
                        </div>

                        <ShieldAlert size={19} />
                      </div>

                      <div className={`risk-number ${riskTone}`}>
                        {analytics.riskScore}
                        <small>/100</small>
                      </div>

                      <div className={`risk-level ${riskTone}`}>
                        {analytics.riskLevel} risk
                      </div>

                      <div className="risk-track">
                        <span
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, analytics.riskScore)
                            )}%`
                          }}
                        />
                      </div>

                      <p className="risk-caption">
                        Based on current service states and recorded
                        check failures.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="panel recent-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Recent incidents</h3>
                      <p>Latest service disruptions</p>
                    </div>

                    <button
                      className="text-button"
                      onClick={() => setActivePage("Incidents")}
                    >
                      View all <ChevronRight size={15} />
                    </button>
                  </div>

                  {incidents.length === 0 ? (
                    <div className="compact-empty">
                      No incidents recorded yet.
                    </div>
                  ) : (
                    incidents.slice(0, 4).map(incident => (
                      <div
                        className="incident-row"
                        key={incident._id}
                      >
                        <span
                          className={`incident-icon ${(
                            incident.status || "open"
                          ).toLowerCase()}`}
                        >
                          <AlertTriangle size={17} />
                        </span>

                        <div className="incident-info">
                          <strong>{incident.title}</strong>

                          <span>
                            {incident.apiName} ·{" "}
                            {formatDate(incident.startedAt)}
                          </span>
                        </div>

                        <StatusBadge status={incident.status} />
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

            {/* =========================
                ANALYTICS
            ========================= */}

            {activePage === "Analytics" && (
              <section className="page-section">
                <div className="welcome-row">
                  <div>
                    <h3>Reliability analytics</h3>
                    <p>
                      Performance metrics from recorded monitoring checks.
                    </p>
                  </div>
                </div>

                <div className="metrics-grid">
                  <MetricCard
                    title="Recorded uptime"
                    value={`${analytics.uptime}%`}
                    subtitle="Across stored checks"
                    icon={Gauge}
                    tone="green"
                  />

                  <MetricCard
                    title="Average latency"
                    value={`${analytics.averageResponseTime} ms`}
                    subtitle="Latest response per API"
                    icon={Clock3}
                    tone="purple"
                  />

                  <MetricCard
                    title="Total checks"
                    value={analytics.totalChecks}
                    subtitle="Stored monitoring records"
                    icon={Activity}
                    tone="blue"
                  />

                  <MetricCard
                    title="Failure rate"
                    value={`${analytics.failureRate}%`}
                    subtitle="Recorded non-healthy checks"
                    icon={ArrowDownRight}
                    tone="red"
                  />
                </div>

                <div className="panel analytics-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>API performance history</h3>
                      <p>
                        Recent response-time measurements for each service
                      </p>
                    </div>

                    <BarChart3 size={20} />
                  </div>

                  {apiAnalytics.length === 0 ? (
                    <div className="empty-state">
                      <BarChart3 size={30} />
                      <strong>No analytics available</strong>

                      <p>
                        Add APIs and allow monitoring checks to collect
                        history.
                      </p>
                    </div>
                  ) : (
                    <div className="performance-list">
                      {apiAnalytics.map(api => {
                        const max = Math.max(
                          1,
                          ...api.history.map(
                            item => item.responseTime
                          )
                        );

                        return (
                          <div
                            className="performance-item"
                            key={api.id}
                          >
                            <div className="performance-header">
                              <div>
                                <strong>{api.name}</strong>

                                <span>
                                  {api.totalChecks} stored checks ·{" "}
                                  {api.uptime}% uptime
                                </span>
                              </div>

                              <div className="performance-latency">
                                {api.responseTime} ms
                              </div>
                            </div>

                            <div className="chart-bars">
                              {api.history.map((item, index) => (
                                <div
                                  key={`${api.id}-${index}`}
                                  className={`chart-bar ${(
                                    item.status || "unknown"
                                  ).toLowerCase()}`}
                                  title={`${item.responseTime} ms · ${
                                    item.status
                                  } · ${formatDate(item.checkedAt)}`}
                                  style={{
                                    height: `${Math.max(
                                      5,
                                      item.responseTime / max * 100
                                    )}%`
                                  }}
                                />
                              ))}
                            </div>

                            <div className="chart-caption">
                              <span>Older checks</span>
                              <span>Recent checks</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="panel risk-details">
                  <div className="panel-heading">
                    <div>
                      <h3>Release risk assessment</h3>
                      <p>
                        Transparent heuristic based on monitoring data
                      </p>
                    </div>

                    <ShieldAlert size={20} />
                  </div>

                  <div className="risk-detail-layout">
                    <div className={`risk-score-large ${riskTone}`}>
                      {analytics.riskScore}
                      <span>/100</span>
                      <small>{analytics.riskLevel} risk</small>
                    </div>

                    <div className="risk-factors">
                      <h4>Risk factors</h4>

                      {(analytics.riskFactors || []).map(
                        (factor, index) => (
                          <div
                            className="factor-row"
                            key={index}
                          >
                            <AlertTriangle size={15} />
                            {factor}
                          </div>
                        )
                      )}

                      <p className="fine-print">
                        This is a rule-based indicator, not a prediction
                        of actual release failure.
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* =========================
                INCIDENTS
            ========================= */}

            {activePage === "Incidents" && (
              <section className="page-section">
                <div className="welcome-row">
                  <div>
                    <h3>Incident management</h3>
                    <p>
                      Track API failures, recovery and incident history.
                    </p>
                  </div>

                  <div className="incident-count">
                    <AlertTriangle size={16} />
                    {analytics.openIncidents} open incidents
                  </div>
                </div>

                <div className="metrics-grid">
                  <MetricCard
                    title="Open incidents"
                    value={analytics.openIncidents}
                    subtitle="Need attention"
                    icon={AlertTriangle}
                    tone="red"
                  />

                  <MetricCard
                    title="Total incidents"
                    value={incidents.length}
                    subtitle="Stored incident records"
                    icon={Activity}
                    tone="blue"
                  />

                  <MetricCard
                    title="Resolved"
                    value={
                      incidents.filter(
                        incident => incident.status === "Resolved"
                      ).length
                    }
                    subtitle="Recovered services"
                    icon={CheckCircle2}
                    tone="green"
                  />

                  <MetricCard
                    title="Critical"
                    value={
                      incidents.filter(
                        incident =>
                          incident.severity === "Critical" &&
                          incident.status === "Open"
                      ).length
                    }
                    subtitle="Open critical incidents"
                    icon={ShieldAlert}
                    tone="purple"
                  />
                </div>

                <div className="panel incidents-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Incident history</h3>
                      <p>
                        Automatically generated from API health transitions
                      </p>
                    </div>

                    <span className="incident-total">
                      {incidents.length} records
                    </span>
                  </div>

                  {incidents.length === 0 ? (
                    <div className="empty-state">
                      <CheckCircle2 size={32} />
                      <strong>All clear</strong>
                      <p>No incidents have been recorded.</p>
                    </div>
                  ) : (
                    <div className="incident-list">
                      {incidents.map(incident => (
                        <article
                          className="incident-card"
                          key={incident._id}
                        >
                          <div
                            className={`incident-icon ${(
                              incident.status || "open"
                            ).toLowerCase()}`}
                          >
                            <AlertTriangle size={18} />
                          </div>

                          <div className="incident-main">
                            <div className="incident-title-row">
                              <strong>{incident.title}</strong>
                              <StatusBadge status={incident.status} />
                            </div>

                            <p>{incident.description}</p>

                            <div className="incident-meta">
                              <span>
                                <Server size={13} />
                                {incident.apiName}
                              </span>

                              <span>
                                <Clock3 size={13} />
                                {formatDate(incident.startedAt)}
                              </span>

                              {incident.status === "Resolved" && (
                                <span>
                                  <CheckCircle2 size={13} />
                                  Resolved{" "}
                                  {formatDate(incident.resolvedAt)}
                                </span>
                              )}

                              {incident.status === "Resolved" && (
                                <span>
                                  Duration:{" "}
                                  {formatDuration(incident.durationMs)}
                                </span>
                              )}

                              {incident.statusCode && (
                                <span>
                                  HTTP {incident.statusCode}
                                </span>
                              )}
                            </div>

                            {incident.error && (
                              <div className="incident-error">
                                {incident.error}
                              </div>
                            )}
                          </div>

                          <span
                            className={`severity-tag ${(
                              incident.severity || "medium"
                            ).toLowerCase()}`}
                          >
                            {incident.severity}
                          </span>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* =========================
                REGRESSION TESTING
            ========================= */}

            {activePage === "Regression Testing" && (
              <section className="page-section">
                <div className="welcome-row">
                  <div>
                    <h3>API regression testing</h3>
                    <p>
                      Run repeatable endpoint checks before releasing API
                      changes.
                    </p>
                  </div>

                  <span className="live-indicator">
                    <FlaskConical size={14} />
                    UP TO 20 TESTS PER RUN
                  </span>
                </div>

                <div className="tool-grid">
                  <div className="panel tool-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Test suite configuration</h3>
                        <p>
                          Provide test cases as a JSON array.
                        </p>
                      </div>

                      <Code2 size={19} />
                    </div>

                    <textarea
                      className="tool-code-input"
                      spellCheck={false}
                      value={regressionInput}
                      onChange={event =>
                        setRegressionInput(event.target.value)
                      }
                    />

                    <div className="tool-hint">
                      Each test supports name, url, method,
                      expectedStatus, headers, body and expectedBody.
                    </div>

                    <button
                      className="primary-button run-button"
                      onClick={() => void runRegression()}
                      disabled={regressionLoading}
                    >
                      {regressionLoading ? (
                        <RefreshCw size={16} className="spin" />
                      ) : (
                        <Play size={16} />
                      )}

                      {regressionLoading
                        ? "Running tests..."
                        : "Run regression tests"}
                    </button>

                    {regressionError && (
                      <div className="tool-error">
                        {regressionError}
                      </div>
                    )}
                  </div>

                  <div className="panel tool-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>How it works</h3>
                        <p>Automated validation workflow</p>
                      </div>

                      <Shield size={19} />
                    </div>

                    <div className="feature-list">
                      <div>
                        <CheckCircle2 />
                        <span>
                          <b>Status validation</b>
                          <small>
                            Checks expected HTTP response codes.
                          </small>
                        </span>
                      </div>

                      <div>
                        <CheckCircle2 />
                        <span>
                          <b>Response validation</b>
                          <small>
                            Checks expected fields in JSON responses.
                          </small>
                        </span>
                      </div>

                      <div>
                        <CheckCircle2 />
                        <span>
                          <b>Performance tracking</b>
                          <small>
                            Records response time for each test.
                          </small>
                        </span>
                      </div>

                      <div>
                        <ShieldAlert />
                        <span>
                          <b>Failure reporting</b>
                          <small>
                            Shows failed checks and their reasons.
                          </small>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {regressionResult && (
                  <div className="panel result-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Regression test results</h3>
                        <p>
                          Execution summary and individual test outcomes.
                        </p>
                      </div>

                      <span
                        className={`result-status ${
                          getRegressionCounts(regressionResult).failed === 0
                            ? "passed"
                            : "failed"
                        }`}
                      >
                        {getRegressionCounts(regressionResult).failed === 0
                          ? "ALL PASSED"
                          : "FAILURES FOUND"}
                      </span>
                    </div>

                    <div className="metrics-grid result-metrics">
                      <MetricCard
                        title="Total tests"
                        value={getRegressionCounts(regressionResult).total}
                        subtitle="Executed tests"
                        icon={FlaskConical}
                        tone="blue"
                      />

                      <MetricCard
                        title="Passed"
                        value={getRegressionCounts(regressionResult).passed}
                        subtitle="Successful checks"
                        icon={CheckCircle2}
                        tone="green"
                      />

                      <MetricCard
                        title="Failed"
                        value={getRegressionCounts(regressionResult).failed}
                        subtitle="Checks needing attention"
                        icon={AlertTriangle}
                        tone="red"
                      />

                      <MetricCard
                        title="Success rate"
                        value={`${regressionResult.successRate ?? 0}%`}
                        subtitle="Pass percentage"
                        icon={Gauge}
                        tone="purple"
                      />
                    </div>

                    {Array.isArray(regressionResult.results) && (
                      <div className="test-results-list">
                        {regressionResult.results.map(
                          (item: any, index: number) => (
                            <div
                              className="test-result-row"
                              key={index}
                            >
                              <span
                                className={`test-result-icon ${
                                  item.status === "PASS"
                                    ? "pass"
                                    : "fail"
                                }`}
                              >
                                {item.status === "PASS" ? (
                                  <CheckCircle2 size={17} />
                                ) : (
                                  <X size={17} />
                                )}
                              </span>

                              <div className="test-result-info">
                                <strong>
                                  {item.name || `Test ${index + 1}`}
                                </strong>

                                <span>
                                  {item.httpStatus
                                    ? `HTTP ${item.httpStatus}`
                                    : "No HTTP response"}{" "}
                                  · {item.responseTime ?? 0} ms
                                </span>

                                {Array.isArray(item.failures) &&
                                  item.failures.map(
                                    (failure: string, i: number) => (
                                      <small
                                        className="test-failure"
                                        key={i}
                                      >
                                        {failure}
                                      </small>
                                    )
                                  )}
                              </div>

                              <b
                                className={
                                  item.status === "PASS"
                                    ? "pass-text"
                                    : "fail-text"
                                }
                              >
                                {item.status}
                              </b>
                            </div>
                          )
                        )}
                      </div>
                    )}

                    <details className="raw-result">
                      <summary>View complete response</summary>
                      <ResultJson value={regressionResult} />
                    </details>
                  </div>
                )}
              </section>
            )}

            {/* =========================
                OPENAPI ANALYZER
            ========================= */}

            {activePage === "OpenAPI Analyzer" && (
              <section className="page-section">
                <div className="welcome-row">
                  <div>
                    <h3>OpenAPI breaking-change analyzer</h3>
                    <p>
                      Compare API specifications and identify potentially
                      unsafe releases.
                    </p>
                  </div>

                  <span className="live-indicator">
                    <FileCode size={14} />
                    CONTRACT ANALYSIS
                  </span>
                </div>

                <div className="openapi-grid">
                  <div className="panel tool-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Previous API specification</h3>
                        <p>Current production contract · JSON</p>
                      </div>

                      <FileCode size={18} />
                    </div>

                    <textarea
                      className="tool-code-input spec-input"
                      spellCheck={false}
                      value={oldSpec}
                      onChange={event =>
                        setOldSpec(event.target.value)
                      }
                    />
                  </div>

                  <div className="panel tool-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Proposed API specification</h3>
                        <p>New release contract · JSON</p>
                      </div>

                      <FileCode size={18} />
                    </div>

                    <textarea
                      className="tool-code-input spec-input"
                      spellCheck={false}
                      value={newSpec}
                      onChange={event =>
                        setNewSpec(event.target.value)
                      }
                    />
                  </div>
                </div>

                <div className="tool-actions">
                  <button
                    className="primary-button run-button"
                    onClick={() => void compareOpenApi()}
                    disabled={openApiLoading}
                  >
                    {openApiLoading ? (
                      <RefreshCw size={16} className="spin" />
                    ) : (
                      <Play size={16} />
                    )}

                    {openApiLoading
                      ? "Comparing specifications..."
                      : "Compare API specifications"}
                  </button>

                  <button
                    className="secondary-button"
                    onClick={() => {
                      setOldSpec(defaultOldSpec);
                      setNewSpec(defaultNewSpec);
                      setOpenApiResult(null);
                      setOpenApiError("");
                    }}
                  >
                    Load demo example
                  </button>
                </div>

                {openApiError && (
                  <div className="tool-error">
                    {openApiError}
                  </div>
                )}

                {openApiResult && (
                  <div className="panel result-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Compatibility report</h3>
                        <p>
                          Changes detected between the two API contracts.
                        </p>
                      </div>

                      <span
                        className={`result-status ${
                          openApiResult.safeToRelease
                            ? "passed"
                            : "failed"
                        }`}
                      >
                        {openApiResult.safeToRelease
                          ? "SAFE TO RELEASE"
                          : "REVIEW REQUIRED"}
                      </span>
                    </div>

                    <div className="metrics-grid result-metrics">
                      <MetricCard
                        title="Breaking changes"
                        value={openApiResult.breakingCount}
                        subtitle="Potentially incompatible changes"
                        icon={AlertTriangle}
                        tone="red"
                      />

                      <MetricCard
                        title="Non-breaking"
                        value={openApiResult.nonBreakingCount}
                        subtitle="Compatible changes"
                        icon={CheckCircle2}
                        tone="green"
                      />

                      <MetricCard
                        title="Risk score"
                        value={`${openApiResult.riskScore}/100`}
                        subtitle="Contract risk estimate"
                        icon={Gauge}
                        tone="purple"
                      />

                      <MetricCard
                        title="Risk level"
                        value={openApiResult.riskLevel}
                        subtitle="Release assessment"
                        icon={ShieldAlert}
                        tone="blue"
                      />
                    </div>

                    <div className="change-list">
                      {openApiResult.changes.length === 0 ? (
                        <div className="compact-empty">
                          No contract changes detected.
                        </div>
                      ) : (
                        openApiResult.changes.map(
                          (change, index) => (
                            <div
                              className="change-row"
                              key={index}
                            >
                              <span
                                className={`change-severity ${
                                  change.breaking
                                    ? "breaking"
                                    : "compatible"
                                }`}
                              >
                                {change.breaking
                                  ? "BREAKING"
                                  : "COMPATIBLE"}
                              </span>

                              <div>
                                <strong>
                                  {change.type ||
                                    change.code ||
                                    "API change"}
                                </strong>

                                <span>
                                  {change.method
                                    ? `${change.method.toUpperCase()} `
                                    : ""}
                                  {change.path || ""}
                                </span>

                                <p>
                                  {change.message ||
                                    change.description ||
                                    "Change detected in API specification."}
                                </p>
                              </div>
                            </div>
                          )
                        )
                      )}
                    </div>

                    <details className="raw-result">
                      <summary>
                        View complete comparison response
                      </summary>

                      <ResultJson value={openApiResult} />
                    </details>
                  </div>
                )}
              </section>
            )}

            {/* =========================
                RELEASE GATE
            ========================= */}

            {activePage === "Release Gate" && (
              <section className="page-section">
                <div className="welcome-row">
                  <div>
                    <h3>Release Readiness Gate</h3>
                    <p>
                      Validate regression tests and API compatibility
                      before approving a release.
                    </p>
                  </div>

                  <span className="live-indicator">
                    <ShieldCheck size={14} />
                    RELEASE VALIDATION
                  </span>
                </div>

                <div className="tool-grid">
                  <div className="panel tool-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Release validation pipeline</h3>
                        <p>
                          Uses the regression suite and OpenAPI
                          specifications configured in their respective
                          pages.
                        </p>
                      </div>

                      <ShieldCheck size={20} />
                    </div>

                    <div className="feature-list">
                      <div>
                        <FlaskConical />

                        <span>
                          <b>Step 1 · Regression testing</b>
                          <small>
                            Runs your configured endpoint tests.
                          </small>
                        </span>
                      </div>

                      <div>
                        <FileCode />

                        <span>
                          <b>Step 2 · Contract comparison</b>
                          <small>
                            Checks old and proposed OpenAPI specifications.
                          </small>
                        </span>
                      </div>

                      <div>
                        <ShieldCheck />

                        <span>
                          <b>Step 3 · Release decision</b>
                          <small>
                            Approves only when both validations pass.
                          </small>
                        </span>
                      </div>
                    </div>

                    <button
                      className="primary-button run-button"
                      onClick={() => void runReleaseGate()}
                      disabled={gateLoading}
                    >
                      {gateLoading ? (
                        <RefreshCw size={16} className="spin" />
                      ) : (
                        <Play size={16} />
                      )}

                      {gateLoading
                        ? "Running release assessment..."
                        : "Run release assessment"}
                    </button>

                    {gateError && (
                      <div className="tool-error">
                        <AlertTriangle size={16} />
                        {gateError}
                      </div>
                    )}
                  </div>

                  <div className="panel tool-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Release criteria</h3>
                        <p>
                          Conditions for a successful assessment.
                        </p>
                      </div>

                      <Shield size={19} />
                    </div>

                    <div className="release-criteria">
                      <div>
                        <CheckCircle2 size={18} />

                        <span>
                          <b>All regression tests pass</b>
                          <small>
                            At least one test must execute, with zero
                            failures.
                          </small>
                        </span>
                      </div>

                      <div>
                        <CheckCircle2 size={18} />

                        <span>
                          <b>No breaking API changes</b>
                          <small>
                            OpenAPI comparison must report zero breaking
                            changes.
                          </small>
                        </span>
                      </div>

                      <div>
                        <CheckCircle2 size={18} />

                        <span>
                          <b>Both checks complete</b>
                          <small>
                            Any validation error prevents a safe decision.
                          </small>
                        </span>
                      </div>
                    </div>

                    <div className="tool-hint">
                      Edit test cases in Regression Testing and
                      specifications in OpenAPI Analyzer before running
                      the gate.
                    </div>
                  </div>
                </div>

                {gateResult && (
                  <>
                    <div
                      className={`panel release-decision-panel ${
                        gateResult.safe
                          ? "release-safe"
                          : "release-blocked"
                      }`}
                    >
                      <div className="release-decision-icon">
                        {gateResult.safe ? (
                          <ShieldCheck size={38} />
                        ) : (
                          <ShieldAlert size={38} />
                        )}
                      </div>

                      <div className="release-decision-content">
                        <span className="release-overline">
                          FINAL RELEASE DECISION
                        </span>

                        <h2>{gateResult.decision}</h2>

                        <p>
                          {gateResult.safe
                            ? "Both regression and API compatibility checks passed. The release meets the configured gate criteria."
                            : "One or more validation checks failed. Resolve the reported issues and run the assessment again."}
                        </p>

                        <small>
                          Assessed: {formatDate(gateResult.completedAt)}
                        </small>

                        {gateResult.saved === true && (
                          <small className="pass-text">
                            ✓ Assessment successfully saved to MongoDB
                          </small>
                        )}

                        {gateResult.saved === false && (
                          <small className="fail-text">
                            Save failed: {gateResult.saveError}
                          </small>
                        )}

                        {gateResult.saved === true && (
                          <small>
                            Assessment ID: {gateResult.assessmentId || "Saved"}
                          </small>
                        )}
                      </div>
                    </div>

                    <div className="metrics-grid result-metrics">
                      <MetricCard
                        title="Total tests"
                        value={gateResult.regression.total}
                        subtitle="Regression checks executed"
                        icon={FlaskConical}
                        tone="blue"
                      />

                      <MetricCard
                        title="Passed tests"
                        value={gateResult.regression.passed}
                        subtitle="Successful endpoint checks"
                        icon={CheckCircle2}
                        tone="green"
                      />

                      <MetricCard
                        title="Failed tests"
                        value={gateResult.regression.failed}
                        subtitle="Endpoint checks failed"
                        icon={AlertTriangle}
                        tone="red"
                      />

                      <MetricCard
                        title="Breaking changes"
                        value={gateResult.compatibility.breakingCount}
                        subtitle="Incompatible contract changes"
                        icon={FileCode}
                        tone="purple"
                      />
                    </div>

                    <div className="panel result-panel">
                      <div className="panel-heading">
                        <div>
                          <h3>Release validation report</h3>
                          <p>
                            Detailed results from both validation stages.
                          </p>
                        </div>

                        <button
                          className="secondary-button"
                          onClick={downloadReleaseReport}
                        >
                          Download JSON report
                        </button>
                      </div>

                      <div className="test-results-list">
                        <div className="test-result-row">
                          <span
                            className={`test-result-icon ${
                              gateResult.regressionPassed
                                ? "pass"
                                : "fail"
                            }`}
                          >
                            {gateResult.regressionPassed ? (
                              <CheckCircle2 size={17} />
                            ) : (
                              <X size={17} />
                            )}
                          </span>

                          <div className="test-result-info">
                            <strong>Regression validation</strong>

                            <span>
                              {gateResult.regression.passed} passed ·{" "}
                              {gateResult.regression.failed} failed
                            </span>
                          </div>

                          <b
                            className={
                              gateResult.regressionPassed
                                ? "pass-text"
                                : "fail-text"
                            }
                          >
                            {gateResult.regressionPassed
                              ? "PASS"
                              : "FAIL"}
                          </b>
                        </div>

                        <div className="test-result-row">
                          <span
                            className={`test-result-icon ${
                              gateResult.compatibilityPassed
                                ? "pass"
                                : "fail"
                            }`}
                          >
                            {gateResult.compatibilityPassed ? (
                              <CheckCircle2 size={17} />
                            ) : (
                              <X size={17} />
                            )}
                          </span>

                          <div className="test-result-info">
                            <strong>OpenAPI compatibility</strong>

                            <span>
                              {gateResult.compatibility.breakingCount}{" "}
                              breaking changes · Risk{" "}
                              {gateResult.compatibility.riskScore}/100
                            </span>
                          </div>

                          <b
                            className={
                              gateResult.compatibilityPassed
                                ? "pass-text"
                                : "fail-text"
                            }
                          >
                            {gateResult.compatibilityPassed
                              ? "PASS"
                              : "FAIL"}
                          </b>
                        </div>
                      </div>

                      {Array.isArray(
                        gateResult.regression.results
                      ) && (
                        <>
                          <h4 className="gate-subheading">
                            Individual regression results
                          </h4>

                          <div className="test-results-list">
                            {gateResult.regression.results.map(
                              (item: any, index: number) => (
                                <div
                                  className="test-result-row"
                                  key={index}
                                >
                                  <span
                                    className={`test-result-icon ${
                                      item.status === "PASS"
                                        ? "pass"
                                        : "fail"
                                    }`}
                                  >
                                    {item.status === "PASS" ? (
                                      <CheckCircle2 size={17} />
                                    ) : (
                                      <X size={17} />
                                    )}
                                  </span>

                                  <div className="test-result-info">
                                    <strong>
                                      {item.name || `Test ${index + 1}`}
                                    </strong>

                                    <span>
                                      {item.httpStatus
                                        ? `HTTP ${item.httpStatus}`
                                        : "No HTTP response"}{" "}
                                      · {item.responseTime ?? 0} ms
                                    </span>

                                    {Array.isArray(item.failures) &&
                                      item.failures.map(
                                        (failure: string, i: number) => (
                                          <small
                                            className="test-failure"
                                            key={i}
                                          >
                                            {failure}
                                          </small>
                                        )
                                      )}
                                  </div>

                                  <b
                                    className={
                                      item.status === "PASS"
                                        ? "pass-text"
                                        : "fail-text"
                                    }
                                  >
                                    {item.status}
                                  </b>
                                </div>
                              )
                            )}
                          </div>
                        </>
                      )}

                      <h4 className="gate-subheading">
                        Detected API changes
                      </h4>

                      {gateResult.compatibility.changes.length === 0 ? (
                        <div className="compact-empty">
                          No API changes detected.
                        </div>
                      ) : (
                        <div className="change-list">
                          {gateResult.compatibility.changes.map(
                            (change: CompatibilityChange, index: number) => (
                              <div
                                className="change-row"
                                key={index}
                              >
                                <span
                                  className={`change-severity ${
                                    change.breaking
                                      ? "breaking"
                                      : "compatible"
                                  }`}
                                >
                                  {change.breaking
                                    ? "BREAKING"
                                    : "COMPATIBLE"}
                                </span>

                                <div>
                                  <strong>
                                    {change.type ||
                                      change.code ||
                                      "API change"}
                                  </strong>

                                  <span>
                                    {change.method
                                      ? `${change.method.toUpperCase()} `
                                      : ""}
                                    {change.path || ""}
                                  </span>

                                  <p>
                                    {change.message ||
                                      change.description ||
                                      "Change detected in API specification."}
                                  </p>
                                </div>
                              </div>
                            )
                          )}
                        </div>
                      )}

                      <details className="raw-result">
                        <summary>
                          View complete release assessment JSON
                        </summary>

                        <ResultJson value={gateResult} />
                      </details>
                    </div>
                  </>
                )}
              </section>
            )}

            {/* =========================
                RELEASE HISTORY
            ========================= */}

            {activePage === "Release History" && (
              <section className="page-section">
                <div className="welcome-row">
                  <div>
                    <h3>Release assessment history</h3>
                    <p>
                      Review previously assessed releases, decisions,
                      compatibility results and regression outcomes.
                    </p>
                  </div>

                  <button
                    className="secondary-button"
                    onClick={() => void loadReleaseHistory()}
                    disabled={historyLoading}
                  >
                    <RefreshCw
                      size={16}
                      className={historyLoading ? "spin" : ""}
                    />
                    Refresh history
                  </button>
                </div>

                {historyError && (
                  <div className="error-banner">
                    <AlertTriangle size={17} />
                    <span>{historyError}</span>

                    <button onClick={() => setHistoryError("")}>
                      <X size={16} />
                    </button>
                  </div>
                )}

                <div className="panel result-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Saved assessments</h3>
                      <p>
                        Records stored in your MongoDB database.
                      </p>
                    </div>

                    <select
                      value={historyFilter}
                      onChange={event => {
                        setHistoryFilter(event.target.value);
                        setSelectedAssessment(null);
                      }}
                      className="history-filter"
                    >
                      <option value="ALL">All decisions</option>
                      <option value="APPROVED">Approved</option>
                      <option value="BLOCKED">Blocked</option>
                    </select>
                  </div>

                  <div className="metrics-grid result-metrics">
                    <MetricCard
                      title="Matching assessments"
                      value={releaseHistory.length}
                      subtitle="Records in current filter"
                      icon={Activity}
                      tone="blue"
                    />

                    <MetricCard
                      title="Approved"
                      value={
                        releaseHistory.filter(
                          item => item.decision === "APPROVED"
                        ).length
                      }
                      subtitle="Approved in current results"
                      icon={CheckCircle2}
                      tone="green"
                    />

                    <MetricCard
                      title="Blocked"
                      value={
                        releaseHistory.filter(
                          item => item.decision === "BLOCKED"
                        ).length
                      }
                      subtitle="Blocked in current results"
                      icon={ShieldAlert}
                      tone="red"
                    />

                    <MetricCard
                      title="Average risk"
                      value={
                        releaseHistory.length
                          ? Math.round(
                              releaseHistory.reduce(
                                (sum, item) =>
                                  sum + (item.summary?.riskScore || 0),
                                0
                              ) / releaseHistory.length
                            )
                          : 0
                      }
                      subtitle="Risk score out of 100"
                      icon={Gauge}
                      tone="purple"
                    />
                  </div>

                  {historyLoading ? (
                    <div className="loading-state">
                      <RefreshCw className="spin" size={24} />
                      <p>Loading release history...</p>
                    </div>
                  ) : releaseHistory.length === 0 ? (
                    <div className="empty-state">
                      <Clock3 size={32} />
                      <strong>No release assessments found</strong>
                      <p>
                        Run a release assessment to create your first
                        history record.
                      </p>

                      <button
                        className="primary-button"
                        onClick={() => setActivePage("Release Gate")}
                      >
                        <ShieldCheck size={16} />
                        Go to Release Gate
                      </button>
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Decision</th>
                            <th>Assessment date</th>
                            <th>Tests</th>
                            <th>Breaking changes</th>
                            <th>Risk</th>
                            <th>Actions</th>
                          </tr>
                        </thead>

                        <tbody>
                          {releaseHistory.map(assessment => (
                            <tr key={assessment._id}>
                              <td>
                                <span
                                  className={`result-status ${
                                    assessment.decision === "APPROVED"
                                      ? "passed"
                                      : "failed"
                                  }`}
                                >
                                  {assessment.decision}
                                </span>
                              </td>

                              <td className="muted-cell">
                                {formatDate(assessment.assessedAt)}
                              </td>

                              <td>
                                <strong>
                                  {assessment.summary?.passedTests ?? 0}
                                </strong>
                                {" / "}
                                {assessment.summary?.totalTests ?? 0}
                                <span className="muted-cell">
                                  {" "}passed
                                </span>
                              </td>

                              <td>
                                <span
                                  className={
                                    assessment.summary?.breakingChanges > 0
                                      ? "fail-text"
                                      : "pass-text"
                                  }
                                >
                                  {assessment.summary?.breakingChanges ?? 0}
                                </span>
                              </td>

                              <td>
                                <strong>
                                  {assessment.summary?.riskScore ?? 0}/100
                                </strong>

                                <span className="muted-cell">
                                  {" "}
                                  {assessment.summary?.riskLevel ?? "Unknown"}
                                </span>
                              </td>

                              <td>
                                <div className="table-actions">
                                  <button
                                    className="small-action"
                                    title="View assessment"
                                    onClick={() =>
                                      void viewAssessment(assessment._id)
                                    }
                                  >
                                    <Search size={15} />
                                  </button>

                                  <button
                                    className="small-action danger-action"
                                    title="Delete assessment"
                                    onClick={() =>
                                      void deleteAssessment(assessment._id)
                                    }
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {historyDetailsLoading && (
                  <div className="panel">
                    <div className="loading-state">
                      <RefreshCw className="spin" size={22} />
                      <p>Loading assessment details...</p>
                    </div>
                  </div>
                )}

                {selectedAssessment && !historyDetailsLoading && (
                  <div className="panel result-panel">
                    <div className="panel-heading">
                      <div>
                        <h3>Assessment details</h3>
                        <p>
                          {formatDate(selectedAssessment.assessedAt)}
                        </p>
                      </div>

                      <div className="table-actions">
                        <span
                          className={`result-status ${
                            selectedAssessment.decision === "APPROVED"
                              ? "passed"
                              : "failed"
                          }`}
                        >
                          {selectedAssessment.decision}
                        </span>

                        <button
                          className="icon-button"
                          title="Close details"
                          onClick={() => setSelectedAssessment(null)}
                        >
                          <X size={17} />
                        </button>
                      </div>
                    </div>

                    <div className="metrics-grid result-metrics">
                      <MetricCard
                        title="Total tests"
                        value={
                          selectedAssessment.summary?.totalTests ?? 0
                        }
                        subtitle="Executed regression tests"
                        icon={FlaskConical}
                        tone="blue"
                      />

                      <MetricCard
                        title="Passed"
                        value={
                          selectedAssessment.summary?.passedTests ?? 0
                        }
                        subtitle="Successful tests"
                        icon={CheckCircle2}
                        tone="green"
                      />

                      <MetricCard
                        title="Failed"
                        value={
                          selectedAssessment.summary?.failedTests ?? 0
                        }
                        subtitle="Failed tests"
                        icon={AlertTriangle}
                        tone="red"
                      />

                      <MetricCard
                        title="Breaking changes"
                        value={
                          selectedAssessment.summary?.breakingChanges ?? 0
                        }
                        subtitle="Incompatible API changes"
                        icon={FileCode}
                        tone="purple"
                      />
                    </div>

                    <div className="test-results-list">
                      <div className="test-result-row">
                        <span
                          className={`test-result-icon ${
                            selectedAssessment.summary?.regressionPassed
                              ? "pass"
                              : "fail"
                          }`}
                        >
                          {selectedAssessment.summary?.regressionPassed ? (
                            <CheckCircle2 size={17} />
                          ) : (
                            <X size={17} />
                          )}
                        </span>

                        <div className="test-result-info">
                          <strong>Regression validation</strong>
                          <span>
                            {selectedAssessment.summary?.passedTests ?? 0}
                            {" passed · "}
                            {selectedAssessment.summary?.failedTests ?? 0}
                            {" failed"}
                          </span>
                        </div>

                        <b
                          className={
                            selectedAssessment.summary?.regressionPassed
                              ? "pass-text"
                              : "fail-text"
                          }
                        >
                          {selectedAssessment.summary?.regressionPassed
                            ? "PASS"
                            : "FAIL"}
                        </b>
                      </div>

                      <div className="test-result-row">
                        <span
                          className={`test-result-icon ${
                            selectedAssessment.summary?.compatibilityPassed
                              ? "pass"
                              : "fail"
                          }`}
                        >
                          {selectedAssessment.summary?.compatibilityPassed ? (
                            <CheckCircle2 size={17} />
                          ) : (
                            <X size={17} />
                          )}
                        </span>

                        <div className="test-result-info">
                          <strong>API compatibility</strong>
                          <span>
                            {selectedAssessment.summary?.breakingChanges ?? 0}
                            {" breaking changes · Risk "}
                            {selectedAssessment.summary?.riskScore ?? 0}
                            /100
                          </span>
                        </div>

                        <b
                          className={
                            selectedAssessment.summary?.compatibilityPassed
                              ? "pass-text"
                              : "fail-text"
                          }
                        >
                          {selectedAssessment.summary?.compatibilityPassed
                            ? "PASS"
                            : "FAIL"}
                        </b>
                      </div>
                    </div>

                    <h4 className="gate-subheading">
                      Complete saved assessment
                    </h4>

                    <details className="raw-result" open>
                      <summary>View stored JSON</summary>
                      <ResultJson value={selectedAssessment} />
                    </details>
                  </div>
                )}
              </section>
            )}

          </>
        )}

        {/* FOOTER */}

        <footer className="app-footer">
          <span>
            ReleaseGuard · API Reliability & Release Intelligence
          </span>

          <span>
            Monitoring data refreshes every 30 seconds
          </span>
        </footer>
      </main>

      {/* =========================
          ADD API MODAL
      ========================= */}

      {showModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowModal(false)}
        >
          <div
            className="modal-card"
            onClick={event => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3>Add API endpoint</h3>
                <p>
                  Register an endpoint for health monitoring.
                </p>
              </div>

              <button
                className="icon-button"
                onClick={() => setShowModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={addService} className="api-form">
              <label>Service name</label>

              <input
                required
                placeholder="e.g. Payment API"
                value={form.name}
                onChange={event =>
                  setForm({
                    ...form,
                    name: event.target.value
                  })
                }
              />

              <label>Endpoint URL</label>

              <input
                required
                type="url"
                placeholder="https://api.example.com/health"
                value={form.url}
                onChange={event =>
                  setForm({
                    ...form,
                    url: event.target.value
                  })
                }
              />

              <label>HTTP method</label>

              <select
                value={form.method}
                onChange={event =>
                  setForm({
                    ...form,
                    method: event.target.value
                  })
                }
              >
                {["GET", "POST", "PUT", "PATCH", "DELETE"].map(
                  method => (
                    <option key={method}>{method}</option>
                  )
                )}
              </select>

              <label>Description</label>

              <textarea
                rows={3}
                placeholder="What does this API do?"
                value={form.description}
                onChange={event =>
                  setForm({
                    ...form,
                    description: event.target.value
                  })
                }
              />

              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setShowModal(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                >
                  <Plus size={16} />
                  Add and check API
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
