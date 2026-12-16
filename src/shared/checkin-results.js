import { checkinRules } from '../../output/rust/checkin-rules.js';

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
  if (status === 401 || status === 403)
    return { verdict: 'auth-expired', message: `登录态无效（HTTP ${status}）` };
  if (status === 404 || status === 405)
    return { verdict: 'unsupported', message: `站点没有这个签到接口（HTTP ${status}）` };
  if (status === 408 || status >= 500)
    return { verdict: 'unreadable', message: `签到接口未返回可靠结果（HTTP ${status}）` };
  if (isHtmlResponse(contentType, body))
    return { verdict: 'unsupported', message: '接口返回 HTML 页面而非 JSON' };
  let payload;
  try {
    payload = responseObject(JSON.parse(body));
  } catch {
    payload = null;
  }
  if (!payload && status >= 400)
    return { verdict: 'unsupported', message: `接口返回 HTTP ${status}` };
  const data = responseObject(payload?.data);
  const message = payload ? responseMessage(payload) : '';
  const text = checkinMessageWithoutTotals(payload ? message : body);
  const current = !excludesCheckinMessage(text);
  const verdict = ['unreadable', 'claims-failure', 'claims-already', 'claims-success'][
    checkinRules().checkin_response(
      status >= 400 || payload?.success === false || data?.success === false,
      payload?.already === true || data?.already === true,
      current &&
        (payload?.success === true ||
          data?.success === true ||
          payload?.code === 0 ||
          payload?.ret === 1),
      current && matches(text, words.already),
      current && matches(text, words.success),
    )
  ];
  const descriptions = {
    'claims-already': '接口提示今日已签到',
    'claims-success': payload ? '接口返回成功标志' : '接口返回签到成功',
    'claims-failure': `接口返回失败（HTTP ${status}）`,
    unreadable: payload ? '响应缺少可识别的成功或已签到标志' : '响应不是 JSON 且无可识别文案',
  };
  return { verdict, message: message || descriptions[verdict] };
}

export function compareBalances(before, after) {
  if (
    !before ||
    !after ||
    (before.fromVisibleText &&
      after.fromVisibleText &&
      before.visiblePath &&
      after.visiblePath &&
      before.visiblePath !== after.visiblePath)
  )
    return { verdict: 'unknown' };
  const reward = after.quota + after.usedQuota - (before.quota + before.usedQuota);
  const usageDelta = after.usedQuota - before.usedQuota;
  const verdict = ['unchanged', 'already-used', 'rewarded'][
    checkinRules().balance_change(reward, usageDelta)
  ];
  return {
    reward,
    usageDelta,
    balanceDelta: after.quota - before.quota,
    verdict,
    quotaAfter: after.quota,
    ...(after.symbol ? { balanceSymbol: after.symbol } : {}),
  };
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
