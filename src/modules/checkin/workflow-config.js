const maxSteps = 30;
const maxDepth = 4;
const maxPages = 12;
const maxSelectorLength = 300;
const maxDragSteps = 200;
const maxChoice = 10000;
const supportedKeys = new Set([
  'Enter',
  'Space',
  'Escape',
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);
const supportedGestures = new Set(['click', 'double', 'right', 'long-press']);
const supportedControls = new Set(['text', 'select', 'checkbox', 'radio']);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isRatio(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function isCssSelector(value) {
  return hasText(value) && value.length <= maxSelectorLength && !value.includes('text=');
}

function checkDuration(step, field, label, errors) {
  const duration = step[field];
  if (duration !== undefined && (!Number.isFinite(duration) || duration < 0 || duration > 30000)) {
    errors.push(`${label}的 ${field} 超出范围`);
  }
}

function checkScrollTarget(step, label, errors) {
  if (step.scrollIntoView !== undefined && typeof step.scrollIntoView !== 'boolean') {
    errors.push(`${label}的 scrollIntoView 必须是布尔值`);
  }
  if (
    step.scrollContainer !== undefined &&
    (!isCssSelector(step.scrollContainer) || step.scrollIntoView !== true)
  ) {
    errors.push(`${label}的 scrollContainer 必须是启用滚动定位的 CSS 选择器`);
  }
}

function checkDragSelector(step, field, label, errors) {
  const selector = step[field];
  if (!hasText(selector)) {
    errors.push(`${label}缺少 ${field}`);
    return;
  }
  if (selector.length > maxSelectorLength) {
    errors.push(`${label}的 ${field} 过长`);
    return;
  }
  const address = selector.trim();
  if (
    /^(?:https?:)?\/\//i.test(address) ||
    /(?:^|[\s,>+~])(?:[a-z0-9-]+\.)+[a-z]{2,}\//i.test(address)
  ) {
    errors.push(`${label}的 ${field} 不能包含跨站地址`);
  }
}

function checkAnchor(step, field, label, errors) {
  const anchor = step[field];
  if (anchor === undefined) return;
  if (!isRecord(anchor) || !isRatio(anchor.rx) || !isRatio(anchor.ry)) {
    errors.push(`${label}的 ${field} 必须是 rx/ry 均在 0..1 的坐标`);
  }
}

function checkPointer(step, label, errors) {
  checkAnchor(step, 'anchor', label, errors);
  if (step.gesture !== undefined && !supportedGestures.has(step.gesture))
    errors.push(`${label}的 gesture 无效`);
  if (step.key !== undefined && !supportedKeys.has(step.key))
    errors.push(`${label}的 key 只允许非打印功能键`);
}

function checkControl({ control, choice, checked }, label, errors) {
  const selectable = control === 'checkbox' || control === 'radio';
  if (control !== undefined && !supportedControls.has(control))
    errors.push(`${label}的 control 无效`);
  if (choice !== undefined && (!Number.isSafeInteger(choice) || choice < 0 || choice > maxChoice)) {
    errors.push(`${label}的 choice 必须是 ${maxChoice} 以内的非负整数`);
  }
  if (checked !== undefined && typeof checked !== 'boolean')
    errors.push(`${label}的 checked 必须是布尔值`);
  if (choice !== undefined && control !== 'select')
    errors.push(`${label}的 choice 只能用于 control 为 select 的填写步骤`);
  if (checked !== undefined && !selectable)
    errors.push(`${label}的 checked 只能用于 control 为 checkbox/radio 的填写步骤`);
  if (control === 'select' && choice === undefined)
    errors.push(`${label}的 select 步骤必须指定 choice`);
  if (selectable && checked === undefined)
    errors.push(`${label}的 ${control} 步骤必须指定 checked`);
}

function readLoginUrl(site) {
  try {
    return new URL(site.loginUrl);
  } catch {
    return null;
  }
}

function readSiteUrl(login, path) {
  if (!login) return null;
  try {
    const page = new URL(path, login);
    return page.origin === login.origin ? page : null;
  } catch {
    return null;
  }
}

function pagePath(page) {
  return page.pathname + page.hash;
}

function readRoutePaths(login, route, errors) {
  if (route === undefined) return [];
  if (!Array.isArray(route)) {
    errors.push('工作流学习路线必须是字符串数组');
    return [];
  }
  if (route.length > maxPages) {
    errors.push(`工作流学习路线最多 ${maxPages} 个页面`);
    return [];
  }
  return route.map((path, index) => {
    const label = `工作流学习路线第 ${index + 1} 项`;
    if (!hasText(path)) {
      errors.push(`${label}必须是非空地址`);
      return;
    }
    const page = readSiteUrl(login, path);
    if (!page) {
      errors.push(`${label}必须与登录站点同源`);
      return;
    }
    return pagePath(page);
  });
}

function checkPage(login, path, routePaths, purpose, errors) {
  if (path === undefined) return;
  const label = '工作流' + purpose;
  if (!hasText(path)) {
    errors.push(label + '必须是非空字符串');
    return;
  }
  if (path.length > 500) {
    errors.push(label + '过长');
    return;
  }
  const page = readSiteUrl(login, path);
  if (!page) {
    errors.push(label + '必须与登录站点同源');
    return;
  }
  if (
    page.username ||
    page.password ||
    page.search ||
    /(?:access_token|refresh_token|id_token|code|state|token|secret|password)=/i.test(page.hash)
  ) {
    errors.push(label + '不能包含查询参数或凭据');
    return;
  }
  const target = pagePath(page);
  if (!routePaths.includes(target)) {
    errors.push(label + '必须位于学习路线中');
    return;
  }
  return target;
}

function checkStepLocation(login, { path, routeIndex }, routePaths, label, errors) {
  const page = hasText(path) ? readSiteUrl(login, path) : null;
  if (path !== undefined && (!page || path.length > 500)) {
    errors.push(`${label}的操作页面必须是本站有效路径`);
  }
  if (
    routeIndex !== undefined &&
    (!Number.isSafeInteger(routeIndex) || routeIndex < 0 || routeIndex >= routePaths.length)
  ) {
    errors.push(`${label}的页面序号必须对应学习路线中的页面`);
  }
  if (!page) return;
  if (!routePaths.length) {
    errors.push(`${label}的操作页面必须位于学习路线中`);
    return;
  }
  const target = pagePath(page);
  const correctPage =
    routeIndex == null ? routePaths.includes(target) : routePaths[routeIndex] === target;
  if (!correctPage) errors.push(`${label}的操作页面与学习路线序号不一致`);
}

function checkCondition(condition, label, errors) {
  if (!isRecord(condition) || typeof condition.type !== 'string') {
    errors.push(`${label}缺少有效 condition`);
    return;
  }
  switch (condition.type) {
    case 'text':
      if (
        !Array.isArray(condition.words) ||
        !condition.words.length ||
        condition.words.some((word) => !hasText(word))
      ) {
        errors.push(`${label}的 text 条件需要非空 words`);
      }
      if (condition.match !== undefined && condition.match !== 'any' && condition.match !== 'all')
        errors.push(`${label}的 text 条件 match 无效`);
      break;
    case 'selector':
      if (!hasText(condition.selector)) errors.push(`${label}的 selector 条件缺少 selector`);
      break;
    case 'path':
      if (!hasText(condition.pattern)) errors.push(`${label}的 path 条件缺少 pattern`);
      break;
    default:
      errors.push(`${label}包含不支持的 condition 类型`);
  }
}

function checkAssertion(step, label, errors) {
  const hasWords = Array.isArray(step.text) && step.text.some(hasText);
  if (!hasText(step.selector) && !hasWords) errors.push(`${label}需要 selector 或 text`);
  if (
    step.text !== undefined &&
    (!Array.isArray(step.text) || step.text.some((word) => typeof word !== 'string'))
  )
    errors.push(`${label}的 text 必须是字符串数组`);
  if (step.result !== undefined && step.result !== 'success' && step.result !== 'already')
    errors.push(`${label}的 result 无效`);
}

function checkAction(login, step, label, errors) {
  switch (step.type) {
    case 'click':
    case 'fill':
      if (!hasText(step.selector)) errors.push(`${label}缺少 selector`);
      if (step.type === 'click' && step.waitFor !== undefined && !hasText(step.waitFor))
        errors.push(`${label}的 waitFor 无效`);
      if (step.type === 'fill' && typeof step.value !== 'string') errors.push(`${label}缺少 value`);
      checkDuration(step, 'timeoutMs', label, errors);
      if (step.type === 'click') checkPointer(step, label, errors);
      else checkControl(step, label, errors);
      checkScrollTarget(step, label, errors);
      return;
    case 'scroll':
      if (!isRatio(step.ratio)) errors.push(`${label}的 ratio 必须是 0..1 的数字`);
      if (step.container !== undefined && !isCssSelector(step.container))
        errors.push(`${label}的 container 必须是安全的 CSS 选择器`);
      checkDuration(step, 'settleMs', label, errors);
      break;
    case 'drag':
      checkDragSelector(step, 'selector', label, errors);
      checkDragSelector(step, 'toSelector', label, errors);
      checkAnchor(step, 'anchor', label, errors);
      checkAnchor(step, 'toAnchor', label, errors);
      if (
        step.steps !== undefined &&
        (!Number.isSafeInteger(step.steps) || step.steps < 0 || step.steps > maxDragSteps)
      )
        errors.push(`${label}的 steps 必须是 0-${maxDragSteps} 的整数`);
      checkDuration(step, 'timeoutMs', label, errors);
      checkScrollTarget(step, label, errors);
      return;
    case 'wait':
      if (step.ms !== undefined && hasText(step.selector))
        errors.push(`${label}只能设置 selector 或 ms 其中一个`);
      checkDuration(step, 'ms', label, errors);
      break;
    case 'assert':
      checkAssertion(step, label, errors);
      break;
    case 'leilei-daily': {
      if (
        !login ||
        login.protocol !== 'https:' ||
        login.hostname !== 'fapi.leileihog.top' ||
        login.port
      ) {
        errors.push(`${label}的 leilei-daily 仅允许用于 fapi.leileihog.top`);
      }
      return;
    }
    default:
      errors.push(`${label}包含不支持的步骤类型`);
      return;
  }
  checkDuration(step, 'timeoutMs', label, errors);
}

function collectWorkflowErrors(site, workflow, checkLocations) {
  if (!Array.isArray(workflow?.steps) || !workflow.steps.length) return ['工作流至少需要一个步骤'];
  const errors = [];
  const login = readLoginUrl(site);
  const { route, identityPath, checkinPath } = workflow;
  const routePaths = readRoutePaths(login, route, errors);
  checkPage(login, identityPath, routePaths, '身份核验路径', errors);
  if (checkLocations) {
    const target = checkPage(login, checkinPath, routePaths, '签到页面', errors);
    if (target !== undefined && target !== routePaths.at(-1)) {
      errors.push('工作流签到页面必须是学习路线最后一页');
    }
  }

  let stepCount = 0;
  let navigationCount = 0;
  function visitSteps(steps, prefix, depth) {
    if (depth > maxDepth) {
      errors.push(`${prefix}条件嵌套超过 ${maxDepth} 层`);
      return;
    }
    stepCount += steps.length;
    if (stepCount > maxSteps) return;
    steps.forEach((step, index) => {
      const label = prefix + (index + 1);
      if (!isRecord(step) || typeof step.type !== 'string') {
        errors.push(`${label}格式无效`);
        return;
      }
      if (checkLocations) checkStepLocation(login, step, routePaths, label, errors);
      if (step.type === 'if') {
        checkCondition(step.condition, label, errors);
        if (!Array.isArray(step.then) || !step.then.length)
          errors.push(`${label}的 then 分支不能为空`);
        else visitSteps(step.then, label + '.then.', depth + 1);
        if (Array.isArray(step.else)) visitSteps(step.else, label + '.else.', depth + 1);
        else if (step.else !== undefined) errors.push(`${label}的 else 分支格式无效`);
      } else if (step.type === 'navigate') {
        navigationCount++;
        if (depth !== 0 || index !== 0) errors.push(`${label}只能把 navigate 放在第一步`);
        if (!hasText(step.url)) errors.push(`${label}缺少 url`);
        else if (!readSiteUrl(login, step.url)) errors.push(`${label}必须与登录站点同源`);
      } else {
        checkAction(login, step, label, errors);
      }
    });
  }
  visitSteps(workflow.steps, '工作流第 ', 0);
  if (stepCount > maxSteps) errors.push(`工作流最多支持 ${maxSteps} 个步骤`);
  if (navigationCount > 1) errors.push('工作流当前只允许一个 navigate 步骤');
  return errors;
}

export function validateLearnedWorkflow(site, workflow) {
  return collectWorkflowErrors(site, workflow, false);
}

export function workflowErrors(site, workflow) {
  return collectWorkflowErrors(site, workflow, true);
}
