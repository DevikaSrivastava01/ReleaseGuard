
const express = require("express");
const { compareOpenApi } = require("../services/openApiDiffService");

const router = express.Router();

const validateSpec = (spec) => {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    return "Specification must be a JSON object";
  }

  if (!spec.openapi && !spec.swagger) {
    return "Missing OpenAPI or Swagger version";
  }

  if (!spec.paths || typeof spec.paths !== "object" ||
      Array.isArray(spec.paths)) {
    return "Specification must contain a paths object";
  }

  return null;
};

router.post("/compare", (req, res) => {
  try {
    const { oldSpec, newSpec } = req.body;

    const oldError = validateSpec(oldSpec);
    const newError = validateSpec(newSpec);

    if (oldError || newError) {
      return res.status(400).json({
        success: false,
        message: oldError || newError
      });
    }

    const result = compareOpenApi(oldSpec, newSpec);

    return res.json({
      success: true,
      message: "OpenAPI comparison completed",
      data: result
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "OpenAPI comparison failed",
      error: error.message
    });
  }
});

module.exports = router;
