import { bindContentState } from '../../shared/content-runtime.js';
import { requestProfileScreenshot } from '../../shared/content-support.js';
import {
  checkinSuccessWords,
  unconfirmedClickPattern,
  checkinAlreadyWords,
  compareBalances,
  currentPointsPattern,
  dailyPointsRewardPattern,
  normalizeCurrencySymbol,
  parseBalanceResponse,
  parseFormattedNumber,
  parseNumericValue,
  readDisplayedBalance,
  responseObject,
  responseMessage,
  isHtmlResponse,
} from '../../shared/checkin-results.js';
import { registerLoginPage } from './login-page.js';
import { registerNotices } from './notices.js';
import { registerAccountSession } from './account-session.js';
import { registerCheckinResults } from './results.js';
import { registerWorkflowReplay } from './workflow-replay.js';
import { registerSiteCheckin } from './site-checkin.js';
import { registerTaskExecution } from './task-execution.js';

function createBuiltinSite(id, name, loginUrl, options) {
  return {
    id,
    name,
    loginUrl,
    favicon: new URL(`/favicon.ico`, loginUrl).href,
    builtin: true,
    ...options,
    selectors: { ...options.selectors },
    closeModalSelectors: [...options.closeModalSelectors],
    checkin: options.checkin ? { ...options.checkin } : void 0,
    adapter: options.adapter ? { ...options.adapter } : void 0,
  };
}

