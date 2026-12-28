import { readIdentitySource } from '../../shared/account-identity.js';
import { resolveSiteLogout } from './checkin-presets.js';
import { formatSiteFlowUrl, readSavedWorkflowPages } from './workflow-pages.js';

function readSiteCheckinMode(site, checkinPage, stepCount) {
  const checkin = site.checkin ?? {};
  const routeStepDetail = stepCount ? `${stepCount} 步` : `按学习路线`;
  switch (checkin.method) {
    case `none`:
      return {
        id: `login-as-checkin`,
        label: `登录即签到`,
        action: `登录即签到`,
        url: formatSiteFlowUrl(site, checkinPage, '当前页'),
        note: `已有登录不等于本轮成功`,
        result: `今日状态 / 额度增长`,
        steps: [
          {
            label: `读取今日状态`,
            detail: `页面明确显示今日已完成时，直接交给结果判断。`,
          },
          {
            label: `确认本轮登录`,
            detail: `页面未完成时，不寻找签到按钮，只接受本轮实际登录。`,
          },
          {
            label: `读取本轮证据`,
            detail: `检查新出现的成功提示，或登录前后总额度是否增加。`,
          },
        ],
      };
    case `workflow`:
      return {
        id: `workflow`,
        label: `学习流程`,
        action: `按学习步骤签到`,
        url: formatSiteFlowUrl(site, checkinPage, '未记录'),
        note: routeStepDetail,
        result: `提示 / 额度变化`,
        steps: [
          {
            label: `进入身份页`,
            detail: `按保存的页面路线开始访问，并先完成个人信息识别。`,
          },
          {
            label: `按页执行动作`,
            detail: `只执行当前访问页面对应的动作；路线和动作显示在下方。`,
          },
          {
            label: `完成动作后停止点击`,
            detail: `把本轮成功提示和余额变化交给结果判断。`,
          },
        ],
      };
    case `button`:
      return {
        id: `button`,
        label: `按钮签到`,
        action: `点击签到按钮`,
        url: formatSiteFlowUrl(site, checkin.url, `自动查找`),
        note: `已签到则不再点击`,
        result: `提示 / 额度变化`,
        steps: [
          {
            label: `读取今日状态`,
            detail: `页面明确显示今日已签到时，不点击按钮。`,
          },
          {
            label: `保存点击前余额`,
            detail: `未完成时记录本轮金额基线。`,
          },
          {
            label: `点击签到按钮一次`,
            detail: `提交后等待新的今日状态、成功提示或余额变化。`,
          },
        ],
      };
    case `relogin`:
      return {
        id: `relogin`,
        label: `退出再登录`,
        action: `退出并再次登录`,
        url: formatSiteFlowUrl(site, site.loginUrl, `登录页`),
        note: `第二次登录`,
        result: `重登结果 / 奖励`,
        steps: [],
      };
    case `api`:
      return {
        id: `api`,
        label: `接口签到`,
        action: `调用签到接口`,
        url: formatSiteFlowUrl(site, checkin.apiUrl, `接口未配置`),
        note: `只提交一次`,
        result: `响应 / 额度变化`,
        steps: [
          {
            label: `保存本轮提交标记`,
            detail: `确保请求发出后不会重复提交。`,
          },
          {
            label: `调用签到接口一次`,
            detail: `只请求本站配置的同源接口。`,
          },
          {
            label: `读取响应和金额`,
            detail: `响应不明时结合额度变化判断，不再次请求。`,
          },
        ],
      };
    case `claim`:
      return {
        id: `claim`,
        label: `领取式签到`,
        action: `领取并提交`,
        url: formatSiteFlowUrl(site, checkin.url, `领取页未配置`),
        note: `已领取不重复提交`,
        result: `奖励 / 额度变化`,
        steps: [
          {
            label: `打开领取入口`,
            detail: `进入当前领取页面并读取是否已领取。`,
          },
          {
            label: `填写并提交领取`,
            detail: `按本站保存的领取规则操作一次，不展示填写值。`,
          },
          {
            label: `读取奖励到账`,
            detail: `已领取或权益已生效时不再提交。`,
          },
        ],
      };
    case `auto`:
    case undefined:
      return {
        id: `auto`,
        label: `自动识别`,
        action: `自动查找签到`,
        url: formatSiteFlowUrl(site, checkin.url, `自动查找`),
        note: `不回放旧学习步骤`,
        result: `提示 / 额度变化`,
        steps: [
          {
            label: `读取今日状态`,
            detail: `先确认页面是否已经显示今日完成。`,
          },
          {
            label: `查找签到入口`,
            detail: `按当前页面和本站适配方式查找，不回放旧学习步骤。`,
          },
          {
            label: `提交一次并等待结果`,
            detail: `找到按钮则点击一次；找到适配接口则调用一次。`,
          },
        ],
      };
    default:
      return {
        id: `unsupported`,
        label: `方式未识别`,
        action: `无法执行`,
        url: `签到方式未配置`,
        note: `需要修正站点设置`,
        result: `不记录结果`,
        steps: [
          {
            label: `读取签到方式`,
            detail: `当前方式无法执行，直接说明配置问题并停止当前账号。`,
          },
        ],
      };
  }
}

