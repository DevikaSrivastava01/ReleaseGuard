const express = require("express");
const mongoose = require("mongoose");
const ReleaseAssessment = require("../models/ReleaseAssessment");

const router = express.Router();

function unwrap(value) {
  if (!value || typeof value !== "object") return {};
  return value.data && typeof value.data === "object"
    ? value.data
    : value;
}

function getRegressionSummary(input) {
  const regression = unwrap(input);
  const results = Array.isArray(regression.results)
    ? regression.results
    : [];

  const totalTests = Number.isFinite(Number(regression.total))
    ? Number(regression.total)
    : results.length;

  const passedTests = Number.isFinite(Number(regression.passed))
    ? Number(regression.passed)
    : results.filter((item) => item && item.status === "PASS").length;

  const failedTests = Number.isFinite(Number(regression.failed))
    ? Number(regression.failed)
    : results.filter((item) => item && item.status === "FAIL").length;

  return {
    totalTests,
    passedTests,
    failedTests,
    regressionPassed:
      totalTests > 0 &&
      passedTests === totalTests &&
      failedTests === 0
  };
}

function getCompatibilitySummary(input) {
  const compatibility = unwrap(input);
  const summary = compatibility.summary &&
    typeof compatibility.summary === "object"
    ? compatibility.summary
    : compatibility;

  const breakingChanges = Array.isArray(compatibility.breakingChanges)
    ? compatibility.breakingChanges
    : [];

  const nonBreakingChanges = Array.isArray(compatibility.nonBreakingChanges)
    ? compatibility.nonBreakingChanges
    : [];

  const breakingCount = Number.isFinite(Number(summary.breakingCount))
    ? Number(summary.breakingCount)
    : breakingChanges.length;

  const nonBreakingCount = Number.isFinite(Number(summary.nonBreakingCount))
    ? Number(summary.nonBreakingCount)
    : nonBreakingChanges.length;

  const riskScore = Number.isFinite(Number(summary.riskScore))
    ? Number(summary.riskScore)
    : 0;

  const riskLevel = summary.riskLevel || "Unknown";

  return {
    breakingChanges,
    nonBreakingChanges,
    breakingCount,
    nonBreakingCount,
    riskScore,
    riskLevel,
    compatibilityPassed:
      breakingCount === 0 &&
      summary.safeToRelease !== false &&
      (
        summary.safeToRelease === true ||
        Array.isArray(compatibility.breakingChanges)
      )
  };
}

// SAVE A RELEASE ASSESSMENT
router.post("/", async (req, res) => {
  try {
    const { regression, compatibility } = req.body || {};

    if (
      !regression ||
      typeof regression !== "object" ||
      !compatibility ||
      typeof compatibility !== "object"
    ) {
      return res.status(400).json({
        success: false,
        message: "Both regression and compatibility results are required."
      });
    }

    const regressionSummary = getRegressionSummary(regression);
    const compatibilitySummary = getCompatibilitySummary(compatibility);

    const decision =
      regressionSummary.regressionPassed &&
      compatibilitySummary.compatibilityPassed
        ? "APPROVED"
        : "BLOCKED";

    const assessment = await ReleaseAssessment.create({
      decision,
      regression: unwrap(regression),
      compatibility: unwrap(compatibility),
      summary: {
        totalTests: regressionSummary.totalTests,
        passedTests: regressionSummary.passedTests,
        failedTests: regressionSummary.failedTests,
        breakingChanges: compatibilitySummary.breakingCount,
        nonBreakingChanges: compatibilitySummary.nonBreakingCount,
        riskScore: compatibilitySummary.riskScore,
        riskLevel: compatibilitySummary.riskLevel,
        regressionPassed: regressionSummary.regressionPassed,
        compatibilityPassed: compatibilitySummary.compatibilityPassed
      }
    });

    return res.status(201).json({
      success: true,
      message: "Release assessment saved successfully.",
      data: assessment
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to save release assessment.",
      error: error.message
    });
  }
});

// GET RELEASE HISTORY
router.get("/", async (req, res) => {
  try {
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(Math.max(requestedLimit, 1), 100)
      : 50;

    const filter = {};

    if (["APPROVED", "BLOCKED"].includes(req.query.decision)) {
      filter.decision = req.query.decision;
    }

    const [assessments, total] = await Promise.all([
      ReleaseAssessment.find(filter)
        .sort({ assessedAt: -1 })
        .limit(limit)
        .lean(),
      ReleaseAssessment.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      count: assessments.length,
      total,
      data: assessments
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to fetch release history.",
      error: error.message
    });
  }
});

// GET ONE RELEASE ASSESSMENT
router.get("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid release assessment ID."
      });
    }

    const assessment = await ReleaseAssessment.findById(req.params.id);

    if (!assessment) {
      return res.status(404).json({
        success: false,
        message: "Release assessment not found."
      });
    }

    return res.json({ success: true, data: assessment });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to fetch release assessment.",
      error: error.message
    });
  }
});

// DELETE ONE RELEASE ASSESSMENT
router.delete("/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid release assessment ID."
      });
    }

    const assessment = await ReleaseAssessment.findByIdAndDelete(
      req.params.id
    );

    if (!assessment) {
      return res.status(404).json({
        success: false,
        message: "Release assessment not found."
      });
    }

    return res.json({
      success: true,
      message: "Release assessment deleted successfully."
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Unable to delete release assessment.",
      error: error.message
    });
  }
});

module.exports = router;
