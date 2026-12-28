import { checkinRules } from '../../output/rust/checkin-rules.js';
import { withRustF64 } from './rust-buffer.js';

export const unconfirmedClickPattern =
  /浏览器未确认点击|可信点击阶段「[^」]+」超时|点击结果可能未知|没有响应 TRUSTED_POINTER_CLICK/;

export const checkinSuccessWords = [
  '签到成功',
  '打卡成功',
  '领取成功',
  '奖励到账',
  'check-in success',
  'checked in successfully',
];

export const checkinAlreadyWords = [
  '已签到',
  '已经签到',
  '重复签到',
  'already checked in',
  'checked in today',
  '已打卡',
  '已领取',
];

const checkinReceiptWords = [...checkinAlreadyWords, ...checkinSuccessWords];

export function checkinRequestHeaders(method, body, headers) {
  return {
    ...(method === 'POST' ? { 'Idempotency-Key': `"${crypto.randomUUID()}"` } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...headers,
  };
}

export function checkinMessageWithoutTotals(text) {
  return text.replace(
    /[，,。！!\s]+(?:已)?(?:累计|累計|连续|連續|总计|總計)\s*(?:已)?(?:签到|簽到|打卡)\s*\d+\s*(?:天|日|次)[。！!\s]*$/,
    '',
  );
}

export function excludesCheckinMessage(text) {
  if (
    /昨天|昨日|前天|前日|累计|累計|连续|連續|总计|總計|历史|歷史|记录|記錄|日历|日曆|说明|說明|规则|規則|例如|示例|尚未|未签到|未簽到|签到失败|簽到失敗|未成功|(?:已签到|已簽到)\s*\d+\s*(?:天|日|次)/.test(
      text,
    ) ||
    /\b(?:yesterday|history|records?|legend|example|last (?:week|month|year)|(?:a|one|\d+) (?:days?|weeks?|months?|years?) ago)\b/i.test(
      text,
    ) ||
    /\b(?:not|never|[a-z]+n['’]t)\s+(?:(?:yet|already)\s+)?checked\s+in\b/i.test(text)
  )
    return true;
  if (!/\balready\s+(?:signed|logged)\s+in\b/i.test(text)) return false;
  const message = text.toLowerCase();
  return !checkinReceiptWords.some((word) => message.includes(word));
}

export function responseObject(value) {
  return typeof value === 'object' && value && !Array.isArray(value) ? value : null;
}

export function responseMessage(payload) {
  const data = responseObject(payload.data);
  const message = payload.message ?? payload.msg ?? data?.message ?? data?.msg;
  return typeof message === 'string' ? message : '';
}

export function isHtmlResponse(contentType, body) {
  const type = contentType.toLowerCase();
  const start = body.trimStart().slice(0, 512);
  return (
    type.includes('text/html') ||
    type.includes('application/xhtml+xml') ||
    /^<!doctype\s+html\b|^<html\b|<(?:head|body|form)\b/i.test(start)
  );
}

export function readCheckinResponse(status, contentType, body, words, matches) {
  const rules = checkinRules();
  const transport = rules.checkin_response_transport(status, isHtmlResponse(contentType, body));
  if (transport === 4) return { verdict: 'auth-expired', message: `登录态无效（HTTP ${status}）` };
  if (transport === 5)
    return { verdict: 'unsupported', message: `站点没有这个签到接口（HTTP ${status}）` };
  if (transport === 6)
    return { verdict: 'unreadable', message: `签到接口未返回可靠结果（HTTP ${status}）` };
  if (transport === 7) return { verdict: 'unsupported', message: '接口返回 HTML 页面而非 JSON' };
  let payload;
  try {
    payload = responseObject(JSON.parse(body));
  } catch {
    payload = null;
  }
  const data = responseObject(payload?.data);
  const message = payload ? responseMessage(payload) : '';
  const text = checkinMessageWithoutTotals(payload ? message : body);
  const current = !excludesCheckinMessage(text);
  const decision = rules.resolve_checkin_response(
    status,
    false,
    !!payload,
    responseBooleanCode(payload?.success),
    responseBooleanCode(data?.success),
    payload?.already === true,
    data?.already === true,
    typeof payload?.code === 'number' ? payload.code : NaN,
    typeof payload?.ret === 'number' ? payload.ret : NaN,
    current,
    matches(text, words.already),
    matches(text, words.success),
  );
  if (decision === 8) return { verdict: 'unsupported', message: `接口返回 HTTP ${status}` };
  const verdict = ['unreadable', 'claims-failure', 'claims-already', 'claims-success'][decision];
  const descriptions = {
    'claims-already': '接口提示今日已签到',
    'claims-success': payload ? '接口返回成功标志' : '接口返回签到成功',
    'claims-failure': `接口返回失败（HTTP ${status}）`,
    unreadable: payload ? '响应缺少可识别的成功或已签到标志' : '响应不是 JSON 且无可识别文案',
  };
  return { verdict, message: message || descriptions[verdict] };
}

function responseBooleanCode(value) {
  return typeof value === 'boolean' ? Number(value) + 1 : 0;
}

export function readTodayCheckinReward(text, quotaPerUnit, parseDisplayedAmount) {
  const earned =
    /(?:今日|今天)\s*已获得\s*[:：]?\s*(?:US(?=[$＄]))?((?:[$＄¥￥]|usd|cny|rmb)\s*\d[\d,]*(?:\.\d+)?)/i.exec(
      text,
    );
  if (!earned) return null;
  const completed = text.split(/[\r\n]/).some((line) => {
    const receipt = checkinMessageWithoutTotals(line);
    return (
      /(?:今日|今天)\s*已(?:经)?签到|签到成功|\bchecked\s+in\s+today\b/i.test(receipt) &&
      !excludesCheckinMessage(receipt)
    );
  });
  if (!completed) return null;
  const amount = parseDisplayedAmount(earned[1]);
  if (!amount) return null;
  return { reward: amount.amount * quotaPerUnit, symbol: amount.symbol };
}

export function parseFormattedNumber(numericText) {
  if (numericText.includes(',')) {
    if (!/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(numericText)) return null;
    numericText = numericText.replace(/,/g, '');
  }
  const amount = Number(numericText);
  return Number.isFinite(amount) ? amount : null;
}

export function normalizeCurrencySymbol(currencyCode) {
  if (currencyCode === '¥' || currencyCode === '￥') return currencyCode;
  if (currencyCode) return /^(?:cny|rmb)$/i.test(currencyCode) ? '¥' : '$';
}

export const currentPointsPattern = /(?:^|\n)\s*当前积分\s*[:：]?\s*(-?\d[\d,]*(?:\.\d+)?)/im;
export const dailyPointsRewardPattern = /每日签到奖励\s*[+＋]\s*\d[\d,]*(?:\.\d+)?/;

function readBalanceAmount(text, pattern) {
  const match = text.match(pattern);
  if (!match) return null;
  const amount = parseFormattedNumber(match[2]);
  if (amount === null) return null;
  return { amount, symbol: normalizeCurrencySymbol(match[1]) };
}

function readBalanceTotal(text) {
  const current = readBalanceAmount(
    text,
    /(?:当前余额|账户余额|剩余额度|可用余额)\s*[:：]?\s*([$＄¥￥]|USD|CNY|RMB)?\s*(-?\d[\d,]*(?:\.\d+)?)/i,
  );
  if (current) return current;
  const parts = text.match(/(?:当前余额|账户余额|剩余额度|可用余额)\s*[:：]?\s*([\s\S]{0,120})/i);
  if (parts) {
    const free = readBalanceAmount(
      parts[1],
      /免费(?:余额)?\s*[:：]?\s*([$＄¥￥]|USD|CNY|RMB)?\s*(-?\d[\d,]*(?:\.\d+)?)/i,
    );
    const paid = readBalanceAmount(
      parts[1],
      /付费(?:余额)?\s*[:：]?\s*([$＄¥￥]|USD|CNY|RMB)?\s*(-?\d[\d,]*(?:\.\d+)?)/i,
    );
    if (free && paid)
      return { amount: free.amount + paid.amount, symbol: free.symbol ?? paid.symbol };
    if (free || paid) return free ?? paid;
  }
  return readBalanceAmount(
    text,
    /(?:余额|\bbalance\b)\s*[:：]?\s*([$＄¥￥]|USD|CNY|RMB)?\s*(-?\d[\d,]*(?:\.\d+)?)/i,
  );
}

export function readDisplayedBalance(text, quotaPerUnit) {
  if (!text) return null;
  const points =
    text.match(currentPointsPattern) ??
    text.match(/(?:^|\n)\s*饼友\s*[·•・]\s*积分\s*[:：]?\s*(-?\d[\d,]*(?:\.\d+)?)/im);
  if (points) {
    const quota = parseFormattedNumber(points[1]);
    if (quota !== null) return { quota, usedQuota: null, symbol: '积分' };
  }
  if (dailyPointsRewardPattern.test(text)) return null;
  const balance = readBalanceTotal(text);
  if (!balance) return null;
  const usage = readBalanceAmount(
    text,
    /(?:历史消耗|累计已用|累计消耗)\s*[:：]?\s*([$＄¥￥]|USD|CNY|RMB)?\s*(-?\d[\d,]*(?:\.\d+)?)/i,
  );
  const units = quotaPerUnit > 0 ? quotaPerUnit : 1;
  return {
    quota: balance.amount * units,
    usedQuota: usage && usage.symbol === balance.symbol ? usage.amount * units : null,
    ...(balance.symbol ? { symbol: balance.symbol } : {}),
  };
}

export function parseNumericValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

export function parseBalanceResponse(response) {
  if (!response || response.success === false) return null;
  const account = response.data ?? response;
  const quota = parseNumericValue(account.quota);
  if (quota !== null)
    return {
      quota,
      usedQuota: parseNumericValue(account.used_quota) ?? parseNumericValue(account.usedQuota),
    };
  const free = parseNumericValue(account.free_balance) ?? parseNumericValue(account.freeBalance);
  const paid =
    parseNumericValue(account.paid_balance) ??
    parseNumericValue(account.paidBalance) ??
    parseNumericValue(account.balance);
  if (free === null && paid === null) return null;
  return { quota: (free ?? 0) + (paid ?? 0), usedQuota: null };
}

function encodeBalanceSnapshot(snapshot, includeUsage) {
  const path = snapshot?.visiblePath || '';
  const pathUnits = Array.from({ length: path.length }, (_, index) => path.charCodeAt(index));
  return [
    Number(!!snapshot),
    snapshot?.quota,
    includeUsage ? snapshot.usedQuota : 0,
    Number(!!snapshot?.fromVisibleText),
    pathUnits.length,
    ...pathUnits,
  ];
}

export function compareBalances(before, after) {
  const includeUsage = before?.usedQuota != null && after?.usedQuota != null;
  return withRustF64(
    [...encodeBalanceSnapshot(before, includeUsage), ...encodeBalanceSnapshot(after, includeUsage)],
    (rules, pointer, length) => {
      rules.compare_checkin_balances(pointer, length);
      const [verdict, reward, usageDelta, balanceDelta, quotaAfter] = new Float64Array(
        rules.memory.buffer,
        pointer,
        5,
      );
      if (verdict === 0) return { verdict: 'unknown' };
      return {
        reward,
        ...(includeUsage ? { usageDelta } : {}),
        balanceDelta,
        verdict: ['unknown', 'unchanged', 'already-used', 'rewarded'][verdict],
        quotaAfter,
        ...(after.symbol ? { balanceSymbol: after.symbol } : {}),
      };
    },
  );
}

export function loginCheckinConfirmed(pageResult, loggedInNow, balanceIncreased) {
  return !!checkinRules().login_checkin_confirmed(
    pageResult === 'already',
    loggedInNow,
    pageResult === 'success',
    balanceIncreased,
  );
}

export function directCheckinOutcome({
  sameAccount,
  ledgerReward,
  balanceChange,
  response,
  checkedToday,
}) {
  return [
    'identity-unverified',
    'ledger-reward',
    'balance-reward',
    'already',
    'checked-today',
    'unverified',
  ][
    checkinRules().direct_checkin_outcome(
      sameAccount,
      ledgerReward != null,
      balanceChange.verdict === 'rewarded',
      response.verdict === 'claims-already',
      checkedToday,
    )
  ];
}