export function createSiteProcessView(site, workflow, stepCount) {
  const pages = readSavedWorkflowPages(site);
  const mode = readSiteCheckinMode(site, pages.checkin, stepCount);
  const loginPath = formatSiteFlowUrl(site, site.loginUrl, `登录页`);
  const identitySource = readIdentitySource(site);
  const identityUrls = [];
  const endpoint = identitySource?.endpoint ?? site.tokenConfig?.identityEndpoint;
  if (endpoint)
    identityUrls.push({
      id: `endpoint`,
      label: `身份接口`,
      url: formatSiteFlowUrl(site, endpoint, `接口地址未记录`),
    });
  const identityPath = formatSiteFlowUrl(
    site,
    pages.profile,
    workflow || endpoint ? '未记录' : '当前页',
  );
  if (pages.profile) identityUrls.push({ id: 'page', label: '身份页', url: identityPath });
  const reloginMode = mode.id === `relogin`;
  const logout = resolveSiteLogout(site);
  const logoutTarget = {
    api: formatSiteFlowUrl(site, logout.settings.logoutApiUrl, '退出接口'),
    button: '退出按钮',
    browser: '本站登录信息',
  }[logout.method];
  const title = workflow
    ? `本站流程 · ${mode.label} · ${workflow.route?.length ?? 0} 页 / ${stepCount} 步`
    : `本站流程 · ${mode.label}`;
  return {
    mode,
    title,
    loginPath,
    identityPath,
    identityUrls,
    pages,
    logoutTarget,
    logoutMethod: logout.method,
    reloginMode,
  };
}

function createWorkflowStageDomId(siteId, suffix) {
  return `site-workflow-${encodeURIComponent(siteId)}-${suffix}`;
}

function renderWorkflowBranchLine(scope, id, condition, outcome, operations) {
  return (0, scope.W.jsxs)(`div`, {
    'data-workflow-branch-line': id,
    className: `relative ml-1 border-l-2 border-violet-200/70 pl-2 dark:border-violet-500/25`,
    children: [
      (0, scope.W.jsx)(`p`, {
        className: `text-[10px] font-medium text-slate-700 dark:text-slate-200`,
        children: condition,
      }),
      (0, scope.W.jsxs)(`p`, {
        className: `mt-0.5 flex items-baseline gap-1 text-[10px] text-slate-600 dark:text-slate-300`,
        children: [
          (0, scope.W.jsx)(`span`, {
            'aria-hidden': `true`,
            className: `shrink-0 text-violet-500 dark:text-violet-300`,
            children: `→`,
          }),
          (0, scope.W.jsx)(`span`, {
            className: `min-w-0 flex-1`,
            children: outcome,
          }),
        ],
      }),
      renderWorkflowOperations(scope, id, operations),
    ],
  });
}

