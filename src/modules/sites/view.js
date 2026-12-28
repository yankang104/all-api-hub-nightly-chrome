import { registerBookmarkImport } from './bookmark-import.js';
import { registerSiteEditor } from './site-editor.js';
import { validateLearnedWorkflow } from '../checkin/workflow-config.js';
import {
  createSiteProcessView,
  renderSiteProcessView,
  renderSiteExceptions,
} from './workflow-view.js';
import { formatSiteFlowUrl } from './workflow-pages.js';
import { createUiModuleRuntime, createUiScope, initializeUiScope } from '../../shared/ui-scope.js';
import { readIdentitySource } from '../../shared/account-identity.js';
import {
  clearSiteAdapterCheckin,
  createRouterTemplates,
  importLoginUrls,
  migrateLegacyCheckin,
  newSiteLoginUrl,
  newSiteWithDefaults,
  siteLoginPatch,
  siteTemplateForAddress,
} from './checkin-presets.js';

function resolveSiteWorkflowPage(workflow, step, inheritedPath) {
  if (Number.isInteger(step.routeIndex)) {
    const routePage = workflow.route?.[step.routeIndex];
    if (typeof routePage == `string` && routePage.trim())
      return {
        label: `${routePage}（第 ${step.routeIndex + 1} 次页面访问）`,
        path: routePage,
      };
    return {
      label: `页面位置未记录（第 ${step.routeIndex + 1} 次页面访问）`,
      path: undefined,
    };
  }
  if (typeof step.path == `string` && step.path.trim())
    return { label: step.path, path: step.path };
  const conditionPath = readWorkflowConditionPath(step);
  if (conditionPath) return { label: `${conditionPath}（由条件确定）`, path: conditionPath };
  if (inheritedPath) return { label: `${inheritedPath}（由条件确定）`, path: inheritedPath };
  return { label: `当前页面`, path: undefined };
}

function readWorkflowConditionPath(step) {
  if (step.type !== `if` || step.condition?.type !== `path`) return;
  const pattern = step.condition.pattern;
  if (typeof pattern != `string` || !pattern.trim()) return;
  return pattern.endsWith(`*`) ? pattern.slice(0, -1) || undefined : pattern;
}

function getWorkflowExecutionGroup(workflow, step, inheritedPath) {
  const page = resolveSiteWorkflowPage(workflow, step, inheritedPath);
  return page.path ?? `current`;
}

function canSwapWorkflowSteps(workflow, firstStep, firstPath, secondStep, secondPath, atRoot) {
  if (atRoot && (firstStep.type === `navigate` || secondStep.type === `navigate`)) return false;
  return (
    getWorkflowExecutionGroup(workflow, firstStep, firstPath) ===
    getWorkflowExecutionGroup(workflow, secondStep, secondPath)
  );
}

function changeWorkflowStepList(steps, location, changeSteps) {
  const [stepIndex, ...remainingLocation] = location;
  if (remainingLocation.length === 0) return changeSteps(steps, stepIndex);
  const [branchName, ...branchLocation] = remainingLocation;
  return steps.map((step, index) => {
    if (index !== stepIndex) return step;
    const updatedChildren = changeWorkflowStepList(
      step[branchName] ?? [],
      branchLocation,
      changeSteps,
    );
    const updatedStep = { ...step, [branchName]: updatedChildren };
    if (branchName !== `else` || updatedChildren.length > 0) return updatedStep;
    delete updatedStep.else;
    return updatedStep;
  });
}

function moveWorkflowStep(workflow, location, direction) {
  return {
    ...workflow,
    steps: changeWorkflowStepList(workflow.steps ?? [], location, (steps, stepIndex) => {
      const targetIndex = stepIndex + direction;
      if (targetIndex < 0 || targetIndex >= steps.length) return steps;
      const reorderedSteps = [...steps];
      [reorderedSteps[stepIndex], reorderedSteps[targetIndex]] = [
        reorderedSteps[targetIndex],
        reorderedSteps[stepIndex],
      ];
      return reorderedSteps;
    }),
  };
}

function removeWorkflowStep(workflow, location) {
  return {
    ...workflow,
    steps: changeWorkflowStepList(workflow.steps ?? [], location, (steps, stepIndex) =>
      steps.filter((step, index) => index !== stepIndex),
    ),
  };
}

function readWorkflowStepLocator(step) {
  if (step.type === `drag`) return `起点：${step.selector}\n终点：${step.toSelector}`;
  if (step.type === `if`) {
    if (step.condition?.type === `selector`) return step.condition.selector;
    if (step.condition?.type === `text`) return step.condition.words.join(` / `);
    return step.condition?.pattern;
  }
  if (step.type === `scroll`) return step.container;
  if (step.type === `navigate`) return step.url;
  if (step.selector) return step.selector;
  if (step.text?.length) return step.text.join(` / `);
  if (step.ms !== undefined) return `${step.ms} 毫秒`;
}

function createSiteWorkflowView(workflow) {
  let stepCount = 0;
  function createRows(
    steps,
    continuation = null,
    prefix = ``,
    inheritedPath = undefined,
    parentLocation = [],
  ) {
    return steps.map((step, index) => {
      stepCount += 1;
      const location = [...parentLocation, index];
      const page = resolveSiteWorkflowPage(workflow, step, inheritedPath);
      const previousStep =
        index > 0
          ? {
              step: steps[index - 1],
              inheritedPath,
            }
          : undefined;
      const nextSibling =
        index < steps.length - 1
          ? {
              step: steps[index + 1],
              inheritedPath,
            }
          : undefined;
      const atRoot = parentLocation.length === 0;
      const parentBranch = parentLocation.at(-1);
      const canDelete =
        (parentLocation.length > 0 || steps.length > 1) &&
        !(parentBranch === `then` && steps.length === 1);
      const blockNavigationMove = atRoot && step.type === `navigate`;
      const canMoveUp =
        previousStep &&
        !blockNavigationMove &&
        canSwapWorkflowSteps(
          workflow,
          previousStep.step,
          previousStep.inheritedPath,
          step,
          inheritedPath,
          atRoot,
        );
      const canMoveDown =
        nextSibling &&
        !blockNavigationMove &&
        !(atRoot && nextSibling.step.type === `navigate`) &&
        canSwapWorkflowSteps(
          workflow,
          step,
          inheritedPath,
          nextSibling.step,
          nextSibling.inheritedPath,
          atRoot,
        );
      const row = {
        index: `${prefix}${index + 1}`,
        step,
        location,
        page,
        next: steps[index + 1] ?? continuation,
        canMoveUp,
        canMoveDown,
        moveUpReason: canMoveUp
          ? `上移这一页的第 ${index + 1} 步`
          : blockNavigationMove
            ? `“打开页面”必须保留在流程第一步`
            : index === 0
              ? `已经是当前列表的第一步`
              : `只能在执行页面相同的相邻步骤之间移动`,
        moveDownReason: canMoveDown
          ? `下移这一页的第 ${index + 1} 步`
          : blockNavigationMove
            ? `“打开页面”必须保留在流程第一步`
            : !nextSibling
              ? `已经是当前列表的最后一步`
              : `只能在执行页面相同的相邻步骤之间移动`,
        canDelete,
        deleteReason: canDelete
          ? `删除这一步，保留页面路线`
          : parentBranch === `then`
            ? `条件成立时至少要保留一个动作；要整段删除，请删除外层的条件步骤`
            : `流程至少要保留一个步骤；要停止使用，请移除整份流程`,
      };
      if (step.type === `if`) {
        const conditionPath = readWorkflowConditionPath(step);
        const thenPath = conditionPath ?? page.path;
        const elsePath = conditionPath ? undefined : page.path;
        row.branches = [
          {
            name: `then`,
            label: `满足时`,
            rows: createRows(step.then ?? [], row.next, `${row.index}.then.`, thenPath, [
              ...location,
              `then`,
            ]),
          },
          {
            name: `else`,
            label: `不满足时`,
            rows: createRows(step.else ?? [], row.next, `${row.index}.else.`, elsePath, [
              ...location,
              `else`,
            ]),
          },
        ];
      }
      return row;
    });
  }
  const rows = createRows(workflow.steps ?? []);
  return { rows, stepCount };
}

function renderSiteWorkflowRows(
  scope,
  workflow,
  rows,
  onMoveWorkflowStep,
  onDeleteWorkflowStep,
  workflowActionPending,
  groupPagePath,
) {
  return (0, scope.W.jsx)(`ol`, {
    className: `mt-2 space-y-1.5`,
    children: rows.map((row) => {
      const locator = readWorkflowStepLocator(row.step);
      const pageLabel = row.page.path
        ? Number.isInteger(row.step.routeIndex)
          ? `${row.page.path} · #${row.step.routeIndex + 1}`
          : row.page.path
        : Number.isInteger(row.step.routeIndex)
          ? `#${row.step.routeIndex + 1}`
          : `当前页`;
      const pageAlreadyGrouped = groupPagePath === (row.page.path ?? `当前页`);
      return (0, scope.W.jsxs)(
        `li`,
        {
          'data-workflow-step': row.index,
          'data-workflow-route-index': row.step.routeIndex,
          className: `rounded-md border border-violet-100 bg-white/80 px-1.5 py-1 text-[10px] dark:border-violet-500/10 dark:bg-slate-950/85`,
          children: [
            (0, scope.W.jsxs)(`div`, {
              className: `flex items-start gap-1`,
              children: [
                (0, scope.W.jsx)(`span`, {
                  className: `mt-0.5 shrink-0 rounded bg-violet-100 px-1 text-[9px] font-semibold tabular-nums text-violet-700 dark:bg-violet-950/50 dark:text-violet-300`,
                  children: row.index,
                }),
                (0, scope.W.jsx)(`span`, {
                  'data-workflow-description': row.index,
                  className: `min-w-0 flex-1 break-words leading-snug text-slate-700 dark:text-slate-200`,
                  children: (0, scope.Ao)(row.step),
                }),
                (0, scope.W.jsxs)(`span`, {
                  className: `flex shrink-0 items-center gap-0.5`,
                  children: [
                    (0, scope.W.jsx)(`button`, {
                      type: `button`,
                      'data-workflow-action': `move-up`,
                      'data-workflow-step-action': row.index,
                      title: row.moveUpReason,
                      'aria-label': row.moveUpReason,
                      disabled: workflowActionPending || !row.canMoveUp,
                      onClick: () => onMoveWorkflowStep(row.location, -1),
                      className: `grid size-5 place-items-center rounded text-violet-700 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-30 dark:text-violet-300 dark:hover:bg-violet-950/50`,
                      children: `↑`,
                    }),
                    (0, scope.W.jsx)(`button`, {
                      type: `button`,
                      'data-workflow-action': `move-down`,
                      'data-workflow-step-action': row.index,
                      title: row.moveDownReason,
                      'aria-label': row.moveDownReason,
                      disabled: workflowActionPending || !row.canMoveDown,
                      onClick: () => onMoveWorkflowStep(row.location, 1),
                      className: `grid size-5 place-items-center rounded text-violet-700 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-30 dark:text-violet-300 dark:hover:bg-violet-950/50`,
                      children: `↓`,
                    }),
                    (0, scope.W.jsx)(`button`, {
                      type: `button`,
                      'data-workflow-action': `delete`,
                      'data-workflow-step-action': row.index,
                      title: row.deleteReason,
                      'aria-label': row.deleteReason,
                      disabled: workflowActionPending || !row.canDelete,
                      onClick: () => onDeleteWorkflowStep(row.location),
                      className: `grid size-5 place-items-center rounded text-[9px] font-medium text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-30 dark:text-rose-300 dark:hover:bg-rose-950/50`,
                      children: `删`,
                    }),
                  ],
                }),
              ],
            }),
            (0, scope.W.jsxs)(`div`, {
              className: `mt-0.5 flex flex-wrap items-center gap-1 pl-5`,
              children: [
                (0, scope.W.jsx)(`span`, {
                  'data-workflow-page': row.index,
                  title: row.page.label,
                  className: pageAlreadyGrouped
                    ? `sr-only`
                    : `max-w-full truncate rounded bg-violet-50 px-1 py-0.5 text-[9px] text-violet-700 dark:bg-violet-950/40 dark:text-violet-300`,
                  children: pageLabel,
                }),
                locator &&
                  (0, scope.W.jsxs)(`details`, {
                    'data-workflow-locator': row.index,
                    className: `text-violet-700/60 dark:text-violet-300/60`,
                    children: [
                      (0, scope.W.jsx)(`summary`, {
                        className: `cursor-pointer`,
                        children: `定位`,
                      }),
                      (0, scope.W.jsx)(`code`, {
                        className: `mt-1 block whitespace-pre-wrap break-all rounded bg-violet-100/50 px-1.5 py-1 text-[9px] dark:bg-violet-950/40`,
                        children: locator,
                      }),
                    ],
                  }),
              ],
            }),
            row.branches &&
              row.branches.map((branch) =>
                (0, scope.W.jsxs)(
                  `div`,
                  {
                    'data-workflow-branch': branch.name,
                    className: `mt-1 border-l-2 border-violet-200/60 pl-1.5 dark:border-violet-500/20`,
                    children: [
                      (0, scope.W.jsx)(`p`, {
                        className: `text-[9px] font-semibold text-violet-700 dark:text-violet-300`,
                        children: branch.rows.length ? branch.label : `${branch.label} · 直接继续`,
                      }),
                      branch.rows.length &&
                        renderSiteWorkflowRows(
                          scope,
                          workflow,
                          branch.rows,
                          onMoveWorkflowStep,
                          onDeleteWorkflowStep,
                          workflowActionPending,
                          groupPagePath,
                        ),
                    ],
                  },
                  branch.name,
                ),
              ),
          ],
        },
        row.index,
      );
    }),
  });
}

function countSiteWorkflowRows(rows) {
  return rows.reduce(
    (count, row) =>
      count +
      1 +
      (row.branches
        ? row.branches.reduce(
            (branchCount, branch) => branchCount + countSiteWorkflowRows(branch.rows),
            0,
          )
        : 0),
    0,
  );
}

function renderSiteWorkflowGroups(
  scope,
  workflow,
  rows,
  onMoveWorkflowStep,
  onDeleteWorkflowStep,
  workflowActionPending,
) {
  const groups = [];
  for (const row of rows) {
    const pagePath = row.page.path ?? `当前页`;
    const routeIndex = Number.isInteger(row.step.routeIndex) ? row.step.routeIndex : undefined;
    const groupKey =
      routeIndex === undefined ? `page:${pagePath}` : `route:${routeIndex}:${pagePath}`;
    const previousGroup = groups.at(-1);
    if (previousGroup?.key === groupKey) previousGroup.rows.push(row);
    else groups.push({ key: groupKey, pagePath, routeIndex, rows: [row] });
  }
  return (0, scope.W.jsx)(`div`, {
    className: `mt-1.5 space-y-1.5`,
    children: groups.map((group) =>
      (0, scope.W.jsxs)(
        `section`,
        {
          'data-workflow-page-group': group.pagePath,
          className: `rounded-md bg-violet-50/60 p-1.5 dark:bg-violet-950/25`,
          children: [
            (0, scope.W.jsxs)(`p`, {
              className: `mb-1 flex items-center justify-between gap-2 text-[9px] font-medium text-violet-700 dark:text-violet-300`,
              children: [
                (0, scope.W.jsx)(`code`, {
                  title: group.pagePath,
                  className: `truncate`,
                  children:
                    group.routeIndex === undefined
                      ? group.pagePath
                      : `${group.pagePath} · #${group.routeIndex + 1}`,
                }),
                (0, scope.W.jsxs)(`span`, {
                  className: `shrink-0 tabular-nums opacity-70`,
                  children: [countSiteWorkflowRows(group.rows), ` 步`],
                }),
              ],
            }),
            renderSiteWorkflowRows(
              scope,
              workflow,
              group.rows,
              onMoveWorkflowStep,
              onDeleteWorkflowStep,
              workflowActionPending,
              group.pagePath,
            ),
          ],
        },
        group.key,
      ),
    ),
  });
}

function countWorkflowRouteActions(steps, routeIndex) {
  return steps.reduce((count, step) => {
    const ownCount = step.routeIndex === routeIndex ? 1 : 0;
    const branchCount =
      step.type === `if`
        ? countWorkflowRouteActions(step.then ?? [], routeIndex) +
          countWorkflowRouteActions(step.else ?? [], routeIndex)
        : 0;
    return count + ownCount + branchCount;
  }, 0);
}

