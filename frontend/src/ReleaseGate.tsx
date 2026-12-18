
import { useState } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  Play,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Gauge,
  Download,
  FileText
} from "lucide-react";

type Props = {
  regressionInput: string;
  oldSpec: string;
  newSpec: string;
};

type ApiResponse = {
  success?: boolean;
  message?: string;
  data?: any;
};

async function postRequest(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  const result: ApiResponse = await response.json().catch(() => ({}));

  if (!response.ok || result.success === false) {
    throw new Error(result.message || `Request failed (${response.status})`);
  }

  return result.data ?? result;
}

export default function ReleaseGate({
  regressionInput,
  oldSpec,
  newSpec
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<any>(null);

  const runGate = async () => {
    setLoading(true);
    setError("");
    setReport(null);

    try {
      const tests = JSON.parse(regressionInput);
      const previousSpec = JSON.parse(oldSpec);
      const proposedSpec = JSON.parse(newSpec);

      if (!Array.isArray(tests) || tests.length < 1 || tests.length > 20) {
        throw new Error("Regression suite must contain 1 to 20 tests.");
      }

      const regression = await postRequest(
        "/api/services/regression/run",
        { tests }
      );

      const compatibilityResponse = await postRequest(
        "/api/openapi/compare",
        {
          oldSpec: previousSpec,
          newSpec: proposedSpec
        }
      );

      // Support both direct and nested API responses.
      const compatibility =
        compatibilityResponse.summary
          ? compatibilityResponse
          : {
              ...compatibilityResponse,
              ...(compatibilityResponse.data || {}),
              ...(compatibilityResponse.data?.summary || {})
            };

      const regressionPassed =
        Number(regression.failed ?? 0) === 0 &&
        Number(regression.total ?? 0) > 0;

      const compatibilityPassed =
        compatibility.safeToRelease === true &&
        Number(compatibility.breakingCount ?? 0) === 0;

      const safe = regressionPassed && compatibilityPassed;

      const assessment = {
        decision: safe ? "APPROVED" : "BLOCKED",
        safe,
        regression,
        compatibility,
        regressionPassed,
        compatibilityPassed,
        completedAt: new Date().toISOString()
      };

      // Save the assessment in MongoDB through the existing backend.
      const saved = await postRequest("/api/releases", {
        regression,
        compatibility: {
          ...compatibility,
          safeToRelease: compatibilityPassed
        }
      });

      setReport({
        ...assessment,
        saved: true,
        assessmentId: saved.assessment?._id || saved._id || null
      });

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to complete release assessment."
      );
    } finally {
      setLoading(false);
    }
  };

  const downloadPDF = () => {
    if (!report) return;

    const escapeHtml = (value: unknown) =>
      String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

    const regressionRows = (
      report.regression.results || []
    ).map((item: any) => `
      <tr>
        <td>${escapeHtml(item.name || item.description || "API test")}</td>
        <td>${escapeHtml(item.status || "UNKNOWN")}</td>
        <td>${escapeHtml(item.statusCode ?? "N/A")}</td>
        <td>${escapeHtml(item.responseTime ?? 0)} ms</td>
      </tr>
    `).join("");

    const changes = (
      report.compatibility.breakingChanges || []
    ).map((item: any) => `
      <tr>
        <td>${escapeHtml(item.type || item.code || "API change")}</td>
        <td>${escapeHtml(item.method || "—")}</td>
        <td>${escapeHtml(item.path || "—")}</td>
        <td>${escapeHtml(item.message || item.description || "Breaking change")}</td>
      </tr>
    `).join("");

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>ReleaseGuard Assessment</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            padding: 35px;
            color: #173b31;
          }
          h1 { color: #176b52; }
          h2 {
            margin-top: 30px;
            border-bottom: 1px solid #ddd;
            padding-bottom: 8px;
          }
          .decision {
            padding: 18px;
            margin: 20px 0;
            border-radius: 8px;
            background: ${report.safe ? "#e5f2e9" : "#feecec"};
            color: ${report.safe ? "#176b52" : "#b42318"};
            font-size: 22px;
            font-weight: bold;
          }
          .metrics {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 12px;
          }
          .metric {
            border: 1px solid #ddd;
            padding: 15px;
            border-radius: 8px;
          }
          .metric strong {
            display: block;
            font-size: 23px;
            margin-top: 8px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 12px;
          }
          th, td {
            border: 1px solid #ddd;
            padding: 9px;
            text-align: left;
            font-size: 12px;
          }
          th { background: #e5f2e9; }
          .footer {
            margin-top: 35px;
            color: #64748b;
            font-size: 11px;
          }
          @media print {
            body { padding: 10px; }
          }
        </style>
      </head>
      <body>
        <h1>ReleaseGuard</h1>
        <p>API Reliability & Release Intelligence Platform</p>

        <div class="decision">
          ${escapeHtml(report.decision)}
        </div>

        <p><b>Assessment:</b> ${escapeHtml(new Date(report.completedAt).toLocaleString())}</p>

        <h2>Release Summary</h2>

        <div class="metrics">
          <div class="metric">Total Tests
            <strong>${escapeHtml(report.regression.total)}</strong>
          </div>
          <div class="metric">Passed
            <strong>${escapeHtml(report.regression.passed)}</strong>
          </div>
          <div class="metric">Failed
            <strong>${escapeHtml(report.regression.failed)}</strong>
          </div>
          <div class="metric">Breaking Changes
            <strong>${escapeHtml(report.compatibility.breakingCount)}</strong>
          </div>
        </div>

        <h2>Validation Results</h2>
        <p>Regression: <b>${report.regressionPassed ? "PASS" : "FAIL"}</b></p>
        <p>Compatibility: <b>${report.compatibilityPassed ? "PASS" : "FAIL"}</b></p>
        <p>Risk Score: <b>${escapeHtml(report.compatibility.riskScore ?? 0)}/100</b></p>
        <p>Risk Level: <b>${escapeHtml(report.compatibility.riskLevel ?? "Unknown")}</b></p>

        <h2>Regression Test Details</h2>
        <table>
          <thead>
            <tr>
              <th>Test</th>
              <th>Status</th>
              <th>HTTP Status</th>
              <th>Response Time</th>
            </tr>
          </thead>
          <tbody>
            ${regressionRows || "<tr><td colspan='4'>No test details available.</td></tr>"}
          </tbody>
        </table>

        <h2>Breaking API Changes</h2>
        <table>
          <thead>
            <tr>
              <th>Change</th>
              <th>Method</th>
              <th>Path</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            ${changes || "<tr><td colspan='4'>No breaking changes detected.</td></tr>"}
          </tbody>
        </table>

        <div class="footer">
          Generated by ReleaseGuard. This report reflects automated checks
          and does not guarantee production safety.
        </div>

        <script>
          window.onload = () => window.print();
        </script>
      </body>
      </html>
    `;

    const printWindow = window.open("", "_blank");

    if (!printWindow) {
      setError("Allow popups in your browser to export the PDF.");
      return;
    }

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
  };

  const regression = report?.regression;
  const compatibility = report?.compatibility;

  return (
    <section className="page-section">
      <div className="welcome-row">
        <div>
          <h3>Release Readiness Gate</h3>
          <p>
            Run regression and API compatibility checks together
            before approving a release.
          </p>
        </div>
        <span className="live-indicator">
          <ShieldCheck size={15} /> RELEASE VALIDATION
        </span>
      </div>

      <div className="panel tool-panel">
        <div className="panel-heading">
          <div>
            <h3>Pre-release validation</h3>
            <p>
              Evaluate regression tests and OpenAPI specifications.
            </p>
          </div>
          <ShieldCheck size={20} />
        </div>

        <div className="feature-list">
          <div>
            <CheckCircle2 />
            <span>
              <b>Regression testing</b>
              <small>Execute configured endpoint tests.</small>
            </span>
          </div>
          <div>
            <CheckCircle2 />
            <span>
              <b>Contract compatibility</b>
              <small>Detect potentially breaking API changes.</small>
            </span>
          </div>
          <div>
            <CheckCircle2 />
            <span>
              <b>Release decision</b>
              <small>Block releases when either validation fails.</small>
            </span>
          </div>
        </div>

        <button
          className="primary-button run-button"
          onClick={() => void runGate()}
          disabled={loading}
        >
          {loading
            ? <RefreshCw size={16} className="spin" />
            : <Play size={16} />}
          {loading ? "Assessing release..." : "Run release assessment"}
        </button>

        {error && (
          <div className="tool-error">
            <AlertTriangle size={16} /> {error}
          </div>
        )}
      </div>

      {report && (
        <>
          <div className={`panel result-panel release-decision ${report.safe ? "release-safe" : "release-blocked"}`}>
            <div className="release-decision-icon">
              {report.safe
                ? <ShieldCheck size={34} />
                : <ShieldAlert size={34} />}
            </div>

            <div>
              <h3>{report.decision}</h3>
              <p>
                {report.safe
                  ? "Both validation checks passed."
                  : "One or more checks failed. Review the report before releasing."}
              </p>
              <span className="muted-cell">
                Assessed: {new Date(report.completedAt).toLocaleString()}
              </span>
              {report.saved && (
                <p className="pass-text">Assessment saved to Release History.</p>
              )}
            </div>
          </div>

          <div className="metrics-grid result-metrics">
            <div className="metric-card">
              <div className="metric-top">
                <span className="metric-title">Regression tests</span>
                <span className="metric-icon blue"><Gauge size={19} /></span>
              </div>
              <div className="metric-value">
                {regression.passed ?? 0}/{regression.total ?? 0}
              </div>
              <div className="metric-subtitle">
                {regression.failed ?? 0} failed
              </div>
            </div>

            <div className="metric-card">
              <div className="metric-top">
                <span className="metric-title">Breaking changes</span>
                <span className="metric-icon red"><AlertTriangle size={19} /></span>
              </div>
              <div className="metric-value">
                {compatibility.breakingCount ?? 0}
              </div>
              <div className="metric-subtitle">API compatibility issues</div>
            </div>

            <div className="metric-card">
              <div className="metric-top">
                <span className="metric-title">Contract risk</span>
                <span className="metric-icon purple"><ShieldAlert size={19} /></span>
              </div>
              <div className="metric-value">
                {compatibility.riskScore ?? 0}/100
              </div>
              <div className="metric-subtitle">
                {compatibility.riskLevel ?? "Unknown"} risk
              </div>
            </div>

            <div className="metric-card">
              <div className="metric-top">
                <span className="metric-title">Regression success</span>
                <span className="metric-icon green"><CheckCircle2 size={19} /></span>
              </div>
              <div className="metric-value">
                {regression.successRate ??
                  (regression.total
                    ? Math.round((regression.passed / regression.total) * 100)
                    : 0)}%
              </div>
              <div className="metric-subtitle">Test pass percentage</div>
            </div>
          </div>

          <div className="panel result-panel">
            <div className="panel-heading">
              <div>
                <h3>Validation breakdown</h3>
                <p>Individual release gate checks.</p>
              </div>
            </div>

            <div className="test-results-list">
              <div className="test-result-row">
                <span className={`test-result-icon ${report.regressionPassed ? "pass" : "fail"}`}>
                  {report.regressionPassed
                    ? <CheckCircle2 size={17} />
                    : <XCircle size={17} />}
                </span>
                <div className="test-result-info">
                  <strong>Regression validation</strong>
                  <span>
                    {regression.passed ?? 0} passed · {regression.failed ?? 0} failed
                  </span>
                </div>
                <b className={report.regressionPassed ? "pass-text" : "fail-text"}>
                  {report.regressionPassed ? "PASS" : "FAIL"}
                </b>
              </div>

              <div className="test-result-row">
                <span className={`test-result-icon ${report.compatibilityPassed ? "pass" : "fail"}`}>
                  {report.compatibilityPassed
                    ? <CheckCircle2 size={17} />
                    : <XCircle size={17} />}
                </span>
                <div className="test-result-info">
                  <strong>OpenAPI compatibility</strong>
                  <span>
                    {compatibility.breakingCount ?? 0} breaking changes detected
                  </span>
                </div>
                <b className={report.compatibilityPassed ? "pass-text" : "fail-text"}>
                  {report.compatibilityPassed ? "PASS" : "FAIL"}
                </b>
              </div>
            </div>

            <div className="report-actions">
              <button
                className="secondary-button"
                onClick={downloadPDF}
              >
                <Download size={16} />
                Export PDF Report
              </button>

              <button
                className="secondary-button"
                onClick={() => {
                  const blob = new Blob(
                    [JSON.stringify(report, null, 2)],
                    { type: "application/json" }
                  );
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "releaseguard-assessment.json";
                  link.click();
                  URL.revokeObjectURL(url);
                }}
              >
                <FileText size={16} />
                Export JSON
              </button>
            </div>

            <details className="raw-result">
              <summary>View complete release assessment JSON</summary>
              <pre className="result-json">
                {JSON.stringify(report, null, 2)}
              </pre>
            </details>
          </div>
        </>
      )}
    </section>
  );
}
