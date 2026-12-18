
const METHODS = [
  "get", "post", "put", "patch",
  "delete", "options", "head", "trace"
];

const getParameters = (operation = {}, pathItem = {}) => {
  return [
    ...(pathItem.parameters || []),
    ...(operation.parameters || [])
  ];
};

const parameterKey = (parameter) =>
  `${parameter.in || "unknown"}:${parameter.name || "unnamed"}`;

const compareOpenApi = (oldSpec, newSpec) => {
  const breakingChanges = [];
  const nonBreakingChanges = [];

  const oldPaths = oldSpec.paths || {};
  const newPaths = newSpec.paths || {};

  const addBreaking = (type, path, method, message) => {
    breakingChanges.push({
      type,
      path,
      method: method ? method.toUpperCase() : null,
      message,
      severity: "Breaking"
    });
  };

  const addNonBreaking = (type, path, method, message) => {
    nonBreakingChanges.push({
      type,
      path,
      method: method ? method.toUpperCase() : null,
      message,
      severity: "Non-breaking"
    });
  };

  for (const path of Object.keys(oldPaths)) {
    if (!newPaths[path]) {
      addBreaking("PATH_REMOVED", path, null,
        `Endpoint ${path} was removed`);
    }
  }

  for (const [path, oldPathItem] of Object.entries(oldPaths)) {
    const newPathItem = newPaths[path];
    if (!newPathItem) continue;

    for (const method of METHODS) {
      const oldOperation = oldPathItem[method];
      const newOperation = newPathItem[method];

      if (oldOperation && !newOperation) {
        addBreaking("METHOD_REMOVED", path, method,
          `${method.toUpperCase()} operation was removed`);
        continue;
      }

      if (!oldOperation || !newOperation) continue;

      const oldParameters = getParameters(oldOperation, oldPathItem);
      const newParameters = getParameters(newOperation, newPathItem);

      const newParameterMap = new Map(
        newParameters.map(p => [parameterKey(p), p])
      );

      for (const parameter of oldParameters) {
        const replacement = newParameterMap.get(parameterKey(parameter));

        if (!replacement) {
          addBreaking("PARAMETER_REMOVED", path, method,
            `Parameter ${parameter.name} (${parameter.in}) was removed`);
          continue;
        }

        if (parameter.required && !replacement.required) {
          addNonBreaking("PARAMETER_OPTIONAL", path, method,
            `Parameter ${parameter.name} is no longer required`);
        }

        if (!parameter.required && replacement.required) {
          addBreaking("PARAMETER_REQUIRED", path, method,
            `Parameter ${parameter.name} is now required`);
        }
      }

      const oldKeys = new Set(oldParameters.map(parameterKey));

      for (const parameter of newParameters) {
        if (parameter.required && !oldKeys.has(parameterKey(parameter))) {
          addBreaking("NEW_REQUIRED_PARAMETER", path, method,
            `New required parameter ${parameter.name} was added`);
        }
      }

      const oldBody = oldOperation.requestBody;
      const newBody = newOperation.requestBody;

      if (oldBody && !newBody) {
        addBreaking("REQUEST_BODY_REMOVED", path, method,
          "Request body definition was removed");
      } else if (!oldBody && newBody && newBody.required) {
        addBreaking("REQUEST_BODY_REQUIRED", path, method,
          "A new required request body was added");
      } else if (oldBody && newBody &&
                 !oldBody.required && newBody.required) {
        addBreaking("REQUEST_BODY_NOW_REQUIRED", path, method,
          "Request body is now required");
      }

      const oldResponses = oldOperation.responses || {};
      const newResponses = newOperation.responses || {};

      for (const code of Object.keys(oldResponses)) {
        if (!newResponses[code]) {
          addBreaking("RESPONSE_REMOVED", path, method,
            `Response status ${code} was removed`);
        }
      }

      for (const code of Object.keys(newResponses)) {
        if (!oldResponses[code]) {
          addNonBreaking("RESPONSE_ADDED", path, method,
            `Response status ${code} was added`);
        }
      }

      if (!oldOperation.deprecated && newOperation.deprecated) {
        addNonBreaking("OPERATION_DEPRECATED", path, method,
          "Operation was marked as deprecated");
      }
    }
  }

  const breakingCount = breakingChanges.length;
  const riskScore = Math.min(100, breakingCount * 20);

  let riskLevel = "Low";

  if (riskScore >= 70) riskLevel = "Critical";
  else if (riskScore >= 40) riskLevel = "High";
  else if (riskScore >= 20) riskLevel = "Medium";

  return {
    breakingChanges,
    nonBreakingChanges,
    summary: {
      breakingCount,
      nonBreakingCount: nonBreakingChanges.length,
      riskScore,
      riskLevel,
      safeToRelease: breakingCount === 0
    }
  };
};

module.exports = { compareOpenApi };
