const { runRegressionTests } = require("../services/regressionService");

const express = require("express");
const mongoose = require("mongoose");

const Api = require("../models/Api");
const Incident = require("../models/Incident");
const { checkApi } = require("../services/monitorService");

const router = express.Router();

const allowedMethods = ["GET", "POST", "PUT", "PATCH", "DELETE"];

const validateUrl = (value) => {
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === "http:" ||
      parsed.protocol === "https:"
    );
  } catch {
    return false;
  }
};

// ANALYTICS SUMMARY
router.get("/analytics/summary", async (req, res) => {
  try {
    const apis = await Api.find();

    const total = apis.length;
    const healthy = apis.filter(
      (api) => api.lastStatus === "Healthy"
    ).length;
    const degraded = apis.filter(
      (api) => api.lastStatus === "Degraded"
    ).length;
    const down = apis.filter(
      (api) => api.lastStatus === "Down"
    ).length;
    const unknown = apis.filter(
      (api) => api.lastStatus === "Unknown"
    ).length;

    const responseTimes = apis
      .filter((api) => api.lastStatus !== "Unknown")
      .map((api) => api.responseTime);

    const averageResponseTime = responseTimes.length
      ? Math.round(
          responseTimes.reduce((sum, value) => sum + value, 0) /
          responseTimes.length
        )
      : 0;

    const checks = apis.flatMap((api) => api.checks || []);

    const successfulChecks = checks.filter(
      (check) => check.status === "Healthy"
    ).length;

    const uptime = checks.length
      ? Number(
          ((successfulChecks / checks.length) * 100).toFixed(2)
        )
      : 0;

    const failureRate = checks.length
      ? (1 - successfulChecks / checks.length) * 100
      : 0;

    const riskScore = Math.min(
      100,
      Math.round(
        down * 35 +
        degraded * 15 +
        failureRate * 0.5
      )
    );

    let riskLevel = "Low";

    if (riskScore >= 70) {
      riskLevel = "Critical";
    } else if (riskScore >= 40) {
      riskLevel = "High";
    } else if (riskScore >= 20) {
      riskLevel = "Medium";
    }

    const riskFactors = [];

    if (down > 0) {
      riskFactors.push(`${down} API(s) currently Down`);
    }

    if (degraded > 0) {
      riskFactors.push(`${degraded} API(s) currently Degraded`);
    }

    if (failureRate > 0) {
      riskFactors.push(
        `${failureRate.toFixed(1)}% recorded checks were unsuccessful`
      );
    }

    if (riskFactors.length === 0) {
      riskFactors.push("No failures found in recorded checks");
    }

    const incidents = await Incident.countDocuments({
      status: "Open"
    });

    res.json({
      success: true,
      data: {
        total,
        healthy,
        degraded,
        down,
        unknown,
        averageResponseTime,
        uptime,
        totalChecks: checks.length,
        successfulChecks,
        failureRate: Number(failureRate.toFixed(2)),
        riskScore,
        riskLevel,
        riskFactors,
        openIncidents: incidents
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Analytics calculation failed",
      error: error.message
    });
  }
});

// PER-API ANALYTICS
router.get("/analytics/apis", async (req, res) => {
  try {
    const apis = await Api.find().sort({ createdAt: -1 });

    const data = apis.map((api) => {
      const checks = api.checks || [];
      const successful = checks.filter(
        (check) => check.status === "Healthy"
      ).length;

      const uptime = checks.length
        ? Number(((successful / checks.length) * 100).toFixed(2))
        : 0;

      return {
        id: api._id,
        name: api.name,
        status: api.lastStatus,
        uptime,
        totalChecks: checks.length,
        responseTime: api.responseTime,
        history: checks.slice(-20).map((check) => ({
          status: check.status,
          responseTime: check.responseTime,
          checkedAt: check.checkedAt
        }))
      };
    });

    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Unable to fetch API analytics",
      error: error.message
    });
  }
});

// INCIDENT HISTORY
router.get("/incidents", async (req, res) => {
  try {
    const incidents = await Incident.find()
      .sort({ startedAt: -1 })
      .limit(100);

    res.json({
      success: true,
      count: incidents.length,
      data: incidents
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Unable to fetch incidents",
      error: error.message
    });
  }
});