function renderWorkflowUrl(scope, id, value) {
  return (0, scope.W.jsx)(`code`, {
    key: id,
    'data-workflow-layer-url': id,
    title: value,
    className: `max-w-full truncate rounded bg-violet-100/70 px-1.5 py-0.5 text-[9px] text-violet-700 dark:bg-violet-950/50 dark:text-violet-300`,
    children: value,
  });
}

function renderWorkflowOperations(scope, groupId, operations) {
  return (0, scope.W.jsx)(`ol`, {
    'data-workflow-operation-group': groupId,
    className: `mt-1 space-y-1 border-l border-violet-200/70 pl-2 dark:border-violet-500/20`,
    children: operations.map((operation, index) => {
      const label = typeof operation == `string` ? operation : operation.label;
      return (0, scope.W.jsxs)(
        `li`,
        {
          'data-workflow-operation': index,
          'data-workflow-relogin-step': operation.id,
          className: `flex items-start gap-1 text-[10px] leading-relaxed text-slate-600 dark:text-slate-300`,
          children: [
            (0, scope.W.jsx)(`span`, {
              className: `mt-0.5 grid size-3.5 shrink-0 place-items-center rounded-full bg-violet-100 text-[8px] font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300`,
              children: index + 1,
            }),
            (0, scope.W.jsxs)(`span`, {
              className: `min-w-0 flex-1`,
              children: [
                label,
                operation.url && ` · `,
                operation.url && renderWorkflowUrl(scope, `${groupId}-${index}`, operation.url),
                operation.detail &&
                  (0, scope.W.jsx)(`span`, {
                    className: `mt-0.5 block text-slate-500 dark:text-slate-400`,
                    children: operation.detail,
                  }),
              ],
            }),
          ],
        },
        index,
      );
    }),
  });
}

function renderReloginWorkflowBranch(scope, processView) {
  const reloginSteps = [
    {
      id: `balance`,
      label: `记录退出前余额`,
      detail: `读取当前账号余额并保存为退出前基线。`,
    },
    {
      id: `logout`,
      label: `退出`,
      url: processView.logoutTarget,
      detail: `调用配置的退出接口或点击退出按钮。`,
    },
    {
      id: `login-again`,
      label: `再次登录`,
      url: processView.loginPath,
      detail: `使用本账号保存的登录方式完成第二次登录。`,
    },
    {
      id: `identity-again`,
      label: `再次识别`,
      url: processView.identityPath,
      detail: `连续核对当前账号仍是目标账号。`,
    },
  ];
  return scope.W.jsx('div', {
    'data-workflow-relogin-branch': true,
    children: renderWorkflowOperations(scope, 'checkin-relogin', reloginSteps),
  });
}

function renderCheckinStage(scope, processView, recordedCheckinActions) {
  const { mode, reloginMode } = processView;
  return scope.W.jsxs('div', {
    'data-workflow-checkin-branch': mode.id,
    children: [
      scope.W.jsxs('p', {
        children: [
          scope.W.jsx('strong', { children: '签到方式 · ' + mode.label }),
          ' ',
          renderWorkflowUrl(scope, 'checkin', mode.url),
        ],
      }),
      !reloginMode && scope.W.jsx('p', { children: mode.action + ' · ' + mode.note }),
      reloginMode
        ? renderReloginWorkflowBranch(scope, processView)
        : renderWorkflowOperations(scope, 'checkin-' + mode.id, mode.steps),
      !reloginMode && recordedCheckinActions,
    ],
  });
}