export function createCheckinAutoContent(__contentScope, sessionEvidence) {
  const operations = {
    f: createBuiltinSite,
    wa: parseFormattedNumber,
    Ta: normalizeCurrencySymbol,
    Ma: readDisplayedBalance,
    Fa: parseNumericValue,
    Ia: parseBalanceResponse,
    Wa: compareBalances,
    hf: responseObject,
    gf: responseMessage,
    _f: isHtmlResponse,
  };

  const loginPage = registerLoginPage(__contentScope, operations);
  registerNotices(__contentScope, operations, loginPage);
  registerAccountSession(__contentScope, operations, sessionEvidence);
  const checkinResults = registerCheckinResults(__contentScope, operations);
  registerWorkflowReplay(__contentScope, operations);
  const siteCheckin = registerSiteCheckin(__contentScope, operations, {
    ...checkinResults,
    findVisibleLogoutControl: loginPage.findVisibleLogoutControl,
  });
  registerTaskExecution(__contentScope, operations, siteCheckin);

  const __contentState = bindContentState(__contentScope, [
    ...Object.keys(operations),
    'r',
    'i',
    'a',
    'o',
    's',
    'c',
    'l',
    'u',
    'd',
    'tt',
    'F',
    'nt',
    'rt',
    'it',
    'at',
    'st',
    'ct',
    'lt',
    'ut',
    'ft',
    'pt',
    'mt',
    'gt',
    'bt',
    'Tt',
    'Et',
    'Dt',
    'Ot',
    'kt',
    'At',
    'jt',
    'Mt',
    'Nt',
    'Pt',
    'Ut',
    '$t',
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
    'Pn',
    'Fn',
    'Hn',
    'or',
    'sr',
    'cr',
    'Sr',
    'Cr',
    'wr',
    'zr',
    'Br',
    'Hr',
    'Jr',
    'Yr',
    'ni',
    'ri',
    'ii',
    'ai',
    'oi',
    'identityProbeHints',
    'ci',
    'pi',
    'mi',
    'hi',
    'yi',
    'bi',
    'ia',
    'aa',
    'oa',
    'sa',
    'ca',
    'ha',
    'ga',
    '_a',
    'va',
    'ya',
    'ba',
    'xa',
    'Sa',
    'Na',
    'Pa',
    'Va',
    'Ua',
    'Ka',
    'qa',
    'Ja',
    'Ya',
    'Xa',
    'Za',
    'Qa',
    '$a',
    'eo',
    'K',
    'mo',
    'ho',
    'Ku',
    'Yu',
    'Xu',
    'ed',
    'td',
    'nd',
    'rd',
    'id',
    'ad',
    'od',
    'sd',
    'cd',
    'pd',
    '_d',
    'Rd',
    'zd',
    'Bd',
    'Xd',
    'Zd',
    'bf',
    'xf',
    'Sf',
    'Cf',
    'wf',
    'Tf',
    'Rf',
    '$f',
    'ep',
    'tp',
    'np',
    'rp',
    'ip',
    '_p',
    'yp',
    'bp',
    'xp',
    'Sp',
    'Q',
    'Gp',
    'Kp',
    'Yp',
    '$p',
    'em',
    'tm',
    'Vm',
    'Hm',
    'Um',
    'Wm',
    'Gm',
    'Km',
    'qm',
    'Jm',
    'Ym',
    'Xm',
    'Zm',
    'Qm',
    '$m',
    'eh',
    'th',
    '$',
    'nh',
    'rh',
    'ih',
    'sh',
    'Gg',
  ]);
  Object.assign(__contentState, operations);
  return {
    state: __contentState,
    api: {
      runTask(task, callbacks) {
        return (0, __contentScope.runCheckinTask)(task, callbacks);
      },
      compareIdentity(...args) {
        return (0, __contentScope.Zi)(...args);
      },
      readIdentity(...args) {
        return (0, __contentScope.qi)(...args);
      },
      detectPageLogin(...args) {
        return (0, __contentScope.detectPageLogin)(...args);
      },
      readLoginOptions(...args) {
        return (0, __contentScope.readLoginOptions)(...args);
      },
      readLoginState(...args) {
        return (0, __contentScope.readLoginState)(...args);
      },
      findSelectedLoginControl(...args) {
        return (0, __contentScope.findSelectedLoginControl)(...args);
      },
      readPageIdentity() {
        return (0, __contentScope.Bi)();
      },
      install() {
        return __contentScope.Gg.main();
      },
    },
    initializers: [
      {
        order: 0,
        run() {
          __contentState.r = [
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
        },
      },
      {
        order: 1,
        run() {
          __contentState.i = [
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
        },
      },
      {
        order: 2,
        run() {
          __contentState.a = [
            `input[autocomplete="current-password"]`,
            `#password`,
            `input[name="password"]`,
            `input[type="password"]`,
          ];
        },
      },
      {
        order: 4,
        run() {
          __contentState.o = {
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
        },
      },
      {
        order: 5,
        run() {
          __contentState.s = {
            NEW_API: `new-api`,
            SUB2API: `sub2api`,
            VO_API_V2: `voapi-v2`,
            UNSUPPORTED: `unsupported`,
          };
        },
      },
      {
        order: 7,
        run() {
          __contentState.c = {
            id: `kid1412`,
            label: `1412's API`,
            siteType: __contentScope.o.NEW_API,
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
              closeModalSelectors: __contentScope.r,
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
                siteType: __contentScope.o.NEW_API,
                family: __contentScope.s.NEW_API,
                checkinPath: `/profile`,
                checkin: {
                  pathPatterns: [`/profile*`],
                  titleWords: [`每日签到`],
                },
                quotaPerUnit: 5e5,
              },
            },
          };
        },
      },
      {
        order: 9,
        run() {
          __contentState.l = {
            id: `futurehub`,
            label: `Future Hub`,
            siteType: __contentScope.o.NEW_API,
            fingerprints: { hostnames: [`api.futureppo.top`] },
            preset: {
              selectors: {
                username: __contentScope.i.join(`, `),
                password: __contentScope.a.join(`, `),
                submit: `button[type="submit"], button.semi-button-primary`,
              },
              loginMethod: `auto`,
              closeModalSelectors: __contentScope.r,
              adapter: {
                siteType: __contentScope.o.NEW_API,
                family: __contentScope.s.NEW_API,
                quotaPerUnit: 5e5,
              },
            },
          };
        },
      },
      {
        order: 10,
        run() {
          __contentState.u = {
            id: `anyrouter`,
            label: `AnyRouter`,
            siteType: __contentScope.o.ANYROUTER,
            fingerprints: {
              hostnames: [`anyrouter.top`],
              titleWords: [`any router`, `anyrouter`],
            },
            preset: {
              selectors: {
                username: __contentScope.i.join(`, `),
                password: __contentScope.a.join(`, `),
                submit: `button[type="submit"], button.semi-button-primary`,
              },
              loginMethod: `auto`,
              closeModalSelectors: __contentScope.r,
              adapter: {
                siteType: __contentScope.o.ANYROUTER,
                family: __contentScope.s.NEW_API,
                quotaPerUnit: 5e5,
              },
            },
          };
        },
      },
      {
        order: 12,
        run() {
          __contentState.d = {
            id: `new-api-next`,
            label: `已识别 new-api 中转站（新版界面）`,
            siteType: __contentScope.o.NEW_API,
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
              closeModalSelectors: __contentScope.r,
              successIndicator: `a[href="/keys"], a[href="/wallet"]`,
              adapter: {
                siteType: __contentScope.o.NEW_API,
                family: __contentScope.s.NEW_API,
                quotaPerUnit: 5e5,
              },
            },
          };
        },
      },
      {
        order: 33,
        run() {
          __contentState.tt = checkinSuccessWords;
        },
      },
      {
        order: 34,
        run() {
          __contentState.F = checkinAlreadyWords;
        },
      },
      {
        order: 35,
        run() {
          __contentState.nt = [`抽奖成功`, `抽奖完成`, `开奖成功`, `draw successful`];
        },
      },
      {
        order: 36,
        run() {
          __contentState.rt = [
            `今日梦火抽签次数已耗尽`,
            `This draw is complete`,
            `You have already drawn today`,
          ];
        },
      },
      {
        order: 37,
        run() {
          __contentState.it = (0, __contentScope.P)(/抽奖|抽签|翻牌|\b(?:start\s+)?draw\b/i);
        },
      },
      {
        order: 38,
        run() {
          __contentState.at = [
            `签到失败`,
            `打卡失败`,
            `领取失败`,
            `签到时发生错误`,
            `签到出错`,
            `check-in failed`,
            `checkin failed`,
            `sign-in failed`,
            `claim failed`,
          ];
        },
      },
      {
        order: 39,
        run() {
          __contentState.st = /(?:^|\/)(?:check-?in|daily-check-?in|sign-?in|attendance)(?:\/|$)/i;
        },
      },
      {
        order: 40,
        run() {
          __contentState.ct = (0, __contentScope.P)(
            /(?:签到|打卡|领取|check[\s-]?in|sign[\s-]?in|claim|daily\s*(?:bonus|reward|credit)|每日(?:奖励|福利|额度))/i,
          );
        },
      },
      {
        order: 41,
        run() {
          __contentState.lt = (0, __contentScope.P)(
            /(?:历史|记录|规则|日历|说明|明细|详情|history|calendar|rule|record|detail)/i,
          );
        },
      },
      {
        order: 42,
        run() {
          __contentState.ut = /^(?:disabled|is-disabled|[\w-]+-disabled)$/i;
        },
      },
      {
        order: 43,
        run() {
          __contentState.ft = [
            `dialog[open]`,
            `[role="dialog"]`,
            `[aria-modal="true"]`,
            `.semi-modal-mask`,
            `.semi-modal-wrap`,
            `.semi-modal`,
            `.ant-modal-mask`,
            `.ant-modal-wrap`,
            `.ant-modal`,
            `.MuiDialog-root`,
            `.modal`,
          ];
        },
      },
      {
        order: 44,
        run() {
          __contentState.pt = __contentScope.ft.join(`, `);
        },
      },
      {
        order: 45,
        run() {
          __contentState.mt =
            /^(?:关闭公告|今日关闭|关闭通知|标记已读|不再提示|不再显示|我已知悉|已知悉|我已了解|已了解|我已阅读|我知道了|知道了|稍后再说|以后再说|mark(?:ed)?\s+(?:as\s+)?read|don'?t show again|got it|dismiss)[。！!]?$/i;
        },
      },
      {
        order: 46,
        run() {
          __contentState.gt = new Set([
            `关闭`,
            `关掉`,
            `关闭窗口`,
            `关闭弹窗`,
            `关闭对话框`,
            `close`,
            `closedialog`,
            `closemodal`,
            `closewindow`,
            `closepopup`,
            `×`,
            `✕`,
            `✖`,
            `╳`,
            `x`,
          ]);
        },
      },
      {
        order: 47,
        run() {
          __contentState.bt = `textarea, input[type="text"], input:not([type]), [contenteditable="true"]`;
        },
      },
      {
        order: 48,
        run() {
          __contentState.Tt = 2500;
        },
      },
      {
        order: 49,
        run() {
          __contentState.Et = 6e3;
        },
      },
      {
        order: 50,
        run() {
          __contentState.Dt = 1e3;
        },
      },
      {
        order: 51,
        run() {
          __contentState.Ot = 250;
        },
      },
      {
        order: 52,
        run() {
          __contentState.kt = [
            `.semi-modal-mask`,
            `.ant-modal-mask`,
            `.ant-modal-wrap`,
            `.modal-backdrop`,
            `[class*="overlay" i][class*="modal" i]`,
            `[class*="mask" i][class*="modal" i]`,
            `.MuiBackdrop-root`,
            `dialog[open]`,
            `[role="dialog"]`,
            `[aria-modal="true"]`,
            `[data-slot="dialog-overlay"]`,
            `[data-slot="dialog-content"]`,
            `[class~="fixed"][class~="inset-0"]`,
          ];
        },
      },
      {
        order: 53,
        run() {
          __contentState.At = [`dialog[open]`, `[aria-modal="true"]`];
        },
      },
      {
        order: 54,
        run() {
          __contentState.jt = __contentScope.kt.join(`, `);
        },
      },
      {
        order: 55,
        run() {
          __contentState.Mt = [
            `dialog[open]`,
            `[role="dialog"]`,
            `[aria-modal="true"]`,
            `[data-slot="dialog-content"]`,
            `.semi-modal`,
            `.ant-modal`,
            `.MuiDialog-paper`,
            `.modal`,
          ].join(`, `);
        },
      },
      {
        order: 56,
        run() {
          __contentState.Nt = [
            `.semi-modal-mask`,
            `.ant-modal-mask`,
            `.modal-backdrop`,
            `.MuiBackdrop-root`,
            `[data-slot="dialog-overlay"]`,
            `[class*="overlay" i][class*="modal" i]`,
            `[class*="mask" i][class*="modal" i]`,
            `[class~="fixed"][class~="inset-0"]`,
          ].join(`, `);
        },
      },
      {
        order: 57,
        run() {
          __contentState.Pt = `${__contentScope.Mt}, .semi-modal-wrap, .ant-modal-wrap, .MuiDialog-container`;
        },
      },
      {
        order: 58,
        run() {
          __contentState.Ut = `button, [role="button"], input[type="button"], input[type="submit"], a[href="#"], a:not([href]), [onclick]`;
        },
      },
      {
        order: 59,
        run() {
          __contentState.$t = [
            `input[autocomplete="one-time-code"]`,
            `input[name*="otp" i]`,
            `input[id*="otp" i]`,
            `input[name*="totp" i]`,
            `input[id*="totp" i]`,
            `input[name*="mfa" i]`,
            `input[id*="mfa" i]`,
            `input[name*="2fa" i]`,
            `input[id*="2fa" i]`,
          ].join(`, `);
        },
      },
      {
        order: 61,
        run() {
          __contentState.nn =
            /(?:用户名|用户|账号|账户|邮箱|邮件|user\s*name|account|e-?mail|login)/i;
        },
      },
      {
        order: 62,
        run() {
          __contentState.rn =
            /(?:验证码|校验码|动态码|搜索|手机号|captcha|verify|verification|otp|totp|mfa|2fa|search)/i;
        },
      },
      {
        order: 63,
        run() {
          __contentState.an =
            /(?:api[-_\s]*(?:endpoint|url)|endpoint[-_\s]*(?:url)?|base[-_\s]*url|proxy[-_\s]*(?:url|address)|request[-_\s]*url|api\s*地址|接口(?:地址|配置)|请求地址|中转地址|代理地址|常用工具)/i;
        },
      },
      {
        order: 64,
        run() {
          __contentState.on = /(?:密码|口令|pass\s*word|passwd|passcode)/i;
        },
      },
      {
        order: 65,
        run() {
          __contentState.sn =
            /(?:新密码|确认密码|重复密码|设置密码|new\s*password|confirm\s*password|repeat\s*password|create\s*password)/i;
        },
      },
      {
        order: 66,
        run() {
          __contentState.cn = /(?:登录|登陆|sign\s*in|log\s*in)/i;
        },
      },
      {
        order: 67,
        run() {
          __contentState.ln =
            /(?:注册|创建账号|加入|sign\s*up|register|create\s*(?:an?\s*)?account|join)/i;
        },
      },
      {
        order: 68,
        run() {
          __contentState.un =
            /^(?:登录|登陆|立即登录|继续登录|登\s*录|log\s*in|sign\s*in|continue)$/i;
        },
      },
      {
        order: 69,
        run() {
          __contentState.dn = /(?:继续|下一步|下一页|确认|提交|continue|next|proceed|submit)/i;
        },
      },
      {
        order: 70,
        run() {
          __contentState.fn =
            /(?:注册|忘记|找回|验证码|github|google|linuxdo|oauth|sso|passkey|register|sign\s*up|forgot|captcha)/i;
        },
      },
      {
        order: 71,
        run() {
          __contentState.pn =
            /(?:同意|接受|agree|accept).*(?:协议|条款|隐私|terms?|privacy)|(?:协议|条款|隐私|terms?|privacy).*(?:同意|接受|agree|accept)/i;
        },
      },
      {
        order: 72,
        run() {
          __contentState.mn = /(?:captcha|turnstile|recaptcha|hcaptcha|人机|真人|验证码|安全验证)/i;
        },
      },
      {
        order: 78,
        run() {
          __contentState.Pn = [
            `邮箱或用户名`,
            `账号密码`,
            `密码登录`,
            `邮箱登录`,
            `账号登录`,
            `用户名登录`,
          ];
        },
      },
      {
        order: 79,
        run() {
          __contentState.Fn = [
            `github`,
            `linuxdo`,
            `linux do`,
            `google`,
            `passkey`,
            `apple`,
            `wechat`,
            `微信`,
            `qq`,
            `telegram`,
            `oauth`,
          ];
        },
      },
      {
        order: 80,
        run() {
          __contentState.Hn =
            /(?:登录|账号|账户|用户名|邮箱|密码|凭据).{0,24}(?:失败|错误|无效|不正确|不存在|已锁定|已过期|被拒绝)|(?:failed|error|invalid|incorrect|wrong|denied|expired|locked).{0,24}(?:login|account|user|email|password|credential|authentication|authorization)|(?:login|sign[\s-]?in|password|credential|authentication|authorization|oauth).{0,24}(?:failed|failure|error|invalid|incorrect|wrong|denied|expired|locked|cancelled|canceled)/i;
        },
      },
      {
        order: 81,
        run() {
          __contentState.or = [
            `同意并继续`,
            `同意並繼續`,
            `同意并登录`,
            `同意並登入`,
            `同意並登錄`,
            `同意并进入`,
            `同意並進入`,
            `我已阅读并同意`,
            `我已閱讀並同意`,
            `接受并继续`,
            `接受並繼續`,
            `agree and continue`,
            `accept and continue`,
          ];
        },
      },
      {
        order: 82,
        run() {
          __contentState.sr = /条款|條款|协议|協議|terms|agreement|policy|隐私|隱私/i;
        },
      },
      {
        order: 83,
        run() {
          __contentState.cr = /拒绝|拒絕|不同意|取消|decline|cancel|reject/i;
        },
      },
      {
        order: 84,
        run() {
          __contentState.Sr = `abcdefghijklmnopqrstuvwxyz`;
        },
      },
      {
        order: 85,
        run() {
          __contentState.Cr = 10;
        },
      },
      {
        order: 86,
        run() {
          __contentState.wr = 128;
        },
      },
      {
        order: 87,
        run() {
          __contentState.zr = {
            'New-API-User': __contentScope.o.NEW_API,
            'Veloera-User': __contentScope.o.VELOERA,
            'X-Api-User': __contentScope.o.V_API,
            'voapi-user': __contentScope.o.VO_API,
            'User-id': __contentScope.o.SUPER_API,
            'Rix-Api-User': __contentScope.o.RIX_API,
            'neo-api-user': __contentScope.o.NEO_API,
          };
        },
      },
      {
        order: 88,
        run() {
          __contentState.Br = Object.keys(__contentScope.zr);
        },
      },
      {
        order: 89,
        run() {
          __contentState.Hr = 5e5;
        },
      },
      {
        order: 90,
        run() {
          __contentState.Jr = {
            [__contentScope.s.NEW_API]: { checkinPath: `/console/personal` },
            [__contentScope.s.SUB2API]: { checkinPath: `/check-in` },
            [__contentScope.s.VO_API_V2]: {},
            [__contentScope.s.UNSUPPORTED]: {},
          };
        },
      },
      {
        order: 91,
        run() {
          __contentState.Yr = new Set([
            __contentScope.o.NEW_API,
            __contentScope.o.ONE_API,
            __contentScope.o.VELOERA,
            __contentScope.o.ONE_HUB,
            __contentScope.o.DONE_HUB,
            __contentScope.o.V_API,
            __contentScope.o.VO_API,
            __contentScope.o.SUPER_API,
            __contentScope.o.RIX_API,
            __contentScope.o.NEO_API,
            __contentScope.o.ANYROUTER,
          ]);
        },
      },
      {
        order: 92,
        run() {
          __contentState.ni = 6e4;
        },
      },
      {
        order: 93,
        run() {
          __contentState.ri = 2e4;
        },
      },
      {
        order: 94,
        run() {
          __contentState.ii = 4e3;
        },
      },
      {
        order: 95,
        run() {
          __contentState.ai = new Map();
          __contentState.identityProbeHints = new Map();
        },
      },
      {
        order: 96,
        run() {
          __contentState.oi = new Map();
        },
      },
      {
        order: 97,
        run() {
          __contentState.ci = [
            [`data`, `access_token`],
            [`access_token`],
            [`data`, `accessToken`],
            [`accessToken`],
          ];
        },
      },
      {
        order: 98,
        run() {
          __contentState.pi = {
            maxInputBytes: 1048576,
            maxDepth: 64,
            maxContainerLength: 65536,
            maxTextLength: 262144,
            maxTotalItems: 1e5,
          };
        },
      },
      {
        order: 99,
        run() {
          __contentState.mi = 2 ** 53 - 1;
        },
      },
      {
        order: 100,
        run() {
          __contentState.hi = class {
            bytes;
            limits;
            pos = 0;
            items = 0;
            constructor(e, t) {
              ((this.bytes = e), (this.limits = t));
            }
            done() {
              return this.pos >= this.bytes.length;
            }
            readItem(e) {
              (e > this.limits.maxDepth && (0, __contentScope.G)(`超出深度上限`),
                (this.items += 1),
                this.items > this.limits.maxTotalItems &&
                  (0, __contentScope.G)(`超出解码总量上限`));
              let t = this.readByte(),
                n = t >> 5,
                r = t & 31;
              if (
                (r === 31 && (0, __contentScope.G)(`不支持不定长度`),
                r > 27 && (0, __contentScope.G)(`非法的类型字节（保留的 additional info）`),
                n === 7)
              )
                return this.readSimpleOrFloat(r);
              let i = r < 24 ? r : this.readUintArgument(r);
              switch (n) {
                case 0:
                  return (i > __contentScope.mi && (0, __contentScope.G)(`整数超出安全范围`), i);
                case 1:
                  return (
                    i >= __contentScope.mi && (0, __contentScope.G)(`整数超出安全范围`),
                    -1 - i
                  );
                case 2:
                  (0, __contentScope.G)(`不支持字节串`);
                case 3:
                  return this.readText(i);
                case 4:
                  return this.readArray(i, e);
                case 5:
                  return this.readMap(i, e);
                default:
                  (0, __contentScope.G)(`不支持标签`);
              }
            }
            readSimpleOrFloat(e) {
              switch (e) {
                case 20:
                  return !1;
                case 21:
                  return !0;
                case 22:
                  return null;
                case 25:
                  return (0, __contentScope.gi)(this.readRaw16());
                case 26: {
                  let e = this.readRaw32(),
                    t = new DataView(new ArrayBuffer(4));
                  return (t.setUint32(0, e), t.getFloat32(0));
                }
                case 27: {
                  let e = this.readRaw32(),
                    t = this.readRaw32(),
                    n = new DataView(new ArrayBuffer(8));
                  return (n.setUint32(0, e), n.setUint32(4, t), n.getFloat64(0));
                }
                default:
                  (0, __contentScope.G)(`不支持的简单值`);
              }
            }
            readArray(e, t) {
              this.checkContainerLength(e);
              let n = [];
              for (let r = 0; r < e; r += 1) n.push(this.readItem(t + 1));
              return n;
            }
            readMap(e, t) {
              this.checkContainerLength(e);
              let n = Object.create(null);
              for (let r = 0; r < e; r += 1) {
                let e = this.readItem(t + 1),
                  r = this.readItem(t + 1);
                typeof e == `string` && (n[e] = r);
              }
              return n;
            }
            readText(e) {
              e > this.limits.maxTextLength && (0, __contentScope.G)(`超出文本长度上限`);
              let t = this.readBytes(e);
              try {
                return new TextDecoder(`utf-8`, { fatal: !0 }).decode(t);
              } catch {
                (0, __contentScope.G)(`文本不是合法 UTF-8`);
              }
            }
            checkContainerLength(e) {
              (e > this.limits.maxContainerLength && (0, __contentScope.G)(`超出容器长度上限`),
                e > this.bytes.length - this.pos &&
                  (0, __contentScope.G)(`数据不完整（容器长度超出剩余字节）`));
            }
            readUintArgument(e) {
              switch (e) {
                case 24:
                  return this.readByte();
                case 25:
                  return this.readRaw16();
                case 26:
                  return this.readRaw32();
                case 27: {
                  let e = this.readRaw32(),
                    t = this.readRaw32(),
                    n = e * 4294967296 + t;
                  return (n > __contentScope.mi && (0, __contentScope.G)(`整数超出安全范围`), n);
                }
                default:
                  (0, __contentScope.G)(`非法的类型字节（保留的 additional info）`);
              }
            }
            readByte() {
              return (
                this.pos >= this.bytes.length && (0, __contentScope.G)(`数据不完整`),
                this.bytes[this.pos++]
              );
            }
            readRaw16() {
              return (this.readByte() << 8) | this.readByte();
            }
            readRaw32() {
              return (
                this.readByte() * 16777216 +
                (this.readByte() << 16) +
                (this.readByte() << 8) +
                this.readByte()
              );
            }
            readBytes(e) {
              e > this.bytes.length - this.pos && (0, __contentScope.G)(`数据不完整`);
              let t = this.bytes.subarray(this.pos, this.pos + e);
              return ((this.pos += e), t);
            }
          };
        },
      },
      {
        order: 102,
        run() {
          __contentState.yi = 4e3;
        },
      },
      {
        order: 103,
        run() {
          __contentState.bi = 4e3;
        },
      },
      {
        order: 115,
        run() {
          __contentState.ia = currentPointsPattern;
        },
      },
      {
        order: 116,
        run() {
          __contentState.aa = /每日签到奖励/g;
        },
      },
      {
        order: 117,
        run() {
          __contentState.oa = dailyPointsRewardPattern;
        },
      },
      {
        order: 118,
        run() {
          __contentState.sa =
            /((?:19|20)\d{2})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})\s*日?/;
        },
      },
      {
        order: 119,
        run() {
          __contentState.ca = `www.hvoy.ai`;
        },
      },
      {
        order: 120,
        run() {
          __contentState.ha = [
            {
              pattern:
                /(?:今天|今日|today)[^\n]{0,24}?\+\s*((?:(?:[$＄¥￥]|(?:usd|cny|rmb)\s*)\s*)?\d[\d,]*(?:\.\d+)?)/i,
            },
            {
              pattern:
                /(?:签到|check[\s-]?in)[^\n]{0,24}?\+\s*((?:(?:[$＄¥￥]|(?:usd|cny|rmb)\s*)\s*)?\d[\d,]*(?:\.\d+)?)/i,
            },
            {
              pattern:
                /(?:今天|今日)\s*可得\s*[:：]?\s*((?:(?:[$＄¥￥]|(?:usd|cny|rmb)\s*)\s*)?\d[\d,]*(?:\.\d+)?)/i,
              requiresCheckedIn: !0,
            },
            {
              pattern:
                /(?:恭喜(?:获取|获得)|签到成功[^\n]{0,24}?(?:已)?获得)\s*(\d[\d,]*(?:\.\d+)?\s*积分)/i,
            },
          ];
        },
      },
      {
        order: 121,
        run() {
          __contentState.ga =
            /(?:套餐|价格|售价|订阅|档位|plan|price|pricing)[^\n]{0,12}?\+?\s*[$＄¥￥]?\s*\d[\d,]*(?:\.\d+)?(?:\s*\/\s*(?:月|年|mo|mo\.|month|year))?/gi;
        },
      },
      {
        order: 122,
        run() {
          __contentState._a =
            /(?:今天|今日)\s*已签到|已签到\s*(?:今天|今日)|\bchecked\s+in\s+today\b/i;
        },
      },
      {
        order: 123,
        run() {
          __contentState.va = /(?:每日签到|签到|check[\s-]?in|today\s+reward|(?:今天|今日)\s*\+)/i;
        },
      },
      {
        order: 124,
        run() {
          __contentState.ya = 2e4;
        },
      },
      {
        order: 125,
        run() {
          __contentState.ba = /已签到|已簽到|\bchecked\s*in\b/i;
        },
      },
      {
        order: 126,
        run() {
          __contentState.xa = /已签到\s*\d+\s*(?:天|日|次)|已簽到\s*\d+\s*(?:天|日|次)/gi;
        },
      },
      {
        order: 127,
        run() {
          __contentState.Sa = /(?:签到成功|簽到成功)[^\n]{0,24}?(?:已)?获得|恭喜(?:获取|获得)/i;
        },
      },
      {
        order: 128,
        run() {
          __contentState.Na = [`/api/user/self`, `/api/user/info`];
        },
      },
      {
        order: 129,
        run() {
          __contentState.Pa = [`/api/v1/check-in/status`, `/api/v1/auth/me`];
        },
      },
      {
        order: 130,
        run() {
          __contentState.Va = 4e3;
        },
      },
      {
        order: 131,
        run() {
          __contentState.Ua = 1e-9;
        },
      },
      {
        order: 132,
        run() {
          __contentState.Ka = `fapi.leileihog.top`;
        },
      },
      {
        order: 133,
        run() {
          __contentState.qa = `/profile`;
        },
      },
      {
        order: 134,
        run() {
          __contentState.Ja = `/lottery`;
        },
      },
      {
        order: 135,
        run() {
          __contentState.Ya = 12e3;
        },
      },
      {
        order: 136,
        run() {
          __contentState.Xa = 15e3;
        },
      },
      {
        order: 137,
        run() {
          __contentState.Za = 2500;
        },
      },
      {
        order: 138,
        run() {
          __contentState.Qa = 220;
        },
      },
      {
        order: 139,
        run() {
          __contentState.$a = 800;
        },
      },
      {
        order: 140,
        run() {
          __contentState.eo =
            /(?:今日|今天|本日)已抽(?:奖)?|(?:今日|今天)抽奖次数已用完|\bdraw completed\b|\bno draws left today\b/i;
        },
      },
      {
        order: 141,
        run() {
          __contentState.K = class extends Error {};
        },
      },
      {
        order: 142,
        run() {
          __contentState.mo = 0;
        },
      },
      {
        order: 143,
        run() {
          __contentState.ho = null;
        },
      },
      {
        order: 224,
        run() {
          __contentState.Ku = /^\/[a-z]{2}(?:[-_][a-z]{2})?(?=\/)/i;
        },
      },
      {
        order: 225,
        run() {
          __contentState.Yu = (0, __contentScope.P)(
            /帮助|教程|演示|示例|预览|前往|进入|查看|去签到|help|tutorial|demo|preview/i,
          );
        },
      },
      {
        order: 226,
        run() {
          __contentState.Xu = (0, __contentScope.P)(
            /签到中|打卡中|领取中|checking|claiming|processing/i,
          );
        },
      },
      {
        order: 227,
        run() {
          __contentState.ed = 1e4;
        },
      },
      {
        order: 228,
        run() {
          __contentState.td = 3e3;
        },
      },
      {
        order: 229,
        run() {
          __contentState.nd = 3e4;
        },
      },
      {
        order: 230,
        run() {
          __contentState.rd = 30;
        },
      },
      {
        order: 231,
        run() {
          __contentState.id = 4;
        },
      },
      {
        order: 232,
        run() {
          __contentState.ad = 6e3;
        },
      },
      {
        order: 233,
        run() {
          __contentState.od = 400;
        },
      },
      {
        order: 234,
        run() {
          __contentState.sd = 500;
        },
      },
      {
        order: 235,
        run() {
          __contentState.cd = 16;
        },
      },
      {
        order: 240,
        run() {
          __contentState.pd = new WeakMap();
        },
      },
      {
        order: 241,
        run() {
          __contentState._d = class extends Error {
            result;
            constructor(e) {
              (super(e.message), (this.result = e));
            }
          };
        },
      },
      {
        order: 242,
        run() {
          __contentState.Rd = [
            `button`,
            `a`,
            `input`,
            `textarea`,
            `select`,
            `summary`,
            `[role]`,
            `[tabindex]`,
            `[contenteditable=""]`,
            `[contenteditable="true"]`,
            `[data-testid]`,
            `[aria-label]`,
            `[name]`,
          ].join(`, `);
        },
      },
      {
        order: 243,
        run() {
          __contentState.zd = [`testId`, `name`, `aria`];
        },
      },
      {
        order: 244,
        run() {
          __contentState.Bd = [`text`];
        },
      },
      {
        order: 245,
        run() {
          __contentState.Xd = `学习路线未命中: `;
        },
      },
      {
        order: 246,
        run() {
          __contentState.Zd = `工作流接入学习路线: `;
        },
      },
      {
        order: 248,
        run() {
          __contentState.bf = 12e3;
        },
      },
      {
        order: 249,
        run() {
          __contentState.xf = 3e3;
        },
      },
      {
        order: 250,
        run() {
          __contentState.Sf = 4e3;
        },
      },
      {
        order: 251,
        run() {
          __contentState.Cf = [
            `签到`,
            `打卡`,
            `每日`,
            `福利`,
            `奖励`,
            `check-in`,
            `checkin`,
            `daily`,
          ];
        },
      },
      {
        order: 252,
        run() {
          __contentState.wf = 4;
        },
      },
      {
        order: 253,
        run() {
          __contentState.Tf = 400;
        },
      },
      {
        order: 256,
        run() {
          __contentState.Rf = `签到流程的人机验证未完成，已停止当前页面操作`;
        },
      },
      {
        order: 257,
        run() {
          __contentState.$f = [`领取奖励`, `立即领取`, `确认领取`, `领取签到`, `继续签到`];
        },
      },
      {
        order: 258,
        run() {
          __contentState.ep = [
            `领取成功`,
            `领取完成`,
            `奖励已到账`,
            `奖励到账`,
            `reward claimed`,
            `claimed successfully`,
          ];
        },
      },
      {
        order: 259,
        run() {
          __contentState.tp = (0, __contentScope.P)(/赞助|鸣谢|公益|sponsor|donat/i);
        },
      },
      {
        order: 260,
        run() {
          __contentState.np = (0, __contentScope.P)(/领取|claim|collect|redeem/i);
        },
      },
      {
        order: 261,
        run() {
          __contentState.rp = 4500;
        },
      },
      {
        order: 262,
        run() {
          __contentState.ip = (0, __contentScope.P)(/每日签到|daily\s+check[\s-]?in/i);
        },
      },
      {
        order: 263,
        run() {
          __contentState._p = `感谢提供服务，日常使用体验良好，继续保持。`;
        },
      },
      {
        order: 264,
        run() {
          __contentState.yp = 1e4;
        },
      },
      {
        order: 265,
        run() {
          __contentState.bp = 12e3;
        },
      },
      {
        order: 266,
        run() {
          __contentState.xp = 3e4;
        },
      },
      {
        order: 267,
        run() {
          __contentState.Sp = 8;
        },
      },
      {
        order: 276,
        run() {
          __contentState.Q = {
            SELECTOR_MISMATCH: `selector-mismatch`,
            ELEMENT_MISMATCH: `element-mismatch`,
            CHECKIN_TARGET_AMBIGUOUS: `checkin-target-ambiguous`,
            WORKFLOW_CONFIG: `workflow-config`,
            IDENTITY_UNCONFIRMED: `identity-unconfirmed`,
            LOGIN_UNCONFIRMED: `login-unconfirmed`,
            AUTH_EXPIRED: `auth-expired`,
            SESSION_SWITCH_FAILED: `session-switch-failed`,
            SITE_UNAVAILABLE: `site-unavailable`,
            SITE_REJECTED: `site-rejected`,
            ACCESS_DENIED: `access-denied`,
            MANUAL_REQUIRED: `manual-required`,
            NO_CHECKIN_ENTRY: `no-checkin-entry`,
            PAGE_TIMEOUT: `page-timeout`,
            OBSCURED: `obscured`,
            CHECKIN_UNVERIFIED: `checkin-unverified`,
            CLICK_UNCONFIRMED: 'click-unconfirmed',
            CHECKIN_NO_BASELINE: `checkin-no-baseline`,
            CONTROL_DISABLED: `control-disabled`,
            PROXY_UNREACHABLE: `proxy-unreachable`,
            NETWORK_FAILURE: `network-failure`,
            ALREADY_DONE: `already-done`,
            UNKNOWN: `unknown`,
          };
        },
      },
      {
        order: 278,
        run() {
          __contentState.Gp = [
            { code: __contentScope.Q.CLICK_UNCONFIRMED, patterns: [unconfirmedClickPattern] },
            {
              code: __contentScope.Q.ALREADY_DONE,
              patterns: [
                /(?:今日|今天)[^，。；\n]{0,12}已(?:经)?签到/,
                /已(?:经)?签到[^，。；\n]{0,8}(?:无需|不用|不必)/,
                /(?:变为|变成|标记为|确认)今日已完成/,
                /今日签到已完成/,
              ],
            },
            {
              code: __contentScope.Q.CHECKIN_NO_BASELINE,
              patterns: [/本轮已登录，但没有签到动作可确认/],
            },
            {
              code: __contentScope.Q.CHECKIN_UNVERIFIED,
              patterns: [
                /没有签到动作可确认/,
                /未读到签到结果证据/,
                /无法确认「登录即签到」/,
                /无法把「登录即签到」归因到本轮/,
              ],
            },
            {
              code: __contentScope.Q.WORKFLOW_CONFIG,
              patterns: [
                /学习签到路线缺少身份核验页/,
                /学习签到流程没有记录到可核验账号的身份页/,
                /工作流没有配置任何步骤/,
                /学到的流程未通过校验/,
              ],
            },
            {
              code: __contentScope.Q.IDENTITY_UNCONFIRMED,
              patterns: [
                /身份核验页仍未显示可核对的账号身份/,
                /本站用户 ID 尚未绑定/,
                /身份仍不匹配，已达到自动切换次数上限/,
                /个人资料页无法确认当前登录的是账号/,
                /个人资料页当前登录的不是账号/,
                /OAuth 返回后(?:仍无法确认当前身份|核对到当前登录的是别的账号)/,
                /无法确认浏览器里登录的是不是本账号/,
                /当前浏览器登录的是别的账号/,
                /已自动切换过 GitHub 账号/,
              ],
            },
            {
              code: __contentScope.Q.MANUAL_REQUIRED,
              patterns: [
                /验证码/,
                /人机验证/,
                /安全验证/,
                /turnstile/i,
                /captcha/i,
                /等待你在/,
                /授权页/,
                /(?:请完成|请先完成|需要你|等待你)[^，。；\n]{0,10}(?:滑块|图形|行为|智能)?(?:验证|校验)/,
              ],
            },
            {
              code: __contentScope.Q.CHECKIN_TARGET_AMBIGUOUS,
              patterns: [/工作流[^\n]*命中\s*\d+\s*个(?:签到)?候选[^\n]*无法确定唯一目标/],
            },
            {
              code: __contentScope.Q.ELEMENT_MISMATCH,
              patterns: [/指纹失配/, /命中了错误的元素/, /命中的元素不符/],
            },
            {
              code: __contentScope.Q.PROXY_UNREACHABLE,
              patterns: [/没有程序在监听/, /端口.{0,12}没人监听/, /没有任何程序接住/],
            },
            {
              code: __contentScope.Q.SESSION_SWITCH_FAILED,
              patterns: [
                /无法清除.*Cookie/i,
                /Cookie.*(?:残留|权限|清理失败)/i,
                /无法退出当前(?:站点会话|账号)/,
                /无法安全切换.*账号/,
                /退出操作没有真正结束会话/,
                /退出后会话仍然有效/,
              ],
            },
            {
              code: __contentScope.Q.AUTH_EXPIRED,
              patterns: [
                /^[^\n]*(?:登录(?:状态|会话|态)?|会话)(?:已失效|已过期)/,
                /^[^\n]*登录接口[^\n]*\bHTTP\s*401\b/i,
                /^[^\n]*站点返回登录失败：[^\n]*(?:401|凭据有误|未登录|登录失效)/,
              ],
            },
            {
              code: __contentScope.Q.LOGIN_UNCONFIRMED,
              patterns: [
                /当前用户接口拒绝当前会话/,
                /不采用页面保留的旧身份/,
                /本轮未确认账号，已停止签到并保留当前登录状态/,
                /(?:身份|当前用户)接口[^\n]*\bHTTP\s*401\b/i,
                /登录状态核验\[session_probe_rejected\]/,
              ],
            },
            {
              code: __contentScope.Q.AUTH_EXPIRED,
              patterns: [/登录态/, /未登录/, /凭据有误/, /401/, /登录失效/, /重新登录/],
            },
            {
              code: __contentScope.Q.ACCESS_DENIED,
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
              code: __contentScope.Q.SITE_REJECTED,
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
              code: __contentScope.Q.SITE_UNAVAILABLE,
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
              code: __contentScope.Q.OBSCURED,
              patterns: [/遮挡/, /被盖住/, /挡住了.*(?:按钮|控件|元素)/, /未关闭的公告/],
            },
            {
              code: __contentScope.Q.PAGE_TIMEOUT,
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
              code: __contentScope.Q.CONTROL_DISABLED,
              patterns: [
                /按钮(?:当前)?(?:已|处于)?禁用/,
                /控件(?:当前)?不可点/,
                /按钮不可点/,
                /disabled.{0,12}(?:without|no)\s+.{0,12}(?:already|success)/i,
              ],
            },
            {
              code: __contentScope.Q.NETWORK_FAILURE,
              patterns: [/网络/, /代理/, /dns/i, /连接被/, /err_/i, /timeout/i, /超时/],
            },
            {
              code: __contentScope.Q.NO_CHECKIN_ENTRY,
              patterns: [/未自动发现同源签到入口/, /没有可点元素/, /不支持自动签到/],
            },
            {
              code: __contentScope.Q.SELECTOR_MISMATCH,
              patterns: [/找不到/, /未找到/, /当前页没有/, /选择器/, /未命中/],
            },
          ];
        },
      },
      {
        order: 279,
        run() {
          __contentState.Kp = [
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
            /^当前学习步骤页不提供身份字段，沿用本轮身份页核验结果/,
          ];
        },
      },
      {
        order: 280,
        run() {
          __contentState.Yp = {
            [__contentScope.Q.SITE_UNAVAILABLE]: [3e4, 12e4, 3e5],
            [__contentScope.Q.NETWORK_FAILURE]: [15e3, 6e4],
            [__contentScope.Q.PAGE_TIMEOUT]: [1e4, 3e4],
            [__contentScope.Q.AUTH_EXPIRED]: [5e3],
          };
        },
      },
      {
        order: 281,
        run() {
          __contentState.$p = {
            accessToken: `auth_token`,
            refreshToken: `refresh_token`,
            expiresAt: `token_expires_at`,
            user: `auth_user`,
          };
        },
      },
      {
        order: 283,
        run() {
          __contentState.em = 12e4;
        },
      },
      {
        order: 284,
        run() {
          __contentState.tm = `/api/v1/auth/refresh`;
        },
      },
      {
        order: 303,
        run() {
          __contentState.Vm = [3e3, 8e3, 15e3];
        },
      },
      {
        order: 304,
        run() {
          __contentState.Hm = `页面暂不可用，自动重试`;
        },
      },
      {
        order: 305,
        run() {
          __contentState.Um = `自动重试:`;
        },
      },
      {
        order: 306,
        run() {
          __contentState.Wm = `切换账号:`;
        },
      },
      {
        order: 307,
        run() {
          __contentState.Gm = 1;
        },
      },
      {
        order: 308,
        run() {
          __contentState.Km = `自动切换 GitHub 账号:`;
        },
      },
      {
        order: 309,
        run() {
          __contentState.qm = `学习流程恢复登录:`;
        },
      },
      {
        order: 310,
        run() {
          __contentState.Jm = 2;
        },
      },
      {
        order: 311,
        run() {
          __contentState.Ym = 60;
        },
      },
      {
        order: 312,
        run() {
          __contentState.Xm = `进入签到页: `;
        },
      },
      {
        order: 313,
        run() {
          __contentState.Zm = `学习路线进度:`;
        },
      },
      {
        order: 314,
        run() {
          __contentState.Qm = 2;
        },
      },
      {
        order: 315,
        run() {
          __contentState.$m = 1;
        },
      },
      {
        order: 316,
        run() {
          __contentState.eh = 3;
        },
      },
      {
        order: 317,
        run() {
          __contentState.th = [
            `/profile`,
            `/console/personal`,
            `/dashboard/overview`,
            `/dashboard`,
            `/console`,
            `/check-in`,
            `/checkin`,
          ];
        },
      },
      {
        order: 318,
        run() {
          __contentState.$ = 3e5;
        },
      },
      {
        order: 319,
        run() {
          __contentState.nh = 12e3;
        },
      },
      {
        order: 320,
        run() {
          __contentState.rh = `个人资料身份已核验:`;
        },
      },
      {
        order: 321,
        run() {
          __contentState.ih = `本轮已全新登录:`;
        },
      },
      {
        order: 322,
        run() {
          __contentState.sh = [
            __contentScope.Wm,
            __contentScope.Km,
            __contentScope.Um,
            __contentScope.qm,
            `开始第二次登录`,
            `已清除`,
            `已调用站点退出接口`,
          ];
        },
      },
      {
        order: 356,
        run() {
          __contentState.Gg = (0, __contentScope.e)({
            matches: [`<all_urls>`],
            runAt: `document_idle`,
            allFrames: !0,
            matchAboutBlank: !0,
            async main() {
              chrome.runtime.onMessage.addListener((e, t, n) => {
                if (!e || typeof e != `object`) return;
                let r = e;
                if (r.type === `READ_LOGIN_OPTIONS`) {
                  if (t.id !== chrome.runtime.id || !r.site?.id || !r.site?.loginUrl) {
                    n({ ok: !1, error: `只能由扩展后台读取指定站点的登录方式` });
                    return;
                  }
                  const loginOptions = (0, __contentScope.readLoginOptions)(r.site);
                  n({ ok: !0, feature: { loginOptions } });
                  return;
                }
                if (r.type === `FLUSH_LEARNING`) {
                  let e = typeof r.runId == `string` ? r.runId : ``;
                  if (__contentScope.Vg?.runId !== e) {
                    n({ ok: !0, challengeSeen: !1, inactive: !0 });
                    return;
                  }
                  let t = (0, __contentScope.Wg)(),
                    i = __contentScope.Vg;
                  return (
                    i.finish().then(
                      (e) =>
                        n({
                          ok: !0,
                          challengeSeen: e.challengeSeen,
                          checkinControlSeen: t,
                          ...(e.unlearnedNotes.length ? { unlearnedNotes: e.unlearnedNotes } : {}),
                        }),
                      (e) =>
                        n({
                          ok: !1,
                          error: e instanceof Error ? e.message : String(e),
                        }),
                    ),
                    !0
                  );
                }
                r.type === `LEARN_MODE` &&
                  (r.learning
                    ? (0, __contentScope.Ug)(r.learning)
                    : ((0, __contentScope.Hg)(), __contentScope.Bg.end()),
                  n({ ok: !0 }));
              });
              let e = await (0, __contentScope.n)({ type: `GET_TASK` });
              if (!e.ok) return;
              if (!e.task) {
                e.feature?.learningSession && (0, __contentScope.Ug)(e.feature.learningSession);
                return;
              }
              let t = e.task;
              if (
                ((0, __contentScope.b)(t.runId, t.site.pointerMode ?? `trusted`),
                Date.now() - t.createdAt > 6e5)
              )
                return;
              if (t.effectiveLoginMethod === `github` && t.stage === `github-logout`) {
                if ((0, __contentScope.Ir)(location.href)) {
                  await (0, __contentScope.n)({
                    type: `GITHUB_LOGOUT_COMPLETE`,
                    runId: t.runId,
                    steps: t.steps ?? [],
                  });
                  return;
                }
                if (!(0, __contentScope.Fr)(location.href)) return;
                let e = document.querySelector(
                  `form[action="/logout"], form[action="https://github.com/logout"]`,
                );
                if (!e) {
                  await (0, __contentScope.n)({
                    type: `NEEDS_USER`,
                    runId: t.runId,
                    message: `GitHub 退出页未找到官方退出表单，自动切换账号已停止`,
                    steps: t.steps ?? [],
                  });
                  return;
                }
                try {
                  let t = e.querySelector(`button[type="submit"], input[type="submit"]`);
                  t ? e.requestSubmit(t) : e.requestSubmit();
                } catch (e) {
                  await (0, __contentScope.n)({
                    type: `NEEDS_USER`,
                    runId: t.runId,
                    message: `GitHub 自动退出失败（${e instanceof Error ? e.message : String(e)}）`,
                    steps: t.steps ?? [],
                  });
                }
                return;
              }
              if (t.effectiveLoginMethod === `github` && (0, __contentScope.Rr)(location.href)) {
                if ((0, __contentScope.Lr)(location.href) || !(0, __contentScope.Pr)(location.href))
                  return;
                let e = `aah-github-login-attempt:${t.runId}`,
                  r = !1;
                try {
                  r = sessionStorage.getItem(e) === `1`;
                } catch {}
                let i = t.githubUsername?.trim(),
                  a = t.githubPassword,
                  o = document.querySelector(`#login_field, input[name="login"]`),
                  s = document.querySelector(`#password, input[type="password"]`);
                if (r) {
                  await (0, __contentScope.n)({
                    type: `NEEDS_USER`,
                    runId: t.runId,
                    message: `GitHub 登录未自动完成，请手动完成登录或二次验证`,
                    steps: t.steps ?? [],
                  });
                  return;
                }
                if (!o || !s || !i || !a) {
                  await (0, __contentScope.n)({
                    type: `NEEDS_USER`,
                    runId: t.runId,
                    message: `GitHub 登录页未找到完整的账号密码表单，请手动完成登录`,
                    steps: t.steps ?? [],
                  });
                  return;
                }
                try {
                  sessionStorage.setItem(e, `1`);
                } catch {}
                let c = !1;
                for (let e = 0; e < 2; e += 1) {
                  let t = document.querySelector(`#login_field, input[name="login"]`),
                    n = document.querySelector(`#password, input[type="password"]`);
                  if (!t || !n) break;
                  ((0, __contentScope.A)(t, i),
                    (0, __contentScope.A)(n, a),
                    await (0, __contentScope.w)(e === 0 ? 250 : 400));
                  let r = document.querySelector(`#login_field, input[name="login"]`),
                    o = document.querySelector(`#password, input[type="password"]`);
                  if (((c = r?.value.trim() === i && o?.value === a), c)) break;
                }
                let l = document.querySelector(`#login_field, input[name="login"]`),
                  u = document.querySelector(`#password, input[type="password"]`),
                  d = document.querySelector(
                    `input[type="submit"][name="commit"], button[type="submit"]`,
                  );
                if (!c || !l || !u || l.value.trim() !== i || u.value !== a) {
                  await (0, __contentScope.n)({
                    type: `NEEDS_USER`,
                    runId: t.runId,
                    message: `GitHub 登录输入被页面或自动填充覆盖，已停止提交；请确认目标账号 ${i}`,
                    steps: t.steps ?? [],
                  });
                  return;
                }
                if (!d) {
                  await (0, __contentScope.n)({
                    type: `NEEDS_USER`,
                    runId: t.runId,
                    message: `GitHub 登录页未找到提交按钮，请手动完成登录`,
                    steps: t.steps ?? [],
                  });
                  return;
                }
                let f = l.readOnly,
                  p = u.readOnly;
                ((l.readOnly = !0), (u.readOnly = !0));
                try {
                  await (0, __contentScope.M)(d, { mayNavigate: !0 });
                } catch (e) {
                  await (0, __contentScope.n)({
                    type: `NEEDS_USER`,
                    runId: t.runId,
                    message: `GitHub 登录自动点击失败，请手动完成登录（${e instanceof Error ? e.message : String(e)}）`,
                    steps: t.steps ?? [],
                  });
                } finally {
                  (l.isConnected && (l.readOnly = f), u.isConnected && (u.readOnly = p));
                }
                return;
              }
              let r = Promise.resolve(),
                i = (e) => (
                  (r = r
                    .catch(() => {})
                    .then(async () => {
                      let r = await (0, __contentScope.n)({
                        type: `SYNC_PROGRESS`,
                        runId: t.runId,
                        steps: e,
                      });
                      !r.ok &&
                        r.error !== `任务已结束` &&
                        console.debug(`[签到助手] 实时进度同步失败`, r.error);
                    })),
                  r
                );
              async function a() {
                let e;
                (await Promise.race([
                  r.catch(() => {}),
                  new Promise((t) => {
                    e = setTimeout(t, 2e3);
                  }),
                ]),
                  e && clearTimeout(e));
              }
              const taskActions = {
                readProfileScreenshot: () => requestProfileScreenshot(__contentScope.n, t.runId),
                reportProgress(e) {
                  return i(e);
                },
                async markStage(e, i) {
                  await r;
                  let a = await (0, __contentScope.n)({
                    type: `SET_STAGE`,
                    runId: t.runId,
                    stage: e,
                    steps: i,
                  });
                  if (!a.ok) throw Error(a.error);
                },
                async navigate(e, i, a) {
                  if (!(0, __contentScope.W)(t.site, e))
                    throw Error(`任务试图跳转到非本站地址，已停止自动操作`);
                  await r;
                  let o = await (0, __contentScope.n)({
                    type: `SET_STAGE`,
                    runId: t.runId,
                    stage: a,
                    steps: i,
                    ...([`login`, `relogin`].includes(a) ? { resetLoginMethod: !0 } : {}),
                  });
                  if (!o.ok) throw Error(o.error);
                  let s = new URL(e, location.href);
                  s.origin === location.origin &&
                  s.pathname === location.pathname &&
                  s.search === location.search &&
                  s.hash !== location.hash
                    ? ((location.hash = s.hash), location.reload())
                    : location.assign(e);
                },
                async needsUser(e, i) {
                  await r;
                  let a = await (0, __contentScope.n)({
                    type: `NEEDS_USER`,
                    runId: t.runId,
                    message: e,
                    steps: i,
                  });
                  if (!a.ok && a.error !== `任务已结束`) throw Error(a.error);
                },
                async waitForManualLogin(message, steps) {
                  await r;
                  const response = await (0, __contentScope.n)({
                    type: `MANUAL_LOGIN_WAITING`,
                    runId: t.runId,
                    message,
                    steps,
                  });
                  if (!response.ok) throw Error(response.error || `后台无法保留页面登录任务`);
                  const deadline = response.feature?.manualLoginWaitUntil;
                  if (!Number.isFinite(deadline))
                    throw Error(`后台未返回页面登录等待时限，已停止自动操作`);
                  return deadline;
                },
                async clearSiteCookies() {
                  await r;
                  let e = await (0, __contentScope.n)({
                    type: `CLEAR_SITE_COOKIES`,
                    runId: t.runId,
                  });
                  if (!e.ok) throw Error(e.error);
                  let i = e.feature?.siteCookieClear;
                  if (!i) throw Error(`后台未返回本站 Cookie 清理结果`);
                  return i;
                },
                async startGithubLogout(e) {
                  await r;
                  let i = await (0, __contentScope.n)({
                    type: `SET_STAGE`,
                    runId: t.runId,
                    stage: `github-logout`,
                    steps: e,
                  });
                  if (!i.ok) throw Error(i.error);
                  location.assign(`https://github.com/logout`);
                },
                async saveSession(e) {
                  await (0, __contentScope.n)({
                    type: `SESSION_REFRESHED`,
                    runId: t.runId,
                    accountId: t.accountId,
                    accessToken: e.accessToken,
                    refreshToken: e.refreshToken,
                    tokenExpiresAt: e.tokenExpiresAt,
                  });
                },
                async confirmIdentity() {
                  const response = await (0, __contentScope.n)({
                    type: `CONFIRM_IDENTITY`,
                    runId: t.runId,
                  });
                  if (!response.ok) throw Error(response.error);
                },
                async resolveLoginMethod(method, loginEntry) {
                  await r;
                  const response = await (0, __contentScope.n)({
                    type: `RESOLVE_LOGIN_METHOD`,
                    runId: t.runId,
                    method,
                    ...(loginEntry ? { loginEntry } : {}),
                  });
                  if (!response.ok) throw Error(response.error || `后台无法确认页面识别的登录方式`);
                  const resolved = response.feature?.effectiveLoginMethod;
                  if (resolved !== method) throw Error(`后台返回的登录方式与当前页面不一致`);
                  t.effectiveLoginMethod = resolved;
                  return resolved;
                },
                async recordFormCredentialsSubmitted() {
                  const response = await (0, __contentScope.n)({
                    type: `FORM_CREDENTIALS_SUBMITTED`,
                    runId: t.runId,
                  });
                  if (!response.ok) {
                    throw Error(response.error || `后台无法确认本账号的登录提交`);
                  }
                },
                async saveIdentity(e) {
                  let r = await (0, __contentScope.n)({
                    type: `SAVE_IDENTITY`,
                    runId: t.runId,
                    identity: e,
                  });
                  if (!r.ok) throw Error(r.error || `后台拒绝更新账号身份`);
                },
                async saveWorkflowRouteIndex(e) {
                  await a();
                  let r = await (0, __contentScope.n)({
                    type: `SAVE_WORKFLOW_ROUTE`,
                    runId: t.runId,
                    index: e,
                  });
                  if (!r.ok) throw Error(r.error || `学习路线进度未保存`);
                },
                async saveBalance(e) {
                  let r = await (0, __contentScope.n)({
                    type: `BALANCE_SNAPSHOT`,
                    runId: t.runId,
                    snapshot: e,
                  });
                  if (!r.ok) throw Error(r.error || `后台未写入余额快照`);
                },
                async saveReloginBalanceBefore(e) {
                  await (0, __contentScope.n)({
                    type: `BALANCE_SNAPSHOT`,
                    runId: t.runId,
                    snapshot: e,
                    phase: `relogin-before`,
                  });
                },
                async saveButtonBalanceBefore(e) {
                  await a();
                  let r = await (0, __contentScope.n)({
                    type: `BALANCE_SNAPSHOT`,
                    runId: t.runId,
                    snapshot: e,
                    phase: `button-before`,
                  });
                  if (!r.ok) throw Error(r.error);
                },
                async saveClaimText(e) {
                  await (0, __contentScope.n)({
                    type: `CLAIM_TEXT_USED`,
                    runId: t.runId,
                    siteId: t.site.id,
                    text: e,
                  });
                },
                async saveCheckinReward(e) {
                  (0, __contentScope.n)({
                    type: `CHECKIN_REWARD_OBSERVATION`,
                    runId: t.runId,
                    siteId: t.site.id,
                    bodyText: e,
                  });
                },
              };
              async function runTaskStage(task) {
                const result = await (0, __contentScope.runCheckinTask)(task, taskActions);
                if (!result) return;
                await a();
                for (let attempt = 0; attempt < 3; attempt += 1) {
                  const reply = await (0, __contentScope.n)({
                    type: task.checkinResult ? 'LOGOUT_RESULT' : 'TASK_RESULT',
                    runId: task.runId,
                    result,
                  });
                  if (reply.task) return runTaskStage(reply.task);
                  if (reply.ok || reply.error === '任务已结束') return;
                  await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
                }
              }
              await runTaskStage(t);
            },
          });
        },
      },
    ],
  };
}
