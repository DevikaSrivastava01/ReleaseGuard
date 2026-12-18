
const mongoose = require("mongoose");

const incidentSchema = new mongoose.Schema(
  {
    api: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Api",
      required: true
    },

    apiName: {
      type: String,
      required: true,
      trim: true
    },

    title: {
      type: String,
      required: true,
      trim: true
    },

    description: {
      type: String,
      default: ""
    },

    severity: {
      type: String,
      enum: ["Critical", "Warning"],
      default: "Critical"
    },

    status: {
      type: String,
      enum: ["Open", "Resolved"],
      default: "Open"
    },

    startedAt: {
      type: Date,
      default: Date.now
    },

    resolvedAt: {
      type: Date,
      default: null
    },

    durationMs: {
      type: Number,
      default: 0,
      min: 0
    },

    statusCode: {
      type: Number,
      default: null
    },

    error: {
      type: String,
      default: ""
    }
  },
  {
    timestamps: true
  }
);

// Only one Open incident per API.
// Resolved incidents remain available in history.
incidentSchema.index(
  { api: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: "Open"
    },
    name: "one_open_incident_per_api"
  }
);

module.exports = mongoose.model("Incident", incidentSchema);