function renderLoginStage(scope, process) {
  return scope.W.jsxs('div', {
    className: 'space-y-2',
    children: [
      scope.W.jsxs('p', {
        children: ['本站登录入口 ', renderWorkflowUrl(scope, 'login', process.loginPath)],
      }),
      renderWorkflowBranchLine(
        scope,
        'need-login',
        '显示登录页或登录已失效',
        '确认登录成功后，打开个人资料页核对账号',
        [
          '按账号设置选择登录方式。自动模式会读取页面上可用的入口。',
          '使用本账号登录。第三方授权完成后，等待回到本站。',
          '需要本人验证且无法继续时，记录原因并处理下一个账号。',
        ],
      ),
      renderWorkflowBranchLine(scope, 'reuse-session', '已有账号登录', '跳过登录，先核对当前账号', [
        '即使看见头像或控制台，也要读取个人信息后再决定是否换号。',
      ]),
      renderWorkflowBranchLine(scope, 'uncertain', '登录状态不明', '等待页面确认登录状态', [
        ...(process.pages.profile
          ? [
              '接口超时、缺少会话 Token、未读到账号字段或只看到账号区域时，打开已保存的个人信息页核对账号。',
            ]
          : []),
        '仍不能确认时，停止当前账号并记录原因。',
      ]),
    ],
  });
}

function renderIdentityStage(scope, process) {
  return scope.W.jsxs('div', {
    className: 'space-y-2',
    children: [
      scope.W.jsxs('p', {
        children: [
          '身份来源 ',
          process.identityUrls.length
            ? process.identityUrls.flatMap((source) => [
                source.label + ' ',
                renderWorkflowUrl(scope, source.id, source.url),
                ' ',
              ])
            : renderWorkflowUrl(scope, 'identity', '当前页'),
        ],
      }),
      renderWorkflowBranchLine(scope, 'identity-match', '当前就是目标账号', '直接进入签到', [
        '用户 ID、完整登录名或邮箱任一项核对通过即可。',
        '先核对网页显示的账号。信息不足时再查本站接口，必要时在本地识别资料页截图。',
      ]),
      renderWorkflowBranchLine(
        scope,
        'identity-mismatch',
        '提交前确认当前是其他账号',
        '能自动切换时，退出旧账号 → 登录目标账号 → 再次识别',
        [
          '切换需要本人操作时，保留原账号登录，停止本次任务。',
          '切换后仍不能确认目标账号时，不执行签到。',
        ],
      ),
      renderWorkflowBranchLine(
        scope,
        'identity-first',
        '首次使用，尚未确认身份',
        '用本账号登录并核对资料',
        ['确认登录凭据和个人资料属于同一账号，再保存本账号的身份。'],
      ),
      renderWorkflowBranchLine(
        scope,
        'identity-conflict',
        '资料冲突或提交后换号',
        '停止当前账号，保留原绑定',
        ['不把其他账号的余额和奖励记到本账号，也不退出其他账号。'],
      ),
    ],
  });
}

function renderBalanceStage(scope, process) {
  const loginOnly = process.mode.id === 'login-as-checkin';
  const comparison = process.reloginMode
    ? '比较退出前与第二次登录后的总额度'
    : loginOnly
      ? '比较本轮登录前后的总额度'
      : '比较签到前后的总额度';
  const confirmed = process.reloginMode
    ? '第二次登录后身份一致，记为重登完成。奖励另行核对。'
    : loginOnly
      ? '今日已完成，或本轮登录后出现成功提示或总额度增加，才记为成功。'
      : '本站明确提示成功或今日已完成，记录本次结果。';
  return scope.W.jsxs('div', {
    className: 'space-y-2',
    children: [
      renderWorkflowBranchLine(scope, 'result-reward', comparison, '总额度 = 剩余额度 + 已用额度', [
        '优先读取网页显示的余额。页面没有可用金额时，再按本站配置查询。',
        '只比较同一账号的金额。使用额度导致余额下降时，不把消费算成奖励。',
        '结合本轮奖励提示和今天新增的签到记录，保存可确认的奖励。',
      ]),
      renderWorkflowBranchLine(scope, 'result-confirmed', '判断签到结果', confirmed, [
        '已确认完成但无法核对金额时，显示“金额未知”。',
        '没有完成或到账证据时，不记成功。提交后不重复操作。',
      ]),
    ],
  });
}

