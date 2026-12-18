const mongoose = require("mongoose");

const apiSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    url: {
      type: String,
      required: true,
      trim: true
    },
    method: {
      type: String,
      enum: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      default: "GET"
    },
    description: {
      type: String,
      default: ""
    },
    isActive: {
      type: Boolean,
      default: true
    },
    lastStatus: {
      type: String,
      enum: ["Unknown", "Healthy", "Degraded", "Down"],
      default: "Unknown"
    },
    responseTime: {
      type: Number,
      default: 0
    },
    lastStatusCode: {
      type: Number,
      default: null
    },
    lastError: {
      type: String,
      default: ""
    },
    lastChecked: {
      type: Date,
      default: null
    },
    checks: [
      {
        status: {
          type: String,
          enum: ["Healthy", "Degraded", "Down"]
        },
        responseTime: Number,
        statusCode: Number,
        checkedAt: {
          type: Date,
          default: Date.now
        }
      }
    ]
  },
  { timestamps: true }
);

module.exports = mongoose.model("Api", apiSchema);