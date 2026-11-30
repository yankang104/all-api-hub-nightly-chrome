const iconPaths = {
  search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
  bell: '<path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M7 17 17 7M7 7h10v10"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
};

function renderIcon(name, className = '') {
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]}</svg>`;
}

function renderChart(values, labels) {
  const width = 640;
  const height = 180;
  const horizontalPadding = 12;
  const verticalPadding = 12;
  const points = values.map((value, index) => ({
    x: horizontalPadding + (index * (width - horizontalPadding * 2)) / (values.length - 1),
    y: height - verticalPadding - (value / 100) * (height - verticalPadding * 2),
  }));
  const linePath = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`)
    .join(' ');
  const areaPath = `${linePath} L${points.at(-1).x} ${height - verticalPadding} L${points[0].x} ${height - verticalPadding} Z`;
  const gridLines = [25, 50, 75]
    .map((value) => {
      const y = height - verticalPadding - (value / 100) * (height - verticalPadding * 2);
      return `<line x1="${horizontalPadding}" y1="${y}" x2="${width - horizontalPadding}" y2="${y}" />`;
    })
    .join('');
  const pointsMarkup = points
    .map(
      (point, index) =>
        `<circle cx="${point.x}" cy="${point.y}" r="${index === points.length - 1 ? 4.5 : 3}" class="${index === points.length - 1 ? 'academic-chart-point is-latest' : 'academic-chart-point'}" />`,
    )
    .join('');
  return `
    <svg class="academic-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="签到趋势">
      <defs><linearGradient id="academic-chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#668d73" stop-opacity=".16"/><stop offset="100%" stop-color="#668d73" stop-opacity="0"/></linearGradient></defs>
      <g class="academic-chart-grid">${gridLines}</g>
      <path class="academic-chart-area" d="${areaPath}" />
      <path class="academic-chart-line" d="${linePath}" />
      ${pointsMarkup}
    </svg>
    <div class="academic-chart-labels">${labels.map((label) => `<span>${label}</span>`).join('')}</div>
  `;
}

function renderAccountRows() {
  const accounts = [
    {
      id: 'researcher-a',
      mark: 'A',
      name: '研究员 A',
      site: '模型广场',
      status: '待签到',
      tone: 'pending',
    },
    {
      id: 'researcher-b',
      mark: 'B',
      name: '研究员 B',
      site: '推理实验室',
      status: '签到中',
      tone: 'running',
    },
    {
      id: 'backup-account',
      mark: '备',
      name: '备用账号',
      site: '开放模型站',
      status: '已完成',
      tone: 'done',
    },
  ];
  return accounts
    .map(
      (account) => `
        <div class="academic-account-row">
          <span class="academic-account-mark academic-account-mark-${account.tone}">${account.mark}</span>
          <span class="academic-account-copy"><strong>${account.name}</strong><small>${account.site}</small></span>
          <span class="academic-account-status academic-account-status-${account.tone}">${account.status}</span>
          <div class="academic-account-actions">
            <button class="academic-button academic-button-quiet" type="button" data-run-account="${account.id}">执行签到</button>
            <button class="academic-button academic-button-learn" type="button" data-learn-account="${account.id}" aria-expanded="false">学习本站流程</button>
          </div>
          <p class="academic-learning-detail" data-learning-detail="${account.id}" hidden>手动登录 → 核对当前账号 → 完成一次签到 → 保存。学习后的流程由本站账号共用。</p>
        </div>
      `,
    )
    .join('');
}

function renderRecords() {
  const records = [
    { time: '09:42:18', text: '研究员 A 完成签到', site: '模型广场', reward: '+ 0.34' },
    { time: '09:36:04', text: '研究员 B 完成签到', site: '推理实验室', reward: '+ 0.12' },
    { time: '09:18:52', text: '备用账号开始执行', site: '开放模型站', reward: '处理中' },
  ];
  return records
    .map(
      (record) => `
        <div class="academic-record-row">
          <span class="academic-record-time">${record.time}</span>
          <span class="academic-record-copy"><strong>${record.text}</strong><small>${record.site}</small></span>
          <span class="academic-record-reward">${record.reward}</span>
        </div>
      `,
    )
    .join('');
}

