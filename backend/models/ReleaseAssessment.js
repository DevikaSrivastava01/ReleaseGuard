const mongoose = require("mongoose");

const releaseAssessmentSchema = new mongoose.Schema(
  {
    decision: {
      type: String,
      enum: ["APPROVED", "BLOCKED"],
      required: true,
      index: true
    },
    regression: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    compatibility: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    summary: {
      totalTests: { type: Number, default: 0 },
      passedTests: { type: Number, default: 0 },
      failedTests: { type: Number, default: 0 },
      breakingChanges: { type: Number, default: 0 },
      nonBreakingChanges: { type: Number, default: 0 },
      riskScore: { type: Number, default: 0 },
      riskLevel: { type: String, default: "Unknown" },
      regressionPassed: { type: Boolean, default: false },
      compatibilityPassed: { type: Boolean, default: false }
    },
    assessedAt: {
      type: Date,
      default: Date.now,
      index: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model(
  "ReleaseAssessment",
  releaseAssessmentSchema
);
