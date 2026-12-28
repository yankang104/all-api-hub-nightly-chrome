import { createUiModuleRuntime, createUiScope, initializeUiScope } from '../../shared/ui-scope.js';
import { compareBalances, unconfirmedClickPattern } from '../../shared/checkin-results.js';

export let ExecutionRecordsView, summarizeBalances;
export const sharedUiRuntime = createUiModuleRuntime({
  bindingNames: ['fd', 'pd', 'md', 'hd', 'gd', '_d', 'vd', 'yd', 'bd', 'xd', 'Sd', 'Cd', 'Nm'],
  publish(name, value) {
    switch (name) {
      case 'Nm':
        ExecutionRecordsView = value;
        break;
      case '_d':
        summarizeBalances = value;
        break;
    }
  },
  register(scope) {
    scope.fd = function fd({ quotaPerUnit: quotaPerUnit, family: family }) {
      return quotaPerUnit && quotaPerUnit > 0 ? quotaPerUnit : family === `new-api` ? scope.dd : 1;
    };
    scope.pd = function pd(quota, quotaScale) {
      return quota / (0, scope.fd)(quotaScale);
    };
    scope.md = function md(amount) {
      return amount
        .toFixed(2)
        .replace(/\.00$/, ``)
        .replace(/(\.\d)0$/, `$1`);
    };
    scope.hd = function hd(quota, quotaScale, currencySymbol = `$`) {
      return currencySymbol === `积分`
        ? `积分 ${(0, scope.md)(quota)}`
        : `${currencySymbol}${(0, scope.pd)(quota, quotaScale).toFixed(4)}`;
    };
    scope.gd = function gd(quota, quotaScale, currencySymbol = `$`) {
      return currencySymbol === `积分`
        ? `${(0, scope.md)(quota)} 积分`
        : (0, scope.hd)(quota, quotaScale, currencySymbol);
    };
    scope._d = function _d(balanceEntries) {
      let countedBalanceCount = 0,
        missingBalanceCount = 0,
        totalsByCurrency = new Map();
      for (let { balance: balance, scale: quotaScale } of balanceEntries) {
        if (!balance || balance.error) {
          missingBalanceCount += 1;
          continue;
        }
        let currencySymbol = balance.symbol ?? `$`,
          currencyKind =
            currencySymbol === `$` ? `dollar` : currencySymbol === `积分` ? `points` : `yuan`,
          currencyTotal = totalsByCurrency.get(currencyKind);
        (totalsByCurrency.set(currencyKind, {
          symbol: currencyTotal?.symbol ?? currencySymbol,
          amount:
            (currencyTotal?.amount ?? 0) +
            (currencySymbol === `积分` ? balance.quota : (0, scope.pd)(balance.quota, quotaScale)),
          counted: (currencyTotal?.counted ?? 0) + 1,
        }),
          (countedBalanceCount += 1));
      }
      let getCurrencySortOrder = (currencySymbol) =>
          currencySymbol === `$` ? 0 : currencySymbol === `积分` ? 2 : 1,
        currencyTotals = [...totalsByCurrency.values()].sort(
          (leftCurrency, rightCurrency) =>
            getCurrencySortOrder(leftCurrency.symbol) - getCurrencySortOrder(rightCurrency.symbol),
        );
      return {
        dollars: totalsByCurrency.get(`dollar`)?.amount ?? 0,
        counted: countedBalanceCount,
        missing: missingBalanceCount,
        currencies: currencyTotals,
      };
    };
    scope.vd = function vd(balanceSummary) {
      return balanceSummary.counted === 0
        ? `未获取`
        : balanceSummary.currencies
            .map(({ symbol: currencySymbol, amount: amount }) =>
              (0, scope.hd)(amount, {}, currencySymbol),
            )
            .join(` + `);
    };
    scope.yd = function yd(balance, checkinResult, timestamp = Date.now()) {
      if (balance && !balance.error) return { balance: balance, fromCheckinResult: !1 };
      let quotaAfterCheckin = checkinResult?.metrics?.quotaAfter;
      if (quotaAfterCheckin == null) return { balance: balance, fromCheckinResult: !1 };
      let currencySymbol = checkinResult?.metrics?.balanceSymbol ?? balance?.symbol;
      return {
        balance: {
          quota: quotaAfterCheckin,
          usedQuota: null,
          ...(currencySymbol ? { symbol: currencySymbol } : {}),
          at: timestamp,
          source: `api`,
        },
        fromCheckinResult: !0,
      };
    };
    scope.bd = function bd(updatedAt, currentTime = Date.now()) {
      let elapsedSeconds = Math.max(0, Math.round((currentTime - updatedAt) / 1e3));
      if (elapsedSeconds < 60) return `刚刚更新`;
      let elapsedMinutes = Math.round(elapsedSeconds / 60);
      if (elapsedMinutes < 60) return `${elapsedMinutes} 分钟前`;
      let elapsedHours = Math.round(elapsedMinutes / 60);
      return elapsedHours < 24 ? `${elapsedHours} 小时前` : `${Math.round(elapsedHours / 24)} 天前`;
    };
    scope.xd = function xd(proxy) {
      return proxy.nameOnly === !0;
    };
    scope.Sd = function Sd(hostname) {
      let normalizedHostname = hostname.trim().toLowerCase();
      return (
        normalizedHostname === `localhost` ||
        normalizedHostname === `127.0.0.1` ||
        normalizedHostname === `::1` ||
        normalizedHostname === `[::1]`
      );
    };
    scope.Cd = function Cd(proxy) {
      let configuredScheme = String(proxy.scheme).trim().toLowerCase(),
        connectionScheme =
          configuredScheme === `socks`
            ? `socks5`
            : configuredScheme === `mixed`
              ? `http`
              : configuredScheme === `https` ||
                  configuredScheme === `socks4` ||
                  configuredScheme === `socks5`
                ? configuredScheme
                : `http`;
      return connectionScheme === `https` && (0, scope.Sd)(proxy.host) ? `http` : connectionScheme;
    };
    scope.Nm = function Nm({
      sites: sites,
      accounts: accounts,
      resultOf: resultOf,
      statusOf: statusOf,
    }) {
      let [resultFilter, setResultFilter] = (0, scope.k.useState)(`全部`),
        siteNamesById = (0, scope.k.useMemo)(
          () => new Map(sites.map((site) => [site.id, site.name])),
          [sites],
        ),
        executionRecords = (0, scope.k.useMemo)(
          () =>
            accounts
              .map((account) => {
                const result = resultOf(account.id),
                  status = statusOf(account.id),
                  outcome = status === `attention` ? `attention` : result?.ok ? `done` : `failed`;
                return { account, result, outcome };
              })
              .filter((executionRecord) => executionRecord.result != null)
              .sort(
                (leftRecord, rightRecord) =>
                  (rightRecord.result?.at ?? 0) - (leftRecord.result?.at ?? 0),
              ),
          [accounts, resultOf, statusOf],
        ),
        filteredExecutionRecords = executionRecords.filter(
          ({ outcome }) =>
            resultFilter === `全部` || outcome === (resultFilter === `成功` ? `done` : `failed`),
        ),
        successCount = executionRecords.filter(({ outcome }) => outcome === `done`).length,
        failureCount = executionRecords.filter(({ outcome }) => outcome === `failed`).length,
        finishedCount = successCount + failureCount,
        successRate = finishedCount ? Math.round((successCount / finishedCount) * 100) : 0;
      return (0, scope.O.jsxs)(`div`, {
        className: `space-y-4`,
        children: [
          (0, scope.O.jsxs)(`div`, {
            children: [
              (0, scope.O.jsx)(`h1`, {
                className: `text-xl font-bold tracking-tight`,
                children: `执行记录`,
              }),
              (0, scope.O.jsx)(`p`, {
                className: `mt-1 text-[11px] text-ink-800/55 dark:text-ink-100/50`,
                children: `每个账号最近一次执行的步骤流水，失败的那一步直接标出原因。`,
              }),
            ],
          }),
          (0, scope.O.jsxs)(`section`, {
            className: `grid gap-3 sm:grid-cols-2 xl:grid-cols-4`,
            'aria-label': `执行统计`,
            children: [
              (0, scope.O.jsx)(scope.jm, {
                label: `有记录账号`,
                value: executionRecords.length,
                detail: `共 ${accounts.length} 个账号`,
                tone: `blue`,
                icon: scope.o,
              }),
              (0, scope.O.jsx)(scope.jm, {
                label: `成功率`,
                value: `${successRate}%`,
                detail: `成功 ${successCount} 条`,
                tone: `mint`,
                icon: scope.t,
              }),
              (0, scope.O.jsx)(scope.jm, {
                label: `失败`,
                value: failureCount,
                detail: `最近一次执行失败`,
                tone: `coral`,
                icon: scope.b,
              }),
              (0, scope.O.jsx)(scope.jm, {
                label: `需处理`,
                value: accounts.filter((account) => statusOf(account.id) === `attention`).length,
                detail: `仍需人工处理的任务`,
                tone: `amber`,
                icon: scope._,
              }),
            ],
          }),
          (0, scope.O.jsx)(`div`, {
            className: `flex flex-wrap items-center gap-2`,
            children: (0, scope.O.jsx)(`div`, {
              className: `flex rounded-lg bg-slate-100 p-1 dark:bg-slate-900`,
              role: `tablist`,
              'aria-label': `执行结果筛选`,
              children: [`全部`, `成功`, `失败`].map((filterOption) =>
                (0, scope.O.jsx)(
                  `button`,
                  {
                    type: `button`,
                    'aria-selected': resultFilter === filterOption,
                    onClick: () => setResultFilter(filterOption),
                    className: (0, scope.$)(
                      `h-7 rounded-md px-3 text-[11px] font-medium transition-colors`,
                      resultFilter === filterOption
                        ? `bg-white text-blue-700 shadow-sm dark:bg-slate-800 dark:text-blue-300`
                        : `text-ink-800/55 hover:text-ink-900 dark:text-ink-100/50`,
                    ),
                    children: filterOption,
                  },
                  filterOption,
                ),
              ),
            }),
          }),
          (0, scope.O.jsxs)(`section`, {
            className: `space-y-2`,
            'aria-label': `执行流水`,
            children: [
              filteredExecutionRecords.map(({ account, result, outcome }) => {
                let resultIcon =
                    outcome === `attention` ? scope._ : outcome === `done` ? scope.o : scope.b,
                  executionSteps = result?.steps ?? [];
                return (0, scope.O.jsxs)(
                  `article`,
                  {
                    className: `overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950`,
                    children: [
                      (0, scope.O.jsxs)(`header`, {
                        className: `flex flex-wrap items-center gap-3 px-4 py-3`,
                        children: [
                          (0, scope.O.jsx)(`span`, {
                            className: (0, scope.$)(
                              `grid size-7 shrink-0 place-items-center rounded-lg`,
                              scope.Am[outcome],
                            ),
                            children: (0, scope.O.jsx)(resultIcon, { className: `size-3.5` }),
                          }),
                          (0, scope.O.jsxs)(`span`, {
                            className: `min-w-0 flex-1`,
                            children: [
                              (0, scope.O.jsxs)(`strong`, {
                                className: `block truncate text-xs font-semibold text-ink-900 dark:text-ink-50`,
                                children: [
                                  account.label || account.username,
                                  (0, scope.O.jsx)(`em`, {
                                    className: `ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-medium not-italic text-ink-800/55 dark:bg-slate-800 dark:text-ink-100/50`,
                                    children: siteNamesById.get(account.siteId) ?? `未知站点`,
                                  }),
                                ],
                              }),
                              (0, scope.O.jsx)(`span`, {
                                className: `mt-0.5 block truncate text-[11px] text-ink-800/55 dark:text-ink-100/50`,
                                children: result?.message || `无附加说明`,
                              }),
                            ],
                          }),
                          (0, scope.O.jsx)(`span`, {
                            className: (0, scope.$)(
                              `inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold`,
                              scope.Am[outcome],
                            ),
                            children: scope.km[outcome],
                          }),
                        ],
                      }),
                      executionSteps.length > 0 &&
                        (0, scope.O.jsx)(`ol`, {
                          className: `divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800/70 dark:border-slate-800/70`,
                          children: executionSteps.map((stepMessage, stepIndex) => {
                            let isLastStep = stepIndex === executionSteps.length - 1,
                              stepOutcome = isLastStep ? outcome : `done`;
                            return (0, scope.O.jsxs)(
                              `li`,
                              {
                                className: `flex items-start gap-2.5 px-4 py-2`,
                                children: [
                                  (0, scope.O.jsx)(`span`, {
                                    className: (0, scope.$)(
                                      `mt-0.5 grid size-4 shrink-0 place-items-center rounded-full`,
                                      scope.Am[stepOutcome],
                                    ),
                                    children: (0, scope.O.jsx)(isLastStep ? resultIcon : scope.o, {
                                      className: `size-2.5`,
                                    }),
                                  }),
                                  (0, scope.O.jsx)(`span`, {
                                    className: `min-w-0 flex-1 text-[11px] text-ink-800/75 dark:text-ink-100/65`,
                                    children: stepMessage,
                                  }),
                                  isLastStep &&
                                    (0, scope.O.jsx)(`span`, {
                                      className: (0, scope.$)(
                                        `shrink-0 text-[10px]`,
                                        scope.Am[stepOutcome],
                                      ),
                                      children: scope.km[stepOutcome],
                                    }),
                                ],
                              },
                              `${account.id}-${stepIndex}`,
                            );
                          }),
                        }),
                      result?.manual &&
                        (0, scope.O.jsx)(`p`, {
                          className: `border-t border-amber-100 bg-amber-50/60 px-4 py-2 text-[10px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300`,
                          children: `用户手动标记的结果：这条没有扩展的守恒差分证据，仅作记录。`,
                        }),
                    ],
                  },
                  account.id,
                );
              }),
              !filteredExecutionRecords.length &&
                (0, scope.O.jsxs)(`div`, {
                  className: `flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-14 text-center dark:border-slate-700`,
                  children: [
                    (0, scope.O.jsx)(scope.r, {
                      className: `size-6 text-ink-800/25 dark:text-ink-100/20`,
                    }),
                    (0, scope.O.jsx)(`strong`, {
                      className: `text-xs text-ink-800/70 dark:text-ink-100/60`,
                      children: `还没有执行记录`,
                    }),
                    (0, scope.O.jsx)(`span`, {
                      className: `text-[11px] text-ink-800/45 dark:text-ink-100/40`,
                      children: `先执行一次签到，这里会留下每一步的结果`,
                    }),
                  ],
                }),
            ],
          }),
        ],
      });
    };
  },
  initialize(scope, step, modules) {
    switch (step) {
    }
  },
  storeProperties: {},
});

