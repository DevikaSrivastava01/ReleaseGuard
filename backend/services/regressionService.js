const isPrivateHost = (hostname) => {
  const host = hostname.toLowerCase();

  if (
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host === "0.0.0.0"
  ) return true;

  const parts = host.split(".").map(Number);

  if (parts.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) {
    return (
      parts[0] === 10 ||
      parts[0] === 127 ||
      parts[0] === 0 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168)
    );
  }

  return false;
};

async function runSingleTest(test) {
  const started = Date.now();
  const failures = [];
  const controller = new AbortController();
  const timeout = Math.min(Math.max(Number(test.timeout) || 10000, 1000), 20000);
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const url = new URL(test.url);

    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("Only HTTP and HTTPS URLs are supported");
    }

    if (url.username || url.password || isPrivateHost(url.hostname)) {
      throw new Error("This destination is not allowed");
    }

    const method = String(test.method || "GET").toUpperCase();
    if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      throw new Error("Unsupported HTTP method");
    }

    const options = {
      method,
      headers: test.headers || {},
      signal: controller.signal,
      redirect: "error"
    };

    if (test.body !== undefined && !["GET", "HEAD"].includes(method)) {
      options.body = typeof test.body === "string"
        ? test.body
        : JSON.stringify(test.body);
    }

    const response = await fetch(url, options);
    const responseTime = Date.now() - started;
    const text = await response.text();

    let responseBody = text;
    try {
      responseBody = text ? JSON.parse(text) : null;
    } catch {}

    if (test.expectedStatus && response.status !== Number(test.expectedStatus)) {
      failures.push(`Expected HTTP ${test.expectedStatus}, received ${response.status}`);
    }

    if (test.expectedBody && typeof test.expectedBody === "object") {
      for (const [key, value] of Object.entries(test.expectedBody)) {
        if (
          responseBody === null ||
          typeof responseBody !== "object" ||
          responseBody[key] !== value
        ) {
          failures.push(`Response field "${key}" did not match expected value`);
        }
      }
    }

    return {
      name: test.name || test.url,
      url: test.url,
      method,
      status: failures.length ? "FAIL" : "PASS",
      httpStatus: response.status,
      responseTime,
      failures,
      responseBody
    };
  } catch (error) {
    failures.push(
      error.name === "AbortError"
        ? "Request timed out"
        : error.message || "Request failed"
    );

    return {
      name: test.name || test.url,
      url: test.url,
      method: test.method || "GET",
      status: "FAIL",
      httpStatus: null,
      responseTime: Date.now() - started,
      failures,
      responseBody: null
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runRegressionTests(tests) {
  const results = [];

  for (const test of tests) {
    results.push(await runSingleTest(test));
  }

  const passed = results.filter(test => test.status === "PASS").length;
  const failed = results.length - passed;

  return {
    total: results.length,
    passed,
    failed,
    successRate: results.length
      ? Number((passed / results.length * 100).toFixed(2))
      : 0,
    averageResponseTime: results.length
      ? Math.round(results.reduce((sum, test) => sum + test.responseTime, 0) / results.length)
      : 0,
    results
  };
}

module.exports = { runRegressionTests };