function renderSiteWorkflowRoute(scope, site, workflow) {
  const route = workflow.route ?? [];
  if (route.length === 0)
    return (0, scope.W.jsxs)(`div`, {
      'data-workflow-route-map': !0,
      className: `flex items-center gap-1.5 text-[10px]`,
      children: [
        (0, scope.W.jsx)(`span`, {
          className: `font-medium text-violet-700 dark:text-violet-300`,
          children: `学习路线`,
        }),
        (0, scope.W.jsx)(`code`, {
          className: `rounded bg-violet-100/70 px-1.5 py-0.5 text-[9px] text-violet-700 dark:bg-violet-950/50 dark:text-violet-300`,
          children: `页面路线未记录`,
        }),
      ],
    });
  return (0, scope.W.jsxs)(`div`, {
    'data-workflow-route-map': !0,
    className: `flex flex-wrap items-center gap-1 text-[10px]`,
    children: [
      (0, scope.W.jsx)(`span`, {
        className: `mr-0.5 font-medium text-violet-700 dark:text-violet-300`,
        children: `学习路线`,
      }),
      ...route.flatMap((page, index) => {
        const safePath = formatSiteFlowUrl(site, page, page);
        const actionCount = countWorkflowRouteActions(workflow.steps ?? [], index);
        const node = (0, scope.W.jsxs)(
          `div`,
          {
            'data-workflow-route-visit': index,
            className: `inline-flex max-w-full items-center gap-1 rounded-md bg-white/85 px-1.5 py-1 ring-1 ring-violet-100 dark:bg-slate-950/85 dark:ring-violet-500/10`,
            children: [
              (0, scope.W.jsx)(`span`, {
                className: `text-[9px] font-semibold tabular-nums text-violet-500 dark:text-violet-300`,
                children: `#${index + 1}`,
              }),
              (0, scope.W.jsx)(`code`, {
                title: safePath,
                className: `max-w-[140px] truncate text-[9px] text-slate-700 dark:text-slate-200`,
                children: safePath,
              }),
              page === workflow.identityPath &&
                (0, scope.W.jsx)(`span`, {
                  className: `rounded bg-blue-50 px-1 text-[9px] text-blue-700 dark:bg-blue-950/40 dark:text-blue-300`,
                  children: `身份`,
                }),
              page === workflow.checkinPath &&
                (0, scope.W.jsx)(`span`, {
                  className: `rounded bg-emerald-50 px-1 text-[9px] text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300`,
                  children: `签到`,
                }),
              actionCount > 0 &&
                (0, scope.W.jsx)(`span`, {
                  'data-workflow-route-step-count': index,
                  className: `text-[9px] text-violet-600 dark:text-violet-300`,
                  children: `${actionCount} 步`,
                }),
            ],
          },
          `${index}-${page}`,
        );
        return index === route.length - 1
          ? [node]
          : [
              node,
              (0, scope.W.jsx)(
                `span`,
                {
                  'aria-hidden': `true`,
                  className: `text-violet-400`,
                  children: `→`,
                },
                `${index}-route-arrow`,
              ),
            ];
      }),
    ],
  });
}

