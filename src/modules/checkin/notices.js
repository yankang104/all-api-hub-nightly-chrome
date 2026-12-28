export function registerNotices(
  __contentScope,
  operations,
  { isLoginHelpControl, isLoginNoticeControl },
) {
  function extractCheckinText(text) {
    let summary = text.replace(/\s+/g, ` `).trim(),
      normalizedText = (0, __contentScope.Qe)(summary).toLowerCase(),
      lines = summary
        .split(/(?:\n|。|；)/)
        .map((e) => e.trim())
        .filter(Boolean);
    for (let e of lines)
      if ((0, __contentScope.et)(e, __contentScope.at).length > 0) return e.slice(0, 160);
    let serverError =
      /(?:服务(?:暂)?不可用|server\s+(?:unavailable|error)|bad\s+gateway|网关(?:错误|超时)|too\s+many\s+requests|服务端错误)/i.exec(
        normalizedText,
      );
    return serverError
      ? summary.slice(Math.max(0, serverError.index - 20), serverError.index + 80).trim()
      : /\b(?:4\d{2}|5\d{2})\b/.exec(normalizedText) &&
          /(?:失败|错误|error|失败原因)/i.test(normalizedText)
        ? summary.slice(0, 160)
        : null;
  }

  function isDialogVisible(dialog) {
    let style = window.getComputedStyle(dialog);
    if (style.display === `none` || style.visibility === `hidden` || style.opacity === `0`)
      return false;
    let bounds = dialog.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0;
  }

  function matchesCheckinText(text) {
    return __contentScope.mt.test(text);
  }

  function hasDismissLabel(control) {
    return [
      control.innerText,
      control.textContent,
      control.getAttribute(`value`),
      control.getAttribute(`aria-label`),
      control.getAttribute(`title`),
    ]
      .map((e) => (typeof e == `string` ? e.replace(/\s+/g, ``).toLowerCase() : ``))
      .filter(Boolean)
      .some((e) => __contentScope.gt.has(e));
  }

  function findOuterDialog(element) {
    let dialog = element.closest(__contentScope.pt);
    if (!dialog) return null;
    let outerDialog = dialog;
    for (;;) {
      let e = outerDialog.parentElement,
        t = e ? e.closest(__contentScope.pt) : null;
      if (!t || t === document.body) break;
      outerDialog = t;
    }
    return outerDialog;
  }

  function findCheckinAction(root, alreadyWords = __contentScope.F) {
    for (let n of (0, __contentScope.z)(root)) {
      let e = (0, __contentScope.L)(n);
      if (
        !(0, __contentScope.R)(n) &&
        __contentScope.ct.test(e) &&
        !__contentScope.lt.test(e) &&
        !(0, __contentScope.I)(e, alreadyWords)
      )
        return { kind: `target`, text: e };
      if ((0, __contentScope.R)(n) && (0, __contentScope.I)(e, alreadyWords))
        return { kind: `already`, text: e };
    }
    return root.querySelector?.(`input[type="password"], input[autocomplete="one-time-code"]`)
      ? { kind: `form`, text: `` }
      : (0, __contentScope.xt)(root) || null;
  }

  function findDialogAction(dialog) {
    if (!dialog.querySelector?.(__contentScope.bt)) return null;
    for (let t of (0, __contentScope.z)(dialog)) {
      let e = (0, __contentScope.L)(t);
      if (__contentScope.ct.test(e) && !__contentScope.lt.test(e)) return { kind: `form`, text: e };
    }
    return null;
  }

  function hasCheckinDialog(alreadyWords = __contentScope.F) {
    let dialogs;
    try {
      dialogs = [...document.querySelectorAll(__contentScope.pt)];
    } catch {
      return false;
    }
    return dialogs.some(
      (t) => (0, __contentScope.dt)(t) && !!(0, __contentScope.yt)(t, alreadyWords),
    );
  }

  function hasCheckinAction(alreadyWords = __contentScope.F) {
    return (0, __contentScope.St)(alreadyWords)
      ? true
      : !!(0, __contentScope.yt)(document, alreadyWords);
  }

  function isNoticeDismissButton(
    button,
    alreadyWords = __contentScope.F,
    dialog = button.closest(__contentScope.Mt),
  ) {
    if (!dialog || !isOrdinaryNotice(dialog, alreadyWords))
      return { verdict: `keep`, reason: `无法确认是普通公告` };
    if (button.closest(`a[href]:not([href="#"])`)) return { verdict: `skip` };
    const label = (button.innerText ?? ``).trim() || (0, __contentScope.L)(button);
    const dismiss = label
      ? (0, __contentScope.ht)(label) ||
        __contentScope.gt.has(label.replace(/\s+/g, ``).toLowerCase())
      : button.matches(
          `.semi-modal-close, .ant-modal-close, .modal-close, .close-btn, [data-slot="dialog-close"], [data-radix-dialog-close]`,
        );
    return { verdict: dismiss ? `close` : `skip` };
  }

  function findBlockingDialog(blockedElement) {
    if (blockedElement) {
      if (!blockedElement.isConnected) return null;
      let t = (0, __contentScope.qe)(blockedElement)?.closest(__contentScope.jt);
      return t && (0, __contentScope.It)(t) && (0, __contentScope.Bt)(t) ? t : null;
    }
    return (
      (0, __contentScope.xe)(__contentScope.jt)
        .filter((e) => {
          if (!(0, __contentScope.It)(e) || !(0, __contentScope.Bt)(e)) return false;
          if (e.matches(__contentScope.At.join(`, `))) return true;
          let t = e.getBoundingClientRect();
          return t.width >= window.innerWidth * 0.6 && t.height >= window.innerHeight * 0.4;
        })
        .reverse()
        .find((e) => (0, __contentScope.Lt)(e).some(__contentScope.zt)) ?? null
    );
  }

  function isOverlayVisible(overlay) {
    if (!overlay.isConnected || !(0, __contentScope.O)(overlay)) return false;
    for (let t = overlay; t; t = t.parentElement) {
      let e = window.getComputedStyle(t);
      if (
        t.hidden ||
        e.display === `none` ||
        e.visibility === `hidden` ||
        e.visibility === `collapse` ||
        e.opacity === `0`
      )
        return false;
    }
    return true;
  }

  function collectDialogRoots(e) {
    let t = new Set([e]);
    if (e.matches(__contentScope.Nt)) {
      for (let n of [e.previousElementSibling, e.nextElementSibling])
        n instanceof HTMLElement &&
          n.matches(__contentScope.Pt) &&
          (0, __contentScope.It)(n) &&
          t.add(n);
      for (let n of (0, __contentScope.Rt)(e)) t.add(n);
    }
    return [...t];
  }

  function findRelatedOverlays(e) {
    if (e.matches(__contentScope.Mt) || e.querySelector(__contentScope.Mt)) return [];
    let t = e.parentElement;
    if (!t) return [];
    let n = e.getBoundingClientRect(),
      r = Math.max(0, n.left),
      i = Math.min(window.innerWidth, n.right),
      a = Math.max(0, n.top),
      o = Math.min(window.innerHeight, n.bottom);
    if (i <= r || o <= a) return [];
    let s = new Set();
    for (let n = 1; n <= 3; n += 1)
      for (let c = 1; c <= 3; c += 1) {
        let l = r + ((i - r) * c) / 4,
          u = a + ((o - a) * n) / 4,
          d = document.elementFromPoint(l, u);
        if (!(d instanceof HTMLElement) || d === e || e.contains(d)) continue;
        let f = d;
        for (; f.parentElement && f.parentElement !== t;) f = f.parentElement;
        f.parentElement === t && f !== e && (0, __contentScope.It)(f) && s.add(f);
      }
    return [...s];
  }

  function intersectsViewport(e) {
    let t = e.getBoundingClientRect(),
      n = Math.max(0, t.left),
      r = Math.min(window.innerWidth, t.right),
      i = Math.max(0, t.top),
      a = Math.min(window.innerHeight, t.bottom);
    if (r <= n || a <= i) return false;
    let o = Math.min(8, (r - n) / 2),
      s = Math.min(8, (a - i) / 2);
    return [
      [(n + r) / 2, (i + a) / 2],
      [n + o, i + s],
      [r - o, a - s],
    ].some(([t, n]) => {
      let r = document.elementFromPoint(t, n);
      return !!r && (r === e || e.contains(r));
    });
  }

  function acceptsPointerEvents(element) {
    try {
      return window.getComputedStyle(element).pointerEvents !== `none`;
    } catch {
      return true;
    }
  }

  function isControlObscured(control) {
    return control?.isConnected ? !!(0, __contentScope.qe)(control) : !!(0, __contentScope.Ft)();
  }

  function collectCloseSelectors(site) {
    let selectors = site.closeModalSelectors ?? [];
    return [...new Set([...selectors, ...__contentScope.r])];
  }

  function findControlCenter(control) {
    if (!control.isConnected || !(0, __contentScope.O)(control)) return null;
    let bounds = control.getBoundingClientRect(),
      centerX = bounds.left + bounds.width / 2,
      centerY = bounds.top + bounds.height / 2;
    return centerX >= 0 &&
      centerX < window.innerWidth &&
      centerY >= 0 &&
      centerY < window.innerHeight
      ? { x: centerX, y: centerY }
      : null;
  }

  function canDismissDialog(control) {
    if (
      !(0, __contentScope.It)(control) ||
      !(0, __contentScope.Bt)(control) ||
      (0, __contentScope.R)(control) ||
      control.matches(`:disabled`) ||
      control.closest(`[inert], [aria-hidden="true"], [aria-disabled="true"]`)
    )
      return false;
    let center = (0, __contentScope.Wt)(control);
    if (!center) return true;
    let target = document.elementFromPoint(center.x, center.y);
    return !!target && (target === control || control.contains(target));
  }

  function describeDialogTarget(e, t) {
    let n = t.find((t) => t.contains(e)),
      r = e.closest(__contentScope.Mt);
    if (r && (!n || n.contains(r))) {
      let e = `dialog[open], [role="dialog"], [aria-modal="true"], [data-slot="dialog-content"]`;
      if (!r.matches(e)) {
        let t = r.parentElement?.closest(e);
        if (t && n?.contains(t)) return t;
      }
      return r;
    }
    return n ?? (0, __contentScope.vt)(e) ?? e;
  }

  function findDismissControls(selectors, blocker = null) {
    const dialogRoots = blocker
      ? (0, __contentScope.Lt)(blocker)
      : (0, __contentScope.xe)(`${__contentScope.ft.join(`, `)}, ${__contentScope.Mt}`).filter(
          __contentScope.It,
        );
    if (!dialogRoots.length) return [];
    const searchRoots = blocker ? dialogRoots : [document];
    const selectedControls = selectors.flatMap((selector) =>
      searchRoots.flatMap((root) =>
        (0, __contentScope.xe)(selector, root).map((element) => ({ selector, element })),
      ),
    );
    const buttons = dialogRoots.flatMap((root) => (0, __contentScope.z)(root));
    const textControls = dialogRoots.flatMap((root) =>
      [...root.querySelectorAll(`div, span`)].filter((element) => {
        if (!(0, __contentScope.It)(element)) return false;
        const label = (element.innerText || element.textContent || ``).trim().replace(/\s+/g, ` `);
        if (!label || label.length > 40) return false;
        if ([...element.children].some((child) => (child.textContent || ``).trim())) return false;
        return (0, __contentScope.ht)(label) || (0, __contentScope._t)(element);
      }),
    );
    const controls = new Set([
      ...searchRoots.flatMap((root) => [...root.querySelectorAll(__contentScope.Ut)]),
      ...buttons,
      ...textControls,
    ]);
    const matchingControls = [...controls]
      .filter((element) => {
        if (!(0, __contentScope.It)(element)) return false;
        if ((0, __contentScope.ht)((0, __contentScope.L)(element))) return true;
        return (
          (0, __contentScope._t)(element) &&
          ((0, __contentScope.vt)(element) || dialogRoots.some((root) => root.contains(element)))
        );
      })
      .map((element) => ({ selector: null, element }));
    const seen = new Set();
    return [...selectedControls, ...matchingControls]
      .map(({ selector, element }) => {
        const button = element.closest(__contentScope.Ut) ?? element;
        return { selector, element: button, scope: (0, __contentScope.Kt)(button, dialogRoots) };
      })
      .filter(({ element }) => {
        if (seen.has(element)) return false;
        seen.add(element);
        if (blocker && !dialogRoots.some((root) => root.contains(element))) return false;
        return (0, __contentScope.Gt)(element);
      })
      .sort(
        (first, second) =>
          Number(!(0, __contentScope.Wt)(first.element)) -
            Number(!(0, __contentScope.Wt)(second.element)) ||
          Number(!(0, __contentScope.ht)((0, __contentScope.L)(first.element))) -
            Number(!(0, __contentScope.ht)((0, __contentScope.L)(second.element))),
      );
  }

  async function waitForDialogClose(dialog, blockedElement, timeoutMs) {
    let deadline = Date.now() + timeoutMs;
    for (;;) {
      if (
        !(0, __contentScope.It)(dialog) ||
        (blockedElement &&
          (0, __contentScope.Wt)(blockedElement) &&
          !(0, __contentScope.qe)(blockedElement))
      )
        return true;
      let n = deadline - Date.now();
      if (n <= 0) return false;
      await (0, __contentScope.w)(Math.min(50, n));
    }
  }

  async function dismissBlockingDialogs(e, t, n, r, i) {
    let a = 0,
      o = 0,
      s = false,
      c = Date.now() + __contentScope.Et,
      l = new Set();
    for (; Date.now() < c;) {
      let u = (0, __contentScope.Ft)(r);
      if (r && !u) break;
      let d = (0, __contentScope.qt)(e, u).filter(
        ({ element: e }) =>
          ![...i.failedButtons].some((t) => t === e || t.contains(e) || e.contains(t)),
      );
      if (d.length === 0) break;
      let f = null,
        p = 0;
      for (let e of d) {
        let r = (0, __contentScope.wt)(e.element, t, e.scope === e.element ? void 0 : e.scope);
        if (r.verdict === `close`) {
          f = e;
          break;
        }
        if (r.verdict === `skip`) continue;
        ((p += 1), l.has(r.reason) || (l.add(r.reason), n.push(`保留弹窗：${r.reason}`)));
      }
      if (((o = p), !f)) break;
      let m = (0, __contentScope.Ct)(t),
        h =
          (0, __contentScope.L)(f.element).replace(/\s+/g, ` `).slice(0, 40) ||
          (0, __contentScope.N)(f.element),
        g = f.selector ?? `文字识别`,
        _ = `「${h}」（${(0, __contentScope.N)(f.scope)}，${g}）`,
        v = null;
      try {
        let e = await (0, __contentScope.M)(f.element, { deadline: c });
        n.push(`公告关闭按钮已收到${e === `trusted` ? `浏览器可信` : `DOM`}点击：${_}`);
      } catch (e) {
        v = e instanceof Error ? e.message : String(e);
      }
      (await (0, __contentScope.Jt)(
        f.scope,
        r,
        Math.max(0, Math.min(__contentScope.Dt, c - Date.now())),
      ))
        ? (n.push(
            v
              ? `公告关闭点击回执未确认，但已确认对应弹窗消失或目标遮挡解除：${_}`
              : `已确认对应公告消失或目标遮挡解除：${_}`,
          ),
          (a += 1),
          await (0, __contentScope.w)(120),
          m && !(0, __contentScope.Ct)(t) && (s = true))
        : (i.failedButtons.add(f.element),
          n.push(
            v
              ? `公告关闭操作未确认：${_}，${v}；当前遮挡仍在，尝试其他关闭按钮`
              : `公告关闭按钮未能解除当前遮挡：${_}；跳过该按钮，尝试其他候选`,
          ));
    }
    return { closed: a, kept: o, lostEvidence: s };
  }

  function isOrdinaryNotice(dialog, alreadyWords) {
    if (!dialog.matches(__contentScope.Mt)) return false;
    const heading = dialog.querySelector(
      `h1, h2, h3, h4, [role="heading"], .semi-modal-title, .ant-modal-title, [data-slot="dialog-title"]`,
    );
    const title =
      heading?.innerText ||
      dialog.getAttribute(`aria-label`) ||
      dialog.innerText.split(/\r?\n/, 1)[0];
    if (
      !/^(?:(?:系统|系统更新|重要|最新|网站|站点|站内|平台|服务|更新|维护|温馨|通知)?(?:公告|通知|通告)|(?:(?:system|service|important|site|maintenance)\s+)?(?:announcements?|notices?)\b)/i.test(
        title.trim(),
      )
    )
      return false;
    if (
      dialog.querySelector(
        `form, input:not([type="hidden"]), textarea, select, [contenteditable="true"], iframe, canvas, [role="slider"]`,
      )
    )
      return false;
    const controls = (0, __contentScope.z)(dialog);
    if (
      /授权|授權|同意|协议|協議|隐私|隱私|验证|驗證|滑块|滑塊|扫码|掃碼|领取|領取|奖励|獎勵|签到成功|已签到|抽奖|支付|删除|authorize|authorization|consent|accept|privacy|terms|captcha|verif(?:y|ication)|slider|claim|reward/i.test(
        `${dialog.innerText} ${controls.map(__contentScope.L).join(` `)}`,
      ) ||
      controls.some(
        (control) =>
          /登录|登入|签到|簽到|打卡|sign[\s-]?in|log[\s-]?in|check[\s-]?in/i.test(
            (0, __contentScope.L)(control),
          ) &&
          !isLoginHelpControl(control) &&
          !isLoginNoticeControl(control),
      )
    )
      return false;
    return !(0, __contentScope.yt)(dialog, alreadyWords);
  }

  async function dismissVisibleNotice(e, t, n, r) {
    let i = (0, __contentScope.Ft)(n);
    if (!i) return `absent`;
    const dialogs = [...document.querySelectorAll(__contentScope.Mt)].filter(__contentScope.It);
    if (dialogs.length !== 1) return `skipped`;
    const [dialog] = dialogs;
    if (!(0, __contentScope.Lt)(i).some((root) => root.contains(dialog))) return `skipped`;
    if (!isOrdinaryNotice(dialog, e)) return `functional`;
    if (r.escapedOverlays.has(i)) return `failed`;
    r.escapedOverlays.add(i);
    let c = r.failedButtons.size > 0 ? `已尝试的公告关闭按钮未生效` : `当前公告没有可用的关闭按钮`;
    t.push(`${c}（${(0, __contentScope.N)(i)}），尝试一次 Esc`);
    return (
      (0, __contentScope.Ye)([dialog]),
      (await (0, __contentScope.Jt)(i, n, __contentScope.Dt)) ? `gone` : `failed`
    );
  }

  async function closeSiteNotices(
    site,
    logs,
    {
      waitForAppear = false,
      blockedElement,
      cleanupState = {
        failedButtons: new Set(),
        escapedOverlays: new Set(),
      },
    } = {},
  ) {
    const selectors = (0, __contentScope.Ht)(site);
    const alreadyWords = site.checkin?.alreadyText?.length
      ? site.checkin.alreadyText
      : __contentScope.F;
    const closeNotices = () =>
      (0, __contentScope.Yt)(selectors, alreadyWords, logs, blockedElement, cleanupState);
    let cleanup = await closeNotices();
    if (waitForAppear && !cleanup.closed && !cleanup.kept && !cleanupState.failedButtons.size) {
      const deadline = Date.now() + __contentScope.Tt;
      while (Date.now() < deadline) {
        const ready = (0, __contentScope.On)(site) || (0, __contentScope.ar)(site, true);
        await (0, __contentScope.w)(Math.min(__contentScope.Ot, deadline - Date.now()));
        if (
          (0, __contentScope.Ft)(blockedElement) ||
          (!blockedElement && (0, __contentScope.qt)(selectors).length)
        ) {
          cleanup = await closeNotices();
          break;
        }
        if (ready) break;
      }
    }
    const { closed, kept, lostEvidence } = cleanup;
    const escape = await (0, __contentScope.Zt)(alreadyWords, logs, blockedElement, cleanupState);
    const blocked =
      escape === 'absent' && !blockedElement ? false : (0, __contentScope.Vt)(blockedElement);
    const keptFunctional = Math.max(kept, Number(escape === 'functional'));
    if (closed > 0) {
      logs.push(
        blocked ? `关闭了 ${closed} 个公告，但页面仍有遮罩` : `关闭了 ${closed} 个公告/弹窗`,
      );
    } else if (escape === 'gone') {
      logs.push(`已用 Esc 关闭挡住页面的公告弹窗`);
    } else if (keptFunctional) {
      logs.push(`已保留需要操作或用途不明的弹窗，未作为公告关闭`);
    } else if (blocked) {
      const failedClick = cleanupState.failedButtons.size > 0;
      if (escape === 'failed')
        logs.push(
          failedClick
            ? `已尝试的公告关闭按钮未生效，Esc 也未解除遮挡，后续操作仍被挡住`
            : `当前遮挡层没有可用的公告关闭按钮，Esc 也未解除遮挡`,
        );
      else
        logs.push(
          failedClick
            ? `公告关闭按钮未能解除遮挡，未对归属不明的浮层继续按 Esc`
            : `当前遮挡层没有可安全点击的公告关闭按钮，未对归属不明的浮层按 Esc`,
        );
    }
    if (lostEvidence) logs.push(`关闭弹窗后页面失去签到线索，疑似误关功能弹窗`);
    return { closed, blocked, keptFunctional };
  }

  async function clearCheckinObstruction(control, site, logs, label = `签到控件`) {
    let blocker = (0, __contentScope.qe)(control);
    if (!blocker) return null;
    logs.push(`${label}被 ${(0, __contentScope.N)(blocker)} 遮挡，尝试关闭遮挡的公告`);
    let cleanupState = { failedButtons: new Set(), escapedOverlays: new Set() };
    for (let r = 0; r < 2 && blocker; r += 1) {
      if (
        (await (0, __contentScope.Qt)(site, logs, {
          waitForAppear: false,
          blockedElement: control,
          cleanupState,
        }),
        !control.isConnected)
      )
        return (logs.push(`公告处理期间页面已重绘，需要重新定位操作控件`), null);
      (control.scrollIntoView({ block: `center` }),
        await (0, __contentScope.w)(r === 0 ? 250 : 450),
        (blocker = (0, __contentScope.qe)(control)));
    }
    return (blocker || logs.push(`遮挡已清除，继续点击`), blocker);
  }
  Object.assign(operations, {
    ot: extractCheckinText,
    dt: isDialogVisible,
    ht: matchesCheckinText,
    _t: hasDismissLabel,
    vt: findOuterDialog,
    yt: findCheckinAction,
    xt: findDialogAction,
    St: hasCheckinDialog,
    Ct: hasCheckinAction,
    wt: isNoticeDismissButton,
    Ft: findBlockingDialog,
    It: isOverlayVisible,
    Lt: collectDialogRoots,
    Rt: findRelatedOverlays,
    zt: intersectsViewport,
    Bt: acceptsPointerEvents,
    Vt: isControlObscured,
    Ht: collectCloseSelectors,
    Wt: findControlCenter,
    Gt: canDismissDialog,
    Kt: describeDialogTarget,
    qt: findDismissControls,
    Jt: waitForDialogClose,
    Yt: dismissBlockingDialogs,
    Xt: isOrdinaryNotice,
    Zt: dismissVisibleNotice,
    Qt: closeSiteNotices,
    B: clearCheckinObstruction,
  });
}
