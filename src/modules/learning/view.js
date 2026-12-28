import { validateLearnedWorkflow } from '../checkin/workflow-config.js';
import { createUiModuleRuntime, createUiScope, initializeUiScope } from '../../shared/ui-scope.js';

function readWorkflowTargetText(step, selector = step.selector) {
  for (const value of [step.label, step.fingerprint?.text, step.fingerprint?.aria]) {
    if (typeof value == `string` && value.trim()) return value.replace(/\s+/g, ` `).trim();
  }
  if (typeof selector == `string` && selector.startsWith(`text=`)) return selector.slice(5).trim();
}

function readWorkflowTargetRole(step) {
  const role = `${step.fingerprint?.role ?? ``} ${step.fingerprint?.tag ?? ``}`.toLowerCase();
  if (step.control === `checkbox`) return `复选框`;
  if (step.control === `radio`) return `单选框`;
  if (step.control === `select`) return `选择框`;
  if (role.includes(`button`)) return `按钮`;
  if (role.includes(`link`) || /\ba\b/.test(role)) return `链接`;
  if (role.includes(`checkbox`)) return `复选框`;
  if (role.includes(`radio`)) return `单选框`;
  if (role.includes(`select`)) return `选择框`;
  if (role.includes(`input`) || role.includes(`textarea`)) return `输入框`;
}

function describeWorkflowTarget(step, fallback, selector = step.selector) {
  const text = readWorkflowTargetText(step, selector);
  if (text) return `「${text.slice(0, 80)}」`;
  const role = readWorkflowTargetRole(step);
  return role ? `页面上的${role}` : fallback;
}

function describeWorkflowDelay(milliseconds) {
  const seconds = (milliseconds / 1000).toFixed(2).replace(/0+$/, ``).replace(/\.$/, ``);
  return `约 ${seconds} 秒`;
}