function renderLogoutStage(scope, process) {
  const action = {
    api: '调用本站退出接口。',
    button: '打开本站配置的退出入口，点击退出按钮。',
    browser:
      '优先点击页面上的退出登录按钮。没有明确按钮时，清除本站 Cookie 和浏览器保存的本站登录信息。',
  }[process.logoutMethod];
  return scope.W.jsxs('div', {
    className: 'space-y-2',
    children: [
      renderWorkflowBranchLine(
        scope,
        'final-logout',
        '每个账号结束后',
        process.reloginMode
          ? '金额对比结束后，再退出第二次登录的账号'
          : '记录本次结果，退出本站账号',
        [
          '只退出本次核对过的账号。发现换号或无法确认身份时，不退出当前账号。',
          { label: action, url: process.logoutTarget },
          '看到登录入口后，确认已退出。关闭任务页，继续下一个账号。',
        ],
      ),
      renderWorkflowBranchLine(
        scope,
        'logout-failed',
        '退出失败或无法确认',
        '保留签到结果，单独记录退出原因',
        ['队列继续处理下一个账号。请在本站检查登录状态，无需重签。'],
      ),
    ],
  });
}

const siteWorkflowStages = [
  { id: 'login', label: '登录', render: renderLoginStage },
  { id: 'identity', label: '个人信息识别', render: renderIdentityStage },
  { id: 'checkin', label: '签到', render: renderCheckinStage },
  { id: 'result', label: '金额对比', render: renderBalanceStage },
  { id: 'logout', label: '退出', render: renderLogoutStage },
];

function renderWorkflowEntries(scope, onSelectStage) {
  return scope.W.jsxs('div', {
    'data-workflow-entries': true,
    children: [
      scope.W.jsx('span', { children: '打开网站时' }),
      ...[
        ['login', '显示登录页 → 登录'],
        ['identity', '已有账号登录 → 个人信息识别'],
      ].map(([stage, description]) =>
        scope.W.jsx(
          'button',
          {
            type: 'button',
            'data-workflow-entry': stage,
            onClick: () => onSelectStage(stage),
            children: description,
          },
          stage,
        ),
      ),
    ],
  });
}