// GET ALL APIS
router.get("/", async (req, res) => {
  try {
    const apis = await Api.find().sort({ createdAt: -1 });

    res.json({
      success: true,
      count: apis.length,
      data: apis
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Unable to fetch APIs",
      error: error.message
    });
  }
});

// ADD API
router.post("/", async (req, res) => {
  try {
    const { name, url, method, description } = req.body;

    if (!name || !url) {
      return res.status(400).json({
        success: false,
        message: "API name and URL are required"
      });
    }

    if (!validateUrl(url)) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid HTTP or HTTPS URL"
      });
    }

    const selectedMethod = (method || "GET").toUpperCase();

    if (!allowedMethods.includes(selectedMethod)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported HTTP method"
      });
    }

    const api = await Api.create({
      name,
      url,
      method: selectedMethod,
      description: description || ""
    });

    const checkResult = await checkApi(api);

    res.status(201).json({
      success: true,
      message: "API added and checked successfully",
      data: api,
      check: checkResult
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Unable to add API",
      error: error.message
    });
  }
});

// MANUAL API CHECK
router.post("/:id/check", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid API ID"
      });
    }

    const api = await Api.findById(req.params.id);

    if (!api) {
      return res.status(404).json({
        success: false,
        message: "API not found"
      });
    }

    const result = await checkApi(api);

    res.json({
      success: true,
      data: api,
      check: result
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "API check failed",
      error: error.message
    });
  }
});
  
 // UPDATE API CONFIGURATION
router.patch("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid API ID"
      });
    }

    const api = await Api.findById(req.params.id);

    if (!api) {
      return res.status(404).json({
        success: false,
        message: "API not found"
      });
    }

    const { name, url, method, description, isActive } = req.body;

    if (url !== undefined) {
      if (typeof url !== "string" || !validateUrl(url)) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid HTTP or HTTPS URL"
        });
      }

      api.url = url.trim();
    }

    if (method !== undefined) {
      if (typeof method !== "string") {
        return res.status(400).json({
          success: false,
          message: "Invalid HTTP method"
        });
      }

      const selectedMethod = method.toUpperCase();

      if (!allowedMethods.includes(selectedMethod)) {
        return res.status(400).json({
          success: false,
          message: "Unsupported HTTP method"
        });
      }

      api.method = selectedMethod;
    }

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          success: false,
          message: "API name cannot be empty"
        });
      }

      api.name = name.trim();
    }

    if (description !== undefined) {
      api.description = description;
    }

    if (isActive !== undefined) {
      if (typeof isActive !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "isActive must be true or false"
        });
      }

      api.isActive = isActive;
    }

    await api.save();

    const checkResult = await checkApi(api);

    return res.json({
      success: true,
      message: "API updated and checked successfully",
      data: api,
      check: checkResult
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to update API",
      error: error.message
    });
  }
});


// DELETE API
router.delete("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid API ID"
      });
    }

    const api = await Api.findByIdAndDelete(req.params.id);

    if (!api) {
      return res.status(404).json({
        success: false,
        message: "API not found"
      });
    }

    await Incident.deleteMany({ api: api._id });

    res.json({
      success: true,
      message: "API and its incidents deleted successfully"
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Unable to delete API",
      error: error.message
    });
  }
});


// Run regression test suite
router.post("/regression/run", async (req, res) => {
  try {
    const { tests } = req.body;

    if (!Array.isArray(tests) || tests.length < 1 || tests.length > 20) {
      return res.status(400).json({
        success: false,
        message: "Provide between 1 and 20 test cases."
      });
    }

    for (const test of tests) {
      if (!test || typeof test.url !== "string") {
        return res.status(400).json({
          success: false,
          message: "Every test must include a valid URL."
        });
      }

      try {
        const parsed = new URL(test.url);
        if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
        if (parsed.username || parsed.password) throw new Error();
      } catch {
        return res.status(400).json({
          success: false,
          message: "A test contains an invalid URL."
        });
      }

      if (test.headers && (
        typeof test.headers !== "object" ||
        Array.isArray(test.headers)
      )) {
        return res.status(400).json({
          success: false,
          message: "Test headers must be an object."
        });
      }
    }

    const data = await runRegressionTests(tests);
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Regression tests failed."
    });
  }
});
module.exports = router;