export let BalanceHistoryDialog, classifyExecutionFailure, FailureGuidance;
export const appRuntime = createUiModuleRuntime({
  bindingNames: [
    'Sr',
    'Cr',
    'wr',
    'Tr',
    'Er',
    'Or',
    'kr',
    'jr',
    'Mr',
    'Nr',
    'Yi',
    'Xi',
    'Zi',
    'Qi',
    '$i',
    'ea',
    'ta',
    'Z',
    'na',
    'ra',
    'ia',
    'aa',
    'oa',
    'sa',
    'Ba',
    'Va',
    'Ha',
    'Ua',
  ],
  publish(name, value) {
    switch (name) {
      case 'Ba':
        BalanceHistoryDialog = value;
        break;
      case 'sa':
        classifyExecutionFailure = value;
        break;
      case 'aa':
        FailureGuidance = value;
        break;
    }
  },
  register(scope) {
    scope.Sr = function Sr(balance) {
      return {
        quota: balance.quota,
        usedQuota: balance.usedQuota,
        ...(balance.symbol ? { symbol: balance.symbol } : {}),
        at: balance.at,
        source: balance.source ?? `api`,
        ...(balance.fromVisibleText || balance.source === `visible`
          ? { fromVisibleText: true }
          : {}),
        ...(balance.visiblePath ? { visiblePath: balance.visiblePath } : {}),
      };
    };
    scope.Cr = function Cr(timestamp) {
      return (0, scope.q)(new Date(timestamp));
    };
    scope.wr = function wr(dailyHistory, maxDays = 90) {
      let retainedDays = Object.keys(dailyHistory).sort().slice(-maxDays);
      return Object.fromEntries(retainedDays.map((day) => [day, dailyHistory[day]]));
    };
    scope.Tr = function Tr(previousBalance, currentBalance, maxDays = 90) {
      let dailyHistory = { ...previousBalance?.daily };
      if (
        previousBalance &&
        !previousBalance.error &&
        !previousBalance.daily &&
        Number.isFinite(previousBalance.at)
      ) {
        let previousSnapshot = (0, scope.Sr)(previousBalance);
        dailyHistory[(0, scope.Cr)(previousSnapshot.at)] = {
          first: previousSnapshot,
          latest: previousSnapshot,
        };
      }
      let currentSnapshot = (0, scope.Sr)(currentBalance),
        currentDay = (0, scope.Cr)(currentSnapshot.at),
        dayHistory = dailyHistory[currentDay] ?? {},
        firstSnapshot =
          !dayHistory.first || currentSnapshot.at < dayHistory.first.at
            ? currentSnapshot
            : dayHistory.first,
        latestSnapshot =
          !dayHistory.latest || currentSnapshot.at >= dayHistory.latest.at
            ? currentSnapshot
            : dayHistory.latest;
      return (
        (dailyHistory[currentDay] = {
          ...dayHistory,
          first: firstSnapshot,
          latest: latestSnapshot,
        }),
        (0, scope.wr)(dailyHistory, maxDays)
      );
    };
    scope.Er = function Er(
      dailyHistory,
      rewardDay,
      checkinReward,
      rewardAt,
      maxDays = 90,
      rewardSymbol,
    ) {
      let dayHistory = dailyHistory?.[rewardDay],
        checkinRewardSymbol =
          rewardSymbol ??
          (dayHistory?.checkinReward === checkinReward ? dayHistory.checkinRewardSymbol : void 0),
        updatedDayHistory = {
          ...dayHistory,
          checkinReward: checkinReward,
          checkinRewardAt: rewardAt,
        };
      return (
        checkinRewardSymbol
          ? (updatedDayHistory.checkinRewardSymbol = checkinRewardSymbol)
          : delete updatedDayHistory.checkinRewardSymbol,
        (0, scope.wr)({ ...dailyHistory, [rewardDay]: updatedDayHistory }, maxDays)
      );
    };
    scope.Or = function Or(balance, maxDays = 7) {
      if (!balance?.daily) return [];
      let sortedDailyEntries = Object.entries(balance.daily)
        .filter((dayEntry) => !!dayEntry[1].first && !!dayEntry[1].latest)
        .sort(([leftDay], [rightDay]) => leftDay.localeCompare(rightDay));
      return sortedDailyEntries
        .map(([day, dayHistory], dayIndex) => {
          const previousDayEntry = sortedDailyEntries[dayIndex - 1];
          const withinDayDelta =
            dayHistory.latest.at > dayHistory.first.at
              ? compareBalances(dayHistory.first, dayHistory.latest).reward
              : undefined;
          const previousDayDelta = previousDayEntry
            ? compareBalances(previousDayEntry[1].latest, dayHistory.latest).reward
            : undefined;
          return {
            day: day,
            first: dayHistory.first,
            latest: dayHistory.latest,
            ...(withinDayDelta == null ? {} : { withinDayDelta: withinDayDelta }),
            ...(previousDayDelta == null
              ? {}
              : { previousDay: previousDayEntry[0], previousDayDelta }),
            ...(dayHistory.checkinReward == null
              ? {}
              : {
                  checkinReward: dayHistory.checkinReward,
                  ...(dayHistory.checkinRewardSymbol
                    ? { checkinRewardSymbol: dayHistory.checkinRewardSymbol }
                    : {}),
                }),
          };
        })
        .slice(-maxDays)
        .reverse();
    };
    scope.jr = function jr(previousBalance, currentBalance) {
      return {
        ...(0, compareBalances)(previousBalance, currentBalance),
        source: `balance-diff`,
      };
    };
    scope.Mr = function Mr(balance, currentDay = (0, scope.q)()) {
      let dailyHistory = balance?.daily;
      if (!dailyHistory) return null;
      let currentDayHistory = dailyHistory[currentDay];
      if (!currentDayHistory?.latest) return null;
      let balanceComparisons = [];
      currentDayHistory.first &&
        currentDayHistory.latest.at > currentDayHistory.first.at &&
        balanceComparisons.push({
          metrics: (0, scope.jr)(currentDayHistory.first, currentDayHistory.latest),
          baselineDay: currentDay,
          currentDay: currentDay,
          basis: `within-day`,
        });
      let previousDay = Object.keys(dailyHistory)
          .filter((day) => day < currentDay && !!dailyHistory[day]?.latest)
          .sort()
          .pop(),
        previousSnapshot = previousDay ? dailyHistory[previousDay]?.latest : void 0;
      return (
        previousDay &&
          previousSnapshot &&
          balanceComparisons.push({
            metrics: (0, scope.jr)(previousSnapshot, currentDayHistory.latest),
            baselineDay: previousDay,
            currentDay: currentDay,
            basis: `previous-day`,
          }),
        balanceComparisons.find((comparison) => comparison.metrics.verdict === `rewarded`) ??
          balanceComparisons[0] ??
          null
      );
    };
    scope.Nr = function Nr(accountId, balance, currentDay = (0, scope.q)()) {
      let balanceComparison = (0, scope.Mr)(balance, currentDay),
        hasRewardIncrease = balanceComparison?.metrics.verdict === `rewarded`,
        comparisonDescription =
          balanceComparison?.basis === `within-day`
            ? `今天首次与最新余额快照`
            : balanceComparison
              ? `${balanceComparison.baselineDay} 与今天的余额快照`
              : null;
      return {
        accountId: accountId,
        ok: !0,
        manual: !0,
        message: hasRewardIncrease
          ? `${scope.kr}，已按余额差值计算增加量`
          : balanceComparison
            ? `${scope.kr}，余额差值未增加`
            : scope.kr,
        steps: [
          `用户在管理页手动标记本次签到已完成`,
          ...(comparisonDescription
            ? [`已按${comparisonDescription}计算总额度差值`]
            : [`没有可用的历史余额基线，无法计算增加量`]),
          ...(hasRewardIncrease ? [`该增加量是余额期间差值，可能包含同期间充值或其它入账`] : []),
        ],
        ...(balanceComparison ? { metrics: balanceComparison.metrics } : {}),
      };
    };
    scope.Qi = function Qi({ status: status, evidence: evidence, method: checkinMethod }) {
      let methodLabels = (0, scope.Ki)(checkinMethod),
        badgeToneClass = status === `done` && evidence ? scope.Zi[evidence] : scope.Yi[status],
        animationState = scope.Xi[status],
        badgePresentation = {
          label:
            status === `attention`
              ? `需处理`
              : status === `failed`
                ? `失败`
                : status === `done`
                  ? evidence === `manual`
                    ? `手动标记`
                    : !evidence || evidence === `unverified`
                      ? `${methodLabels.done}?`
                      : methodLabels.done
                  : (0, scope.Ji)(status, checkinMethod),
          cls: badgeToneClass,
        },
        animationKey = status === `done` ? `done-${evidence ?? `none`}` : status;
      return (0, scope.W.jsx)(scope.O, {
        mode: `wait`,
        initial: !1,
        children: (0, scope.W.jsxs)(
          scope.w.span,
          {
            'data-status': status,
            'data-comic-state': animationState,
            initial: { opacity: 0, scale: 0.8, y: -2 },
            animate: { opacity: 1, scale: 1, y: 0 },
            exit: { opacity: 0, scale: 0.8, y: 2 },
            transition: { type: `spring`, stiffness: 500, damping: 28 },
            className: (0, scope.R)(
              `status-badge`,
              `status-badge-${status}`,
              `status-badge-${animationState}`,
              `inline-flex min-w-[76px] select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1`,
              `text-[11px] font-medium ring-1 ring-inset`,
              badgePresentation.cls,
            ),
            children: [
              (0, scope.W.jsx)(scope.$i, { status: status, evidence: evidence }),
              badgePresentation.label,
            ],
          },
          animationKey,
        ),
      });
    };
    scope.$i = function $i({ status: status, evidence: evidence }) {
      let animationState = scope.Xi[status],
        indicatorClassName = (0, scope.R)(
          `status-badge-indicator`,
          `status-badge-indicator-${animationState}`,
        );
      return status === `running`
        ? (0, scope.W.jsx)(scope.u, {
            className: (0, scope.R)(indicatorClassName, `size-3 animate-spin`),
          })
        : status === `attention`
          ? (0, scope.W.jsx)(scope.p, { className: (0, scope.R)(indicatorClassName, `size-3`) })
          : status === `failed`
            ? (0, scope.W.jsx)(scope.g, { className: (0, scope.R)(indicatorClassName, `size-3`) })
            : status === `done`
              ? evidence === `manual`
                ? (0, scope.W.jsx)(scope.w.span, {
                    className: indicatorClassName,
                    initial: { scale: 0, rotate: -30 },
                    animate: { scale: 1, rotate: 0 },
                    transition: { type: `spring`, stiffness: 600, damping: 18 },
                    children: (0, scope.W.jsx)(scope.Tt, { className: `size-3` }),
                  })
                : evidence === `unverified` || !evidence
                  ? (0, scope.W.jsx)(scope.Se, {
                      className: (0, scope.R)(indicatorClassName, `size-3`),
                    })
                  : evidence === `verified`
                    ? (0, scope.W.jsx)(scope.w.span, {
                        className: indicatorClassName,
                        initial: { scale: 0, rotate: -30 },
                        animate: { scale: 1, rotate: 0 },
                        transition: { type: `spring`, stiffness: 600, damping: 18 },
                        children: (0, scope.W.jsx)(scope.U, { className: `size-3 stroke-[3]` }),
                      })
                    : (0, scope.W.jsx)(scope.w.span, {
                        className: indicatorClassName,
                        initial: { scale: 0, rotate: -30 },
                        animate: { scale: 1, rotate: 0 },
                        transition: { type: `spring`, stiffness: 600, damping: 18 },
                        children: (0, scope.W.jsx)(scope.o, { className: `size-3 stroke-[3]` }),
                      })
              : (0, scope.W.jsx)(`span`, {
                  className: (0, scope.R)(indicatorClassName, `size-1.5 rounded-full bg-current`),
                });
    };
    scope.ea = function ea(checkinResult) {
      if (!checkinResult?.ok) return null;
      if (checkinResult.manual) return `manual`;
      let verdict = checkinResult.metrics?.verdict;
      return verdict === `rewarded`
        ? checkinResult.metrics?.source === `visible-reward` ||
          checkinResult.metrics?.source === `checkin-ledger`
          ? `reported`
          : `verified`
        : verdict === `unchanged` || verdict === `already-used`
          ? `observed`
          : `unverified`;
    };
    scope.ta = function ta(evidence, checkinResult) {
      return evidence === `verified`
        ? `额度确实增加了，签到成功可确认`
        : evidence === `reported` && checkinResult?.metrics?.source === `checkin-ledger`
          ? `签到卡记录了今天的奖励，余额差分未确认本轮增加`
          : evidence === `reported`
            ? `签到卡显示本次奖励，余额接口尚未同步`
            : evidence === `observed` && checkinResult?.metrics?.source === `checkin-ledger`
              ? `站点明确显示今日已签到，本次未重复点击，余额未变化`
              : evidence === `observed`
                ? `读到了签到前后的额度，但额度没有变化`
                : evidence === `unverified`
                  ? `读不到额度变化，「成功」仅来自站点提示，扩展无法确认`
                  : evidence === `manual` && checkinResult?.metrics?.verdict === `rewarded`
                    ? `你手动标记的；增加量按已保存余额的总额度差值估算，可能包含同期间其它入账`
                    : evidence === `manual` && checkinResult?.metrics
                      ? `你手动标记的；已比较历史余额，但总额度没有增加`
                      : evidence === `manual`
                        ? `你手动标记的；没有历史余额基线，无法计算增加量`
                        : null;
    };
    scope.aa = function aa({ code: failureCode }) {
      let failureGuidance = scope.ia[failureCode];
      return failureGuidance
        ? (0, scope.W.jsx)(scope.w.div, {
            initial: { opacity: 0, y: -4 },
            animate: { opacity: 1, y: 0 },
            transition: { duration: 0.18 },
            'data-diagnosis-code': failureCode,
            className: (0, scope.R)(
              `rounded-lg px-2.5 py-2 ring-1 ring-inset`,
              `bg-amber-500/[0.07] ring-amber-500/20 dark:bg-amber-400/[0.06]`,
            ),
            children: (0, scope.W.jsxs)(`div`, {
              className: `flex gap-2`,
              children: [
                (0, scope.W.jsx)(scope.g, {
                  className: `mt-px size-3.5 shrink-0 text-amber-600 dark:text-amber-400`,
                }),
                (0, scope.W.jsxs)(`div`, {
                  className: `min-w-0 space-y-1.5`,
                  children: [
                    (0, scope.W.jsx)(`p`, {
                      'data-diagnosis-title': !0,
                      className: `text-[11px] font-semibold text-amber-900 dark:text-amber-100`,
                      children: failureGuidance.title,
                    }),
                    (0, scope.W.jsx)(`p`, {
                      className: `text-[11px] leading-relaxed text-ink-800/70 dark:text-ink-100/60`,
                      children: failureGuidance.detail,
                    }),
                    (0, scope.W.jsxs)(`div`, {
                      className: `space-y-0.5`,
                      children: [
                        (0, scope.W.jsxs)(`p`, {
                          className: `flex items-center gap-1 text-[10px] font-medium text-amber-800/80 dark:text-amber-200/80`,
                          children: [
                            (0, scope.W.jsx)(scope.qe, { className: `size-3 shrink-0` }),
                            `下一步`,
                          ],
                        }),
                        (0, scope.W.jsx)(`ul`, {
                          'data-diagnosis-actions': !0,
                          className: `space-y-0.5`,
                          children: failureGuidance.nextActions.map((nextAction, actionIndex) =>
                            (0, scope.W.jsxs)(
                              `li`,
                              {
                                className: `flex gap-1.5 text-[11px] leading-relaxed text-ink-800/60 dark:text-ink-100/50`,
                                children: [
                                  (0, scope.W.jsxs)(`span`, {
                                    className: `shrink-0 opacity-45`,
                                    children: [actionIndex + 1, `.`],
                                  }),
                                  (0, scope.W.jsx)(`span`, { children: nextAction }),
                                ],
                              },
                              actionIndex,
                            ),
                          ),
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          })
        : null;
    };
    scope.Ba = function Ba({ rows: historyRows, quotaPerUnit: quotaPerUnit, family: family }) {
      let quotaScale = { quotaPerUnit: quotaPerUnit, family: family };
      return (0, scope.W.jsxs)(`section`, {
        'aria-label': `余额历史`,
        children: [
          (0, scope.W.jsxs)(`div`, {
            className: `flex items-center justify-between gap-2 text-[10px] text-slate-500`,
            children: [
              (0, scope.W.jsxs)(`span`, {
                className: `inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200`,
                children: [(0, scope.W.jsx)(scope.a, { className: `size-3` }), `余额记录`],
              }),
              (0, scope.W.jsxs)(`span`, { children: [`最近 `, historyRows.length, ` 个日期`] }),
            ],
          }),
          (0, scope.W.jsx)(`div`, {
            className: `mt-1 divide-y divide-slate-200 dark:divide-slate-700`,
            children: historyRows.map((historyRow) => {
              let dayLabel = (0, scope.Va)(historyRow.day),
                balanceChange =
                  historyRow.withinDayDelta == null
                    ? historyRow.previousDay && historyRow.previousDayDelta != null
                      ? {
                          label: `较${(0, scope.Va)(historyRow.previousDay).label}`,
                          value: historyRow.previousDayDelta,
                        }
                      : null
                    : { label: `当天`, value: historyRow.withinDayDelta },
                balanceSourceDescription =
                  historyRow.latest.source === `visible`
                    ? `页面可见余额；页面未提供累计消耗时，差额证据较弱`
                    : `结构化余额接口`;
              return (0, scope.W.jsxs)(
                `div`,
                {
                  'data-balance-day': historyRow.day,
                  className: `grid min-w-0 grid-cols-[minmax(82px,0.8fr)_minmax(100px,1fr)] items-center gap-x-3 gap-y-1 py-1.5 text-[10px] sm:grid-cols-[minmax(100px,0.8fr)_minmax(110px,1fr)_minmax(150px,1.3fr)]`,
                  children: [
                    (0, scope.W.jsxs)(`div`, {
                      className: `min-w-0`,
                      children: [
                        (0, scope.W.jsx)(`span`, {
                          className: `font-semibold text-slate-700 dark:text-slate-200`,
                          children: dayLabel.label,
                        }),
                        dayLabel.detail &&
                          (0, scope.W.jsx)(`span`, {
                            className: `ml-1 text-slate-400`,
                            children: dayLabel.detail,
                          }),
                      ],
                    }),
                    (0, scope.W.jsxs)(`div`, {
                      className: `flex min-w-0 items-center gap-1.5`,
                      children: [
                        (0, scope.W.jsx)(`span`, {
                          className: `font-semibold tabular-nums text-slate-800 dark:text-slate-100`,
                          children: (0, scope.ae)(
                            historyRow.latest.quota,
                            quotaScale,
                            historyRow.latest.symbol,
                          ),
                        }),
                        (0, scope.W.jsx)(`span`, {
                          title: balanceSourceDescription,
                          className: (0, scope.R)(
                            `shrink-0 font-medium`,
                            historyRow.latest.source === `visible`
                              ? `text-amber-600 dark:text-amber-400`
                              : `text-blue-600 dark:text-blue-400`,
                          ),
                          children: historyRow.latest.source === `visible` ? `页面` : `API`,
                        }),
                      ],
                    }),
                    (0, scope.W.jsxs)(`div`, {
                      className: `col-span-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-500 sm:col-span-1 sm:justify-end`,
                      children: [
                        balanceChange &&
                          (0, scope.W.jsxs)(`span`, {
                            children: [
                              balanceChange.label,
                              ` `,
                              (0, scope.W.jsx)(`strong`, {
                                className: (0, scope.R)(
                                  `tabular-nums`,
                                  balanceChange.value > 0
                                    ? `text-emerald-600 dark:text-emerald-400`
                                    : balanceChange.value < 0
                                      ? `text-rose-600 dark:text-rose-400`
                                      : `text-slate-600 dark:text-slate-300`,
                                ),
                                children: (0, scope.Ha)(
                                  balanceChange.value,
                                  quotaScale,
                                  historyRow.latest.symbol,
                                ),
                              }),
                            ],
                          }),
                        historyRow.checkinReward != null &&
                          (0, scope.W.jsxs)(`span`, {
                            className: `text-emerald-700 dark:text-emerald-300`,
                            children: [
                              `奖励 `,
                              (0, scope.W.jsxs)(`strong`, {
                                className: `tabular-nums`,
                                children: [
                                  `+`,
                                  (0, scope.ne)(
                                    historyRow.checkinReward,
                                    quotaScale,
                                    historyRow.checkinRewardSymbol,
                                  ),
                                ],
                              }),
                            ],
                          }),
                      ],
                    }),
                  ],
                },
                historyRow.day,
              );
            }),
          }),
        ],
      });
    };
    scope.Va = function Va(day, currentDate = new Date()) {
      let dayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
      if (!dayMatch) return { label: day };
      let year = Number(dayMatch[1]),
        month = Number(dayMatch[2]),
        dayOfMonth = Number(dayMatch[3]),
        currentDayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((0, scope.q)(currentDate));
      if (!currentDayMatch) return { label: day };
      let currentYear = Number(currentDayMatch[1]),
        daysAgo =
          Date.UTC(currentYear, Number(currentDayMatch[2]) - 1, Number(currentDayMatch[3])) /
            864e5 -
          Date.UTC(year, month - 1, dayOfMonth) / 864e5,
        monthDayLabel = `${month}月${dayOfMonth}日`;
      return daysAgo === 0
        ? { label: `今天`, detail: monthDayLabel }
        : daysAgo === 1
          ? { label: `昨天`, detail: monthDayLabel }
          : daysAgo === 2
            ? { label: `前天`, detail: monthDayLabel }
            : year === currentYear
              ? { label: monthDayLabel }
              : { label: `${year}年${monthDayLabel}` };
    };
    scope.Ha = function Ha(delta, quotaScale, currencySymbol) {
      let formattedAmount = (0, scope.ne)(Math.abs(delta), quotaScale, currencySymbol);
      return delta > 0
        ? `+${formattedAmount}`
        : delta < 0
          ? `-${formattedAmount}`
          : formattedAmount;
    };
    scope.Ua = function Ua(metrics, quotaPerUnit, family) {
      let rewardSymbol = metrics?.rewardSymbol ?? metrics?.balanceSymbol;
      return metrics?.verdict === `rewarded` && metrics.reward
        ? `+${(0, scope.ne)(metrics.reward, { quotaPerUnit: quotaPerUnit, family: family }, rewardSymbol)}`
        : null;
    };
  },
  initialize(scope, step, modules) {
    switch (step) {
      case 1: {
        scope.kr = `手动标记为已签到`;
        break;
      }
      case 3: {
        scope.Yi = {
          pending: `bg-amber-500/15 text-amber-600 dark:text-amber-400 ring-amber-500/30`,
          running: `bg-brand-500/15 text-brand-600 dark:text-brand-400 ring-brand-500/30`,
          attention: `bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 ring-cyan-500/30`,
          done: `bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-emerald-500/30`,
          failed: `bg-rose-500/15 text-rose-600 dark:text-rose-400 ring-rose-500/30`,
        };
        break;
      }
      case 4: {
        scope.Xi = {
          pending: `thunder-flicker`,
          running: `armor-reactor`,
          attention: `mystic-portal`,
          done: `shield-glint`,
          failed: `titan-impact`,
        };
        break;
      }
      case 5: {
        scope.Zi = {
          verified: `bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-emerald-500/30`,
          reported: `bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 ring-cyan-500/30`,
          observed: `bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-emerald-500/30`,
          unverified: `bg-ink-100 text-ink-800/70 ring-black/8 dark:bg-white/10 dark:text-ink-100/75 dark:ring-white/15`,
          manual: `bg-ink-100 text-ink-800/70 ring-black/8 dark:bg-white/10 dark:text-ink-100/75 dark:ring-white/15`,
        };
        break;
      }
      case 6: {
        scope.Z = {
          SELECTOR_MISMATCH: `selector-mismatch`,
          ELEMENT_MISMATCH: `element-mismatch`,
          CHECKIN_TARGET_AMBIGUOUS: `checkin-target-ambiguous`,
          WORKFLOW_CONFIG: `workflow-config`,
          IDENTITY_ROUTE_UNREACHABLE: `identity-route-unreachable`,
          IDENTITY_EVIDENCE_CONFLICT: `identity-evidence-conflict`,
          IDENTITY_UNCONFIRMED: `identity-unconfirmed`,
          LOGIN_UNCONFIRMED: `login-unconfirmed`,
          LOGIN_REJECTED: `login-rejected`,
          TERMS_PENDING: `terms-pending`,
          LOGIN_OBSCURED: `login-obscured`,
          ACCOUNT_COMPLETION_REQUIRED: `account-completion-required`,
          AUTH_EXPIRED: `auth-expired`,
          SESSION_SWITCH_FAILED: `session-switch-failed`,
          SITE_UNAVAILABLE: `site-unavailable`,
          SITE_REJECTED: `site-rejected`,
          ACCESS_DENIED: `access-denied`,
          MANUAL_REQUIRED: `manual-required`,
          NO_CHECKIN_ENTRY: `no-checkin-entry`,
          CHECKIN_TIMEOUT: `checkin-timeout`,
          CHECKIN_SUBMITTED_UNVERIFIED: `checkin-submitted-unverified`,
          PAGE_TIMEOUT: `page-timeout`,
          OBSCURED: `obscured`,
          CHECKIN_UNVERIFIED: `checkin-unverified`,
          CLICK_UNCONFIRMED: 'click-unconfirmed',
          CHECKIN_NO_BASELINE: `checkin-no-baseline`,
          CONTROL_DISABLED: `control-disabled`,
          PROXY_UNREACHABLE: `proxy-unreachable`,
          NETWORK_FAILURE: `network-failure`,
          UNKNOWN: `unknown`,
        };
        break;
      }
      case 7: {
        scope.na = `在账号行点「学习本站流程」重新演示一遍：登录入口/字段不对就重演登录，签到控件不对就演到完成一次签到`;
        break;
      }
      case 8: {
        scope.ra = `在账号行点「学习本站流程」重新演示一遍（先过一遍资料页再进签到页）`;
        break;
      }
      case 9: {
        scope.ia = {
          [scope.Z.SELECTOR_MISMATCH]: {
            title: `页面上找不到要操作的控件`,
            detail: `登录页或签到页的结构与保存的选择器对不上，通常是站点改版了（class 变了、按钮改名、控件挪了位置）。`,
            nextActions: [
              scope.na,
              `展开账号详情，看最后一步卡在找什么元素；日志里的「页面可点元素」列出的是页面上真实存在的按钮`,
            ],
          },
          [scope.Z.ELEMENT_MISMATCH]: {
            title: `命中了错误的元素`,
            detail: `保存的选择器还在，但它现在指向的已经不是当初学习的那个控件 —— 同文案按钮变多、列表增删导致位置错位，都可能是原因。`,
            nextActions: [
              scope.na,
              `展开账号详情，对比日志里的「期望指纹 / 实际指纹」，能看出站点把哪个字段改掉了`,
            ],
          },
          [scope.Z.CHECKIN_TARGET_AMBIGUOUS]: {
            title: `无法确定要点击的签到控件`,
            detail: `已保存的签到按钮未能定位，页面上又有多个相似的签到或领取控件。扩展无法确认应该点击哪一个，因此未点击这些候选控件，并停止了本次签到。这不是账号身份核验失败。`,
            nextActions: [
              `等待签到页面加载完成后重新执行，查看是否仍停在同一个签到步骤`,
              `若仍失败，在「学习本站流程」中核对并重新记录要点击的签到按钮，不需要修改账号密码或身份读取位置`,
            ],
          },
          [scope.Z.WORKFLOW_CONFIG]: {
            title: `已保存的学习流程配置不完整`,
            detail: `流程本身缺少必要环节（例如没有记录到能显示当前账号的资料页）。这不是登录状态失效，重试也不会变好。`,
            nextActions: [
              `在账号行点「学习本站流程」重录一遍：先访问能显示当前账号的个人资料页，再完成签到，最后点「结束学习」`,
              `若不想用录制流程：编辑本站，把签到方式切回「自动识别」`,
            ],
          },
          [scope.Z.IDENTITY_ROUTE_UNREACHABLE]: {
            title: `没有到达账号核验页面`,
            detail: `自动登录或换号后，流程没能进入账号核验页，或在页面间反复跳转后停止。当前账号尚未核对，因此本轮没有继续签到。`,
            nextActions: [
              `展开账号详情，查看最后停留的页面，确认本站登录页和账号核验页地址能够正常打开`,
              `保留已保存的本站流程，重新执行一次，让换号后的流程从起点进入账号核验页`,
              `若每次都跳回登录页，核对该账号密码及站点登录状态`,
            ],
          },
          [scope.Z.IDENTITY_UNCONFIRMED]: {
            title: `无法确认当前登录的是目标账号`,
            detail: `本轮没有取得足够且一致的身份信息，或自动换号后读到的仍是其他账号。扩展已停止签到，避免把结果记到错误账号。账号备注和第三方显示名不会覆盖已绑定的用户 ID。`,
            nextActions: [
              `展开账号详情，对照日志里的当前用户 ID、目标用户 ID 和最终核验原因`,
              `核对本账号保存的登录凭据；使用 GitHub 登录时，检查该账号的 GitHub 用户名或邮箱和密码`,
              `确认页面已完整加载后重新执行，扩展会使用已保存的本站流程重新登录和核对身份`,
            ],
          },
          [scope.Z.IDENTITY_EVIDENCE_CONFLICT]: {
            title: `账号身份信息相互冲突`,
            detail: `当前身份响应或页面读到了不同的用户 ID，复核后仍无法唯一确定当前账号。扩展已停止签到，并保留本账号原有的用户 ID 绑定。`,
            nextActions: [
              `展开账号详情，查看冲突的用户 ID、目标用户 ID 以及它们的读取来源`,
              `等待页面加载完成后重新执行，继续使用已保存的本站流程重新读取身份`,
              `若冲突持续存在，核对本账号的登录凭据，并确认站点页面显示的是目标账号`,
            ],
          },
          [scope.Z.LOGIN_UNCONFIRMED]: {
            title: `尚未确认当前登录账号`,
            detail: `扩展尚未成功读取当前账号，或本轮尚未取得足够的当前会话证据。页面可能仍在授权、验证、加载或补充资料阶段。网页已经显示登录账号时，当前用户接口仍可能拒绝扩展请求，页面保留的旧身份不能用于确认本轮账号。若网站刚返回的账号与页面个人资料不同，也不能确认当前账号。本账号本轮已停止签到，并保留当前登录状态；其他账号仍按队列原有规则处理。`,
            nextActions: [
              `若本站已经登录，刷新本站个人资料页，等待页面加载完成后重新执行；若仍在第三方授权页，先确认第三方授权已经返回本站，并完成页面要求的验证码或补充资料`,
              `展开账号详情，查看最后的核验原因；若账号信息不一致，先等页面加载完成，再核对页面显示的用户 ID 或唯一登录名后重新执行`,
              `若本站已经显示自己的用户 ID 或唯一登录名，可在「学习本站流程」的浮窗中点选该身份字段，保存本站共用的读取位置`,
            ],
          },
          [scope.Z.LOGIN_REJECTED]: {
            title: `站点明确报告登录失败`,
            detail: `登录页面返回了明确的错误提示，本轮没有建立可确认的登录会话。具体原因以站点返回的原话为准。`,
            nextActions: [
              `展开账号详情，查看「登录状态核验[login_rejected]」后的站点错误提示`,
              `核对本账号保存的登录方式和凭据，按站点错误提示处理后重新执行`,
            ],
          },
          [scope.Z.TERMS_PENDING]: {
            title: `条款更新通知尚未完成`,
            detail: `登录停在条款更新通知，点击继续后弹窗仍未消失，尚未进入登录表单。当前账号本轮记为失败，批量队列会继续处理下一个账号。`,
            nextActions: [
              `打开本站，阅读「条款更新通知」，按本人意愿完成条款选择`,
              `确认条款弹窗已经消失、登录入口可以操作后，回到扩展重新执行该账号`,
            ],
          },
          [scope.Z.LOGIN_OBSCURED]: {
            title: `登录入口被弹窗挡住了`,
            detail: `登录入口仍被页面弹窗遮挡，未能进入可操作的登录表单。当前账号本轮记为失败，批量队列会继续处理下一个账号。`,
            nextActions: [
              `展开账号详情，查看最后一步指出的登录入口和遮挡弹窗`,
              `打开本站处理该弹窗；若是条款更新通知，先阅读并按本人意愿完成选择，再重新执行该账号`,
            ],
          },
          [scope.Z.ACCOUNT_COMPLETION_REQUIRED]: {
            title: `登录后仍需完成账号设置`,
            detail: `第三方授权后，本站仍显示注册、绑定邮箱或补充资料的步骤。当前还没有进入完整的本站账号会话，因此本轮尚未继续签到。`,
            nextActions: [
              `切到本站标签页，查看仍需完成的注册、绑定或资料填写步骤`,
              `完成本站要求后重新执行，扩展会重新读取当前用户身份并核对目标账号`,
            ],
          },
          [scope.Z.AUTH_EXPIRED]: {
            title: `登录状态已失效`,
            detail: `站点不再认这个会话（cookie 过期、被别处登录顶下线，或站点主动清退了会话）。`,
            nextActions: [
              `直接再点一次执行，扩展会自动重新走登录`,
              `若反复失效，编辑账号核对密码是否仍然有效`,
            ],
          },
          [scope.Z.SESSION_SWITCH_FAILED]: {
            title: `无法安全切换到目标账号`,
            detail: `本站会话尚未确认已经结束，或换号后仍是其他账号。当前页面和身份读取结果没有形成足够的退出或换号证据，因此本轮尚未继续登录和签到。`,
            nextActions: [
              `确认当前加载的是最新版扩展（需要 Cookie 权限），然后在扩展管理页点一次「重新加载」`,
              `展开账号详情，看 Log 里是「清理失败」还是「仍有残留」，两者处理方式不同`,
              `关掉该站点的其它标签页后重试 —— 活着的页面会不断重建会话`,
            ],
          },
          [scope.Z.SITE_UNAVAILABLE]: {
            title: `站点暂时不可用`,
            detail: `站点源服务器返回了 5xx 或限流响应（网关错误、Cloudflare 源站故障）。这是站点侧的问题，与你的配置无关。`,
            nextActions: [
              `稍后重试，通常几分钟到几十分钟会自行恢复`,
              `确认在浏览器里直接打开该站点也是同样结果；如果你能打开、扩展不能，检查代理设置`,
            ],
          },
          [scope.Z.SITE_REJECTED]: {
            title: `站点明确拒绝了这次操作`,
            detail: `这是站点的业务规则（余额不足、活动结束、账号被封禁、理由与历史重复等），不是网络或配置问题。重试结果不会变。`,
            nextActions: [
              `展开账号详情，读站点返回的原话，通常会说明具体原因`,
              `按站点提示处理后（例如换一条领取理由、补充余额）再重试`,
            ],
          },
          [scope.Z.ACCESS_DENIED]: {
            title: `访问被站点拒绝（403）`,
            detail: `站点返回了 403 Forbidden。常见原因是出口 IP 所在地区被限制，或站点对你的 IP 做了风控拦截。`,
            nextActions: [
              `在账号行把代理换成与站点同地区的节点，再执行一次`,
              `确认该站点在浏览器里直接访问是否同样被拒；若直连正常，说明是代理出口被站点拉黑了`,
              `换一个浏览器配置（账号）访问对比，判断是站点风控还是账号问题`,
            ],
          },
          [scope.Z.MANUAL_REQUIRED]: {
            title: `网站要求本人验证或授权`,
            detail: `网站要求本人完成验证或授权。无人值守签到遇到这一步会结束本次任务，记为失败。队列会继续处理下一个账号。`,
            nextActions: [
              `打开网站，核对登录账号，按网站提示完成验证或授权`,
              `查看今天的签到记录。若还未签到，回到扩展重新执行该账号的签到`,
            ],
          },
          [scope.Z.NO_CHECKIN_ENTRY]: {
            title: `没找到可用的签到入口`,
            detail: `当前站点页面上没有可点击的签到控件，也没有能自动发现的签到入口链接。有的站点登录即算签到。`,
            nextActions: [
              `若该站点登录即算签到：编辑本站，把签到方式改为「登录即签到」`,
              `若签到入口在特定页面：编辑本站，手动指定签到页地址和按钮选择器`,
              scope.ra,
            ],
          },
          [scope.Z.CHECKIN_TIMEOUT]: {
            title: `签到任务超时`,
            detail: `本次签到超过时限，后台已结束任务并记为失败。队列会继续处理下一个账号。`,
            nextActions: [
              `先查看网站今天的签到记录，确认该账号是否已经签到`,
              `若还未签到，查看执行记录的最后一步，确认页面能正常打开后重新执行`,
            ],
          },
          [scope.Z.PAGE_TIMEOUT]: {
            title: `页面长时间没有加载出来`,
            detail: `等待页面或页面里的元素超时。可能是站点响应慢、网络/代理慢，或者页面把自己渲染成了空白。`,
            nextActions: [
              `在浏览器里直接打开该站点，确认页面本身能打开；打不开说明是站点或网络问题`,
              `若用了代理，换一个节点再试 —— 慢节点会让每个请求都吃满超时`,
              `展开账号详情，看日志停在「打开页面」还是「等待控件」，据此判断是页面没来还是控件没来`,
            ],
          },
          [scope.Z.OBSCURED]: {
            title: `控件被弹窗挡住了`,
            detail: `页面上有公告或弹窗盖住了签到控件，扩展清完遮挡仍然点不到目标。`,
            nextActions: [
              `先手动把站点的公告/弹窗关掉，再重新执行一次`,
              `若每次都被同一个弹窗挡住：编辑本站，在「关闭弹窗选择器」里补上它的关闭按钮`,
              scope.ra,
            ],
          },
          [scope.Z.CLICK_UNCONFIRMED]: {
            title: '浏览器未确认点击',
            detail:
              '浏览器没有及时返回点击结果。扩展无法确认本次操作是否生效，已停止当前任务。批量签到会继续处理下一个账号。',
            nextActions: [
              '打开本站，查看这个账号今天的签到记录',
              '确认今天还没有签到后，再执行这个账号',
            ],
          },
          [scope.Z.CHECKIN_UNVERIFIED]: {
            title: `无法确认今天的签到结果`,
            detail: `扩展没有取得足够的信息来确认该账号今天是否签到。无人值守签到会将本次任务记为失败，继续处理下一个账号。`,
            nextActions: [
              `打开网站，核对当前账号和今天的签到记录`,
              `若还未签到，确认本站的签到方式与实际操作一致后重新执行`,
            ],
          },
          [scope.Z.CHECKIN_SUBMITTED_UNVERIFIED]: {
            title: `签到结果未确认`,
            detail: `已提交签到操作，但页面没有返回明确的今日签到结果。扩展未重复提交，避免重复签到。无人值守队列会继续处理下一个账号，本次记为失败。`,
            nextActions: [
              `查看网站今天的签到记录，确认这次提交是否已经生效`,
              `若今天仍未签到，确认页面状态后重新执行该账号`,
            ],
          },
          [scope.Z.CHECKIN_NO_BASELINE]: {
            title: `已登录，但无法确认奖励到账`,
            detail: `本站配置为「登录即签到」，这一轮扩展已经完成登录。确认到账要对比登录前后的余额，但这个账号在本轮开始前 36 小时内没有一次成功读到的余额，没有可对比的基线；页面上也没有「已签到 / 签到成功」之类的完成提示。这次已经读到并保存了当前余额，下一轮就有基线可用。`,
            nextActions: [
              `切到本站标签页确认今天的额度/余额是否已经增加；增加了就在账号行手动标记完成`,
              `下一轮执行会用这次保存的余额做基线，通常不用额外处理；两次执行间隔不要超过 36 小时`,
              `若本站其实是登录后仍需点一次签到按钮的站点：在账号行点「学习本站流程」重录一遍（先过一遍资料页再进签到页）`,
            ],
          },
          [scope.Z.CONTROL_DISABLED]: {
            title: `签到控件存在但当前不可点`,
            detail: `按钮在页面上，但处于禁用态。常见两种原因：站点还没把签到状态拉回来（渲染早于接口返回），或这个账号今天已经完成、被限制。`,
            nextActions: [
              `在浏览器里打开该签到页，看按钮旁边写了什么 —— 写着「今日已签到」就无需再处理`,
              `若页面上没有已完成字样：等一分钟再执行一次，站点状态接口回来后按钮通常会解禁`,
              `若长期禁用：在账号行点「学习本站流程」重录一遍，录下真正可点的那个控件`,
            ],
          },
          [scope.Z.PROXY_UNREACHABLE]: {
            title: `本机代理端口没有程序在监听`,
            detail: `扩展把流量发到了本机代理端口，但那里没有任何程序接住它 —— 内核（Clash Verge / mihomo）没启动，或该节点的本地端口还没生效。`,
            nextActions: [
              `启动 Clash Verge（或其它内核），确认它正在运行且监听日志里能看到对应端口`,
              `在「代理管理」里重新同步 / 扫描本机出口，确认端口号是当前内核真实监听的那个`,
              `如果不用代理：编辑账号，把代理改为「不使用代理（直连）」`,
            ],
          },
          [scope.Z.NETWORK_FAILURE]: {
            title: `网络请求失败`,
            detail: `请求没能到达站点：DNS 解析不了、出口不通、连接被重置，或请求超时。`,
            nextActions: [
              `检查本机网络与站点是否可达（在浏览器里直接打开一次）`,
              `账号配了代理时：去「代理管理」测一次该出口，不通就换节点`,
              `若只有这个站点失败，多半是站点侧或该出口被墙，换一个节点再试`,
            ],
          },
          [scope.Z.UNKNOWN]: {
            title: `没能归类的失败`,
            detail: `日志里的线索不足以判断属于哪一类。`,
            nextActions: [
              `展开账号详情，把最后几步日志读完 —— 关键线索通常在最后两行`,
              `若仍看不出原因，去站点编辑里核对登录页和签到页地址是否还正确`,
            ],
          },
        };
        break;
      }
      case 10: {
        scope.oa = [
          { code: scope.Z.CLICK_UNCONFIRMED, patterns: [unconfirmedClickPattern] },
          {
            code: scope.Z.TERMS_PENDING,
            patterns: [/[条條]款更新通知尚未完成/],
          },
          {
            code: scope.Z.LOGIN_OBSCURED,
            patterns: [/登录入口被弹窗遮挡/],
          },
          {
            code: scope.Z.IDENTITY_EVIDENCE_CONFLICT,
            patterns: [/登录状态核验\[identity_conflict\]/, /身份证据冲突/, /不同用户\s*ID/i],
          },
          {
            code: scope.Z.CHECKIN_TIMEOUT,
            patterns: [/签到超过 \d+ 分钟未完成，后台已结束任务/],
          },
          { code: scope.Z.CHECKIN_NO_BASELINE, patterns: [/本轮已登录，但没有签到动作可确认/] },
          {
            code: scope.Z.CHECKIN_UNVERIFIED,
            patterns: [
              /没有签到动作可确认/,
              /未读到签到结果证据/,
              /未确认今日签到/,
              /未显示今日签到结果/,
              /无法确认「登录即签到」/,
              /无法把「登录即签到」归因到本轮/,
            ],
          },
          {
            code: scope.Z.CHECKIN_SUBMITTED_UNVERIFIED,
            patterns: [/提交后未能确认今日签到结果，未重复提交/],
          },
          {
            code: scope.Z.WORKFLOW_CONFIG,
            patterns: [
              /学习签到路线缺少身份核验页/,
              /学习签到流程没有记录到可核验账号的身份页/,
              /工作流没有配置任何步骤/,
              /学到的流程未通过校验/,
            ],
          },
          {
            code: scope.Z.IDENTITY_ROUTE_UNREACHABLE,
            patterns: [
              /身份核验页(?:无法|未能|仍未)(?:到达|进入)/,
              /跳转(?:预算|次数|限制)[^，。；\n]{0,20}(?:用尽|耗尽|达到上限)/,
              /已达到(?:页面)?跳转(?:次数)?(?:上限|限制)/,
            ],
          },
          {
            code: scope.Z.IDENTITY_UNCONFIRMED,
            patterns: [
              /登录身份核验未通过/,
              /账号身份核验未通过/,
              /账号发生变化/,
              /无法确认当前账号/,
              /无法核对学习流程中的当前账号/,
              /本轮未确认当前页面属于该账号/,
              /尚未确认页面账号/,
              /本次登录后还不能确认是账号/,
              /当前登录身份与账号 .+ 不一致/,
              /Token 身份(?:尚未|未能)确认/,
              /身份核验页仍未显示可核对的账号身份/,
              /本站用户 ID 尚未绑定/,
              /身份仍不匹配，已达到自动切换次数上限/,
              /个人资料页无法确认当前登录的是账号/,
              /个人资料页当前登录的不是账号/,
              /OAuth 返回后(?:仍无法确认当前身份|核对到当前登录的是别的账号)/,
              /无法确认浏览器里登录的是不是本账号/,
              /当前浏览器登录的是别的账号/,
              /已自动切换过 GitHub 账号/,
              /登录状态核验\[(?:identity_unstable|identity_verifying)\]/,
              /当前登录身份[^，。；\n]{0,24}(?:发生变化|未形成连续一致|尚未形成连续一致)/,
            ],
          },
          {
            code: scope.Z.MANUAL_REQUIRED,
            patterns: [
              /(?:要求|需要)本人/,
              /验证码/,
              /人机验证/,
              /安全验证/,
              /turnstile/i,
              /captcha/i,
              /等待你在/,
              /授权页/,
              /(?:请完成|请先完成|需要你|等待你)[^，。；\n]{0,10}(?:滑块|图形|行为|智能)?(?:验证|校验)/,
              /登录状态核验\[(?:second_factor_pending|challenge_pending)\]/,
            ],
          },
          {
            code: scope.Z.ACCOUNT_COMPLETION_REQUIRED,
            patterns: [
              /登录状态核验\[account_completion_required\]/,
              /授权后仍需完成注册、绑定或补充账号资料/,
            ],
          },
          {
            code: scope.Z.LOGIN_REJECTED,
            patterns: [/登录状态核验\[login_rejected\]/, /站点返回登录失败：/],
          },
          {
            code: scope.Z.AUTH_EXPIRED,
            patterns: [/(?:登录(?:状态|会话|态)?|会话)(?:已失效|已过期)/],
          },
          {
            code: scope.Z.LOGIN_UNCONFIRMED,
            patterns: [
              /当前用户接口拒绝当前会话/,
              /不采用页面保留的旧身份/,
              /本轮未确认账号，已停止签到并保留当前登录状态/,
              /(?:身份|当前用户)接口[^\n]*\bHTTP\s*401\b/i,
              /登录状态核验\[(?:oauth_pending|login_form_visible|login_entry_visible|success_evidence_missing|account_shell_unverified|session_token_missing|session_probe_rejected|identity_api_unavailable|identity_response_unusable|identity_sources_disagree)\]/,
              /网站(?:接口)?返回的当前账号与页面个人资料不同/,
              /OAuth\s*尚未返回本站/i,
              /未取得可见登录成功控件或连续一致的当前用户身份/,
              /OAuth\s*授权后缺少明确的登录成功证据/i,
              /(?:重新)?登录后缺少明确(?:的)?(?:登录)?成功证据/,
              /登录成功(?:尚未|未能|无法)确认/,
              /登录完成(?:尚未|未能|无法)确认/,
              /当前登录状态(?:尚未|未能|无法)确认/,
              /登录成功证据(?:不足|缺失|未取得)/,
            ],
          },
          {
            code: scope.Z.CHECKIN_TARGET_AMBIGUOUS,
            patterns: [/工作流[^\n]*命中\s*\d+\s*个(?:签到)?候选[^\n]*无法确定唯一目标/],
          },
          {
            code: scope.Z.ELEMENT_MISMATCH,
            patterns: [/指纹失配/, /命中了错误的元素/, /命中的元素不符/],
          },
          {
            code: scope.Z.PROXY_UNREACHABLE,
            patterns: [/没有程序在监听/, /端口.{0,12}没人监听/, /没有任何程序接住/],
          },
          {
            code: scope.Z.SESSION_SWITCH_FAILED,
            patterns: [
              /无法清除.*Cookie/i,
              /Cookie.*(?:残留|权限|清理失败)/i,
              /无法退出当前(?:站点会话|账号)/,
              /无法安全切换.*账号/,
              /退出操作没有真正结束会话/,
              /退出后会话仍然有效/,
              /退出后的登录状态尚未确认/,
            ],
          },
          {
            code: scope.Z.AUTH_EXPIRED,
            patterns: [/登录态/, /未登录/, /凭据有误/, /401/, /登录失效/, /重新登录/],
          },
          {
            code: scope.Z.ACCESS_DENIED,
            patterns: [
              /403/,
              /forbidden/i,
              /access\s*denied/i,
              /访问被拒(?:绝)?/,
              /地区(?:限制|不可用|不支持)/,
              /不支持.{0,8}(?:国家|地区)/,
            ],
          },
          {
            code: scope.Z.SITE_REJECTED,
            patterns: [
              /被拒绝/,
              /显式失败/,
              /不允许/,
              /已封禁/,
              /余额不足/,
              /活动已结束/,
              /理由与历史重复/,
            ],
          },
          {
            code: scope.Z.SITE_UNAVAILABLE,
            patterns: [
              /页面暂不可用/,
              /服务(?:器)?暂不可用/,
              /server\s+(?:unavailable|error)/i,
              /\bHTTP[^\d\n]{0,6}5\d{2}\b/i,
              /状态码[^\d\n]{0,4}5\d{2}/,
              /\bstatus(?:\s*code)?[^\d\n]{0,6}5\d{2}\b/i,
              /(?:返回|响应|状态)[^\d\n]{0,6}5\d{2}/,
              /\b(?:returns?|returned|responded|response)[^\d\n]{0,10}5\d{2}\b/i,
              /bad gateway/i,
              /网关/,
              /限流/,
              /too many/i,
            ],
          },
          {
            code: scope.Z.OBSCURED,
            patterns: [/遮挡/, /被盖住/, /挡住了.*(?:按钮|控件|元素)/, /未关闭的公告/],
          },
          {
            code: scope.Z.PAGE_TIMEOUT,
            patterns: [
              /连接站点超时/,
              /ERR_CONNECTION_TIMED_OUT/i,
              /ERR_TIMED_OUT/i,
              /工作流等待超时/,
              /等待.*(?:元素|控件|页面|加载).*超时/,
              /页面.{0,10}(?:加载|响应).{0,10}超时/,
              /加载超时/,
              /导航.{0,6}超时/,
              /仍未离开空白页/,
              /导航未生效/,
            ],
          },
          {
            code: scope.Z.CONTROL_DISABLED,
            patterns: [
              /按钮(?:当前)?(?:已|处于)?禁用/,
              /控件(?:当前)?不可点/,
              /按钮不可点/,
              /disabled.{0,12}(?:without|no)\s+.{0,12}(?:already|success)/i,
            ],
          },
          {
            code: scope.Z.NETWORK_FAILURE,
            patterns: [/网络/, /代理/, /dns/i, /连接被/, /err_/i, /timeout/i, /超时/],
          },
          {
            code: scope.Z.NO_CHECKIN_ENTRY,
            patterns: [/未自动发现同源签到入口/, /没有可点元素/, /不支持自动签到/],
          },
          {
            code: scope.Z.SELECTOR_MISMATCH,
            patterns: [/找不到/, /未找到/, /当前页没有/, /选择器/, /未命中/],
          },
        ];
        break;
      }
      case 11: {
        scope.sa = [
          /(?:未|没有|未见|尚未|未曾|无)(?:发现|检测到|出现|需|需额外|检出|观察到)?(?:额外的?|任何)?(?:人机|安全|滑块|图形|行为|智能)?(?:验证|校验|验证码)(?:证据|要求)?(?!.*(?:检测到|出现|弹出|触发|提示|要求|需要|等待你|未完成|无法完成|失败|错误|超时|请完成|请先完成))/,
          /无(?:需|需额外)(?:额外的?|任何)?(?:人机|安全|滑块|图形|行为|智能)?(?:验证|校验|验证码)/,
          /本次点击未出现额外的人机交互要求/,
          /验证已自动完成/,
          /已通过验证信号确认完成/,
          /在首次点击保护期间已自行完成/,
          /^验证控件布局已稳定/,
          /首次点击保护：再等待/,
          /宿主已出现 [\d.]+s，进入内部就绪检查$/,
          /^第 \d+ 次点击前已定位/,
          /^第 \d+ 次可信点击已发出/,
          /^等待\S*验证完成中\.\.\./,
          /^扩展版本\s/,
          /^本站卡片还没学过签到流程，共用同一域名站点/,
          /^使用 Chrome\/系统网络设置/,
          /^登录方式：/,
          /^已启用扩展代理/,
          /^已启用代理/,
          /^已清除 \d+ 项本地登录态/,
          /^切换账号:/,
          /^已调用站点退出接口/,
          /^已注入 Token 到/,
          /^已确认对应公告消失或目标遮挡解除：/,
          /^公告关闭点击回执未确认，但已确认对应弹窗消失或目标遮挡解除：/,
          /^遮挡已清除，继续点击$/,
          /^公告关闭按钮已收到(?:浏览器可信|DOM)点击：/,
          /^关闭了 \d+ 个公告\/弹窗$/,
          /^未发现公告弹窗$/,
          /^当前遮挡层没有可安全点击的公告关闭按钮，未对归属不明的浮层按 Esc$/,
          /^发现登录表单，需要重新登录$/,
          /^发现登录入口，需要登录$/,
          /^当前为自动识别签到：/,
        ];
        break;
      }
    }
  },
  storeProperties: {
    store_Li_saveBalance(scope) {
      return {
        async saveBalance(accountId, balance) {
          return (0, scope.X)(async () => {
            let balancesByAccountId = await scope.z.get(scope.M.balances, {}),
              previousBalance = balancesByAccountId[accountId],
              currencySymbol = balance.symbol ?? previousBalance?.symbol,
              currentBalance = currencySymbol ? { ...balance, symbol: currencySymbol } : balance,
              updatedBalance = {
                ...previousBalance,
                ...currentBalance,
                daily: (0, scope.Tr)(previousBalance, currentBalance),
              };
            (delete updatedBalance.error,
              await scope.z.set(scope.M.balances, {
                ...balancesByAccountId,
                [accountId]: updatedBalance,
              }));
          });
        },
      };
    },
    store_Li_saveCheckinReward(scope) {
      return {
        async saveCheckinReward(
          accountId,
          checkinReward,
          rewardDay,
          rewardAt = Date.now(),
          rewardSymbol,
        ) {
          return (0, scope.X)(async () => {
            let balancesByAccountId = await scope.z.get(scope.M.balances, {}),
              previousBalance = balancesByAccountId[accountId],
              balance = previousBalance ?? {
                quota: 0,
                usedQuota: 0,
                at: rewardAt,
                error: `余额尚未读取`,
              },
              checkinRewardSymbol =
                rewardSymbol ??
                (previousBalance?.checkinRewardDay === rewardDay &&
                previousBalance.checkinReward === checkinReward
                  ? previousBalance.checkinRewardSymbol
                  : void 0),
              updatedBalance = {
                ...balance,
                checkinReward: checkinReward,
                checkinRewardDay: rewardDay,
                checkinRewardAt: rewardAt,
                daily: (0, scope.Er)(
                  balance.daily,
                  rewardDay,
                  checkinReward,
                  rewardAt,
                  void 0,
                  checkinRewardSymbol,
                ),
              };
            (checkinRewardSymbol
              ? (updatedBalance.checkinRewardSymbol = checkinRewardSymbol)
              : delete updatedBalance.checkinRewardSymbol,
              await scope.z.set(scope.M.balances, {
                ...balancesByAccountId,
                [accountId]: updatedBalance,
              }));
          });
        },
      };
    },
    store_Li_clearBalance(scope) {
      return {
        async clearBalance(accountId) {
          return (0, scope.X)(async () => {
            let balancesByAccountId = await scope.z.get(scope.M.balances, {});
            if (!(accountId in balancesByAccountId)) return;
            let remainingBalances = { ...balancesByAccountId };
            (delete remainingBalances[accountId],
              await scope.z.set(scope.M.balances, remainingBalances));
          });
        },
      };
    },
    store_Li_saveBalanceError(scope) {
      return {
        async saveBalanceError(accountId, errorMessage) {
          return (0, scope.X)(async () => {
            let balancesByAccountId = await scope.z.get(scope.M.balances, {}),
              previousBalance = balancesByAccountId[accountId];
            await scope.z.set(scope.M.balances, {
              ...balancesByAccountId,
              [accountId]: {
                ...previousBalance,
                quota: previousBalance?.quota ?? 0,
                usedQuota: previousBalance?.usedQuota ?? 0,
                at: Date.now(),
                error: errorMessage,
              },
            });
          });
        },
      };
    },
    store_Ui_resultOf(scope, setState, getState) {
      return {
        resultOf(accountId) {
          return getState().results[accountId];
        },
      };
    },
    store_Ui_balanceOf(scope, setState, getState) {
      return {
        balanceOf(accountId) {
          return getState().balances[accountId];
        },
      };
    },
    store_Ui_refreshBalances(scope, setState, getState) {
      return {
        async refreshBalances(accountIds) {
          if (accountIds.length === 0) return { refreshed: 0, failed: 0 };
          setState({
            refreshingBalances: new Set([...getState().refreshingBalances, ...accountIds]),
          });
          try {
            let refreshResponse = await (0, scope.H)({
              type: `REFRESH_BALANCE`,
              accountIds: accountIds,
            });
            if (!refreshResponse.ok) throw Error(refreshResponse.error);
            return (
              await getState().load(),
              {
                refreshed: refreshResponse.feature?.refreshed ?? 0,
                failed: refreshResponse.feature?.failed ?? 0,
              }
            );
          } finally {
            let refreshingAccountIds = new Set(getState().refreshingBalances);
            for (let accountId of accountIds) refreshingAccountIds.delete(accountId);
            setState({ refreshingBalances: refreshingAccountIds });
          }
        },
      };
    },
  },
});