export { validateLearnedWorkflow };
export let LearnedCheckinSettings, LearningSteps, LearningSummary, learningInstructions;
export const appRuntime = createUiModuleRuntime({
  bindingNames: [
    'Xn',
    'ca',
    'la',
    'ua',
    'da',
    'fa',
    'pa',
    'ma',
    'ha',
    'ga',
    '_a',
    'va',
    'ya',
    'ba',
    'xa',
    'Sa',
    'Ca',
    'wa',
    'Ta',
    'Ea',
    'Da',
    'Oa',
    'ka',
    'ja',
    'Ma',
    'Na',
    'Pa',
    'Fa',
    'Ia',
    'La',
    'Ra',
    'za',
    'ko',
    'Ao',
    'jo',
    'createSiteCheckinTypePatch',
    'Mo',
  ],
  publish(name, value) {
    switch (name) {
      case 'Mo':
        LearnedCheckinSettings = value;
        break;
      case 'Oa':
        LearningSteps = value;
        break;
      case 'Fa':
        LearningSummary = value;
        break;
      case 'Pa':
        learningInstructions = value;
        break;
    }
  },
  register(scope) {
    scope.Xn = function Xn(e) {
      let t = (0, scope.Zn)(e.loginUrl);
      return t ? new URL(t).origin : null;
    };
    scope.ca = function ca(e) {
      return !scope.sa.some((t) => t.test(e));
    };
    scope.la = function la(e, t = []) {
      let logLines = (Array.isArray(t) ? t : [])
          .filter((line) => typeof line === `string`)
          .reverse(),
        lines = [String(e ?? ``), ...logLines.filter((line) => (0, scope.ca)(line))];
      if (/^未能识别登录表单(?:[，。；：]|$)/.test(lines[0])) {
        const loginBlockagePattern = /(?:账密表单|第三方登录|登录)入口仍被[^\n]*遮挡/,
          latestLoginBlockageState = logLines.find(
            (line) =>
              loginBlockagePattern.test(line) ||
              /遮挡(?:已清除|解除)|已确认对应(?:公告|弹窗)消失|已确认必需条款弹窗消失|账密表单已可见|已定位账号和密码字段|登录结果已确认/.test(
                line,
              ),
          );
        if (loginBlockagePattern.test(latestLoginBlockageState)) return scope.Z.LOGIN_OBSCURED;
        lines = lines.filter((line) => !loginBlockagePattern.test(line));
      }
      for (let line of lines)
        for (let { code, patterns } of scope.oa)
          if (patterns.some((pattern) => pattern.test(line))) return code;
      return scope.Z.UNKNOWN;
    };
    scope.ua = function ua(e, t = []) {
      let n = (0, scope.la)(e, t);
      return { code: n, message: e, ...scope.ia[n] };
    };
    scope.da = function da(e, t) {
      return (0, scope.qi)(e, t);
    };
    scope.fa = function fa(e) {
      let t = Math.max(0, Math.floor(e / 1e3)),
        n = Math.floor(t / 60),
        r = t % 60;
      return n <= 0 ? `${r} 秒` : `${n} 分 ${r} 秒`;
    };
    scope.ma = function ma(e) {
      return scope.pa[e] ?? scope.pa.incomplete;
    };
    scope.ha = function ha(e) {
      return e === `ok` || e === `warn` || e === `missing`;
    };
    scope.ga = function ga(e) {
      return e === `complete` || e === `partial` || e === `incomplete`;
    };
    scope._a = function _a(e) {
      if (!e) return null;
      let t = (e.report?.lines ?? []).filter(
        (e) => !!e && typeof e.text == `string` && (0, scope.ha)(e.status),
      );
      if ((0, scope.ga)(e.report?.verdict) && t.length > 0)
        return { verdict: e.report.verdict, lines: t };
      let n = (e.warnings ?? []).filter((e) => typeof e == `string` && e.trim().length > 0);
      return n.length === 0
        ? null
        : { verdict: `partial`, lines: n.map((e) => ({ status: `warn`, text: e })) };
    };
    scope.va = function va(e) {
      if (!e) return null;
      let t = e.lines[0]?.text;
      return t ? `${(0, scope.ma)(e.verdict)}：${t}` : (0, scope.ma)(e.verdict);
    };
    scope.ya = function ya(e, t, n) {
      let r =
          e.includes(`login`) && e.includes(`checkin`)
            ? `登录配置与签到流程`
            : e.includes(`login`)
              ? `登录配置`
              : e.includes(`checkin`)
                ? `签到流程`
                : `任何配置`,
        i =
          e.length > 0
            ? `已保存本站${r}（录到 ${t} 个事件）`
            : `本次没有保存任何配置（录到 ${t} 个事件）`,
        a = n
          .map((e) => e.trim())
          .filter(Boolean)
          .join(`；`);
      return a ? `${i}，但这次演示没录全：${a}` : i;
    };
    scope.ba = function ba(e, t, n) {
      let r = (0, scope.va)(n),
        i = r ? `.${r}` : ``;
      return e === `both`
        ? `已更新本站共用登录与签到流程（录到 ${t} 个事件）：本站现有和新增账号各自登录、核验身份后使用这版流程，无需逐个学习${i}`
        : e === `login`
          ? `已更新本站共用登录流程（录到 ${t} 个事件）：本站现有和新增账号按这版入口与字段，使用各自凭据登录${i}`
          : `已更新本站共用签到流程（录到 ${t} 个事件）：本站现有和新增账号各自登录、核验身份后使用这版流程，无需逐个学习${i}`;
    };
    scope.xa = function xa(e) {
      let t = [...(e.savedKinds ?? [])],
        n = e.intent ?? (e.kind === `login` ? `login` : `both`),
        r = t.includes(`login`),
        i = t.includes(`checkin`);
      return {
        intent: n,
        saved: t,
        savedLogin: r,
        savedCheckin: i,
        complete: n === `login` ? r : r && i,
      };
    };
    scope.Sa = function Sa(e) {
      let t = (0, scope.xa)(e),
        n = (0, scope._a)(e),
        r = n?.verdict ?? (t.complete ? `complete` : `incomplete`);
      if (r !== `incomplete` && e.checkinSavedAs === `login-as-checkin` && t.savedCheckin) {
        let t = n ? (0, scope.va)(n) : null,
          r = t ? `。${t}` : ``;
        return `已保存本站共用「登录即签到」流程（录到 ${e.eventCount} 个事件）：本站现有和新增账号使用各自凭据登录并确认身份，先核对今天是否已签到。本轮登录后出现签到成功提示或总额度增加，才记录签到成功；证据不足时不记成功，队列继续处理下一个账号${r}`;
      }
      if (r === `complete`)
        return (0, scope.ba)(
          t.savedLogin && t.savedCheckin ? `both` : t.savedCheckin ? `checkin` : `login`,
          e.eventCount,
          n,
        );
      if (r === `partial`) {
        let r = (0, scope.ya)(t.saved, e.eventCount, e.warnings ?? []);
        return r.includes(`没录全`)
          ? r
          : `${r}，但这次演示有需要注意的地方：${n?.lines.map((e) => e.text).join(`；`) ?? ``}`;
      }
      return (0, scope.ya)(t.saved, e.eventCount, e.warnings ?? []);
    };
    scope.Ta = function Ta(e) {
      return typeof e == `string` && Object.hasOwn(scope.Ca, e) ? scope.Ca[e] : scope.wa;
    };
    scope.Ea = function Ea(e) {
      return typeof e == `string` && Object.hasOwn(scope.Ca, e) ? e : `unknown`;
    };
    scope.Da = function Da(e) {
      return !!e && typeof e.text == `string` && e.text.trim().length > 0;
    };
    scope.Oa = function Oa(e, t = 5) {
      let n = (Array.isArray(e) ? e : [])
          .map((e, t) => ({ item: e, index: t }))
          .filter((e) => (0, scope.Da)(e.item)),
        r = new Map(),
        i = [];
      for (let e of n) {
        let t = e.item.at;
        if (!Number.isFinite(t)) {
          i.push(e);
          continue;
        }
        let n = `${String(e.item.kind)}\u0000${t}\u0000${String(e.item.path ?? ``)}`,
          a = r.get(n),
          o = a && typeof a.item.text == `string` ? a.item.text : ``,
          s = typeof e.item.text == `string` ? e.item.text : ``;
        !a || !(s.startsWith(o) || o.startsWith(s))
          ? (r.set(n, e), i.push(e))
          : s.length > o.length && (a.item = e.item);
      }
      let a = Math.max(0, Math.floor(t)),
        o = a > 0 ? i.slice(-a) : [];
      return {
        items: o.map((e) => ({
          kind: (0, scope.Ea)(e.item.kind),
          label: (0, scope.Ta)(e.item.kind),
          text: e.item.text,
          index: e.index + 1,
        })),
        hidden: i.length - o.length,
        total: i.length,
      };
    };
    scope.ka = function ka(e, t) {
      let n = (0, scope.Oa)(e).total;
      return n > 0 ? n : Math.max(0, Math.floor(t) || 0);
    };
    scope.ja = function ja({ name: e, status: t }) {
      return (0, scope.W.jsx)(`span`, {
        className: (0, scope.R)(
          `grid size-9 shrink-0 place-items-center rounded-lg text-xs font-bold`,
          t === `done`
            ? `bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300`
            : t === `failed`
              ? `bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300`
              : t === `attention`
                ? `bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300`
                : t === `running`
                  ? `bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300`
                  : `bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300`,
        ),
        children: e.trim().slice(0, 1).toUpperCase(),
      });
    };
    scope.Ma = function Ma({ children: e, tone: t, title: n }) {
      return (0, scope.W.jsx)(`span`, {
        title: n,
        className: (0, scope.R)(
          `inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium`,
          {
            emerald: `bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300`,
            blue: `bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300`,
            rose: `bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300`,
            slate: `bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300`,
          }[t],
        ),
        children: e,
      });
    };
    scope.Na = function Na(e) {
      return e === `login`
        ? `登录`
        : e === `both`
          ? `登录与签到`
          : e === `checkin`
            ? `签到`
            : `登录与签到`;
    };
    scope.Pa = function Pa(e, checkinMethod) {
      if (checkinMethod === `relogin`)
        return `本站已有退出设置。已登录时先退出，再用本账号登录。确认登录成功后，打开个人资料页确认身份，点「测试账号」。测试通过后点「结束学习」。学习只更新登录步骤和账号识别，保留「退出再登录」方式。不用找签到按钮，也不会保存账号或密码内容。`;
      if (checkinMethod === `none`)
        return `本站采用「登录即签到」。确认登录成功后，打开个人资料页确认身份并点「测试账号」。核对今天是否已签到，再点「结束学习」。不需要寻找签到按钮。只有本轮登录后出现签到成功提示或总额度增加才记成功；证据不足时不记成功，队列继续处理下一个账号。不会保存这次输入的账号或密码内容。`;
      return e === `login`
        ? `本次请手动完成登录，再点「结束学习」。保存后更新本站共用登录配置，现有和新增账号使用各自凭据登录；不会保存这次输入的账号或密码内容。`
        : `手动登录，确认登录成功后在个人资料页点「测试账号」。用户 ID、完整登录名或邮箱任一项核对通过，就会记住此页。再到签到页滚动并点击签到或领取，完成一次签到。点「结束学习」保存签到页和操作步骤，本站所有账号共用。`;
    };
    scope.Fa = function Fa({ guide: e }) {
      return !e || e.steps.length === 0
        ? null
        : (0, scope.W.jsx)(`div`, {
            'data-learning-steps-bar': e.step,
            className: `flex flex-wrap items-center gap-1`,
            children: e.steps.map((e, t) =>
              (0, scope.W.jsxs)(
                `span`,
                {
                  'data-learning-step': e.state,
                  className: (0, scope.R)(
                    `inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium`,
                    e.state === `current` &&
                      `bg-violet-600/15 text-violet-700 dark:text-violet-300`,
                    e.state === `done` &&
                      `bg-emerald-500/10 text-emerald-700 dark:text-emerald-300`,
                    e.state === `todo` && `bg-slate-500/10 text-slate-500 dark:text-slate-400`,
                  ),
                  children: [
                    (0, scope.W.jsx)(`span`, { className: `opacity-60`, children: t + 1 }),
                    e.label,
                  ],
                },
                `${t}-${e.label}`,
              ),
            ),
          });
    };
    scope.Ia = function Ia({ kind: e }) {
      let t = `size-3 shrink-0 opacity-70`;
      return e === `click`
        ? (0, scope.W.jsx)(scope.$e, { className: t, 'aria-hidden': `true` })
        : e === `fill`
          ? (0, scope.W.jsx)(scope.xt, { className: t, 'aria-hidden': `true` })
          : e === `scroll`
            ? (0, scope.W.jsx)(scope.ht, { className: t, 'aria-hidden': `true` })
            : e === `drag`
              ? (0, scope.W.jsx)(scope.tt, { className: t, 'aria-hidden': `true` })
              : e === `navigation`
                ? (0, scope.W.jsx)(scope.Ne, { className: t, 'aria-hidden': `true` })
                : (0, scope.W.jsx)(scope.je, { className: t, 'aria-hidden': `true` });
    };
    scope.Ra = function Ra({ title: e, preview: t, testId: n, tone: r = `violet` }) {
      let i = (0, scope.Oa)(t);
      if (i.items.length === 0) return null;
      let a = scope.La[r];
      return (0, scope.W.jsxs)(`div`, {
        'data-learning-steps': n,
        className: a.box,
        children: [
          (0, scope.W.jsx)(`p`, { className: `mb-1 font-medium ${a.title}`, children: e }),
          (0, scope.W.jsxs)(`ul`, {
            className: `space-y-0.5`,
            children: [
              i.items.map((e) =>
                (0, scope.W.jsxs)(
                  `li`,
                  {
                    className: `flex items-start gap-1.5 ${a.row}`,
                    children: [
                      (0, scope.W.jsxs)(`span`, {
                        className: `shrink-0 tabular-nums opacity-60`,
                        children: [e.index, `.`],
                      }),
                      (0, scope.W.jsx)(scope.Ia, { kind: e.kind }),
                      (0, scope.W.jsx)(`span`, { className: `break-all`, children: e.text }),
                    ],
                  },
                  e.index,
                ),
              ),
              i.hidden > 0 &&
                (0, scope.W.jsxs)(`li`, {
                  className: `opacity-70 ${a.row}`,
                  children: [`… 还有 `, i.hidden, ` 个动作`],
                }),
            ],
          }),
        ],
      });
    };
    scope.za = function za({
      title: e,
      label: t,
      onClick: n,
      children: r,
      accent: i = !1,
      danger: a = !1,
    }) {
      return (0, scope.W.jsxs)(scope.w.button, {
        whileTap: { scale: 0.92 },
        type: `button`,
        title: e,
        'aria-label': e,
        onClick: n,
        className: (0, scope.R)(
          `shrink-0 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white`,
          t
            ? `inline-flex h-7 items-center gap-1 whitespace-nowrap px-2 text-[11px] font-medium`
            : `grid size-7 place-items-center`,
          i && `text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40`,
          a &&
            `hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400`,
        ),
        children: [r, t],
      });
    };
    scope.ko = function ko({ link: e, checked: t, selectable: n, detail: r, onToggle: i }) {
      return (0, scope.W.jsxs)(`button`, {
        type: `button`,
        onClick: i,
        disabled: !n,
        className: `flex w-full items-start gap-2.5 border-b border-black/5 px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-ink-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/5 dark:hover:bg-white/[0.04]`,
        children: [
          (0, scope.W.jsx)(`span`, {
            className: (0, scope.R)(
              `mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border text-white transition-colors`,
              t
                ? `border-brand-500 bg-brand-500`
                : `border-black/15 bg-transparent dark:border-white/15`,
            ),
            children: t && (0, scope.W.jsx)(scope.o, { className: `size-3` }),
          }),
          (0, scope.W.jsx)(scope.ze, {
            className: `mt-0.5 size-3.5 shrink-0 text-ink-800/25 dark:text-ink-100/20`,
          }),
          (0, scope.W.jsxs)(`span`, {
            className: `min-w-0 flex-1`,
            children: [
              (0, scope.W.jsx)(`span`, {
                className: `block truncate text-xs font-medium text-ink-900 dark:text-ink-50`,
                children: e.name,
              }),
              (0, scope.W.jsx)(`span`, {
                className: `block truncate text-[11px] text-ink-800/45 dark:text-ink-100/35`,
                children: e.url,
              }),
              (0, scope.W.jsx)(`span`, {
                className: (0, scope.R)(
                  `mt-0.5 block truncate text-[10px]`,
                  n ? `text-ink-800/40 dark:text-ink-100/30` : `text-amber-700 dark:text-amber-300`,
                ),
                children: r,
              }),
              e.folderPath &&
                (0, scope.W.jsx)(`span`, {
                  className: `block truncate text-[10px] text-ink-800/35 dark:text-ink-100/25`,
                  children: e.folderPath,
                }),
            ],
          }),
        ],
      });
    };
    scope.Ao = function Ao(e) {
      switch (e.type) {
        case `click`: {
          const target = describeWorkflowTarget(e, `页面上的操作入口`);
          if (e.key) return `按 ${e.key} 键操作${target}`;
          const gesture =
            e.gesture === `double`
              ? `双击`
              : e.gesture === `right`
                ? `右键点击`
                : e.gesture === `long-press`
                  ? `长按`
                  : `点击`;
          return `${gesture}${target}`;
        }
        case `fill`: {
          const target = describeWorkflowTarget(e, `页面上的输入框`);
          return e.control === `select`
            ? `在${target}中选择一项`
            : e.control === `checkbox` || e.control === `radio`
              ? `${e.checked ? `勾选` : `取消勾选`}${target}`
              : `填写${target}`;
        }
        case `scroll`: {
          const position = Math.round(e.ratio * 100);
          return e.container
            ? `滚动当前区域到 ${position}% 的位置，继续当前操作`
            : `滚动页面到 ${position}% 的位置，继续当前操作`;
        }
        case `drag`: {
          const source = describeWorkflowTarget(e, `起点控件`);
          const destination = describeWorkflowTarget({ selector: e.toSelector }, `目标位置`);
          return `把${source}拖到${destination}`;
        }
        case `navigate`:
          return `打开本站页面 ${e.url}`;
        case `wait`:
          if (!e.selector) return `等待${describeWorkflowDelay(e.ms ?? 500)}，让页面完成更新`;
          {
            const target = describeWorkflowTarget(e, ``);
            return target ? `等待页面出现${target}` : `等待页面目标出现`;
          }
        case `assert`: {
          const target = e.selector
            ? describeWorkflowTarget(e, ``)
            : `「${(e.text ?? []).join(`、`)}」`;
          if (e.result === `success`)
            return target ? `确认页面显示签到成功提示${target}` : `确认页面显示签到成功提示`;
          if (e.result === `already`)
            return target ? `确认页面显示今日已完成提示${target}` : `确认页面显示今日已完成提示`;
          return target ? `检查页面是否显示${target}` : `检查页面目标是否出现`;
        }
        case `if`:
          return e.condition.type === `text`
            ? `如果页面出现「${e.condition.words.join(`、`)}」`
            : e.condition.type === `selector`
              ? `如果页面存在${describeWorkflowTarget(
                  { selector: e.condition.selector },
                  `目标控件`,
                )}`
              : `如果当前页面匹配 ${e.condition.pattern}`;
        case `leilei-daily`:
          return `执行一梦五千年的每日签到与抽奖`;
        default:
          return `未知步骤`;
      }
    };
    scope.jo = function jo(e) {
      let t = e.trim();
      return t.startsWith(`text=`) ? t.slice(5).trim() : t;
    };
    scope.createSiteCheckinTypePatch = function createSiteCheckinTypePatch(site, selectedType) {
      if (selectedType === `none`)
        return {
          method: `none`,
          learnedLoginAsCheckin: !0,
          learnedLoginAsCheckinSource: `explicit`,
        };
      if (selectedType === `relogin`) {
        const savedCheckin = site.checkin ?? {},
          sitePreset = (0, scope.vn)(site.loginUrl)?.preset.checkin,
          reloginPreset = sitePreset?.method === `relogin` ? sitePreset : {},
          patch = { method: `relogin` },
          logoutStorageKeys = [
            savedCheckin.logoutStorageKeys,
            reloginPreset.logoutStorageKeys,
          ].find((keys) => Array.isArray(keys) && keys.length > 0);
        for (const field of [`logoutApiUrl`, `logoutMenuSelector`, `logoutSelector`]) {
          const value = savedCheckin[field] || reloginPreset[field];
          if (value) patch[field] = value;
        }
        if (logoutStorageKeys) patch.logoutStorageKeys = [...logoutStorageKeys];
        return patch;
      }
      return { method: `auto` };
    };
    scope.Mo = function Mo({ form: e, onChange: n, checkinTypeEditingDisabled = !1 }) {
      let r = (0, scope.mn)(e),
        i = e.checkin?.workflow,
        a = i !== void 0,
        o = r ? validateLearnedWorkflow(e, i) : [],
        s = Array.isArray(i?.steps) ? i.steps : [],
        c = Array.isArray(i?.route) ? i.route : [],
        l = !r && e.checkin?.method === `none`,
        reloginCheckin = e.checkin?.method === `relogin`,
        selectedCheckinType = reloginCheckin ? `relogin` : l ? `none` : `button`,
        u = !r && !l && !reloginCheckin && e.checkin?.method && e.checkin.method !== `auto`,
        d = e.checkin?.claimText ?? ``,
        f = e.checkin?.claimMinLength ?? (e.checkin?.method === `claim` ? 10 : 0),
        p = d.trim().length,
        m = r && JSON.stringify(i ?? {}).includes(`{{claimText}}`),
        h = m || e.checkin?.method === `claim` || !!d,
        g = p > 0 && p < f;
      return (0, scope.W.jsxs)(`section`, {
        'aria-label': `签到设置`,
        className: `space-y-3`,
        children: [
          (0, scope.W.jsx)(scope.Q, {
            label: `签到类型`,
            hint: checkinTypeEditingDisabled
              ? `更改签到类型或退出设置前，请先结束或放弃本次学习`
              : `本站账号共用。先保存签到类型，再开始学习。`,
            children: (0, scope.W.jsxs)(`select`, {
              'aria-label': `签到类型`,
              className: scope.$,
              disabled: checkinTypeEditingDisabled,
              value: selectedCheckinType,
              onChange: (event) =>
                n((0, scope.createSiteCheckinTypePatch)(e, event.target.value), {
                  replaceCheckin: !0,
                }),
              children: [
                (0, scope.W.jsx)(`option`, { value: `button`, children: `点击签到按钮` }),
                (0, scope.W.jsx)(`option`, { value: `none`, children: `登录即签到` }),
                (0, scope.W.jsx)(`option`, { value: `relogin`, children: `退出再登录` }),
              ],
            }),
          }),
          reloginCheckin &&
            (0, scope.W.jsxs)(`div`, {
              className: `space-y-3`,
              children: [
                (0, scope.W.jsx)(`p`, {
                  className: `text-[11px] leading-relaxed text-ink-800/60 dark:text-ink-100/50`,
                  children: `填写退出接口或退出按钮选择器。学习会更新登录步骤，退出动作使用这里的设置。`,
                }),
                (0, scope.W.jsx)(scope.Q, {
                  label: `退出接口`,
                  hint: `填写本站退出接口，或在下方填写退出按钮选择器。`,
                  children: (0, scope.W.jsx)(`input`, {
                    'aria-label': `签到退出接口`,
                    className: scope.$,
                    disabled: checkinTypeEditingDisabled,
                    placeholder: `/api/user/logout`,
                    value: e.checkin.logoutApiUrl ?? ``,
                    onChange: (event) => n({ logoutApiUrl: event.target.value }),
                  }),
                }),
                (0, scope.W.jsx)(scope.Q, {
                  label: `退出菜单选择器（可选）`,
                  hint: `退出按钮藏在菜单中时填写。使用退出接口时可留空。`,
                  children: (0, scope.W.jsx)(`input`, {
                    'aria-label': `退出菜单选择器`,
                    className: scope.$,
                    disabled: checkinTypeEditingDisabled,
                    placeholder: `.account-menu`,
                    value: e.checkin.logoutMenuSelector ?? ``,
                    onChange: (event) => n({ logoutMenuSelector: event.target.value }),
                  }),
                }),
                (0, scope.W.jsx)(scope.Q, {
                  label: `退出按钮选择器`,
                  hint: `填写页面上退出按钮的位置。使用退出接口时可留空。`,
                  children: (0, scope.W.jsx)(`input`, {
                    'aria-label': `退出按钮选择器`,
                    className: scope.$,
                    disabled: checkinTypeEditingDisabled,
                    placeholder: `text=退出登录`,
                    value: e.checkin.logoutSelector ?? ``,
                    onChange: (event) => n({ logoutSelector: event.target.value }),
                  }),
                }),
              ],
            }),
          (0, scope.W.jsxs)(`div`, {
            className: `space-y-2`,
            children: [
              (0, scope.W.jsx)(`span`, {
                className: `text-xs font-medium text-ink-800/70 dark:text-ink-100/60`,
                children: `自主学习`,
              }),
              (0, scope.W.jsxs)(`div`, {
                className: `rounded-xl bg-brand-500/10 p-3 ring-1 ring-brand-500/30`,
                children: [
                  (0, scope.W.jsxs)(`p`, {
                    className: `flex items-center gap-2 text-xs font-semibold text-brand-700 dark:text-brand-300`,
                    children: [
                      (0, scope.W.jsx)(scope.t, { className: `size-4 shrink-0` }),
                      r
                        ? `已学会本站流程，自动回放`
                        : reloginCheckin
                          ? `退出再登录`
                          : l
                            ? `登录即签到（本站没有签到按钮）`
                            : u
                              ? `沿用本站已有的签到适配`
                              : `自动识别签到`,
                    ],
                  }),
                  (0, scope.W.jsx)(`p`, {
                    className: `mt-1.5 text-[11px] leading-relaxed text-ink-800/70 dark:text-ink-100/60`,
                    children: r
                      ? `先打开学到的个人资料页核对账号，再打开学到的签到页，按记录的步骤操作。`
                      : reloginCheckin
                        ? `使用本站退出设置退出，再重新登录并确认账号。不需要寻找签到按钮。`
                        : l
                          ? `先核对今天是否已签到。本轮登录后出现签到成功提示或总额度增加，才记录签到成功；证据不足时不记成功，队列继续处理下一个账号。不再寻找签到按钮。`
                          : u
                            ? `沿用本站已有的按钮、接口或专用签到适配；不会套用学习记录。`
                            : `在本站自动寻找签到入口与今日状态；学到流程后会自动改为回放。`,
                  }),
                  (0, scope.W.jsxs)(`ol`, {
                    className: `mt-2 space-y-2 text-[11px] leading-relaxed text-ink-800/75 dark:text-ink-100/70`,
                    children: [
                      (0, scope.W.jsxs)(`li`, {
                        children: [
                          (0, scope.W.jsx)(`strong`, {
                            className: `font-medium`,
                            children: `① 登录并确认账号`,
                          }),
                          (0, scope.W.jsx)(`br`, {}),
                          `确认登录成功后，核对个人资料中的用户 ID、完整登录名或邮箱。任一项符合即可。`,
                        ],
                      }),
                      (0, scope.W.jsxs)(`li`, {
                        children: [
                          (0, scope.W.jsx)(`strong`, {
                            className: `font-medium`,
                            children: `② 完成签到`,
                          }),
                          (0, scope.W.jsx)(`br`, {}),
                          r
                            ? `按学习时记录的个人资料页、签到页和操作步骤执行。`
                            : reloginCheckin
                              ? `使用本站退出设置退出，再重新登录并确认账号。`
                              : l
                                ? `先核对今天是否已签到。本轮登录后出现签到成功提示或总额度增加才记录成功；证据不足时本次不记成功，队列继续处理下一个账号。不执行额外的签到按钮或接口操作。`
                                : u
                                  ? `沿用本站已有的按钮、接口或专用签到适配；不会自动套用学习记录。`
                                  : `按本站适配和当前页面寻找签到入口、按钮及今日状态。`,
                        ],
                      }),
                    ],
                  }),
                  (0, scope.W.jsx)(`p`, {
                    className: `mt-2 text-[11px] leading-relaxed text-ink-800/50 dark:text-ink-100/40`,
                    children: reloginCheckin
                      ? `学习时先退出，再用本账号登录。打开个人资料页点「测试账号」，通过后点「结束学习」。退出动作沿用上面的设置。`
                      : l
                        ? `登录后打开个人资料页确认身份并点「测试账号」，通过后核对今天是否已签到。只有本轮登录后出现签到成功提示或总额度增加，才记录成功；证据不足时不记成功，队列继续处理下一个账号。最后点「结束学习」。不需要点击签到按钮。`
                        : `学习时，确认登录成功后在个人资料页点「测试账号」。测试通过会记住此页。再到签到页滚动并点击签到或领取，扩展会记住签到页和操作步骤。`,
                  }),
                ],
              }),
            ],
          }),
          (0, scope.W.jsxs)(`div`, {
            className: `rounded-xl bg-ink-50 p-3 dark:bg-ink-900/60`,
            children: [
              (0, scope.W.jsxs)(`p`, {
                className: `flex items-center gap-1.5 text-xs font-medium text-ink-900 dark:text-ink-50`,
                children: [
                  (0, scope.W.jsx)(scope.pe, { className: `size-3.5 shrink-0` }),
                  r
                    ? `已保存签到流程`
                    : reloginCheckin
                      ? `退出再登录的学习内容`
                      : l
                        ? `登录即签到的学习内容`
                        : `还没有学习签到流程`,
                ],
              }),
              (0, scope.W.jsx)(`p`, {
                className: `mt-1.5 text-[11px] leading-relaxed text-ink-800/60 dark:text-ink-100/50`,
                children: `本站只保存一套签到流程，现有和新增账号共用。其他站点拥有各自的流程，即使地址使用同一域名也互不继承。`,
              }),
              (0, scope.W.jsx)(`p`, {
                className: `mt-1.5 text-[11px] leading-relaxed text-ink-800/60 dark:text-ink-100/50`,
                children: r
                  ? `任一账号重新学习都会更新本站共用流程，其他账号下次执行直接使用新流程。新增账号只需使用自己的凭据正常登录并确认身份，无需重新学习。切换签到类型会清除已保存的流程，再次换回需要重新学习。`
                  : reloginCheckin
                    ? `在任一账号旁点「学习本站流程」。先退出，再登录；打开个人资料页点「测试账号」，通过后点「结束学习」。学习只更新登录步骤和账号识别，保留退出设置。`
                    : l
                      ? `在任一账号旁点「学习本站流程」。登录后打开个人资料页点「测试账号」，通过后核对今天是否已签到，再点「结束学习」。本站其他账号共用登录步骤，各自使用自己的凭据。`
                      : `在任一账号旁点「学习本站流程」。完成签到后点「结束学习」保存。切换签到类型后需要重新学习。`,
              }),
              a &&
                !r &&
                (0, scope.W.jsx)(`p`, {
                  className: `mt-1.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-400`,
                  children: `旧的学习流程已不再使用。请重新学习本站流程以固定新流程，或用上方的「签到类型」切换签到方式。`,
                }),
              r &&
                (0, scope.W.jsxs)(`details`, {
                  className: `mt-3 rounded-lg border border-black/5 p-2.5 dark:border-white/10`,
                  children: [
                    (0, scope.W.jsxs)(`summary`, {
                      className: `cursor-pointer text-[11px] font-medium text-brand-700 dark:text-brand-300`,
                      children: [
                        `查看保存的流程（`,
                        s.length,
                        ` 个步骤 · `,
                        c.length,
                        ` 个页面）`,
                        o.length > 0 && ` · 需要重新学习`,
                      ],
                    }),
                    o.length > 0
                      ? (0, scope.W.jsxs)(`p`, {
                          role: `alert`,
                          className: `mt-2 text-[11px] leading-relaxed text-amber-700 dark:text-amber-400`,
                          children: [
                            `已保存的流程需要修正后才能回放：`,
                            o.join(`；`),
                            `。请重新学习本站流程。`,
                          ],
                        })
                      : (0, scope.W.jsxs)(`div`, {
                          className: `mt-2 space-y-3 text-[11px] leading-relaxed text-ink-800/70 dark:text-ink-100/60`,
                          children: [
                            (0, scope.W.jsxs)(`div`, {
                              children: [
                                (0, scope.W.jsx)(`p`, {
                                  className: `font-medium`,
                                  children: `登录后的页面路线`,
                                }),
                                c.length > 0
                                  ? (0, scope.W.jsx)(`ol`, {
                                      className: `mt-1 space-y-1`,
                                      children: c.map((e, t) =>
                                        (0, scope.W.jsxs)(
                                          `li`,
                                          { className: `break-all`, children: [t + 1, `. `, e] },
                                          `${t}-${e}`,
                                        ),
                                      ),
                                    })
                                  : (0, scope.W.jsx)(`p`, {
                                      className: `mt-1`,
                                      children: `未单独记录路线，从登录后的页面开始执行步骤。`,
                                    }),
                              ],
                            }),
                            (0, scope.W.jsxs)(`div`, {
                              children: [
                                (0, scope.W.jsx)(`p`, {
                                  className: `font-medium`,
                                  children: `到达签到页后执行`,
                                }),
                                (0, scope.W.jsx)(scope.No, { steps: s }),
                              ],
                            }),
                          ],
                        }),
                  ],
                }),
            ],
          }),
          u &&
            (0, scope.W.jsx)(`p`, {
              className: `text-[11px] leading-relaxed text-ink-800/50 dark:text-ink-100/40`,
              children: `本站已有的签到适配设置会继续使用；只有主动切换方式或保存新的学习流程才会更改。`,
            }),
          h &&
            (0, scope.W.jsxs)(`div`, {
              className: `space-y-2`,
              children: [
                (0, scope.W.jsx)(scope.Q, {
                  label: `签到时填写的文本`,
                  hint: `学习会记住填写动作，但不会保存当时输入的内容；回放时统一填写这里的文本，本站账号共用。`,
                  children: (0, scope.W.jsx)(`textarea`, {
                    rows: 3,
                    className: `w-full rounded-xl bg-ink-50 px-3 py-2 text-sm text-ink-900 outline-none ring-1 ring-black/5 transition-shadow placeholder:text-ink-800/30 focus:ring-2 focus:ring-brand-500/50 dark:bg-ink-900 dark:text-ink-50 dark:ring-white/10 dark:placeholder:text-ink-100/25`,
                    placeholder: `填写本站签到表单需要的内容`,
                    value: d,
                    onChange: (e) => n({ claimText: e.target.value }),
                  }),
                }),
                (0, scope.W.jsx)(`p`, {
                  className: (0, scope.R)(
                    `text-[11px]`,
                    (m && p === 0) || g
                      ? `text-amber-700 dark:text-amber-400`
                      : `text-ink-800/50 dark:text-ink-100/40`,
                  ),
                  children:
                    m && p === 0
                      ? `已保存流程包含填写动作，请补充文本后再执行。`
                      : `当前 ${p} 字${g ? `，少于 ${f} 字，站点可能不接受` : ``}`,
                }),
              ],
            }),
          (0, scope.W.jsxs)(`details`, {
            className: `rounded-xl border border-black/5 p-3 dark:border-white/10`,
            children: [
              (0, scope.W.jsx)(`summary`, {
                className: `cursor-pointer text-[11px] text-ink-800/60 dark:text-ink-100/50`,
                children: `补充签到判定`,
              }),
              (0, scope.W.jsx)(`div`, {
                className: `mt-3`,
                children: (0, scope.W.jsx)(scope.Q, {
                  label: `「已签到」判定词`,
                  hint: `可选，逗号分隔。留空用内置词表（已签到、重复签到…）`,
                  children: (0, scope.W.jsx)(`input`, {
                    className: scope.$,
                    placeholder: `已签到, 重复签到`,
                    value: (e.checkin?.alreadyText ?? []).join(`, `),
                    onChange: (e) =>
                      n({
                        alreadyText: e.target.value
                          .split(`,`)
                          .map((e) => e.trim())
                          .filter(Boolean),
                      }),
                  }),
                }),
              }),
            ],
          }),
        ],
      });
    };
  },
  initialize(scope, step, modules) {
    switch (step) {
      case 11: {
        scope.pa = {
          complete: `完整性自检：已录全`,
          partial: `完整性自检：可用，但有需要注意的地方`,
          incomplete: `完整性自检：还差内容`,
        };
        break;
      }
      case 12: {
        scope.Ca = {
          navigation: `打开`,
          scroll: `滚动`,
          click: `点击`,
          drag: `拖动`,
          fill: `填写`,
        };
        break;
      }
      case 13: {
        scope.wa = `动作`;
        break;
      }
      case 14: {
        scope.La = {
          violet: {
            box: `rounded-lg bg-violet-50 px-2 py-1.5 dark:bg-violet-950/40`,
            title: `text-violet-800 dark:text-violet-200`,
            row: `text-violet-700/80 dark:text-violet-300/80`,
          },
          slate: {
            box: `rounded-lg bg-slate-100 px-2 py-1.5 dark:bg-slate-800/70`,
            title: `text-slate-700 dark:text-slate-200`,
            row: `text-slate-600 dark:text-slate-300`,
          },
        };
        break;
      }
    }
  },
  storeProperties: {},
});