function renderRecordedSiteWorkflow(
  scope,
  site,
  siteId,
  workflow,
  workflowView,
  onMoveWorkflowStep,
  onDeleteWorkflowStep,
  workflowActionPending,
  onRemoveWorkflow,
) {
  return (0, scope.W.jsxs)(`div`, {
    'data-workflow-recorded-actions': siteId,
    className: `mt-2 space-y-1.5`,
    children: [
      renderSiteWorkflowRoute(scope, site, workflow),
      (0, scope.W.jsxs)(`details`, {
        'data-workflow-actions-details': siteId,
        open: !0,
        className: `rounded-md bg-white/65 px-2 py-1.5 text-[10px] dark:bg-slate-950/80`,
        children: [
          (0, scope.W.jsxs)(`summary`, {
            className: `cursor-pointer font-medium text-violet-700 dark:text-violet-300`,
            children: [`学习动作 · `, workflowView.stepCount, ` 步`],
          }),
          (0, scope.W.jsxs)(`div`, {
            className: `mt-1.5`,
            children: [
              (0, scope.W.jsx)(`p`, {
                'data-workflow-editing-help': siteId,
                className: `mb-1 text-[9px] text-violet-600/70 dark:text-violet-300/70`,
                children: `↑↓ 调整同页顺序 · 删除动作保留路线`,
              }),
              workflowView.stepCount > 0
                ? renderSiteWorkflowGroups(
                    scope,
                    workflow,
                    workflowView.rows,
                    onMoveWorkflowStep,
                    onDeleteWorkflowStep,
                    workflowActionPending,
                  )
                : (0, scope.W.jsx)(`p`, {
                    className: `text-[9px] text-violet-600/70 dark:text-violet-300/70`,
                    children: `没有记录额外动作`,
                  }),
              (0, scope.W.jsxs)(`div`, {
                className: `mt-1.5 flex items-center justify-between gap-2 border-t border-violet-200/60 pt-1.5 dark:border-violet-500/20`,
                children: [
                  (0, scope.W.jsx)(`span`, {
                    className: `text-[9px] text-violet-600/70 dark:text-violet-300/70`,
                    children: `移除后回到自动识别`,
                  }),
                  (0, scope.W.jsx)(`button`, {
                    type: `button`,
                    'data-workflow-remove': siteId,
                    disabled: workflowActionPending,
                    onClick: onRemoveWorkflow,
                    className: `rounded px-1.5 py-0.5 text-[9px] font-medium text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-45 dark:text-rose-300 dark:ring-rose-500/30 dark:hover:bg-rose-950/40`,
                    children: `移除整份流程`,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

export const sharedUiRuntime = createUiModuleRuntime({
  bindingNames: ['td', 'nd', 'Ed', 'Dd'],

  register(scope) {
    scope.Ed = function Ed(classValue) {
      var itemIndex,
        className,
        classNames = ``;
      if (typeof classValue == `string` || typeof classValue == `number`) classNames += classValue;
      else if (typeof classValue == `object`) {
        if (Array.isArray(classValue)) {
          var itemCount = classValue.length;
          for (itemIndex = 0; itemIndex < itemCount; itemIndex++)
            classValue[itemIndex] &&
              (className = (0, scope.Ed)(classValue[itemIndex])) &&
              (classNames && (classNames += ` `), (classNames += className));
        } else
          for (className in classValue)
            classValue[className] && (classNames && (classNames += ` `), (classNames += className));
      }
      return classNames;
    };
    scope.Dd = function Dd() {
      for (
        var classValue,
          className,
          argumentIndex = 0,
          classNames = ``,
          argumentCount = arguments.length;
        argumentIndex < argumentCount;
        argumentIndex++
      )
        (classValue = arguments[argumentIndex]) &&
          (className = (0, scope.Ed)(classValue)) &&
          (classNames && (classNames += ` `), (classNames += className));
      return classNames;
    };
  },
  initialize(scope, step, modules) {
    switch (step) {
      case 0: {
        scope.td = {
          NEW_API: `new-api`,
          ONE_API: `one-api`,
          VELOERA: `veloera`,
          ONE_HUB: `one-hub`,
          DONE_HUB: `done-hub`,
          V_API: `v-api`,
          VO_API: `voapi`,
          VO_API_V2: `voapi-v2`,
          SUPER_API: `super-api`,
          RIX_API: `rix-api`,
          NEO_API: `neo-api`,
          SUB2API: `sub2api`,
          ANYROUTER: `anyrouter`,
          UNKNOWN: `unknown`,
        };
        break;
      }
      case 1: {
        scope.nd = {
          NEW_API: `new-api`,
          SUB2API: `sub2api`,
          VO_API_V2: `voapi-v2`,
          UNSUPPORTED: `unsupported`,
        };
        break;
      }
    }
  },
  storeProperties: {},
});

export let SiteCard,
  SiteEditor,
  BookmarkImportPanel,
  parseChromeBookmarkJson,
  parseBookmarkHtml,
  builtinSites;
export const appRuntime = createUiModuleRuntime({
  bindingNames: [
    'Rt',
    'zt',
    'Bt',
    'Vt',
    'routerTemplates',
    'Wt',
    'Gt',
    'Kt',
    'qt',
    'Yt',
    'Xt',
    'Zt',
    'Qt',
    '$t',
    'en',
    'tn',
    'J',
    'nn',
    'rn',
    'an',
    'on',
    'sn',
    'cn',
    'ln',
    'un',
    'dn',
    'fn',
    'pn',
    'mn',
    'hn',
    'gn',
    '_n',
    'vn',
    'xn',
    'Sn',
    'Zn',
    'Qn',
    '$n',
    'er',
    'tr',
    'nr',
    'rr',
    'ir',
    'ar',
    'or',
    'Wr',
    'Gr',
    'Kr',
    'qr',
    'Y',
    'Jr',
    'Yr',
    'Xr',
    'Zr',
    'Qr',
    '$r',
    'ei',
    'ti',
    'ni',
    'ri',
    'ii',
    'ai',
    'oi',
    'si',
    'ci',
    'li',
    'ui',
    'di',
    'fi',
    'pi',
    'mi',
    'hi',
    'gi',
    '_i',
    'vi',
    'yi',
    'bi',
    'xi',
    'Si',
    'Ci',
    'wi',
    'Ti',
    'Ei',
    'Di',
    'ki',
    'Ai',
    'ji',
    'Mi',
    'to',
    'no',
    'ro',
    'io',
    'ao',
    'oo',
    'so',
    'co',
    'lo',
    '$',
    'fo',
    'po',
    'mo',
    'ho',
    'go',
    '_o',
    'vo',
    'yo',
    'bo',
    'xo',
    'So',
    'Co',
    'wo',
    'To',
    'Eo',
    'Do',
    'Oo',
    'Po',
    'Fo',
    'Io',
    'Lo',
    'Ro',
    'zo',
    'Bo',
    'Vo',
    'Bl',
    'Vl',
    'Hl',
    'Ul',
    'Wl',
    'Gl',
    'Kl',
    'ql',
    'Jl',
    'Yl',
  ],
  publish(name, value) {
    switch (name) {
      case 'ro':
        SiteCard = value;
        break;
      case 'Vo':
        SiteEditor = value;
        break;
      case 'Oo':
        BookmarkImportPanel = value;
        break;
      case 'ho':
        parseChromeBookmarkJson = value;
        break;
      case 'vo':
        parseBookmarkHtml = value;
        break;
      case 'pn':
        builtinSites = value;
        break;
    }
  },
  register(scope) {
    scope.Vt = function Vt(value) {
      return typeof value == `object` && !!value && !Array.isArray(value);
    };
    scope.fn = function fn(siteId, siteName, loginUrl, preset) {
      return {
        id: siteId,
        name: siteName,
        loginUrl: loginUrl,
        favicon: new URL(`/favicon.ico`, loginUrl).href,
        builtin: !0,
        ...preset,
        selectors: { ...preset.selectors },
        closeModalSelectors: [...preset.closeModalSelectors],
        checkin: preset.checkin ? { ...preset.checkin } : void 0,
        adapter: preset.adapter ? { ...preset.adapter } : void 0,
      };
    };
    scope.mn = function mn(site) {
      return site.checkin?.method === `workflow`;
    };
    scope.hn = function hn(site) {
      return site.checkin?.method === `none` && site.checkin.learnedLoginAsCheckin === !0;
    };
    scope.gn = function gn(site) {
      return (0, scope.mn)(site) || (0, scope.hn)(site);
    };
    scope._n = function _n(loginUrl, siteTemplate = (0, scope.vn)(loginUrl)) {
      try {
        if (siteTemplate?.loginPath) return newSiteLoginUrl(loginUrl);
        let url = new URL(loginUrl);
        return (
          siteTemplate?.id === `hvoy`
            ? ((url.pathname = `/`), (url.search = ``), (url.hash = ``))
            : (siteTemplate?.id === `vsllm` ||
                siteTemplate?.id === `monkeycode` ||
                siteTemplate?.id === `denxio`) &&
              ((url.pathname = `/login`), (url.search = ``), (url.hash = ``)),
          (siteTemplate?.id === `new-api-next` ||
            siteTemplate?.id === `tabiai` ||
            siteTemplate?.id === `leilei`) &&
            ((url.pathname = `/sign-in`), (url.search = ``), (url.hash = ``)),
          siteTemplate?.id === `baibei` &&
            ((url.pathname = `/login`), (url.search = ``), (url.hash = ``)),
          siteTemplate?.id === `linxi` &&
            ((url.pathname = `/login`), (url.search = ``), (url.hash = ``)),
          siteTemplate?.id === `linux-sb` &&
            ((url.pathname = `/login`), (url.search = ``), (url.hash = ``)),
          url.href
        );
      } catch {
        return loginUrl;
      }
    };
    scope.vn = function vn(siteText) {
      const match = siteTemplateForAddress(siteText, scope.dn);
      if (match?.template) return match.template;
      let normalizedSiteText = siteText.toLowerCase();
      for (let siteTemplate of scope.dn) {
        if (match && siteTemplate.loginPath) continue;
        for (let titleWord of siteTemplate.fingerprints.titleWords ?? [])
          if (normalizedSiteText.includes(titleWord.toLowerCase())) return siteTemplate;
      }
      return null;
    };
    scope.xn = function xn(builtinSite, savedSite) {
      if (!savedSite) return { ...builtinSite, builtin: !0 };
      const mergedSite = {
        ...builtinSite,
        ...savedSite,
        selectors: { ...builtinSite.selectors, ...savedSite.selectors },
        closeModalSelectors: savedSite.closeModalSelectors?.length
          ? savedSite.closeModalSelectors
          : builtinSite.closeModalSelectors,
        checkin: savedSite.checkin ?? builtinSite.checkin,
        ...(builtinSite.adapter || savedSite.adapter
          ? { adapter: { ...builtinSite.adapter, ...savedSite.adapter } }
          : {}),
        ...(builtinSite.tokenConfig || savedSite.tokenConfig
          ? { tokenConfig: { ...builtinSite.tokenConfig, ...savedSite.tokenConfig } }
          : {}),
        builtin: !0,
      };
      return savedSite.checkinConfigured === !0 ? clearSiteAdapterCheckin(mergedSite) : mergedSite;
    };
    scope.Sn = function Sn() {
      return {
        name: ``,
        loginUrl: ``,
        loginMethod: `form`,
        selectors: {
          username: scope.zt.join(`, `),
          password: scope.Bt.join(`, `),
          submit: `button[type="submit"]`,
        },
        closeModalSelectors: [...scope.Rt],
        checkin: { method: `auto` },
      };
    };
    scope.Zn = function Zn(loginUrl) {
      try {
        let url = new URL(loginUrl.trim());
        return (0, scope.$n)(url) ? url.href : null;
      } catch {
        return null;
      }
    };
    scope.Qn = function Qn(loginUrl) {
      return (0, scope.Zn)(loginUrl) !== null;
    };
    scope.$n = function $n(url) {
      let isLocalhost =
        url.hostname === `localhost` || url.hostname === `127.0.0.1` || url.hostname === `[::1]`;
      return url.protocol === `https:` || (url.protocol === `http:` && isLocalhost);
    };
    scope.er = function er(site, resourceUrl) {
      if (!resourceUrl) return !0;
      let siteOrigin = (0, scope.Xn)(site);
      if (!siteOrigin) return !1;
      try {
        return new URL(resourceUrl, site.loginUrl).origin === siteOrigin;
      } catch {
        return !1;
      }
    };
    scope.tr = function tr(storageType) {
      return storageType === `localStorage` || storageType === `sessionStorage`
        ? storageType
        : void 0;
    };
    scope.nr = function nr(value) {
      return typeof value == `string` && value.trim() ? value.trim() : void 0;
    };
    scope.rr = function rr(site) {
      return readIdentitySource(site);
    };
    scope.ir = function ir(site, endpoint) {
      if (!endpoint) return !1;
      let siteOrigin = (0, scope.Xn)(site);
      if (!siteOrigin) return !1;
      let endpointUrl, siteHostname;
      try {
        ((endpointUrl = new URL(endpoint)),
          (siteHostname = new URL(siteOrigin).hostname.toLowerCase()));
      } catch {
        return !1;
      }
      if (endpointUrl.protocol !== `https:`) return !1;
      let endpointHostname = endpointUrl.hostname.toLowerCase();
      return endpointHostname.includes(`.`)
        ? endpointHostname === siteHostname ||
            endpointHostname.endsWith(`.${siteHostname}`) ||
            siteHostname.endsWith(`.${endpointHostname}`)
        : !1;
    };
    scope.ar = function ar(site) {
      let errors = [];
      (0, scope.Xn)(site) || errors.push(`登录页必须使用 HTTPS（本机测试可使用 localhost HTTP）`);
      let loginMethod = site.loginMethod ?? `form`;
      if (loginMethod === `token`) {
        let tokenConfig = site.tokenConfig;
        (tokenConfig?.storageKey?.trim() ||
          errors.push(`Token 认证需要填写存储键名（如 auth_token）`),
          tokenConfig?.headerName?.trim() ||
            errors.push(`Token 认证需要填写请求头名称（如 Authorization）`),
          tokenConfig?.identityEndpoint &&
            !(0, scope.er)(site, tokenConfig.identityEndpoint) &&
            errors.push(`身份接口必须与登录站点同源`));
      }
      loginMethod !== `oauth` &&
        loginMethod !== `github` &&
        loginMethod !== `passkey` &&
        loginMethod !== `manual` &&
        loginMethod !== `auto` &&
        loginMethod !== `token` &&
        (site.selectors?.username?.trim() || errors.push(`缺少用户名输入框选择器`),
        site.selectors?.password?.trim() || errors.push(`缺少密码输入框选择器`),
        site.selectors?.submit?.trim() || errors.push(`缺少登录按钮选择器`));
      let identitySource = (0, scope.rr)(site);
      (identitySource?.endpoint &&
        !(0, scope.er)(site, identitySource.endpoint) &&
        !(0, scope.ir)(site, identitySource.endpoint) &&
        errors.push(`跨域身份接口必须使用 HTTPS，且主机必须是登录站点域名的自身或子域`),
        identitySource?.endpoint &&
          !(0, scope.er)(site, identitySource.endpoint) &&
          !identitySource.tokenKey &&
          errors.push(`跨域身份接口需要同时填写 token 存储键（tokenKey）`),
        identitySource?.pagePath &&
          !(0, scope.er)(site, identitySource.pagePath) &&
          errors.push(`身份资料页必须与登录站点同源`),
        site.logoutApiUrl &&
          !(0, scope.er)(site, site.logoutApiUrl) &&
          errors.push(`退出接口必须与登录站点同源`));
      let authBootstrapEndpoint = site.authBootstrap?.endpoint?.trim();
      if (authBootstrapEndpoint) {
        let authBootstrapUrl = null;
        try {
          authBootstrapUrl = new URL(authBootstrapEndpoint, site.loginUrl).href;
        } catch {
          authBootstrapUrl = null;
        }
        (!authBootstrapUrl || !(0, scope.er)(site, authBootstrapUrl)) &&
          errors.push(`令牌引导接口必须是登录站点同源的地址`);
      }
      let checkin = site.checkin,
        workflowHasNoRoute = checkin?.method === `workflow` && !checkin.workflow?.route?.length;
      if (checkin?.entry && (!(0, scope.mn)(site) || workflowHasNoRoute)) {
        if (
          (checkin.entry.readySelector?.trim() || errors.push(`签到入口需要填写页面就绪选择器`),
          !Array.isArray(checkin.entry.steps) || checkin.entry.steps.length === 0)
        )
          errors.push(`签到入口至少需要一个站内点击步骤`);
        else
          for (let [stepIndex, entryStep] of checkin.entry.steps.entries())
            entryStep?.selector?.trim() ||
              errors.push(`签到入口第 ${stepIndex + 1} 步缺少点击选择器`);
      }
      if (
        (checkin?.method === `api` &&
          (checkin.apiUrl?.trim()
            ? (0, scope.er)(site, checkin.apiUrl) || errors.push(`签到接口必须与登录站点同源`)
            : errors.push(`API 签到需要填写接口地址`)),
        checkin?.method === `button` &&
          (checkin.buttonSelector?.trim() || errors.push(`按钮签到需要填写按钮选择器`),
          checkin.url &&
            !(0, scope.er)(site, checkin.url) &&
            errors.push(`签到页面必须与登录站点同源`)),
        checkin?.method === `claim`)
      ) {
        (checkin.claimEntrySelector?.trim() || errors.push(`领取签到需要填写领取入口选择器`),
          checkin.claimInputSelector?.trim() || errors.push(`领取签到需要填写输入框选择器`),
          checkin.claimSubmitSelector?.trim() || errors.push(`领取签到需要填写提交按钮选择器`));
        let minimumClaimLength = checkin.claimMinLength ?? 10,
          claimText = checkin.claimText?.trim();
        (claimText &&
          claimText.length < minimumClaimLength &&
          errors.push(`领取文本至少需要 ${minimumClaimLength} 字，当前 ${claimText.length} 字`),
          checkin.url &&
            !(0, scope.er)(site, checkin.url) &&
            errors.push(`领取页面必须与登录站点同源`));
      }
      return (
        checkin?.method === `relogin` &&
          (!checkin.logoutApiUrl?.trim() &&
            !checkin.logoutSelector?.trim() &&
            errors.push(`退出重登需要填写退出接口或退出按钮选择器`),
          checkin.logoutApiUrl &&
            !(0, scope.er)(site, checkin.logoutApiUrl) &&
            errors.push(`退出接口必须与登录站点同源`)),
        (0, scope.mn)(site) && errors.push(...validateLearnedWorkflow(site, checkin?.workflow)),
        errors
      );
    };
    scope.or = function or(site) {
      let errors = (0, scope.ar)(site);
      if (errors.length) throw Error(errors[0]);
    };
    scope.Wr = function Wr(site) {
      if ((0, scope.zr)(site) !== `linux.sb`) return !1;
      let checkin = site.checkin;
      return checkin
        ? checkin.method !== `auto` && checkin.method !== `button`
          ? !1
          : !checkin.url &&
            !checkin.apiUrl &&
            !checkin.entry &&
            !checkin.claimEntrySelector &&
            !checkin.claimConfirmSelector &&
            !checkin.logoutSelector &&
            !checkin.logoutApiUrl &&
            !checkin.workflow
        : !0;
    };
    scope.Gr = function Gr(site) {
      if ((0, scope.zr)(site) !== `linux.sb`) return !1;
      try {
        return new URL(site.loginUrl).pathname.replace(/\/+$/, ``) === ``;
      } catch {
        return !1;
      }
    };
    scope.Kr = function Kr(site) {
      if (!(0, scope.Gr)(site)) return site;
      try {
        let url = new URL(site.loginUrl);
        return (
          (url.pathname = `/login`),
          (url.search = ``),
          (url.hash = ``),
          { ...site, loginUrl: url.href }
        );
      } catch {
        return site;
      }
    };
    scope.qr = function qr(site) {
      let presetAdapter = scope.en.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl);
            return ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href);
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? scope.en.pointerMode,
        loginMethod: site.loginMethod || scope.en.loginMethod || `form`,
        selectors: { ...scope.en.selectors, ...site.selectors },
        closeModalSelectors: site.closeModalSelectors?.length
          ? [...site.closeModalSelectors]
          : [...scope.en.closeModalSelectors],
        successIndicator: site.successIndicator ?? scope.en.successIndicator,
        adapter: {
          ...site.adapter,
          ...presetAdapter,
        },
      };
    };
    scope.Y = function Y(site, pageUrl, expectedPath) {
      if (!pageUrl) return !1;
      try {
        let normalizePath = (pathname) => pathname.replace(/\/+$/, ``) || `/`;
        return (
          normalizePath(new URL(pageUrl, site.loginUrl).pathname) === normalizePath(expectedPath)
        );
      } catch {
        return !1;
      }
    };
    scope.Jr = function Jr(values, expectedValues) {
      return (
        !!values &&
        values.length === expectedValues.length &&
        values.every((value, valueIndex) => value === expectedValues[valueIndex])
      );
    };
    scope.Xr = function Xr(site) {
      if ((0, scope.zr)(site) !== scope.Yr) return !1;
      try {
        let url = new URL(site.loginUrl),
          pathname = url.pathname.replace(/\/+$/, ``) || `/`;
        if (
          url.protocol !== `https:` ||
          url.hostname.toLowerCase() !== scope.Yr ||
          url.port ||
          !new Set([
            `/`,
            `/login`,
            `/user/login`,
            `/console`,
            `/console/personal`,
            `/dashboard`,
          ]).has(pathname)
        )
          return !1;
      } catch {
        return !1;
      }
      let checkin = site.checkin;
      if (
        !checkin ||
        checkin.method !== `auto` ||
        !Object.keys(checkin).every((propertyName) =>
          [`method`, `url`, `apiUrl`].includes(propertyName),
        ) ||
        (checkin.url &&
          !(0, scope.Y)(site, checkin.url, `/`) &&
          !(0, scope.Y)(site, checkin.url, `/console/personal`)) ||
        (checkin.apiUrl && !(0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`))
      )
        return !1;
      let adapter = site.adapter;
      return !(
        (adapter?.family && adapter.family !== scope.N.NEW_API) ||
        (adapter?.siteType && adapter.siteType !== scope.V.NEW_API) ||
        (adapter?.checkinPath && !(0, scope.Y)(site, adapter.checkinPath, `/console/personal`)) ||
        (adapter?.quotaPerUnit != null && adapter.quotaPerUnit !== 5e5) ||
        (adapter?.checkin?.pathPatterns &&
          !(0, scope.Jr)(adapter.checkin.pathPatterns, [`/console/personal*`, `/dashboard*`])) ||
        (adapter?.checkin?.titleWords &&
          !(0, scope.Jr)(adapter.checkin.titleWords, [`每日签到`, `daily check-in`]))
      );
    };
    scope.Zr = function Zr(site) {
      let preset = scope.un,
        presetAdapter = preset.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl),
              pathname = url.pathname.replace(/\/+$/, ``) || `/`;
            return new Set([
              `/`,
              `/login`,
              `/user/login`,
              `/console`,
              `/console/personal`,
              `/dashboard`,
            ]).has(pathname)
              ? ((url.pathname = `/`), (url.search = ``), (url.hash = ``), url.href)
              : site.loginUrl;
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? preset.pointerMode,
        preLoginClickSelector: site.preLoginClickSelector ?? preset.preLoginClickSelector,
        loginMethod:
          site.loginMethod === `auto`
            ? (preset.loginMethod ?? `form`)
            : site.loginMethod || preset.loginMethod || `form`,
        selectors: { ...preset.selectors, ...site.selectors },
        closeModalSelectors: site.closeModalSelectors?.length
          ? [...site.closeModalSelectors]
          : [...preset.closeModalSelectors],
        adapter: {
          ...site.adapter,
          siteType: presetAdapter.siteType,
          family: presetAdapter.family,
          quotaPerUnit: presetAdapter.quotaPerUnit,
        },
      };
    };
    scope.Qr = function Qr(site) {
      if ((0, scope.zr)(site) !== `vsllm.com`) return !1;
      let checkin = site.checkin;
      return (
        !checkin ||
        !(
          checkin.method !== `auto` ||
          !Object.keys(checkin).every((propertyName) =>
            [`method`, `url`, `apiUrl`].includes(propertyName),
          ) ||
          (checkin.url && !(0, scope.Y)(site, checkin.url, `/console/personal`)) ||
          (checkin.apiUrl && !(0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`))
        )
      );
    };
    scope.$r = function $r(site) {
      let preset = scope.cn,
        presetAdapter = preset.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl),
              pathname = url.pathname.replace(/\/+$/, ``);
            return new Set([``, `/login`, `/console`, `/console/personal`, `/console/topup`]).has(
              pathname,
            )
              ? ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href)
              : site.loginUrl;
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? preset.pointerMode,
        loginMethod: site.loginMethod || preset.loginMethod || `auto`,
        selectors: { ...preset.selectors, ...site.selectors },
        closeModalSelectors: site.closeModalSelectors?.length
          ? [...site.closeModalSelectors]
          : [...preset.closeModalSelectors],
        adapter: {
          ...site.adapter,
          siteType: presetAdapter.siteType,
          family: presetAdapter.family,
          quotaPerUnit: site.adapter?.quotaPerUnit ?? presetAdapter.quotaPerUnit,
        },
      };
    };
    scope.ri = function ri(site) {
      if ((0, scope.zr)(site) !== scope.ti) return !1;
      try {
        let url = new URL(site.loginUrl);
        if (url.protocol !== `https:` || url.hostname.toLowerCase() !== scope.ti || url.port)
          return !1;
        let pathname = url.pathname.replace(/\/+$/, ``) || `/`;
        if (
          !new Set([`/`, `/login`, `/sign-in`, `/profile`, `/console`, `/console/personal`]).has(
            pathname,
          )
        )
          return !1;
      } catch {
        return !1;
      }
      let checkin = site.checkin;
      if (
        checkin?.method === `workflow` ||
        (checkin && checkin.method !== `auto` && checkin.method !== `button`) ||
        (checkin?.method === `button` &&
          (!(0, scope.Y)(site, checkin.url, `/profile`) ||
            checkin.buttonSelector !== `button >> text=立即签到, button >> text=签到` ||
            checkin.alreadySelector !== `button >> text=已签到` ||
            (checkin.successText && !(0, scope.Jr)(checkin.successText, [`签到成功`, `今天 +`])) ||
            (checkin.alreadyText &&
              !(0, scope.Jr)(checkin.alreadyText, [`已签到`, `今日已签到`])) ||
            !Object.keys(checkin).every((propertyName) =>
              [
                `method`,
                `url`,
                `buttonSelector`,
                `alreadySelector`,
                `successText`,
                `alreadyText`,
              ].includes(propertyName),
            ))) ||
        (checkin?.method === `auto` &&
          (!Object.keys(checkin).every((propertyName) =>
            [`method`, `url`, `apiUrl`].includes(propertyName),
          ) ||
            (checkin.url &&
              !(0, scope.Y)(site, checkin.url, `/profile`) &&
              !(0, scope.Y)(site, checkin.url, `/console/personal`)) ||
            (checkin.apiUrl && !(0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`))))
      )
        return !1;
      let adapter = site.adapter;
      return !(
        (adapter?.family && adapter.family !== scope.N.NEW_API) ||
        (adapter?.siteType && adapter.siteType !== scope.V.NEW_API) ||
        (adapter?.checkinPath &&
          !(0, scope.Y)(site, adapter.checkinPath, `/profile`) &&
          !(0, scope.Y)(site, adapter.checkinPath, `/console/personal`)) ||
        (adapter?.checkin?.pathPatterns &&
          !(0, scope.Jr)(adapter.checkin.pathPatterns, [`/profile*`]) &&
          !(0, scope.Jr)(adapter.checkin.pathPatterns, [`/profile*`, `/lottery*`]) &&
          !(0, scope.Jr)(adapter.checkin.pathPatterns, [`/console/personal*`])) ||
        (adapter?.checkin?.titleWords &&
          !(0, scope.Jr)(adapter.checkin.titleWords, [`每日签到`]) &&
          !(0, scope.Jr)(adapter.checkin.titleWords, [`每日签到`, `浮梦引光`, `抽奖`]) &&
          !(0, scope.Jr)(adapter.checkin.titleWords, [`每日签到`, `daily check-in`]))
      );
    };
    scope.ii = function ii(site) {
      let preset = scope.on,
        presetAdapter = preset.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl);
            return ((url.pathname = `/sign-in`), (url.search = ``), (url.hash = ``), url.href);
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? preset.pointerMode,
        loginMethod: site.loginMethod || preset.loginMethod || `auto`,
        selectors: { ...preset.selectors, ...site.selectors },
        successIndicator: site.successIndicator || preset.successIndicator,
        closeModalSelectors: site.closeModalSelectors?.length
          ? [...site.closeModalSelectors]
          : [...preset.closeModalSelectors],
        adapter: {
          ...site.adapter,
          siteType: presetAdapter.siteType,
          family: presetAdapter.family,
          quotaPerUnit: site.adapter?.quotaPerUnit ?? presetAdapter.quotaPerUnit,
        },
        ...(preset.authBootstrap ? { authBootstrap: { ...preset.authBootstrap } } : {}),
      };
    };
    scope.ai = function ai(site) {
      if (
        (0, scope.zr)(site) !== scope.ti ||
        site.checkin?.method !== `workflow` ||
        !(site.checkin.workflow?.steps ?? []).some(
          (workflowStep) => workflowStep.type === `leilei-daily`,
        )
      )
        return !1;
      let checkinPath = site.adapter?.checkinPath,
        pathPatterns = site.adapter?.checkin?.pathPatterns ?? [];
      return (
        checkinPath === `/profile` ||
        !pathPatterns.some((pathPattern) => pathPattern.startsWith(`/lottery`))
      );
    };
    scope.oi = function oi(site) {
      return (0, scope.zr)(site) !== scope.ti || site.checkin?.method !== `workflow`
        ? !1
        : !site.authBootstrap?.endpoint;
    };
    scope.si = function si(site) {
      let authBootstrap = scope.on.authBootstrap;
      return authBootstrap ? { ...site, authBootstrap: { ...authBootstrap } } : site;
    };
    scope.ci = function ci(site) {
      let presetAdapter = scope.on.adapter;
      return {
        ...site,
        adapter: {
          ...site.adapter,
          siteType: site.adapter?.siteType ?? presetAdapter.siteType,
          family: site.adapter?.family ?? presetAdapter.family,
          quotaPerUnit: site.adapter?.quotaPerUnit ?? presetAdapter.quotaPerUnit,
        },
      };
    };
    scope.ui = function ui(site) {
      if ((0, scope.zr)(site) !== `sub.100xlabs.space`) return !1;
      let checkin = site.checkin;
      if (!checkin) return !0;
      if ((0, scope.hn)(site)) return !1;
      if (checkin.method === `none`)
        return (
          Object.keys(checkin).every((propertyName) => [`method`, `url`].includes(propertyName)) &&
          (!checkin.url ||
            (0, scope.Y)(site, checkin.url, `/check-in`) ||
            (0, scope.Y)(site, checkin.url, `/console/personal`))
        );
      if (
        checkin.method !== `auto` ||
        !Object.keys(checkin).every((propertyName) =>
          [`method`, `url`, `apiUrl`].includes(propertyName),
        )
      )
        return !1;
      let usesSub2apiCheckin = (0, scope.Y)(site, checkin.url, `/check-in`) && !checkin.apiUrl,
        usesNewApiCheckin =
          (0, scope.Y)(site, checkin.url, `/console/personal`) &&
          (0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`);
      return usesSub2apiCheckin || usesNewApiCheckin;
    };
    scope.di = function di(site) {
      let preset = scope.Yt,
        presetCheckin = preset.checkin,
        presetAdapter = preset.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl),
              pathname = url.pathname.replace(/\/+$/, ``);
            return [``, `/check-in`, `/dashboard`, `/console/personal`].includes(pathname)
              ? ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href)
              : site.loginUrl;
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        loginMethod: site.loginMethod || preset.loginMethod || `form`,
        selectors: { ...preset.selectors, ...site.selectors },
        closeModalSelectors: site.closeModalSelectors?.length
          ? [...site.closeModalSelectors]
          : [...preset.closeModalSelectors],
        ...(preset.tokenConfig || site.tokenConfig
          ? { tokenConfig: { ...preset.tokenConfig, ...site.tokenConfig } }
          : {}),
        checkin: {
          ...presetCheckin,
          successText: [...(presetCheckin.successText ?? [])],
          alreadyText: [...(presetCheckin.alreadyText ?? [])],
        },
        adapter: {
          ...site.adapter,
          ...presetAdapter,
          checkin: {
            ...presetAdapter.checkin,
            pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
            titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
          },
        },
      };
    };
    scope.fi = function fi(site) {
      return scope.li.has((0, scope.zr)(site));
    };
    scope.mi = function mi(site) {
      let preset = scope.nn,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl),
              pathname = url.pathname.replace(/\/+$/, ``);
            return new Set([
              ``,
              `/login`,
              `/profile`,
              `/console`,
              `/console/personal`,
              `/keys`,
              `/wallet`,
            ]).has(pathname)
              ? ((url.pathname = `/sign-in`), (url.search = ``), (url.hash = ``), url.href)
              : site.loginUrl;
          } catch {
            return site.loginUrl;
          }
        })(),
        presetAdapter = preset.adapter,
        usesDefaultSubmitSelector = site.selectors.submit === `button[type="submit"]`,
        usesDefaultSuccessIndicator =
          site.successIndicator === `a[href="/console/token"], a[href="/console/topup"]`;
      return {
        ...site,
        loginUrl: loginUrl,
        pointerMode: site.pointerMode ?? preset.pointerMode,
        loginMethod: site.loginMethod || preset.loginMethod || `auto`,
        selectors: {
          ...preset.selectors,
          ...site.selectors,
          ...(usesDefaultSubmitSelector ? { submit: preset.selectors.submit } : {}),
        },
        successIndicator:
          !site.successIndicator || usesDefaultSuccessIndicator
            ? preset.successIndicator
            : site.successIndicator,
        adapter: {
          ...site.adapter,
          siteType: scope.V.NEW_API,
          family: scope.N.NEW_API,
          quotaPerUnit: site.adapter?.quotaPerUnit ?? presetAdapter.quotaPerUnit,
        },
      };
    };
    scope.hi = function hi(site) {
      if ((0, scope.zr)(site) !== `k40.shengqainbang.cn`) return !1;
      let checkin = site.checkin;
      if (!checkin) return !0;
      if ((0, scope.hn)(site)) return !1;
      if (
        checkin.method === `none` ||
        (checkin.method === `button` &&
          (0, scope.Y)(site, checkin.url, `/profile`) &&
          checkin.buttonSelector ===
            `button >> text=立即签到, button >> text=立即簽到, button >> text=Check in now` &&
          checkin.alreadySelector ===
            `button >> text=已签到, button >> text=已簽到, button >> text=Checked in` &&
          (0, scope.Jr)(checkin.successText, [`签到成功`, `簽到成功`, `Check-in successful`]) &&
          (0, scope.Jr)(checkin.alreadyText, [
            `已签到`,
            `今日已签到`,
            `已簽到`,
            `今日已簽到`,
            `Checked in`,
          ]) &&
          Object.keys(checkin).every((propertyName) =>
            [
              `method`,
              `url`,
              `buttonSelector`,
              `alreadySelector`,
              `successText`,
              `alreadyText`,
            ].includes(propertyName),
          ) &&
          site.adapter?.family === scope.N.NEW_API &&
          site.adapter?.checkinPath === `/profile` &&
          site.adapter?.quotaPerUnit === 5e5)
      )
        return !0;
      if (checkin.method !== `auto`) return !1;
      let usesNewApiCheckin =
          (0, scope.Y)(site, checkin.url, `/console/personal`) &&
          (0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`) &&
          Object.keys(checkin).every((propertyName) =>
            [`method`, `url`, `apiUrl`].includes(propertyName),
          ),
        usesSub2apiCheckin =
          (0, scope.Y)(site, checkin.url, `/check-in`) &&
          Object.keys(checkin).every((propertyName) => [`method`, `url`].includes(propertyName));
      return usesNewApiCheckin || usesSub2apiCheckin;
    };
    scope.gi = function gi(site) {
      let presetCheckin = scope.Yt.checkin,
        presetAdapter = scope.Yt.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl);
            return ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href);
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        selectors: { ...site.selectors, ...scope.Yt.selectors },
        loginMethod: scope.Yt.loginMethod || `form`,
        ...(scope.Yt.tokenConfig || site.tokenConfig
          ? { tokenConfig: { ...site.tokenConfig, ...scope.Yt.tokenConfig } }
          : {}),
        checkin: {
          ...presetCheckin,
          successText: [...(presetCheckin.successText ?? [])],
          alreadyText: [...(presetCheckin.alreadyText ?? [])],
        },
        adapter: {
          ...site.adapter,
          ...presetAdapter,
          checkin: {
            ...site.adapter?.checkin,
            ...presetAdapter.checkin,
            pathPatterns: [...(presetAdapter.checkin?.pathPatterns ?? [])],
            titleWords: [...(presetAdapter.checkin?.titleWords ?? [])],
          },
        },
      };
    };
    scope._i = function _i(site) {
      if ((0, scope.zr)(site) !== `api.denxio.top`) return !1;
      let checkin = site.checkin;
      return (0, scope.hn)(site)
        ? !1
        : !checkin || checkin.method === `none`
          ? !0
          : checkin.method !== `auto` ||
              checkin.buttonSelector ||
              checkin.alreadySelector ||
              checkin.successSelector ||
              checkin.claimConfirmSelector ||
              checkin.workflow ||
              checkin.claimEntrySelector ||
              checkin.logoutSelector ||
              (checkin.apiUrl && !(0, scope.Y)(site, checkin.apiUrl, `/api/user/checkin`))
            ? !1
            : !checkin.url ||
              (0, scope.Y)(site, checkin.url, `/check-in`) ||
              (0, scope.Y)(site, checkin.url, `/console/personal`) ||
              (0, scope.Y)(site, checkin.url, `/checkin`);
    };
    scope.vi = function vi(site) {
      let presetAdapter = scope.Qt.adapter,
        loginUrl = (() => {
          try {
            let url = new URL(site.loginUrl);
            return ((url.pathname = `/login`), (url.search = ``), (url.hash = ``), url.href);
          } catch {
            return site.loginUrl;
          }
        })();
      return {
        ...site,
        loginUrl: loginUrl,
        selectors: { ...scope.Qt.selectors, ...site.selectors },
        loginMethod: site.loginMethod || scope.Qt.loginMethod || `form`,
        ...(scope.Qt.tokenConfig || site.tokenConfig
          ? { tokenConfig: { ...scope.Qt.tokenConfig, ...site.tokenConfig } }
          : {}),
        adapter: {
          ...site.adapter,
          ...presetAdapter,
        },
      };
    };
    scope.yi = function yi(site) {
      if ((0, scope.zr)(site) !== `tabitoken.com`) return !1;
      let checkin = site.checkin,
        usesDefaultCheckin =
          !checkin ||
          (checkin.method === `auto` &&
            (!checkin.url || checkin.url === `/console/personal`) &&
            !checkin.buttonSelector &&
            !checkin.alreadySelector &&
            !checkin.successSelector &&
            Object.keys(checkin).every((propertyName) => [`method`, `url`].includes(propertyName))),
        usesProfileButtonCheckin =
          checkin?.method === `button` &&
          (0, scope.Y)(site, checkin.url, `/profile`) &&
          checkin.buttonSelector === `button >> text=立即签到, button >> text=签到` &&
          checkin.alreadySelector === `button >> text=已签到` &&
          !checkin.entry;
      return usesDefaultCheckin || usesProfileButtonCheckin;
    };
    scope.bi = function bi(originalSite, updatedSite) {
      return JSON.stringify(originalSite) === JSON.stringify(updatedSite)
        ? originalSite
        : updatedSite;
    };
    scope.xi = function xi(site) {
      let checkin = site.checkin,
        workflow = checkin?.workflow;
      return !checkin ||
        checkin.method !== `auto` ||
        checkin.workflowReplayDisabled === !0 ||
        !workflow ||
        typeof workflow.identityPath != `string` ||
        !workflow.identityPath.trim() ||
        validateLearnedWorkflow(site, workflow).length > 0
        ? site
        : { ...site, checkin: { ...checkin, method: `workflow` } };
    };
    scope.wi = function wi(site) {
      return site.successIndicator === scope.Si ? { ...site, successIndicator: scope.Ci } : site;
    };
    scope.Ti = function Ti(site) {
      let updatedSite = (0, scope.xi)((0, scope.wi)((0, scope.Kr)(site))),
        currentCheckin = updatedSite.checkin;
      if (
        ((0, scope.ai)(updatedSite) && (updatedSite = (0, scope.ci)(updatedSite)),
        (0, scope.oi)(updatedSite) && (updatedSite = (0, scope.si)(updatedSite)),
        (0, scope.Xr)(updatedSite))
      )
        updatedSite = (0, scope.Zr)(updatedSite);
      else if ((0, scope.Qr)(updatedSite)) updatedSite = (0, scope.$r)(updatedSite);
      else if ((0, scope.ri)(updatedSite)) updatedSite = (0, scope.ii)(updatedSite);
      else if ((0, scope.ui)(updatedSite)) updatedSite = (0, scope.di)(updatedSite);
      else if ((0, scope.fi)(updatedSite)) updatedSite = (0, scope.mi)(updatedSite);
      else if ((0, scope.Wr)(updatedSite)) updatedSite = (0, scope.qr)(updatedSite);
      else if ((0, scope._i)(updatedSite)) updatedSite = (0, scope.vi)(updatedSite);
      else if ((0, scope.hi)(updatedSite)) updatedSite = (0, scope.gi)(updatedSite);
      else if ((0, scope.yi)(updatedSite)) updatedSite = (0, scope.Di)(updatedSite);
      else
        updatedSite = migrateLegacyCheckin(
          updatedSite,
          (0, scope.zr)(updatedSite),
          scope.routerTemplates,
        );
      if (updatedSite.checkinConfigured === !0)
        updatedSite = clearSiteAdapterCheckin({ ...updatedSite, checkin: currentCheckin });
      return (0, scope.bi)(site, cleanCheckinWorkflow(updatedSite));
    };
    function cleanCheckinWorkflow(site) {
      let checkin = site.checkin;
      if (
        !checkin ||
        checkin.method === `workflow` ||
        (checkin.method === `none` &&
          checkin.learnedLoginAsCheckin === !0 &&
          checkin.workflowReplayDisabled !== !0 &&
          Array.isArray(checkin.workflow?.steps) &&
          checkin.workflow.steps.length === 0)
      )
        return site;
      if (checkin.workflow === void 0 && checkin.workflowReplayDisabled === void 0) return site;
      let { workflow, workflowReplayDisabled, ...cleanedCheckin } = checkin;
      return { ...site, checkin: cleanedCheckin };
    }
    scope.Ei = function Ei(sites) {
      return sites.map(scope.Ti);
    };
    scope.Di = function Di(site) {
      let loginUrl = (() => {
        try {
          let url = new URL(site.loginUrl);
          return url.pathname.replace(/\/+$/, ``) === `/login`
            ? ((url.pathname = `/sign-in`), (url.search = ``), (url.hash = ``), url.href)
            : site.loginUrl;
        } catch {
          return site.loginUrl;
        }
      })();
      return {
        ...site,
        loginUrl: loginUrl,
        loginMethod: site.loginMethod || `auto`,
        pointerMode: site.pointerMode ?? `trusted`,
        successIndicator: site.successIndicator ?? scope.rn.successIndicator,
        adapter: {
          ...site.adapter,
          siteType: scope.V.NEW_API,
          family: scope.N.NEW_API,
          quotaPerUnit: site.adapter?.quotaPerUnit ?? 5e5,
        },
      };
    };
    scope.ki = function ki(originalItems, updatedItems) {
      return (
        originalItems.length !== updatedItems.length ||
        originalItems.some((item, itemIndex) => item !== updatedItems[itemIndex])
      );
    };
    scope.Ai = function Ai(siteIds, accounts) {
      let accountSiteIds = new Set(accounts.map((account) => account.siteId));
      return siteIds.filter((siteId) => !accountSiteIds.has(siteId));
    };
    scope.ji = async function ji(userSites, accounts) {
      let legacySites = userSites.filter(scope.Fr);
      if (!(
        legacySites.length > 0 || accounts.some((account) => account.siteId === `real-sharedchat`)
      ))
        return { userSites: userSites, accounts: accounts };
      let builtinClaimSite = scope.pn.find((site) => site.id === scope.Pr);
      if (!builtinClaimSite) return { userSites: userSites, accounts: accounts };
      let savedClaimSite = userSites.find((site) => site.id === scope.Pr),
        usedClaimTexts = new Set([
          ...(builtinClaimSite.checkin?.claimUsedTexts ?? []),
          ...(savedClaimSite?.checkin?.claimUsedTexts ?? []),
          ...legacySites.flatMap((site) => site.checkin?.claimUsedTexts ?? []),
        ]),
        mergedClaimSite = {
          ...(savedClaimSite ?? builtinClaimSite),
          id: scope.Pr,
          builtin: !0,
          checkin: {
            method: `claim`,
            ...(savedClaimSite ?? builtinClaimSite).checkin,
            claimUsedTexts: [...usedClaimTexts],
          },
        },
        updatedSites = userSites
          .filter((site) => !(0, scope.Fr)(site) && site.id !== scope.Pr)
          .concat(mergedClaimSite),
        legacySiteIds = new Set(legacySites.map((site) => site.id).concat(`real-sharedchat`)),
        updatedAccounts = accounts.map((account) =>
          legacySiteIds.has(account.siteId) ? { ...account, siteId: scope.Pr } : account,
        );
      return (
        await scope.z.setMany({
          [scope.M.sites]: updatedSites,
          [scope.M.accounts]: updatedAccounts,
        }),
        { userSites: updatedSites, accounts: updatedAccounts }
      );
    };
    scope.Mi = async function Mi(userSites, accounts) {
      let builtinSiteIds = new Set(scope.pn.map((site) => site.id)),
        removedBuiltinSites = userSites.filter(
          (site) =>
            site.id.startsWith(`builtin-`) && site.builtin !== !1 && !builtinSiteIds.has(site.id),
        );
      if (removedBuiltinSites.length === 0) return { userSites: userSites, accounts: accounts };
      let removedBuiltinSiteIds = new Set(removedBuiltinSites.map((site) => site.id)),
        accountSiteIds = new Set(accounts.map((account) => account.siteId)),
        updatedSites = userSites.flatMap((site) =>
          removedBuiltinSiteIds.has(site.id)
            ? accountSiteIds.has(site.id)
              ? [{ ...site, builtin: !1 }]
              : []
            : [site],
        );
      return (
        await scope.z.set(scope.M.sites, updatedSites),
        { userSites: updatedSites, accounts: accounts }
      );
    };
    scope.to = function to(url) {
      return (
        (url.hostname === `google.com` || url.hostname.endsWith(`.google.com`)) &&
        url.pathname === `/s2/favicons`
      );
    };
    scope.no = function no({ site: site, className: className, fallback: fallback }) {
      let faviconUrls = (0, scope.Xa)(site),
        faviconKey = faviconUrls.join(`\0`),
        [failedFavicon, setFailedFavicon] = (0, scope.G.useState)(null),
        faviconIndex = failedFavicon?.key === faviconKey ? failedFavicon.index : 0,
        faviconUrl = faviconUrls[faviconIndex],
        advanceFavicon = () =>
          setFailedFavicon((previousFailure) =>
            (previousFailure?.key === faviconKey ? previousFailure.index : 0) === faviconIndex
              ? { key: faviconKey, index: faviconIndex + 1 }
              : previousFailure,
          );
      return faviconUrl
        ? (0, scope.W.jsx)(`img`, {
            src: faviconUrl,
            alt: ``,
            className: className,
            onError: advanceFavicon,
            onLoad: (event) => {
              event.currentTarget.naturalWidth === 0 && advanceFavicon();
            },
          })
        : (0, scope.W.jsx)(`span`, {
            role: `img`,
            'aria-label': `${site.name || `站点`}暂无可用的原生图标`,
            title: `站点未提供可读取的原生图标`,
            children: fallback,
          });
    };
    scope.ro = function ro({
      site: site,
      accounts: accounts,
      proxy: proxy,
      proxies: proxies,
      proxyUsage: proxyUsage,
      statusOf: statusOf,
      resultOf: resultOf,
      liveOf: liveOf,
      balanceOf: balanceOf,
      refreshingBalanceIds: refreshingBalanceIds,
      onRefreshBalances: onRefreshBalances,
      isQueued: isQueued,
      onRun: onRun,
      onRunAll: onRunAll,
      onStopAll: onStopAll,
      onResetAccount: onResetAccount,
      onStopAccount: onStopAccount,
      onRetryAccount: onRetryAccount,
      onMarkAccountDone: onMarkAccountDone,
      onCaptureSession: onCaptureSession,
      onLearnAccount: onLearnAccount,
      onSetCheckinType: onSetCheckinType,
      checkinTypeSaving: checkinTypeSaving,
      learningAccounts: learningAccounts,
      learningNotices: learningNotices,
      learnedSteps: learnedSteps,
      onCancelLearnAccount: onCancelLearnAccount,
      onEditAccount: onEditAccount,
      onSetAccountProxy: onSetAccountProxy,
      onRemoveAccount: onRemoveAccount,
      onAddAccount: onAddAccount,
      onEditSite: onEditSite,
      onRemoveSite: onRemoveSite,
      onSaveWorkflow: onSaveWorkflow,
      onRemoveWorkflow: onRemoveWorkflow,
      canMoveUp: canMoveUp = !1,
      canMoveDown: canMoveDown = !1,
      onMove: onMove,
      searchActive: searchActive = !1,
      selectionMode: selectionMode,
      siteSelected: siteSelected,
      selectedAccountIds: selectedAccountIds,
      onToggleSite: onToggleSite,
      onToggleAccount: onToggleAccount,
      ref: siteRef,
    }) {
      const workflow = site.checkin?.workflow;
      const workflowView = workflow ? createSiteWorkflowView(workflow) : null;
      const processView = createSiteProcessView(site, workflow, workflowView?.stepCount ?? 0);
      let [accountsCollapsed, setAccountsCollapsed] = (0, scope.G.useState)(
          () => accounts.length > 0 && accounts.every((account) => statusOf(account.id) === `done`),
        ),
        statusCounts = accounts.reduce(
          (counts, account) => ({
            ...counts,
            [statusOf(account.id)]: counts[statusOf(account.id)] + 1,
          }),
          {
            pending: 0,
            running: 0,
            attention: 0,
            done: 0,
            failed: 0,
          },
        ),
        runnableAccountCount = statusCounts.pending + statusCounts.failed,
        activeAccountCount =
          statusCounts.running +
          statusCounts.attention +
          accounts.filter((account) => statusOf(account.id) === `pending` && isQueued(account.id))
            .length,
        siteStatus = statusCounts.failed
          ? `failed`
          : statusCounts.attention
            ? `attention`
            : statusCounts.running
              ? `running`
              : accounts.length && statusCounts.done === accounts.length
                ? `done`
                : `pending`,
        allAccountsDone = accounts.length > 0 && statusCounts.done === accounts.length,
        completionPercent = accounts.length
          ? Math.round((statusCounts.done / accounts.length) * 100)
          : 0,
        checkinMethod = site.checkin?.method ?? `auto`,
        checkinTypeEditingDisabled = accounts.some((account) => learningAccounts?.has(account.id)),
        siteAdapter = (0, scope.se)(site),
        checkinDescription = (0, scope.io)(site),
        siteBalance = (0, scope.F)(
          accounts.map((account) => ({
            balance: (0, scope.te)(balanceOf(account.id), resultOf(account.id)).balance,
            scale: { quotaPerUnit: site.adapter?.quotaPerUnit, family: siteAdapter.family },
          })),
        ),
        balanceRefreshing = accounts.some((account) => refreshingBalanceIds?.has(account.id));
      (0, scope.G.useEffect)(() => {
        allAccountsDone && setAccountsCollapsed(!0);
      }, [allAccountsDone]);
      let collapseDisabledReason = selectionMode
          ? `批量选择期间不能收起账号`
          : searchActive
            ? `搜索命中期间保持展开`
            : statusCounts.running + statusCounts.attention > 0
              ? `有账号正在执行或待处理`
              : null,
        accountsExpanded = !!collapseDisabledReason || !accountsCollapsed,
        failedAccount = accounts.find((account) => statusOf(account.id) === `failed`),
        failedResult = failedAccount ? resultOf(failedAccount.id) : void 0,
        failureDiagnosis =
          failedResult && !failedResult.ok
            ? (0, scope.ua)(failedResult.message, failedResult.steps)
            : null;
      let [workflowActionPending, setWorkflowActionPending] = (0, scope.G.useState)(!1),
        [workflowActionNotice, setWorkflowActionNotice] = (0, scope.G.useState)(``),
        [workflowActionError, setWorkflowActionError] = (0, scope.G.useState)(``),
        [selectedProcessStage, setSelectedProcessStage] = (0, scope.G.useState)(`login`);
      async function saveWorkflowChange(updatedWorkflow) {
        setWorkflowActionPending(!0);
        setWorkflowActionNotice(``);
        setWorkflowActionError(``);
        try {
          await onSaveWorkflow(updatedWorkflow);
          setWorkflowActionNotice(`已保存。本站后续签到会使用新步骤，正在执行的任务不变。`);
        } catch (error) {
          setWorkflowActionError(
            `流程修改没有保存：${error instanceof Error ? error.message : String(error)}`,
          );
        } finally {
          setWorkflowActionPending(!1);
        }
      }
      function saveMovedWorkflowStep(location, direction) {
        saveWorkflowChange(moveWorkflowStep(workflow, location, direction));
      }
      function saveDeletedWorkflowStep(location) {
        saveWorkflowChange(removeWorkflowStep(workflow, location));
      }
      async function removeWholeWorkflow() {
        if (
          !globalThis.confirm(
            `确定移除「${site.name}」的学习流程吗？移除后会改回自动识别，需要重新学习才能恢复。`,
          )
        )
          return;
        setWorkflowActionPending(!0);
        setWorkflowActionNotice(``);
        setWorkflowActionError(``);
        try {
          await onRemoveWorkflow();
        } catch (error) {
          setWorkflowActionError(
            `流程没有移除：${error instanceof Error ? error.message : String(error)}`,
          );
        } finally {
          setWorkflowActionPending(!1);
        }
      }
      return (0, scope.W.jsxs)(scope.w.section, {
        ref: siteRef,
        'data-site-status': siteStatus,
        layout: `position`,
        initial: { opacity: 0, y: 10 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -8 },
        transition: { type: `spring`, stiffness: 320, damping: 30 },
        className: (0, scope.R)(
          `aah-academic-site relative overflow-hidden rounded-xl border bg-white dark:bg-slate-950`,
          (0, scope.co)(siteStatus),
          siteSelected && `ring-2 ring-rose-500/30`,
        ),
        children: [
          (0, scope.W.jsxs)(`header`, {
            className: `aah-academic-site-header border-b border-slate-100 px-4 py-3 dark:border-slate-800`,
            children: [
              (0, scope.W.jsxs)(`div`, {
                className: `aah-academic-site-heading flex flex-wrap items-center gap-3`,
                children: [
                  selectionMode &&
                    (0, scope.W.jsx)(`button`, {
                      type: `button`,
                      disabled: site.builtin,
                      onClick: () => onToggleSite(site.id),
                      'aria-label': site.builtin
                        ? `内置站点 ${site.name} 不可删除`
                        : `${siteSelected ? `取消选择` : `选择`}站点 ${site.name}`,
                      title: site.builtin ? `内置站点不可删除` : void 0,
                      className: (0, scope.R)(
                        `mt-1 grid size-7 place-items-center rounded-md disabled:cursor-not-allowed disabled:opacity-40`,
                        siteSelected
                          ? `bg-rose-500 text-white`
                          : `bg-slate-100 text-slate-500 dark:bg-slate-900`,
                      ),
                      children: siteSelected
                        ? (0, scope.W.jsx)(scope.o, { className: `size-4` })
                        : (0, scope.W.jsx)(scope.ve, { className: `size-4` }),
                    }),
                  (0, scope.W.jsx)(scope.ao, { site: site }),
                  (0, scope.W.jsxs)(`div`, {
                    className: `aah-academic-site-identity min-w-[160px] flex-1`,
                    children: [
                      (0, scope.W.jsxs)(`div`, {
                        className: `aah-academic-site-meta flex flex-wrap items-center gap-2`,
                        children: [
                          (0, scope.W.jsx)(`a`, {
                            href: site.loginUrl,
                            target: `_blank`,
                            rel: `noreferrer noopener`,
                            title: `打开 ${site.name}`,
                            className: `aah-academic-site-title truncate text-sm font-semibold text-slate-950 hover:text-blue-600 dark:text-white dark:hover:text-blue-400`,
                            children: site.name,
                          }),
                          (0, scope.W.jsx)(`span`, {
                            className: `rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-900 dark:text-slate-300`,
                            children: (0, scope.mn)(site)
                              ? `学习流程回放`
                              : checkinMethod === `none`
                                ? `登录即签到`
                                : checkinMethod === `relogin`
                                  ? `退出再登录`
                                  : checkinMethod === `auto`
                                    ? `自动识别`
                                    : `本站适配`,
                          }),
                          proxy &&
                            (0, scope.W.jsxs)(`span`, {
                              className: `inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:bg-violet-950/40 dark:text-violet-300`,
                              children: [
                                (0, scope.W.jsx)(scope.x, { className: `size-2.5` }),
                                proxy.name,
                              ],
                            }),
                          (0, scope.W.jsxs)(`span`, {
                            className: `inline-flex items-center gap-1 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-300`,
                            children: [
                              (0, scope.W.jsx)(scope.a, { className: `size-2.5` }),
                              `本站余额 `,
                              (0, scope.ce)(siteBalance),
                              siteBalance.missing > 0 && ` · ${siteBalance.missing} 个未获取`,
                            ],
                          }),
                        ],
                      }),
                      (0, scope.W.jsx)(`p`, {
                        className: `mt-0.5 truncate text-[11px] text-slate-500`,
                        children: (0, scope.Lt)(site.loginUrl),
                      }),
                      (0, scope.W.jsx)(`p`, {
                        className: `aah-academic-site-description mt-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300`,
                        children: checkinDescription,
                      }),
                    ],
                  }),
                  !selectionMode &&
                    (0, scope.W.jsxs)(`div`, {
                      className: `aah-academic-site-actions flex flex-wrap items-center gap-1.5`,
                      children: [
                        runnableAccountCount > 0 &&
                          (0, scope.W.jsxs)(`button`, {
                            type: `button`,
                            onClick: () => onRunAll(site.id),
                            className: `aah-academic-button aah-academic-site-run inline-flex h-8 items-center gap-1 rounded-md bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-700`,
                            children: [
                              (0, scope.W.jsx)(scope.m, { className: `size-3 fill-current` }),
                              `执行 `,
                              runnableAccountCount,
                            ],
                          }),
                        activeAccountCount > 0 &&
                          (0, scope.W.jsxs)(`button`, {
                            type: `button`,
                            onClick: () => onStopAll(site.id),
                            title: `停止本站正在执行和排队中的任务`,
                            className: `aah-academic-button aah-academic-site-stop inline-flex h-8 items-center gap-1 rounded-md bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700`,
                            children: [
                              (0, scope.W.jsx)(scope.me, { className: `size-3` }),
                              `停止 `,
                              activeAccountCount,
                            ],
                          }),
                        onRefreshBalances &&
                          (0, scope.W.jsx)(scope.oo, {
                            title: balanceRefreshing ? `正在刷新本站余额` : `刷新本站余额`,
                            disabled: balanceRefreshing || accounts.length === 0,
                            onClick: () => onRefreshBalances(accounts.map((account) => account.id)),
                            children: balanceRefreshing
                              ? (0, scope.W.jsx)(scope.u, { className: `size-4 animate-spin` })
                              : (0, scope.W.jsx)(scope.a, { className: `size-4` }),
                          }),
                        (0, scope.W.jsxs)(`button`, {
                          type: `button`,
                          title: `添加账号`,
                          onClick: () => onAddAccount(site.id),
                          className: `aah-academic-button aah-academic-site-add-account inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800`,
                          children: [
                            (0, scope.W.jsx)(scope._, { className: `size-3.5` }),
                            `添加账号`,
                          ],
                        }),
                        onMove &&
                          (0, scope.W.jsxs)(scope.W.Fragment, {
                            children: [
                              (0, scope.W.jsx)(scope.oo, {
                                title: `上移站点`,
                                disabled: !canMoveUp,
                                onClick: () => onMove(site.id, `up`),
                                children: (0, scope.W.jsx)(scope.be, { className: `size-4` }),
                              }),
                              (0, scope.W.jsx)(scope.oo, {
                                title: `下移站点`,
                                disabled: !canMoveDown,
                                onClick: () => onMove(site.id, `down`),
                                children: (0, scope.W.jsx)(scope._e, { className: `size-4` }),
                              }),
                            ],
                          }),
                        (0, scope.W.jsx)(scope.oo, {
                          title: `编辑站点`,
                          onClick: () => onEditSite(site),
                          children: (0, scope.W.jsx)(scope.he, { className: `size-4` }),
                        }),
                        !site.builtin &&
                          (0, scope.W.jsx)(scope.oo, {
                            title: `删除站点`,
                            danger: !0,
                            onClick: () => onRemoveSite(site.id),
                            children: (0, scope.W.jsx)(scope.v, { className: `size-4` }),
                          }),
                      ],
                    }),
                ],
              }),
              failureDiagnosis &&
                !accountsExpanded &&
                (0, scope.W.jsxs)(`div`, {
                  'data-site-diagnosis': failureDiagnosis.code,
                  className: `mt-3 rounded-lg bg-amber-500/[0.07] px-2.5 py-2 ring-1 ring-inset ring-amber-500/20 dark:bg-amber-400/[0.06]`,
                  children: [
                    (0, scope.W.jsx)(`p`, {
                      'data-diagnosis-title': !0,
                      className: `text-[11px] font-semibold text-amber-900 dark:text-amber-100`,
                      children: failureDiagnosis.title,
                    }),
                    (0, scope.W.jsxs)(`p`, {
                      className: `mt-0.5 text-[11px] leading-relaxed text-ink-800/60 dark:text-ink-100/50`,
                      children: [`下一步：`, failureDiagnosis.nextActions[0]],
                    }),
                    (0, scope.W.jsx)(`button`, {
                      type: `button`,
                      onClick: () => setAccountsCollapsed(!1),
                      className: `mt-1 text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400`,
                      children: `展开账号查看完整排查步骤`,
                    }),
                  ],
                }),
              processView &&
                (0, scope.W.jsxs)(`details`, {
                  'data-site-workflow': site.id,
                  'data-workflow-method': processView.mode.id,
                  className: `mt-3 rounded-lg border border-violet-200/60 bg-violet-50/60 p-2.5 dark:border-violet-500/20 dark:bg-violet-950/20`,
                  children: [
                    (0, scope.W.jsxs)(`summary`, {
                      className: `cursor-pointer text-[11px] font-semibold text-violet-800 dark:text-violet-200`,
                      children: processView.title,
                    }),
                    workflowActionNotice &&
                      (0, scope.W.jsx)(`p`, {
                        'data-workflow-action-notice': !0,
                        'aria-live': `polite`,
                        className: `mt-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300`,
                        children: workflowActionNotice,
                      }),
                    workflowActionError &&
                      (0, scope.W.jsx)(`p`, {
                        'data-workflow-action-error': !0,
                        role: `alert`,
                        className: `mt-1 text-[10px] font-medium text-rose-700 dark:text-rose-300`,
                        children: workflowActionError,
                      }),
                    renderSiteProcessView(
                      scope,
                      site.id,
                      processView,
                      selectedProcessStage,
                      setSelectedProcessStage,
                      workflow &&
                        renderRecordedSiteWorkflow(
                          scope,
                          site,
                          site.id,
                          workflow,
                          workflowView,
                          saveMovedWorkflowStep,
                          saveDeletedWorkflowStep,
                          workflowActionPending,
                          removeWholeWorkflow,
                        ),
                    ),
                    renderSiteExceptions(scope, site.id),
                  ],
                }),
              (0, scope.W.jsxs)(`div`, {
                className: `aah-academic-site-progress mt-3 flex items-center gap-3`,
                children: [
                  (0, scope.W.jsx)(`div`, {
                    className: `h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800`,
                    children: (0, scope.W.jsx)(scope.w.span, {
                      className: (0, scope.R)(
                        `block h-full origin-left rounded-full`,
                        (0, scope.lo)(siteStatus),
                      ),
                      initial: !1,
                      animate: { scaleX: completionPercent / 100 },
                    }),
                  }),
                  (0, scope.W.jsxs)(`span`, {
                    className: `text-[11px] font-semibold tabular-nums text-slate-500`,
                    children: [statusCounts.done, `/`, accounts.length],
                  }),
                ],
              }),
              (0, scope.W.jsxs)(`div`, {
                className: `aah-academic-site-counts mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-medium`,
                children: [
                  (0, scope.W.jsx)(scope.so, {
                    icon: (0, scope.W.jsx)(scope.t, {}),
                    label: `完成`,
                    value: statusCounts.done,
                    tone: `text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/40`,
                  }),
                  (0, scope.W.jsx)(scope.so, {
                    icon: (0, scope.W.jsx)(scope.ye, {}),
                    label: `待签`,
                    value: statusCounts.pending,
                    tone: `text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/40`,
                  }),
                  statusCounts.running > 0 &&
                    (0, scope.W.jsx)(scope.so, {
                      icon: (0, scope.W.jsx)(scope.u, { className: `animate-spin` }),
                      label: `执行中`,
                      value: statusCounts.running,
                      tone: `text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-950/40`,
                    }),
                  statusCounts.attention > 0 &&
                    (0, scope.W.jsx)(scope.so, {
                      icon: (0, scope.W.jsx)(scope.g, {}),
                      label: `需处理`,
                      value: statusCounts.attention,
                      tone: `text-cyan-700 bg-cyan-50 dark:text-cyan-300 dark:bg-cyan-950/40`,
                    }),
                  statusCounts.failed > 0 &&
                    (0, scope.W.jsx)(scope.so, {
                      icon: (0, scope.W.jsx)(scope.g, {}),
                      label: `失败`,
                      value: statusCounts.failed,
                      tone: `text-rose-700 bg-rose-50 dark:text-rose-300 dark:bg-rose-950/40`,
                    }),
                  !selectionMode &&
                    accounts.length > 0 &&
                    (0, scope.W.jsxs)(`button`, {
                      type: `button`,
                      title: collapseDisabledReason ?? void 0,
                      'aria-label': `${accountsExpanded ? `收起` : `展开`}账号 ${site.name}`,
                      'aria-expanded': accountsExpanded,
                      disabled: !!collapseDisabledReason,
                      onClick: () => setAccountsCollapsed((collapsed) => !collapsed),
                      className: `aah-academic-site-toggle ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-600 ring-1 ring-slate-200 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-900 dark:hover:text-white`,
                      children: [
                        (0, scope.W.jsx)(scope.w.span, {
                          animate: { rotate: accountsExpanded ? 180 : 0 },
                          className: `block`,
                          children: (0, scope.W.jsx)(scope.b, { className: `size-3` }),
                        }),
                        accountsExpanded ? `收起` : `展开`,
                        ` `,
                        accounts.length,
                        ` 个账号`,
                      ],
                    }),
                ],
              }),
            ],
          }),
          (0, scope.W.jsx)(scope.O, {
            initial: !1,
            children:
              accountsExpanded &&
              (0, scope.W.jsx)(scope.w.div, {
                initial: { height: 0, opacity: 0 },
                animate: { height: `auto`, opacity: 1 },
                exit: { height: 0, opacity: 0 },
                className: `overflow-hidden`,
                children: (0, scope.W.jsxs)(`div`, {
                  className: `aah-academic-site-accounts divide-y divide-slate-100 dark:divide-slate-800`,
                  children: [
                    (0, scope.W.jsx)(scope.O, {
                      mode: `popLayout`,
                      children: accounts.map((account) => {
                        let accountStatus = statusOf(account.id),
                          accountQueued = isQueued(account.id),
                          learningState = learningAccounts?.get(account.id),
                          learningDetails =
                            typeof learningState == `number`
                              ? { eventCount: learningState, kind: `checkin` }
                              : learningState;
                        return (0, scope.W.jsx)(
                          scope.Aa,
                          {
                            account: account,
                            status: accountStatus,
                            result: resultOf(account.id),
                            siteCheckinMethod: checkinMethod,
                            siteName: site.name,
                            quotaPerUnit: site.adapter?.quotaPerUnit,
                            adapterFamily: siteAdapter.family,
                            balance: balanceOf(account.id),
                            balanceRefreshing: refreshingBalanceIds?.has(account.id),
                            onRefreshBalance: onRefreshBalances
                              ? () => onRefreshBalances([account.id])
                              : void 0,
                            liveTask: liveOf(account.id),
                            queued: accountQueued,
                            proxyLabel: (0, scope.P)(account, site, proxies),
                            proxyEndpoint: (0, scope.L)(account, site, proxies),
                            proxies: proxies,
                            proxyUsage: proxyUsage,
                            siteProxyName: proxy?.name,
                            onSetProxy: onSetAccountProxy,
                            onRun: onRun,
                            onReset: onResetAccount,
                            onStop: onStopAccount,
                            onRetry: onRetryAccount,
                            onMarkDone: onMarkAccountDone,
                            onLearn: onLearnAccount,
                            onSetCheckinType: onSetCheckinType,
                            checkinTypeSaving: checkinTypeSaving,
                            checkinTypeEditingDisabled: checkinTypeEditingDisabled,
                            learning: learningDetails,
                            learningNotice: learningNotices?.get(account.id),
                            learnedSteps: learnedSteps?.get(account.id),
                            onCancelLearn: onCancelLearnAccount,
                            onCaptureSession: (0, scope.Ya)(
                              (0, scope.Ja)(account, site).loginMethod,
                            ).sessionCounts
                              ? onCaptureSession
                              : void 0,
                            onEdit: onEditAccount,
                            onRemove: onRemoveAccount,
                            selectionMode: selectionMode,
                            selected: siteSelected || selectedAccountIds.has(account.id),
                            selectionDisabled: siteSelected,
                            onToggleSelect: onToggleAccount,
                          },
                          account.id,
                        );
                      }),
                    }),
                    !accounts.length &&
                      !selectionMode &&
                      (0, scope.W.jsxs)(`button`, {
                        type: `button`,
                        onClick: () => onAddAccount(site.id),
                        className: `aah-academic-site-empty m-3 flex w-[calc(100%-1.5rem)] items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 py-3 text-xs text-slate-500 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700`,
                        children: [
                          (0, scope.W.jsx)(scope._, { className: `size-3.5` }),
                          `添加本站账号`,
                        ],
                      }),
                  ],
                }),
              }),
          }),
        ],
      });
    };
    scope.io = function io(site) {
      return (0, scope.mn)(site)
        ? `登录并确认账号后，执行本站已保存流程.`
        : site.checkin?.method === `none`
          ? `先核对今天是否已签到。本轮登录后出现签到成功提示或总额度增加，才记录签到成功；证据不足时不记成功，队列继续处理下一个账号。`
          : site.checkin?.method === `relogin`
            ? `先退出当前登录，再用本账号登录并确认身份。`
            : site.checkin?.method && site.checkin.method !== `auto`
              ? `登录并确认账号后，使用本站签到方式。`
              : `登录并确认账号后，自动查找签到入口。`;
    };
    scope.ao = function ao({ site: site }) {
      let siteInitial = site.name.trim().slice(0, 1).toUpperCase();
      return (0, scope.W.jsx)(`span`, {
        className: `aah-academic-site-icon grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-sm font-bold text-slate-600 dark:bg-slate-900 dark:text-slate-300`,
        children: (0, scope.W.jsx)(scope.no, {
          site: site,
          className: `size-5 rounded`,
          fallback: siteInitial,
        }),
      });
    };
    scope.oo = function oo({
      title: title,
      onClick: onClick,
      children: children,
      danger: danger = !1,
      disabled: disabled = !1,
    }) {
      return (0, scope.W.jsx)(`button`, {
        type: `button`,
        title: title,
        disabled: disabled,
        onClick: onClick,
        className: (0, scope.R)(
          `grid size-8 place-items-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white`,
          danger &&
            `hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400`,
        ),
        children: children,
      });
    };
    scope.so = function so({ icon: icon, label: label, value: value, tone: tone }) {
      return (0, scope.W.jsxs)(`span`, {
        className: (0, scope.R)(`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5`, tone),
        children: [icon, label, ` `, value],
      });
    };
    scope.co = function co(status) {
      return status === `failed`
        ? `border-rose-200 dark:border-rose-950`
        : status === `attention`
          ? `border-cyan-200 dark:border-cyan-950`
          : status === `running`
            ? `border-blue-200 dark:border-blue-950`
            : `border-slate-200 dark:border-slate-800`;
    };
    scope.lo = function lo(status) {
      return status === `done`
        ? `bg-emerald-500`
        : status === `running`
          ? `bg-blue-500`
          : status === `attention`
            ? `bg-cyan-500`
            : status === `failed`
              ? `bg-rose-500`
              : `bg-amber-400`;
    };
    registerBookmarkImport(scope);
    registerSiteEditor(scope);
    scope.Vl = function Vl({
      value: siteSortMode,
      onChange: onSiteSortChange,
      accountSortMode: accountSortMode,
      onAccountSortChange: onAccountSortChange,
    }) {
      let sortMenuId = (0, scope.G.useId)(),
        sortMenuRef = (0, scope.G.useRef)(null),
        sortButtonRef = (0, scope.G.useRef)(null),
        [sortMenuOpen, setSortMenuOpen] = (0, scope.G.useState)(!1),
        [menuRightOffset, setMenuRightOffset] = (0, scope.G.useState)(0);
      return (
        (0, scope.G.useEffect)(() => {
          if (!sortMenuOpen) return;
          let handleOutsideInteraction = (event) => {
              event.target instanceof Node &&
                !sortMenuRef.current?.contains(event.target) &&
                setSortMenuOpen(!1);
            },
            handleEscape = (event) => {
              event.key === `Escape` && (setSortMenuOpen(!1), sortButtonRef.current?.focus());
            },
            closeMenu = () => setSortMenuOpen(!1);
          return (
            document.addEventListener(`pointerdown`, handleOutsideInteraction),
            document.addEventListener(`focusin`, handleOutsideInteraction),
            document.addEventListener(`keydown`, handleEscape),
            window.addEventListener(`resize`, closeMenu),
            () => {
              (document.removeEventListener(`pointerdown`, handleOutsideInteraction),
                document.removeEventListener(`focusin`, handleOutsideInteraction),
                document.removeEventListener(`keydown`, handleEscape),
                window.removeEventListener(`resize`, closeMenu));
            }
          );
        }, [sortMenuOpen]),
        (0, scope.W.jsxs)(`div`, {
          ref: sortMenuRef,
          className: `relative shrink-0`,
          children: [
            (0, scope.W.jsx)(scope.w.button, {
              ref: sortButtonRef,
              type: `button`,
              'aria-label': `排序设置`,
              'aria-expanded': sortMenuOpen,
              'aria-controls': sortMenuOpen ? sortMenuId : void 0,
              title: `排序设置 · 站点：${scope.Bl.find((sortOption) => sortOption.value === siteSortMode)?.name ?? `已微调`}`,
              onClick: () => {
                let buttonRight = sortButtonRef.current?.getBoundingClientRect().right ?? 0;
                (setMenuRightOffset(
                  Math.min(0, buttonRight - Math.min(224, window.innerWidth - 16) - 8),
                ),
                  setSortMenuOpen((wasOpen) => !wasOpen));
              },
              whileTap: { scale: 0.94 },
              className: (0, scope.R)(
                `grid size-8 place-items-center rounded-md border shadow-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 motion-reduce:transition-none dark:focus-visible:ring-offset-slate-950`,
                sortMenuOpen
                  ? `border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500`
                  : `border-slate-200 bg-white text-slate-500 hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400 dark:hover:text-blue-300`,
              ),
              children: (0, scope.W.jsx)(scope.De, { className: `size-4`, 'aria-hidden': `true` }),
            }),
            sortMenuOpen &&
              (0, scope.W.jsxs)(scope.w.div, {
                id: sortMenuId,
                initial: { opacity: 0, y: -4 },
                animate: { opacity: 1, y: 0 },
                transition: { duration: 0.16 },
                style: { right: menuRightOffset },
                className: `absolute top-full z-50 mt-2 w-56 max-w-[calc(100vw-16px)] rounded-xl border border-slate-200 bg-white p-3 shadow-lg shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/30`,
                children: [
                  (0, scope.W.jsxs)(`div`, {
                    role: `group`,
                    'aria-label': `站点排序`,
                    children: [
                      (0, scope.W.jsx)(`p`, {
                        className: `mb-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300`,
                        children: `站点排序`,
                      }),
                      (0, scope.W.jsx)(`div`, {
                        className: `isolate flex rounded-lg bg-slate-100 p-1 dark:bg-slate-950`,
                        children: scope.Bl.map((sortOption) =>
                          (0, scope.W.jsxs)(
                            scope.w.button,
                            {
                              type: `button`,
                              'aria-label': sortOption.name,
                              'aria-pressed': siteSortMode === sortOption.value,
                              title: sortOption.hint,
                              onClick: () => onSiteSortChange(sortOption.value),
                              whileTap: { scale: 0.96 },
                              className: (0, scope.R)(
                                `relative flex-1 whitespace-nowrap rounded-md px-2 py-1.5 text-[11px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 motion-reduce:transition-none`,
                                siteSortMode === sortOption.value
                                  ? `text-white`
                                  : `text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100`,
                              ),
                              children: [
                                siteSortMode === sortOption.value &&
                                  (0, scope.W.jsx)(scope.w.span, {
                                    layoutId: `${sortMenuId}-selection`,
                                    className: `absolute inset-0 -z-10 rounded-md bg-blue-600 shadow-sm dark:bg-blue-500`,
                                    transition: { type: `spring`, stiffness: 430, damping: 34 },
                                    'aria-hidden': `true`,
                                  }),
                                sortOption.label,
                              ],
                            },
                            sortOption.value,
                          ),
                        ),
                      }),
                      (0, scope.W.jsx)(`p`, {
                        className: `mt-2 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400`,
                        children:
                          siteSortMode === `manual`
                            ? `当前是手动微调后的顺序（可继续用卡片箭头调整）· 选字母排序可恢复`
                            : `中文按拼音，1、2、10 按数值 · 卡片箭头可随时微调`,
                      }),
                    ],
                  }),
                  (0, scope.W.jsx)(`div`, {
                    className: `mt-3 border-t border-slate-100 pt-3 dark:border-slate-800`,
                    children: (0, scope.W.jsx)(scope.zl, {
                      value: accountSortMode,
                      onChange: onAccountSortChange,
                    }),
                  }),
                ],
              }),
          ],
        })
      );
    };
    scope.Wl = function Wl() {
      let [siteSortMode, setSiteSortMode] = (0, scope.G.useState)(scope.Pl),
        storageChangeVersionRef = (0, scope.G.useRef)(0);
      return (
        (0, scope.G.useEffect)(() => {
          let disposed = !1,
            initialChangeVersion = storageChangeVersionRef.current,
            handleStorageChange = (changes, storageArea) => {
              storageArea === `local` &&
                `siteSortMode` in changes &&
                ((storageChangeVersionRef.current += 1),
                setSiteSortMode((0, scope.Fl)(changes[scope.Hl].newValue)));
            };
          return (
            chrome.storage.onChanged.addListener(handleStorageChange),
            chrome.storage.local
              .get(scope.Hl)
              .then((storedValues) => {
                !disposed &&
                  storageChangeVersionRef.current === initialChangeVersion &&
                  setSiteSortMode((0, scope.Fl)(storedValues[scope.Hl]));
              })
              .catch(() => {}),
            () => {
              ((disposed = !0), chrome.storage.onChanged.removeListener(handleStorageChange));
            }
          );
        }, []),
        [
          siteSortMode,
          (0, scope.G.useCallback)((requestedSortMode) => {
            let nextSortMode = (0, scope.Fl)(requestedSortMode);
            ((storageChangeVersionRef.current += 1), setSiteSortMode(nextSortMode));
            let savePromise = scope.Ul.then(() =>
              chrome.storage.local.set({ [scope.Hl]: nextSortMode }),
            );
            return ((scope.Ul = savePromise.catch(() => {})), savePromise);
          }, []),
        ]
      );
    };
    scope.ql = function ql() {
      let [accountSortMode, setAccountSortMode] = (0, scope.G.useState)(scope.Qs),
        storageChangeVersionRef = (0, scope.G.useRef)(0);
      return (
        (0, scope.G.useEffect)(() => {
          let disposed = !1,
            initialChangeVersion = storageChangeVersionRef.current,
            handleStorageChange = (changes, storageArea) => {
              storageArea === `local` &&
                `accountSortMode` in changes &&
                ((storageChangeVersionRef.current += 1),
                setAccountSortMode((0, scope.$s)(changes[scope.Gl].newValue)));
            };
          return (
            chrome.storage.onChanged.addListener(handleStorageChange),
            chrome.storage.local
              .get(scope.Gl)
              .then((storedValues) => {
                !disposed &&
                  storageChangeVersionRef.current === initialChangeVersion &&
                  setAccountSortMode((0, scope.$s)(storedValues[scope.Gl]));
              })
              .catch(() => {}),
            () => {
              ((disposed = !0), chrome.storage.onChanged.removeListener(handleStorageChange));
            }
          );
        }, []),
        [
          accountSortMode,
          (0, scope.G.useCallback)((requestedSortMode) => {
            let nextSortMode = (0, scope.$s)(requestedSortMode);
            ((storageChangeVersionRef.current += 1), setAccountSortMode(nextSortMode));
            let savePromise = scope.Kl.then(() =>
              chrome.storage.local.set({ [scope.Gl]: nextSortMode }),
            );
            return ((scope.Kl = savePromise.catch(() => {})), savePromise);
          }, []),
        ]
      );
    };
    scope.Jl = function Jl({
      icon: icon,
      label: label,
      onClick: onClick,
      primary: primary,
      accent: accent,
      danger: danger,
      compact: compact,
      disabled: disabled,
    }) {
      return (0, scope.W.jsxs)(scope.w.button, {
        whileHover: { scale: disabled ? 1 : 1.04, y: disabled ? 0 : -1 },
        whileTap: { scale: disabled ? 1 : 0.97 },
        type: `button`,
        onClick: onClick,
        disabled: disabled,
        title: label,
        'aria-label': label,
        className: (0, scope.R)(
          `action-btn inline-flex h-9 items-center gap-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40`,
          compact ? `w-9 justify-center px-0` : `px-3`,
          primary &&
            `action-btn-primary bg-mint-600 text-white shadow-lg shadow-mint-600/20 hover:bg-mint-700`,
          accent &&
            `action-btn-accent bg-coral-500 text-white shadow-lg shadow-coral-500/20 hover:bg-coral-600`,
          danger &&
            `action-btn-danger bg-rose-500 text-white shadow-lg shadow-rose-500/20 hover:bg-rose-600`,
          !primary &&
            !accent &&
            !danger &&
            `bg-white text-ink-800 ring-1 ring-black/5 hover:bg-sun-100 dark:bg-white/5 dark:text-ink-100 dark:ring-white/10 dark:hover:bg-white/10`,
        ),
        children: [
          (0, scope.W.jsx)(`span`, { className: `action-btn-energy`, 'aria-hidden': `true` }),
          (0, scope.W.jsx)(`span`, {
            className: `action-btn-icon`,
            'aria-hidden': `true`,
            children: icon,
          }),
          (0, scope.W.jsx)(`span`, {
            className: (0, scope.R)(`action-label relative z-[2]`, compact && `sr-only`),
            children: label,
          }),
        ],
      });
    };
    scope.Yl = function Yl({ onAdd: onAdd, onImport: onImport }) {
      return (0, scope.W.jsxs)(scope.w.div, {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0 },
        className: `flex flex-col items-center justify-center overflow-hidden rounded-lg border border-dashed border-black/10 bg-white px-4 py-10 dark:border-white/10 dark:bg-white/[0.03]`,
        children: [
          (0, scope.W.jsx)(`h3`, { className: `text-sm font-semibold`, children: `还没有站点` }),
          (0, scope.W.jsx)(`p`, {
            className: `mt-1 mb-4 text-xs text-ink-800/50 dark:text-ink-100/40`,
            children: `手动添加一个站点，或从 Chrome 书签中批量导入`,
          }),
          (0, scope.W.jsxs)(`div`, {
            className: `flex flex-wrap items-center justify-center gap-2`,
            children: [
              (0, scope.W.jsxs)(scope.w.button, {
                whileHover: { scale: 1.04 },
                whileTap: { scale: 0.97 },
                type: `button`,
                onClick: onAdd,
                className: `inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-xs font-medium text-white shadow-lg shadow-brand-500/25`,
                children: [(0, scope.W.jsx)(scope.yt, { className: `size-4` }), `添加第一个站点`],
              }),
              (0, scope.W.jsxs)(scope.w.button, {
                whileHover: { scale: 1.04 },
                whileTap: { scale: 0.97 },
                type: `button`,
                onClick: onImport,
                className: `inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-medium text-ink-800 ring-1 ring-black/10 hover:bg-ink-50 dark:bg-white/5 dark:text-ink-100 dark:ring-white/10 dark:hover:bg-white/10`,
                children: [(0, scope.W.jsx)(scope.Ue, { className: `size-4` }), `从书签导入`],
              }),
            ],
          }),
        ],
      });
    };
  },
  initialize(scope, step, modules) {
    switch (step) {
      case 0: {
        scope.Rt = [
          `.semi-modal-close`,
          `.semi-modal-footer button.semi-button-tertiary`,
          `[aria-label="close" i]`,
          `[aria-label*="关闭"]`,
          `.ant-modal-close`,
          `.ant-modal-close-x`,
          `.modal-close`,
          `button.close`,
          `.close-btn`,
          `[data-slot="dialog-close"]`,
          `[data-radix-dialog-close]`,
          `[data-radix-collection-item][aria-label*="Close" i]`,
          `[role="dialog"] > button:has(> svg)`,
          `[role="alertdialog"] > button:has(> svg)`,
          `[role="dialog"] header button:has(> svg)`,
        ];
        break;
      }
      case 1: {
        scope.zt = [
          `input[autocomplete="username"]`,
          `input[autocomplete="email"]`,
          `input[type="email"]`,
          `#username`,
          `#email`,
          `input[name="username"]`,
          `input[name="email"]`,
          `input[placeholder*="用户名"]`,
          `input[placeholder*="账号"]`,
          `input[placeholder*="邮箱"]`,
        ];
        break;
      }
      case 2: {
        scope.Bt = [
          `input[autocomplete="current-password"]`,
          `#password`,
          `input[name="password"]`,
          `input[type="password"]`,
        ];
        break;
      }
      case 3: {
        [
          `button:has(> span:only-child)`,
          `.checkin-btn`,
          `#checkin`,
          `[data-testid="checkin"]`,
        ].join(`, `);
        break;
      }
      case 4: {
        scope.routerTemplates = createRouterTemplates({
          closeModalSelectors: scope.Rt,
          username: scope.zt,
          password: scope.Bt,
        });
        break;
      }
      case 6: {
        scope.Wt = {
          id: `kid1412`,
          label: `1412's API`,
          siteType: scope.V.NEW_API,
          fingerprints: {
            hostnames: [`napi.kid1412.qzz.io`],
            titleWords: [`1412's api`, `kid1412`],
          },
          preset: {
            pointerMode: `trusted`,
            loginMethod: `github`,
            oauthButtonSelector: `text=GitHub`,
            selectors: {
              username: `input[name="username"]`,
              password: `input[name="password"]`,
              submit: `button[type="submit"]`,
            },
            closeModalSelectors: scope.Rt,
            successIndicator: `a[href="/keys"], a[href="/wallet"]`,
            checkin: {
              method: `button`,
              url: `/profile`,
              buttonSelector: `button >> text=立即签到, button >> text=签到`,
              alreadySelector: `button >> text=已签到`,
              successText: [`签到成功`, `今天 +`],
              alreadyText: [`已签到`, `今日已签到`],
            },
            adapter: {
              siteType: scope.V.NEW_API,
              family: scope.N.NEW_API,
              checkinPath: `/profile`,
              checkin: { pathPatterns: [`/profile*`], titleWords: [`每日签到`] },
              quotaPerUnit: 5e5,
            },
          },
        };
        break;
      }
      case 7: {
        scope.Gt = {
          id: `sharedchat`,
          label: `SharedChat 权益领取`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`new.sharedchat.cc`], titleWords: [`sharedchat`, `chatai`] },
          preset: {
            pointerMode: `trusted`,
            loginMethod: `auto`,
            selectors: {
              username: `input[placeholder*="用户名"], input[placeholder*="邮箱"]`,
              password: `input[type="password"]`,
              submit: `button.submit-btn, button >> text=用户登录`,
            },
            closeModalSelectors: scope.Rt,
            successIndicator: `button.refresh-btn, button.invite-entry-button`,
            adapter: {
              siteType: scope.V.NEW_API,
              family: scope.N.NEW_API,
            },
          },
        };
        break;
      }
      case 8: {
        scope.Kt = {
          id: `monkeycode`,
          label: `MonkeyCode`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`monkeycode-ai.com`] },
          preset: {
            selectors: {
              username: scope.zt.join(`, `),
              password: scope.Bt.join(`, `),
              submit: `button[type="submit"]`,
            },
            loginMethod: `auto`,
            closeModalSelectors: scope.Rt,
            adapter: {
              siteType: scope.V.NEW_API,
              family: scope.N.NEW_API,
              quotaPerUnit: 5e5,
            },
          },
        };
        break;
      }
      case 9: {
        scope.qt = {
          id: `futurehub`,
          label: `Future Hub`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`api.futureppo.top`] },
          preset: {
            selectors: {
              username: scope.zt.join(`, `),
              password: scope.Bt.join(`, `),
              submit: `button[type="submit"], button.semi-button-primary`,
            },
            loginMethod: `auto`,
            closeModalSelectors: scope.Rt,
            adapter: {
              siteType: scope.V.NEW_API,
              family: scope.N.NEW_API,
              quotaPerUnit: 5e5,
            },
          },
        };
        break;
      }
      case 11: {
        scope.Yt = {
          selectors: {
            username: `#email`,
            password: `#password`,
            submit: `button[type="submit"], .btn.btn-primary`,
          },
          loginMethod: `form`,
          tokenConfig: {
            storageKey: `auth_token`,
            headerName: `Authorization`,
            headerPrefix: `Bearer `,
            identityEndpoint: `/api/v1/auth/me`,
          },
          closeModalSelectors: scope.Rt,
          checkin: {
            method: `button`,
            url: `/check-in`,
            buttonSelector: `button >> text=立即签到, button >> text=Check in`,
            alreadySelector: `button >> text=今日已签到, button >> text=Already checked in today`,
            successText: [`签到成功`, `Checked in — got`],
            alreadyText: [`今日已签到`, `今天已经签过了`, `Already checked in today`],
          },
          adapter: {
            siteType: scope.V.SUB2API,
            family: scope.N.SUB2API,
            checkinPath: `/check-in`,
            checkin: { pathPatterns: [`/check-in*`], titleWords: [`每日签到`, `daily check-in`] },
            quotaPerUnit: 1,
          },
        };
        break;
      }
      case 12: {
        scope.Xt = {
          id: `linxi`,
          label: `林夕`,
          siteType: scope.V.SUB2API,
          fingerprints: { hostnames: [`k40.shengqainbang.cn`], titleWords: [`林夕`] },
          preset: scope.Yt,
        };
        break;
      }
      case 13: {
        scope.Zt = {
          id: `baibei`,
          label: `百倍`,
          siteType: scope.V.SUB2API,
          fingerprints: { hostnames: [`sub.100xlabs.space`] },
          preset: scope.Yt,
        };
        break;
      }
      case 14: {
        scope.Qt = {
          selectors: {
            username: `input[type="email"], #email, input[name="email"]`,
            password: `#password, input[type="password"]`,
            submit: `button[type="submit"]`,
          },
          loginMethod: `form`,
          tokenConfig: {
            storageKey: `auth_token`,
            headerName: `Authorization`,
            headerPrefix: `Bearer `,
            identityEndpoint: `/api/v1/auth/me`,
          },
          closeModalSelectors: scope.Rt,
          adapter: {
            siteType: scope.V.SUB2API,
            family: scope.N.SUB2API,
            quotaPerUnit: 1,
          },
        };
        break;
      }
      case 15: {
        scope.$t = {
          id: `denxio`,
          label: `登仙公益站`,
          siteType: scope.V.SUB2API,
          fingerprints: {
            hostnames: [`api.denxio.top`],
            titleWords: [`登仙公益站`, `登仙`, `denxio`],
          },
          preset: scope.Qt,
        };
        break;
      }
      case 16: {
        scope.en = {
          pointerMode: `trusted`,
          loginMethod: `form`,
          selectors: {
            username: [
              `input[name="username"]`,
              `input[name="email"]`,
              `input[autocomplete="username"]`,
              `input[autocomplete="email"]`,
              `input[type="email"]`,
              `input[type="text"]`,
            ].join(`, `),
            password: `input[name="password"], input[autocomplete="current-password"], input[type="password"]`,
            submit: `button[type="submit"], input[type="submit"], button >> text=登录`,
          },
          closeModalSelectors: scope.Rt,
          adapter: {
            siteType: scope.V.UNKNOWN,
            family: scope.N.UNSUPPORTED,
          },
        };
        break;
      }
      case 17: {
        scope.tn = {
          id: `linux-sb`,
          label: `Linux.SB`,
          siteType: scope.V.UNKNOWN,
          fingerprints: { hostnames: [`linux.sb`] },
          preset: scope.en,
        };
        break;
      }
      case 18: {
        scope.J = {
          id: `new-api-next`,
          label: `已识别 new-api 中转站（新版界面）`,
          siteType: scope.V.NEW_API,
          fingerprints: {
            hostnames: [
              `gy.leyanshi.me`,
              `kapibala.asia`,
              `nova.vcrauo.com`,
              `api.gemai.cc`,
              `seekai.cc`,
              `htai91.com`,
            ],
          },
          preset: {
            pointerMode: `trusted`,
            loginMethod: `auto`,
            selectors: {
              username: `input[name="username"]`,
              password: `input[name="password"]`,
              submit: `button[type="submit"], button >> text=登录, button >> text=Sign in`,
            },
            closeModalSelectors: scope.Rt,
            successIndicator: `a[href="/keys"], a[href="/wallet"]`,
            adapter: {
              siteType: scope.V.NEW_API,
              family: scope.N.NEW_API,
              quotaPerUnit: 5e5,
            },
          },
        };
        break;
      }
      case 19: {
        scope.nn = scope.J.preset;
        break;
      }
      case 20: {
        scope.rn = {
          ...scope.J.preset,
          selectors: { ...scope.J.preset.selectors },
          closeModalSelectors: [...scope.J.preset.closeModalSelectors],
          oauthButtonSelector: `text=GitHub`,
          adapter: { ...scope.J.preset.adapter },
        };
        break;
      }
      case 21: {
        scope.an = {
          id: `tabiai`,
          label: `TaBiAI`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`tabitoken.com`], titleWords: [`tabiai`, `tabitoken`] },
          preset: scope.rn,
        };
        break;
      }
      case 22: {
        scope.on = {
          pointerMode: `trusted`,
          loginMethod: `auto`,
          selectors: {
            username: `input[name="username"]`,
            password: `input[name="password"]`,
            submit: `button[type="submit"], button >> text=登录, button >> text=Sign in`,
          },
          successIndicator: `a[href="/keys"], a[href="/wallet"], text=浮梦引光, a[href="/lottery"]`,
          closeModalSelectors: scope.Rt,
          adapter: {
            siteType: scope.V.NEW_API,
            family: scope.N.NEW_API,
            quotaPerUnit: 5e5,
          },
          authBootstrap: { endpoint: `/api/user/auth/refresh` },
        };
        break;
      }
      case 23: {
        scope.sn = {
          id: `leilei`,
          label: `一梦五千年`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`fapi.leileihog.top`] },
          preset: scope.on,
        };
        break;
      }
      case 24: {
        scope.cn = {
          selectors: {
            username: scope.zt.join(`, `),
            password: scope.Bt.join(`, `),
            submit: `button[type="submit"], button.semi-button-primary`,
          },
          pointerMode: `trusted`,
          loginMethod: `auto`,
          closeModalSelectors: scope.Rt,
          adapter: {
            siteType: scope.V.NEW_API,
            family: scope.N.NEW_API,
            quotaPerUnit: 5e5,
          },
        };
        break;
      }
      case 25: {
        scope.ln = {
          id: `vsllm`,
          label: `VSLLM`,
          siteType: scope.V.NEW_API,
          fingerprints: { hostnames: [`vsllm.com`] },
          preset: scope.cn,
        };
        break;
      }
      case 26: {
        scope.un = {
          pointerMode: `trusted`,
          loginMethod: `form`,
          selectors: {
            username: `input[type="email"], input[name="email"], input[id="email"], input[autocomplete="email"], input[autocomplete="username"]`,
            password: `input[type="password"], input[name="password"], input[autocomplete="current-password"], #password`,
            submit: `button[type="submit"], input[type="submit"], button >> text=登录`,
          },
          preLoginClickSelector: [
            `header a[href="/login"]`,
            `nav a[href="/login"]`,
            `a[href="/login"]`,
            `header button >> text=登录`,
            `nav button >> text=登录`,
            `header a >> text=登录`,
            `nav a >> text=登录`,
          ].join(`, `),
          closeModalSelectors: scope.Rt,
          adapter: {
            siteType: scope.V.UNKNOWN,
            family: scope.N.UNSUPPORTED,
            quotaPerUnit: 1,
          },
        };
        break;
      }
      case 27: {
        scope.dn = [
          scope.routerTemplates.agentRouter,
          scope.Wt,
          scope.Gt,
          scope.Kt,
          scope.qt,
          scope.routerTemplates.anyRouter,
          scope.Xt,
          scope.Zt,
          scope.$t,
          scope.tn,
          scope.an,
          scope.sn,
          scope.J,
          scope.ln,
          {
            id: `hvoy`,
            label: `Hvoy AI`,
            siteType: scope.V.UNKNOWN,
            fingerprints: { hostnames: [`www.hvoy.ai`] },
            preset: scope.un,
          },
          {
            id: `sub2api`,
            label: `Sub2API 系`,
            siteType: scope.V.SUB2API,
            fingerprints: {
              titleWords: [`sub2api`],
              selectors: [`#email + *, input#email`],
              endpoint: {
                path: `/api/v1/auth/me`,
                match: (response) => (0, scope.Vt)(response) && typeof response.code == `string`,
              },
            },
            preset: {
              selectors: {
                username: `#email`,
                password: `#password`,
                submit: `button[type="submit"], .btn.btn-primary`,
              },
              loginMethod: `token`,
              tokenConfig: {
                storageKey: `auth_token`,
                headerName: `Authorization`,
                headerPrefix: `Bearer `,
                identityEndpoint: `/api/v1/auth/me`,
              },
              closeModalSelectors: scope.Rt,
              adapter: {
                siteType: scope.V.SUB2API,
                family: scope.N.SUB2API,
                quotaPerUnit: 1,
              },
            },
          },
          {
            id: `new-api`,
            label: `new-api / one-api 系`,
            siteType: scope.V.NEW_API,
            fingerprints: {
              titleWords: [`new-api`, `one-api`, `veloera`, `voapi`],
              selectors: [`.semi-modal-close`, `.semi-button`, `#username`],
              endpoint: {
                path: `/api/user/self`,
                match: (response) => (0, scope.Vt)(response) && response.success === !1,
              },
            },
            preset: {
              selectors: {
                username: `#username`,
                password: `#password`,
                submit: `button[type="submit"]`,
              },
              loginMethod: `auto`,
              closeModalSelectors: scope.Rt,
              successIndicator: `a[href="/console/token"], a[href="/console/topup"]`,
              adapter: {
                siteType: scope.V.NEW_API,
                family: scope.N.NEW_API,
                quotaPerUnit: 5e5,
              },
            },
          },
        ];
        break;
      }
      case 28: {
        scope.pn = [];
        break;
      }
      case 29: {
        scope.Yr = `www.hvoy.ai`;
        break;
      }
      case 30: {
        scope.ti = `fapi.leileihog.top`;
        break;
      }
      case 31: {
        scope.li = new Set(
          (scope.J.fingerprints.hostnames ?? []).map((hostname) => hostname.toLowerCase()),
        );
        break;
      }
      case 32: {
        scope.Si = `button.refresh-btn, button.invite-entry-button, button.el-button--primary.el-button--large`;
        break;
      }
      case 33: {
        scope.Ci = `button.refresh-btn, button.invite-entry-button`;
        break;
      }
      case 34: {
        scope.$ = `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`;
        break;
      }
      case 35: {
        scope.fo = `w-full rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-brand-500/25 transition-colors hover:bg-brand-600 disabled:opacity-40 disabled:shadow-none`;
        break;
      }
      case 36: {
        scope.po = { bookmark_bar: `书签栏`, other: `其他书签`, synced: `移动设备书签` };
        break;
      }
      case 37: {
        scope.Po = [
          { value: `form`, label: `站点账号密码`, description: `填站点用户名密码并提交，最常见` },
          {
            value: `github`,
            label: `GitHub 账号密码`,
            description: `点站点 OAuth 按钮，跳到 GitHub 后自动填 GitHub 账密`,
          },
          {
            value: `oauth`,
            label: `第三方授权登录`,
            description: `在提供方页面完成授权；添加账号时选择本站检测到的具体入口`,
          },
          {
            value: `passkey`,
            label: `Passkey / 通行密钥`,
            description: `在浏览器或系统提示中确认登录`,
          },
          {
            value: `manual`,
            label: `验证码 / 页面登录`,
            description: `在站点页面完成验证码或扫码，并核验本站账号身份`,
          },
        ];
        break;
      }
      case 38: {
        scope.Fo = {
          form: `站点账号密码`,
          github: `GitHub 账号密码`,
          passkey: `Passkey 登录`,
          oauth: `其他 OAuth 授权`,
          manual: `验证码 / 页面登录`,
          token: `API 通行令牌`,
          auto: `自动检测`,
        };
        break;
      }
      case 39: {
        scope.Lo = { storageKey: ``, headerName: `Authorization`, headerPrefix: `Bearer ` };
        break;
      }
      case 40: {
        scope.Bl = [
          {
            value: `name-asc`,
            label: `A → Z`,
            name: `名称 A→Z`,
            hint: `中文按全拼与字母混排；1、2、10 按数值排列`,
          },
          {
            value: `name-desc`,
            label: `Z → A`,
            name: `名称 Z→A`,
            hint: `按名称降序；一、壹等汉字按拼音，不当数字`,
          },
        ];
        break;
      }
      case 41: {
        scope.Hl = `siteSortMode`;
        break;
      }
      case 42: {
        scope.Ul = Promise.resolve();
        break;
      }
      case 43: {
        scope.Gl = `accountSortMode`;
        break;
      }
      case 44: {
        scope.Kl = Promise.resolve();
        break;
      }
    }
  },
  storeProperties: {
    store_Li_moveSite(scope) {
      return {
        async moveSite(siteId, direction, orderedIds) {
          return (0, scope.X)(async () => {
            let savedSites = await scope.z.get(scope.M.sites, []),
              unsavedBuiltinSites = scope.pn.filter(
                (builtinSite) => !savedSites.some((savedSite) => savedSite.id === builtinSite.id),
              ),
              sites = [...savedSites, ...unsavedBuiltinSites],
              orderedSites;
            if (orderedIds?.length) {
              let orderBySiteId = new Map();
              for (let [orderIndex, orderedSiteId] of orderedIds.entries())
                orderBySiteId.has(orderedSiteId) || orderBySiteId.set(orderedSiteId, orderIndex);
              orderedSites = sites
                .map((site, siteIndex) => ({
                  site: site,
                  key: orderBySiteId.get(site.id) ?? orderedIds.length + siteIndex,
                }))
                .sort((leftEntry, rightEntry) => leftEntry.key - rightEntry.key)
                .map(({ site: site }) => site);
            } else {
              orderedSites = sites
                .map((site, siteIndex) => ({ ...site, sortOrder: site.sortOrder ?? siteIndex }))
                .sort(
                  (leftSite, rightSite) =>
                    leftSite.sortOrder - rightSite.sortOrder ||
                    leftSite.name.localeCompare(rightSite.name),
                );
              let siteIndex = orderedSites.findIndex((site) => site.id === siteId),
                targetIndex = direction === `up` ? siteIndex - 1 : siteIndex + 1;
              if (siteIndex < 0 || targetIndex < 0 || targetIndex >= orderedSites.length) return;
              [orderedSites[siteIndex], orderedSites[targetIndex]] = [
                orderedSites[targetIndex],
                orderedSites[siteIndex],
              ];
            }
            await scope.z.set(
              scope.M.sites,
              orderedSites.map((site, sortOrder) => ({ ...site, sortOrder: sortOrder })),
            );
          });
        },
      };
    },
    store_Li_addSite(scope) {
      return {
        addSite(input) {
          return (0, scope.X)(async () => {
            const siteInput = newSiteWithDefaults(input, scope.routerTemplates);
            (0, scope.or)(siteInput);
            let [savedSites, proxies] = await Promise.all([
              scope.z.get(scope.M.sites, []),
              scope.z.get(scope.M.proxies, []),
            ]);
            ((0, scope.Fi)(siteInput.proxyId, (0, scope.Ni)(proxies)),
              await scope.z.set(
                scope.M.sites,
                savedSites.concat({ ...siteInput, id: (0, scope.Ft)(`site`) }),
              ));
          });
        },
      };
    },
    store_Li_addSites(scope) {
      return {
        addSites(inputs, knownLoginUrls, preserveDuplicates = !1) {
          return (0, scope.X)(async () => {
            const siteInputs = inputs.map((input) =>
              newSiteWithDefaults(input, scope.routerTemplates),
            );
            siteInputs.forEach(scope.or);
            let [savedSites, proxies] = await Promise.all([
                scope.z.get(scope.M.sites, []),
                scope.z.get(scope.M.proxies, []),
              ]),
              availableProxyIds = (0, scope.Ni)(proxies),
              existingLoginUrls = importLoginUrls(knownLoginUrls, savedSites);
            let addedSites = [];
            for (let siteInput of siteInputs) {
              let loginUrl = siteInput.loginUrl.trim();
              !loginUrl ||
                (!preserveDuplicates && existingLoginUrls.has(loginUrl)) ||
                (siteInput.proxyId && !availableProxyIds.has(siteInput.proxyId)) ||
                (existingLoginUrls.add(loginUrl),
                addedSites.push({ ...siteInput, id: (0, scope.Ft)(`site`) }));
            }
            return (
              addedSites.length &&
                (await scope.z.set(scope.M.sites, savedSites.concat(addedSites))),
              addedSites.length
            );
          });
        },
      };
    },
    store_Li_updateSite(scope) {
      return {
        updateSite(siteId, changes) {
          return (0, scope.X)(async () => {
            const patch = siteLoginPatch(changes),
              replacesCheckin = `checkin` in patch;
            if (replacesCheckin) patch.checkinConfigured = !0;
            let [savedSites, proxies] = await Promise.all([
                scope.z.get(scope.M.sites, []),
                scope.z.get(scope.M.proxies, []),
              ]),
              builtinSite = scope.pn.find((site) => site.id === siteId),
              currentSite = savedSites.find((site) => site.id === siteId) ?? builtinSite;
            `proxyId` in patch &&
              patch.proxyId !== currentSite?.proxyId &&
              (0, scope.Fi)(patch.proxyId, (0, scope.Ni)(proxies));
            let siteFound = !1,
              updatedSites = savedSites.map((site) => {
                if (site.id !== siteId) return site;
                siteFound = !0;
                let updatedSite = { ...site, ...patch, ...(builtinSite ? { builtin: !0 } : {}) };
                if (replacesCheckin) updatedSite = clearSiteAdapterCheckin(updatedSite);
                return ((0, scope.or)(updatedSite), updatedSite);
              });
            if (!siteFound && builtinSite) {
              let updatedSite = { ...builtinSite, ...patch, builtin: !0 };
              if (replacesCheckin) updatedSite = clearSiteAdapterCheckin(updatedSite);
              ((0, scope.or)(updatedSite), updatedSites.push(updatedSite));
            }
            await scope.z.set(scope.M.sites, updatedSites);
          });
        },
      };
    },
    store_Ui_addSite(scope, setState, getState) {
      return {
        async addSite(siteInput) {
          (await (0, scope.Vi)({ action: `add-site`, input: siteInput }), await getState().load());
        },
      };
    },
    store_Ui_addSites(scope, setState, getState) {
      return {
        async addSites(siteInputs, preserveDuplicates = !1) {
          siteInputs.length !== 0 &&
            (
              await (0, scope.Vi)({
                action: `add-sites`,
                inputs: siteInputs,
                preserveDuplicates: preserveDuplicates,
              })
            ).added &&
            (await getState().load());
        },
      };
    },
    store_Ui_updateSite(scope, setState, getState) {
      return {
        async updateSite(siteId, patch) {
          (await (0, scope.Vi)({ action: `update-site`, siteId: siteId, patch: patch }),
            await getState().load());
        },
      };
    },
    store_Ui_moveSite(scope, setState, getState) {
      return {
        async moveSite(siteId, direction, orderedIds) {
          (await (0, scope.Vi)({
            action: `move-site`,
            siteId: siteId,
            direction: direction,
            orderedIds: orderedIds,
          }),
            await getState().load());
        },
      };
    },
    store_Ui_removeSite(scope, setState, getState) {
      return {
        async removeSite(siteId) {
          await getState().removeMany([siteId], []);
        },
      };
    },
  },
});

export function saveSiteConfiguration(input, siteId) {
  const actions = appRuntime.scope.Ui.getState();
  return siteId ? actions.updateSite(siteId, input) : actions.addSite(input);
}
export function importSiteBatch(inputs, preserveDuplicates = false) {
  return appRuntime.scope.Ui.getState().addSites(inputs, preserveDuplicates);
}
