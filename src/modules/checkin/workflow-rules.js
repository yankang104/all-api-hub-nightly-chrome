import { checkinRules } from '../../../output/rust/checkin-rules.js';
import { withRustU32 } from '../../shared/rust-buffer.js';

const noRouteIndex = 0xffffffff;
const workflowStepWidth = 7;

export function resolveWorkflowRoute(routeKeys, currentPath, loginPath, routeIndex) {
  const pages = [...new Set([currentPath, loginPath, ...routeKeys])];
  const tokens = new Map(pages.map((page, index) => [page, index]));
  return withRustU32(
    [
      tokens.get(currentPath),
      tokens.get(loginPath),
      routeIndex,
      0,
      0,
      ...routeKeys.map((page) => tokens.get(page)),
    ],
    (rules, pointer, length) => {
      const status = rules.workflow_route_position(pointer, length);
      const output = new Uint32Array(rules.memory.buffer, pointer, length);
      return {
        status,
        currentIndex: output[3] === noRouteIndex ? undefined : output[3],
        nextIndex: output[4] === noRouteIndex ? undefined : output[4],
      };
    },
  );
}

export function workflowStepTarget(step, currentRouteIndex, currentPath) {
  const pages = new Map([[currentPath, 0]]);
  if (step.path && !pages.has(step.path)) pages.set(step.path, 1);
  return checkinRules().workflow_step_target(
    step.routeIndex === undefined ? noRouteIndex : step.routeIndex,
    currentRouteIndex === undefined ? noRouteIndex : currentRouteIndex,
    step.path ? pages.get(step.path) : noRouteIndex,
    0,
  );
}

export function assignWorkflowStepRoutes(workflow, routeKeys, readConditionPath) {
  const pages = new Map([...new Set(routeKeys)].map((page, index) => [page, index]));
  const records = [];
  const stepsByIndex = [];
  const appendSteps = (steps) => {
    for (const step of steps) {
      const recordIndex = stepsByIndex.length;
      stepsByIndex.push(step);
      const conditional = step.type === 'if';
      const pathCondition = conditional && step.condition?.type === 'path';
      const conditionPath = pathCondition
        ? readConditionPath(step.condition.pattern.replace(/\*$/, ''))
        : undefined;
      if (conditionPath && !pages.has(conditionPath)) pages.set(conditionPath, pages.size);
      records.push(
        pathCondition ? (conditionPath ? 2 : 3) : Number(conditional),
        Number(step.routeIndex !== undefined),
        pathCondition && conditionPath ? pages.get(conditionPath) : noRouteIndex,
        conditional ? (step.then ?? []).length : 0,
        conditional ? (step.else ?? []).length : 0,
        0,
        noRouteIndex,
      );
      if (conditional) {
        appendSteps(step.then ?? []);
        appendSteps(step.else ?? []);
      }
      records[recordIndex * workflowStepWidth + 5] = stepsByIndex.length;
    }
  };
  appendSteps(workflow.steps);
  const headerLength = 2 + routeKeys.length;
  return withRustU32(
    [
      routeKeys.length,
      workflow.steps.length,
      ...routeKeys.map((page) => pages.get(page)),
      ...records,
    ],
    (rules, pointer, length) => {
      if (!rules.workflow_assign_step_routes(pointer, length)) return workflow.steps;
      const output = new Uint32Array(rules.memory.buffer, pointer, length);
      let cursor = 0;
      const restoreSteps = (steps) =>
        steps.map((step) => {
          const recordIndex = cursor++;
          const assignedIndex = output[headerLength + recordIndex * workflowStepWidth + 6];
          if (assignedIndex === noRouteIndex) {
            cursor = records[recordIndex * workflowStepWidth + 5];
            return step.type === 'if'
              ? {
                  ...step,
                  then: step.then ?? [],
                  ...(step.else === undefined ? {} : { else: step.else }),
                }
              : step;
          }
          const assigned = { ...step, path: routeKeys[assignedIndex], routeIndex: assignedIndex };
          if (step.type === 'if') {
            assigned.then = restoreSteps(step.then ?? []);
            const otherwise = restoreSteps(step.else ?? []);
            if (step.else !== undefined) assigned.else = otherwise;
          }
          return assigned;
        });
      return restoreSteps(workflow.steps);
    },
  );
}