export function renderAcademicPreviewPage() {
  const root = document.getElementById('root');
  root.innerHTML = `
    <div class="academic-app-shell" id="overview">
      <header class="academic-topbar">
        <a class="academic-brand" href="#overview"><span class="academic-brand-mark">A</span><span><strong>签到管理台</strong><small>API HUB</small></span></a>
        <nav class="academic-topnav" aria-label="主导航"><a class="is-active" href="#overview">总览</a><a href="#accounts">账号签到</a><a href="#learning">学习流程</a><a href="#records">记录</a></nav>
        <div class="academic-topbar-actions">
          <label class="academic-search">${renderIcon('search')}<input aria-label="搜索站点或账号" placeholder="搜索站点或账号" /></label>
          <button class="academic-icon-button" type="button" aria-label="通知">${renderIcon('bell')}<i></i></button>
          <button class="academic-button academic-button-quiet" type="button" data-add-account>${renderIcon('plus')}添加账号</button>
        </div>
      </header>
      <main class="academic-content">
        <section class="academic-page-intro">
          <div><span class="academic-overline">TODAY / 2026.11.30</span><h1>签到总览<span>。</span></h1><p>只保留今天最需要看的状态。</p></div>
          <div class="academic-intro-actions"><span class="academic-live-label"><i></i>系统运行正常</span><button class="academic-button academic-button-quiet" type="button" data-schedule-toggle aria-pressed="false">定时签到</button><button class="academic-button academic-button-primary" type="button" data-run-task>全部签到 ${renderIcon('arrow')}</button></div>
        </section>
        <section class="academic-summary-grid" aria-label="今日摘要">
          <article class="academic-summary-item"><span>今日完成</span><strong>18<span>/24</span></strong><small>比昨日多 12%</small></article>
          <article class="academic-summary-item"><span>进行中</span><strong>01</strong><small>当前有 1 个账号正在执行</small></article>
          <article class="academic-summary-item"><span>待签到</span><strong data-queue-count>02</strong><small data-schedule-summary>可设置每日自动签到时间</small></article>
        </section>
        <section class="academic-main-grid">
          <article class="academic-panel academic-trend-panel">
            <div class="academic-panel-heading"><div><span class="academic-overline">ACTIVITY / 过去 7 天</span><h2>签到趋势</h2></div><div class="academic-range-control" role="group" aria-label="趋势范围"><button class="is-active" type="button" data-range="week" aria-pressed="true">7 日</button><button type="button" data-range="month" aria-pressed="false">30 日</button></div></div>
            <div class="academic-chart-summary"><strong data-total-signins>392<span>次</span></strong><span>最近运行稳定</span></div>
            <div class="academic-chart-wrap" data-chart>${renderChart([44, 58, 51, 76, 63, 88, 78], ['周一', '周二', '周三', '周四', '周五', '周六', '周日'])}</div>
          </article>
          <article class="academic-panel academic-account-panel" id="accounts">
            <div class="academic-panel-heading"><div><span class="academic-overline">ACCOUNTS / 自动化操作</span><h2>账号签到与学习</h2></div><span class="academic-account-count">3 个账号</span></div>
            <p class="academic-learning-intro" id="learning">对单个账号执行签到。学习一次后，同站点账号共用这套流程。</p>
            <div class="academic-account-list">${renderAccountRows()}</div>
          </article>
        </section>
        <section class="academic-bottom-grid">
          <article class="academic-panel" id="records"><div class="academic-panel-heading"><div><span class="academic-overline">LOGBOOK / 记录</span><h2>最近活动</h2></div><button class="academic-icon-button" type="button" aria-label="更多记录">${renderIcon('more')}</button></div><div class="academic-record-list">${renderRecords()}</div><a class="academic-text-link" href="#records">浏览完整记录 ${renderIcon('arrow')}</a></article>
        </section>
        <footer class="academic-footer"><span>API HUB / OPERATIONS NOTEBOOK</span><span>学术风格预览 · 示例数据</span></footer>
      </main>
    </div>
  `;

  const chartRanges = {
    week: {
      values: [44, 58, 51, 76, 63, 88, 78],
      labels: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
      total: '392',
    },
    month: {
      values: [38, 51, 46, 64, 58, 72, 69, 84],
      labels: ['11/02', '11/06', '11/10', '11/14', '11/18', '11/22', '11/26', '11/30'],
      total: '1,684',
    },
  };

  root.querySelectorAll('[data-range]').forEach((button) => {
    button.addEventListener('click', () => {
      const range = chartRanges[button.dataset.range];
      root.querySelectorAll('[data-range]').forEach((control) => {
        const isActive = control === button;
        control.classList.toggle('is-active', isActive);
        control.setAttribute('aria-pressed', String(isActive));
      });
      root.querySelector('[data-total-signins]').innerHTML = `${range.total}<span>次</span>`;
      root.querySelector('[data-chart]').innerHTML = renderChart(range.values, range.labels);
    });
  });

  root.querySelector('[data-run-task]').addEventListener('click', (event) => {
    event.currentTarget.innerHTML = `${renderIcon('check')}已加入队列`;
    event.currentTarget.classList.add('is-queued');
    root.querySelector('[data-queue-count]').textContent = '03';
  });

  root.querySelector('[data-schedule-toggle]').addEventListener('click', (event) => {
    const scheduleButton = event.currentTarget;
    const isEnabled = scheduleButton.getAttribute('aria-pressed') === 'true';
    scheduleButton.setAttribute('aria-pressed', String(!isEnabled));
    scheduleButton.textContent = isEnabled ? '定时签到' : '定时 10:30';
    scheduleButton.classList.toggle('is-scheduled', !isEnabled);
    root.querySelector('[data-schedule-summary]').textContent = isEnabled
      ? '可设置每日自动签到时间'
      : '已开启每日 10:30 自动签到';
  });

  root.querySelectorAll('[data-run-account]').forEach((button) => {
    button.addEventListener('click', () => {
      button.textContent = '已加入队列';
      button.disabled = true;
      button
        .closest('.academic-account-row')
        .querySelector('.academic-account-status').textContent = '排队中';
      root.querySelector('[data-queue-count]').textContent = '03';
    });
  });

  root.querySelectorAll('[data-learn-account]').forEach((button) => {
    button.addEventListener('click', () => {
      const learningDetail = root.querySelector(
        `[data-learning-detail="${button.dataset.learnAccount}"]`,
      );
      const isExpanded = button.getAttribute('aria-expanded') === 'true';
      button.setAttribute('aria-expanded', String(!isExpanded));
      learningDetail.hidden = isExpanded;
    });
  });

  root.querySelector('[data-add-account]').addEventListener('click', () => {
    root.querySelector('#accounts').scrollIntoView({ behavior: 'smooth' });
  });

  root.querySelector('.academic-search input').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.currentTarget.value) {
      event.currentTarget.blur();
      root.querySelector('#accounts').scrollIntoView({ behavior: 'smooth' });
    }
  });
}