export function renderSiteProcessView(
  scope,
  siteId,
  processView,
  selectedStage,
  onSelectStage,
  recordedCheckinActions,
) {
  return (0, scope.W.jsxs)(`div`, {
    'data-workflow-stages': siteId,
    className: `mt-2`,
    children: [
      renderWorkflowEntries(scope, onSelectStage),
      (0, scope.W.jsx)(`div`, {
        role: `tablist`,
        'aria-label': `本站签到流程阶段`,
        className: `flex flex-wrap gap-1 rounded-md bg-white/60 p-1 dark:bg-slate-950/70`,
        children: siteWorkflowStages.map((stage, index) => {
          const selected = selectedStage === stage.id;
          const stageUrl = {
            login: processView.loginPath,
            identity: processView.identityPath,
            checkin: processView.mode.url,
            result: processView.mode.result,
            logout: processView.logoutTarget,
          }[stage.id];
          return (0, scope.W.jsxs)(
            `button`,
            {
              type: `button`,
              role: `tab`,
              id: createWorkflowStageDomId(siteId, `tab-${stage.id}`),
              'aria-controls': createWorkflowStageDomId(siteId, `panel-${stage.id}`),
              'aria-selected': selected,
              'data-workflow-stage-tab': stage.id,
              onClick: () => onSelectStage(stage.id),
              className: selected
                ? `flex min-w-0 flex-col items-start rounded bg-violet-600 px-1.5 py-1 text-[10px] font-semibold text-white dark:bg-violet-500`
                : `flex min-w-0 flex-col items-start rounded px-1.5 py-1 text-[10px] font-medium text-violet-700 hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-950/40`,
              children: [
                (0, scope.W.jsxs)(`span`, {
                  className: `flex items-center gap-1 whitespace-nowrap`,
                  children: [
                    (0, scope.W.jsx)(`span`, {
                      className: `tabular-nums opacity-70`,
                      children: index + 1,
                    }),
                    stage.label,
                  ],
                }),
                stageUrl &&
                  (0, scope.W.jsx)(`code`, {
                    className: `mt-0.5 max-w-full truncate text-[8px] font-normal opacity-75`,
                    title: stageUrl,
                    children: stageUrl,
                  }),
              ],
            },
            stage.id,
          );
        }),
      }),
      (processView.pages.profile ||
        processView.pages.checkin ||
        processView.mode.id === 'workflow') &&
        scope.W.jsx('dl', {
          'data-workflow-pages': true,
          children: [
            ['profile', '个人信息页'],
            ['checkin', '签到页'],
          ].map(([page, label]) =>
            scope.W.jsxs(
              'div',
              {
                children: [
                  scope.W.jsx('dt', { children: label }),
                  scope.W.jsx('dd', {
                    children: scope.W.jsx('code', {
                      children: processView.pages[page] ?? '未记录',
                    }),
                  }),
                ],
              },
              page,
            ),
          ),
        }),
      ...siteWorkflowStages.map((stage) =>
        (0, scope.W.jsx)(
          `div`,
          {
            role: `tabpanel`,
            id: createWorkflowStageDomId(siteId, `panel-${stage.id}`),
            'aria-labelledby': createWorkflowStageDomId(siteId, `tab-${stage.id}`),
            'data-workflow-stage-panel': stage.id,
            hidden: selectedStage !== stage.id,
            className: `mt-1.5 rounded-md bg-white/75 px-2 py-2 dark:bg-slate-950/85`,
            children: stage.render(scope, processView, recordedCheckinActions),
          },
          stage.id,
        ),
      ),
    ],
  });
}

export function renderSiteExceptions(scope, siteId) {
  const rules = [
    ['公告与弹窗', '普通公告关闭后继续。保留授权、领奖、表单和用途不明的弹窗。'],
    ['网站自检', '等待网站完成检查或跳转。超时后记录原因，继续下一个账号。'],
    [
      '验证码与授权',
      '验证通过后继续。需要本人扫码、输入验证码或确认通行密钥时，停止当前账号，继续队列。',
    ],
    [
      '换号与失效',
      '提交前发现其他账号，先退出，再登录目标账号。登录失效时重新登录。提交后不重复操作，发现换号立即停止。',
    ],
  ];

  return (0, scope.W.jsxs)(`details`, {
    'data-workflow-exceptions': siteId,
    className: `mt-2 rounded-md bg-white/65 px-2 py-1.5 text-[10px] dark:bg-slate-950/80`,
    children: [
      (0, scope.W.jsx)(`summary`, {
        className: `cursor-pointer font-medium text-violet-700 dark:text-violet-300`,
        children: `全程检查 · 公告、验证和账号变化`,
      }),
      (0, scope.W.jsx)(`div`, {
        className: `mt-1.5 grid gap-1 sm:grid-cols-2`,
        children: rules.map(([label, description]) =>
          (0, scope.W.jsxs)(
            `div`,
            {
              className: `rounded bg-violet-50/80 px-1.5 py-1 dark:bg-violet-950/40`,
              children: [
                (0, scope.W.jsx)(`span`, {
                  className: `font-medium text-slate-700 dark:text-slate-200`,
                  children: label,
                }),
                (0, scope.W.jsx)(`span`, {
                  className: `ml-1 text-slate-500 dark:text-slate-400`,
                  children: description,
                }),
              ],
            },
            label,
          ),
        ),
      }),
    ],
  });
}
