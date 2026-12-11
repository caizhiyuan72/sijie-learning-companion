import { mountFunctionAxisSandbox } from "./function-axis-sandbox.js";
import { mountValueProbeSandbox } from "./value-probe-sandbox.js";
import { mountGeometryTemplateSandbox } from "./geometry-template-sandbox.js";

/**
 * SandboxHost (v2_ai Spec Section 2 & 6.2)
 * Dispatches exclusively to the 3 universal SVG sandboxes, and returns cleanly
 * (graceful degradation) when sandbox.type === 'none' or template is unsupported.
 */
export function mountSandboxHost(container, sandbox = {}) {
  if (!container) return false;
  const type = sandbox?.type || "none";
  const params = sandbox?.params || {};

  if (type === "none") {
    container.innerHTML = "";
    container.hidden = true;
    return false;
  }

  container.hidden = false;
  if (type === "function_axis") {
    mountFunctionAxisSandbox(container, params);
    return true;
  }
  if (type === "value_probe") {
    mountValueProbeSandbox(container, params);
    return true;
  }
  if (type === "geometry_template") {
    const ok = mountGeometryTemplateSandbox(container, params);
    if (!ok) {
      container.innerHTML = "";
      container.hidden = true;
      return false;
    }
    return true;
  }

  container.innerHTML = "";
  container.hidden = true;
  return false;
}
