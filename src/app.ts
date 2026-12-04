import { AppContext, STORAGE } from './AppContext.js';
import { analyze, answerQuestion, cardUsed, money, quoteTotal, savings } from './analyticsEngine.js';
import { today } from './mockData.js';
import type { AccountId, AccountProfile, PredictedItem, Transaction } from './types.js';

const root = document.querySelector<HTMLDivElement>('#app');
const context = new AppContext(localStorage);
const pages = {
  overview: ['總覽', 'grid'], banks: ['銀行帳戶', 'wallet'], cards: ['信用卡', 'card'],
  activity: ['交易紀錄', 'list'], shop: ['智慧採購', 'bag'], assistant: ['AI 助理', 'spark'],
  subscriptions: ['訂閱管理', 'repeat'], contacts: ['轉帳聯絡人', 'people'], settings: ['設定', 'settings'],
};
type Page = keyof typeof pages;
type Modal = 'connect' | 'import' | 'card' | 'transaction' | 'quote' | 'buy' | 'reset' | 'transfer';
let page: Page = 'overview';
let filters: Partial<Record<AccountId, string>> = {};
let opened: { type: Modal; id: AccountId; key: string } | undefined;
let notice: Record<string, string> = {};
let profile: AccountProfile;
let analysis: ReturnType<typeof analyze>;

const paths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  wallet: '<path d="M19 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/><path d="M3 7h15a3 3 0 0 1 3 3v5h-6a3 3 0 0 1 0-6h6m-6 3h.01"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  bag: '<path d="M5 8h14l2 12H3L5 8Zm4 2V6a3 3 0 0 1 6 0v4"/>',
  spark: '<path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Zm7-1v4m-2-2h4"/>',
  repeat: '<path d="M4 11V8a3 3 0 0 1 3-3h13m-4-3 4 3-4 3M20 13v3a3 3 0 0 1-3 3H4m4-3-4 3 4 3"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-6a4 4 0 0 1 4 4v2M16 5a3 3 0 1 1 0 6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m10 2-1 3-3 1-3 1 1 4-1 3 2 3 3 1 2 4h4l1-4 3-1 3-2-1-4 1-4-3-1-3-1-1-3z"/>',
  desktop: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  mobile: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  import: '<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>',
  trend: '<path d="m3 17 6-6 4 4 7-8m-6 0h6v6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  arrow: '<path d="M6 18 18 6M8 6h10v10"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
};
const icon = (name: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? paths.wallet}</svg>`;
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const pct = (value: number) => `${value.toFixed(value ? 1 : 0)}%`;
const day = (date: string) => date.slice(5).replace('-', '/');
const button = (action: string, name: string, symbol = '', style = 'secondary', key = '') =>
  `<button type="button" class="btn ${style}" data-action="${action}" data-key="${escape(key)}">${symbol ? icon(symbol) : ''}${name}</button>`;
const section = (heading: string, content: string, action = '', extra = '') =>
  `<section class="panel ${extra}"><div class="panel-heading"><h2>${heading}</h2>${action}</div>${content}</section>`;
const empty = (text: string, symbol = 'wallet') => `<div class="empty"><span class="tile">${icon(symbol)}</span><p>${text}</p></div>`;
const pageLinks = (entries: Page[]) => entries.map(id => {
  const [name, symbol] = pages[id];
  return `<button type="button" data-action="page" data-key="${id}" aria-label="${name}" class="navlink" ${page === id ? 'aria-current="page"' : ''}>${icon(symbol)}<span>${name}</span></button>`;
}).join('');

function topbar() {
  return `<header class="topbar"><div class="workspace-mark"><span class="mini-logo">${icon('grid')}</span><span>MONEY<span class="wordmark"> Mate</span></span></div>
    <div class="global-controls" aria-label="全站控制">
      <div class="device-control" role="group" aria-label="Device Preview">
        <button type="button" data-action="device" data-key="desktop" aria-pressed="${context.deviceMode === 'desktop'}">${icon('desktop')}<span>Desktop</span></button>
        <button type="button" data-action="device" data-key="mobile" aria-pressed="${context.deviceMode === 'mobile'}">${icon('mobile')}<span>Mobile App</span></button>
      </div>
      <label class="account-control"><span class="avatar">${profile.id === 'demo' ? 'D' : 'N'}</span><select id="account-switcher" aria-label="Account Switcher">
        <option value="new-user"${profile.id === 'new-user' ? ' selected' : ''}>New User</option>
        <option value="demo"${profile.id === 'demo' ? ' selected' : ''}>Demo Account</option>
      </select></label>
    </div>
  </header>`;
}

function summary() {
  const metrics = [
    ['累計支出', money(analysis.spending), 'trend', 'spending'],
    ['採購節省', money(analysis.totalSavings), 'bag', 'savings'],
    ['信用額度使用率', pct(analysis.utilization), 'card', 'utilization'],
    ['交易筆數', analysis.count.toString(), 'list', 'count'],
  ];
  return `<section class="balance"><div><div class="hero-label">${icon('wallet')}帳戶總餘額</div><strong data-testid="balance">${money(analysis.balance)}</strong><div class="hero-caption">${profile.accounts.length} 個銀行帳戶 <span>·</span> ${profile.cards.length} 張信用卡</div></div>
    <div class="balance-actions">${button('connect', 'Connect Bank Account', 'plus', 'white')}${button('import', 'Import Financial Data', 'import', 'ghost')}</div>
  </section>
  <div class="metrics">${metrics.map(([label, value, symbol, key]) =>
    `<article class="metric"><span class="tile">${icon(symbol)}</span><div><span>${label}</span><strong data-testid="${key}">${value}</strong></div></article>`).join('')}</div>`;
}

function chart() {
  const peak = Math.max(...analysis.monthly.map(month => month.amount), 1);
  const bars = analysis.monthly.map(month => `<div class="plot-column"><div class="bar-track"><div class="bar" style="--height:${month.amount ? Math.max(3, month.amount / peak * 92) : 0}%" title="${month.key} · ${money(month.amount)}"></div></div><span>${month.label}</span></div>`).join('');
  return section('支出趨勢', `<div class="chart-meta"><span>最近六個月</span><span class="chart-legend"><i></i>支出（TWD）</span></div>
    <div class="chart" role="img" aria-label="${escape(analysis.monthly.map(month => `${month.label} ${money(month.amount)}`).join('、'))}">${bars}</div>`);
}

function transactions(rows: Transaction[]) {
  if (!rows.length) return empty('目前沒有交易紀錄。', 'list');
  const markers = { 日常採買: 'bag', 居家用品: 'grid', 訂閱: 'repeat', 交通: 'arrow', 收入: 'wallet', 轉帳: 'people', 商品採購: 'bag' };
  return `<div class="rows">${rows.map(tx => `<div class="row transaction"><span class="tile">${icon(markers[tx.category] ?? 'card')}</span>
    <div class="row-name"><b>${escape(tx.merchant)}</b><small>${escape(tx.product || tx.category)}</small></div>
    <span class="row-date">${day(tx.date)}</span><strong class="${tx.kind === 'income' ? 'income' : ''}">${tx.kind === 'income' ? '+' : '−'}${money(tx.amount)}</strong></div>`).join('')}</div>`;
}

function insights() {
  if (!analysis.count) return `<div class="insights-empty"><span class="tile spark-tile">${icon('spark')}</span><h3>Start building your financial profile.</h3><p>Connect your account to unlock AI insights.</p></div>`;
  return `<dl class="insights" data-testid="profile-analysis">
    <div><dt>支出最高類別</dt><dd>${analysis.categories[0] ? escape(analysis.categories[0][0]) + ' · ' + money(analysis.categories[0][1]) : '尚無支出紀錄'}</dd></div>
    <div><dt>最常光顧</dt><dd>${analysis.frequentMerchant ? escape(analysis.frequentMerchant[0]) + ' · ' + analysis.frequentMerchant[1] + ' 次' : '尚無重複光顧紀錄'}</dd></div>
    <div><dt>收支摘要</dt><dd>${analysis.health ?? '收支資料量不足'}</dd></div>
    <div><dt>可預測商品</dt><dd>${analysis.predictedItems.length} 項</dd></div>
  </dl>`;
}

function cardPreview(card: AccountProfile['cards'][number], index = 0) {
  return `<article class="card-face tone-${index % 3}"><div><b>${escape(card.name)}</b>${icon('card')}</div><footer><span>•••• ${escape(card.lastFour)}</span><strong>${escape(card.network)}</strong></footer></article>`;
}

function overview() {
  return `<div class="dashboard">${summary()}<div class="dashboard-grid"><div class="stack">${chart()}
  ${section('最近交易', transactions(profile.transactions.slice(0, 5)), button('transaction', 'Add Transaction', 'plus', 'small'))}</div>
  <aside class="stack">${section('AI 財務側寫', insights(), button('page', '開啟助理', '', 'text', 'assistant'), 'insight-panel')}
  ${section('我的信用卡', profile.cards.length ? cardPreview(profile.cards[0]) : empty('尚未新增信用卡。', 'card'), button('card', 'Add Card', 'plus', 'small'))}
  ${section('智慧採購', analysis.predictedItems.length ? `<div class="shopping-teaser">${analysis.predictedItems.slice(0, 2).map(item => `<div><b>${escape(item.name)}</b><small>${day(item.nextDate)} 預估</small></div>`).join('')}</div>` : empty('累積同一商品的購買紀錄後，開始預測補貨。', 'bag'), button('page', '查看', '', 'text', 'shop'))}
  </aside></div></div>`;
}

function bankPage() {
  return section('已連結帳戶', profile.accounts.length ? `<div class="rows">${profile.accounts.map(bank =>
    `<div class="row"><span class="tile">${icon('wallet')}</span><div class="row-name"><b>${escape(bank.name)}</b><small>${escape(bank.institution)} · 本機帳本</small></div><strong>${money(bank.balance)}</strong></div>`).join('')}</div>` : empty('目前沒有已連結的銀行帳戶。'),
    button('connect', 'Connect Bank Account', 'plus', 'primary')) + section('財務資料', '<p class="muted">匯入銀行明細以補齊交易紀錄。</p>', button('import', 'Import Financial Data', 'import'));
}

function cardsPage() {
  const cards = profile.cards.map((card, index) => {
    const used = cardUsed(card, profile.transactions);
    return `<div class="card-detail">${cardPreview(card, index)}<div class="card-usage"><span>已使用額度</span><b>${money(used)} / ${money(card.limit)}</b></div>
      <progress aria-label="${escape(card.name)}額度使用率" max="${card.limit}" value="${used}"></progress><small>使用率 ${pct(used / card.limit * 100)}</small></div>`;
  }).join('');
  return section('信用卡', cards ? `<div class="card-grid">${cards}</div>` : empty('尚未新增信用卡。', 'card'), button('card', 'Add Card', 'plus', 'primary'));
}

function activityPage() {
  const active = filters[profile.id] ?? 'all';
  const choices = [['all', '全部'], ['expense', '支出'], ['income', '收入'], ['transfer', '轉帳']];
  return section('所有交易', `<div class="filters">${choices.map(([key, label]) => `<button class="btn small" data-action="filter" data-key="${key}" aria-pressed="${active === key}">${label}</button>`).join('')}</div>
    ${transactions(profile.transactions.filter(tx => active === 'all' || tx.kind === active))}`, button('transaction', 'Add Transaction', 'plus', 'primary'));
}

function shopPage() {
  const items = analysis.predictedItems.map(item => `<article class="product"><div class="product-head"><span class="tile">${icon('bag')}</span><div><h3>${escape(item.name)}</h3><p>${item.purchases} 筆歷史購買 · 每 ${item.purchaseIntervalDays} 天</p></div><time datetime="${item.nextDate}">${day(item.nextDate)}</time></div>
    <div class="product-summary"><span>預估購買日 ${item.nextDate}</span><span>歷史均價 ${money(item.referencePrice)}</span></div>
    ${item.quotes.length ? `<ul class="quotes">${item.quotes.map(quote => `<li><span>${escape(quote.merchant)}</span><b>${money(quoteTotal(quote))}</b></li>`).join('')}</ul>` : '<p class="muted">暫無通路報價。</p>'}
    <div class="button-row">${button('quote', '新增報價', 'plus', 'small', item.key)}${item.quotes.length ? button('buy', '選擇報價', '', 'primary', item.key) : ''}</div></article>`).join('');
  const history = profile.completedOrders.map(order => `<div class="row"><span class="tile">${icon('check')}</span><div class="row-name"><b>${escape(order.product)}</b><small>${escape(order.merchant)} · ${day(order.date)}</small></div><span class="saved">省 ${money(savings(order.referencePrice, order.paid))}</span><strong>${money(order.paid)}</strong></div>`).join('');
  return section('消費預測', items ? `<div class="product-grid">${items}</div>` : empty('同一商品至少有三個不同購買日後，這裡會顯示預測。', 'bag'))
    + section('已完成採購', history ? `<div class="rows">${history}</div>` : empty('目前沒有已完成的採購。', 'bag'));
}

function assistantPage() {
  const dialogue = profile.questions.map(question => `<div class="chat-pair"><p class="question">${escape(question)}</p><p class="answer">${escape(answerQuestion(question, analysis))}</p></div>`).join('');
  return section('AI 財務側寫', insights(), '', 'insight-panel') +
    section('詢問 AI 助理', `<div class="chat-log">${dialogue || '<p class="muted">可以詢問餘額、支出、訂閱、信用額度或補貨預測。</p>'}</div>
    <div class="button-row prompts">${['我花最多的是什麼？', '下次什麼時候補貨？', '我省下多少？'].map(question => button('ask', question, '', 'small', question)).join('')}</div>
    <form class="chat-form" id="chat-form"><label><span class="sr">輸入問題</span><input name="question" required maxlength="500" placeholder="輸入你的財務問題"></label><button class="btn primary" type="submit">送出</button></form>`);
}

function subscriptionsPage() {
  const rows = profile.subscriptions.map(sub => `<div class="row"><span class="tile">${icon('repeat')}</span><div class="row-name"><b>${escape(sub.name)}</b><small>${sub.active ? '續訂 ' + sub.renewalDate : '已暫停追蹤'}</small></div><strong>${money(sub.cost)}</strong>${button('subscription', sub.active ? '暫停' : '恢復', '', 'small', sub.id)}</div>`).join('');
  return section('每月訂閱', `<p class="muted">啟用中合計 ${money(analysis.monthlySubscriptions)} / 月</p>` + (rows ? `<div class="rows">${rows}</div>` : empty('尚無訂閱紀錄。', 'repeat')));
}

function contactsPage() {
  const rows = profile.contacts.map(contact => `<div class="row"><span class="tile">${icon('people')}</span><div class="row-name"><b>${escape(contact.name)}</b><small>${escape(contact.bank)}</small></div>${button('transfer', '轉帳', '', 'small', contact.id)}</div>`).join('');
  return section('轉帳聯絡人', rows ? `<div class="rows">${rows}</div>` : empty('目前沒有轉帳聯絡人。', 'people'));
}

function settingsPage() {
  const accounts = profile.authorizations.map(auth => {
    const bank = profile.accounts.find(account => account.id === auth.bankId);
    return `<div class="row"><span class="tile">${icon('lock')}</span><div class="row-name"><b>${escape(bank?.institution ?? '銀行帳戶')}</b><small>明細授權 · ${auth.date}</small></div></div>`;
  }).join('');
  return section('帳戶資料', `<div class="rows"><div class="row"><span class="tile">${icon('people')}</span><div class="row-name"><b>${profile.user.name}</b><small>資料儲存在此瀏覽器</small></div>${button('reset', profile.id === 'demo' ? 'Reset Demo' : 'Reset New User', '', 'danger')}</div></div>`)
    + section('資料授權', accounts ? `<div class="rows">${accounts}</div>` : empty('尚無明細授權。', 'lock'));
}

const views = { overview, banks: bankPage, cards: cardsPage, activity: activityPage, shop: shopPage, assistant: assistantPage, subscriptions: subscriptionsPage, contacts: contactsPage, settings: settingsPage };
const descriptions = {
  overview: '整合帳戶、掌握支出，從每一筆交易了解你的財務。',
  banks: '查看銀行餘額與匯入的本機明細。',
  cards: '管理卡片與已使用的信用額度。',
  activity: '查看目前帳號的收入、支出與轉帳。',
  shop: '依歷史購買紀錄預測需求，並比較通路含運價格。',
  assistant: '根據目前帳號的資料回答你的財務問題。',
  subscriptions: '查看訂閱費用和續訂時間。',
  contacts: '從本機帳本記錄付款給聯絡人。',
  settings: '管理目前帳號的明細授權與重置。',
};

function paint(preserveScroll = true) {
  const previousScroll = root.querySelector('.scroll-body')?.scrollTop ?? 0;
  const focus = document.activeElement as HTMLElement;
  const focusData = focus?.dataset;
  profile = context.profile;
  analysis = analyze(profile);
  const mobile = context.deviceMode === 'mobile';
  root.className = mobile ? 'mode-mobile' : 'mode-desktop';
  root.innerHTML = `${topbar()}<div class="workspace">
    <aside class="sidebar"><nav aria-label="主導覽"><span class="nav-section">工作台</span>${pageLinks(['overview', 'banks', 'cards', 'activity', 'shop'])}
    <span class="nav-section more">管理</span>${pageLinks(['assistant', 'subscriptions', 'contacts', 'settings'])}</nav>
    <div class="sidebar-foot"><span class="tile">${icon('lock')}</span><span><b>本機帳本</b><small>新台幣 · TWD</small></span></div></aside>
    <div class="app-shell"><div class="phone-header"><div class="phone-brand"><span class="mini-logo">${icon('grid')}</span>MONEY Mate</div><button type="button" data-action="page" data-key="settings" aria-label="設定">${icon('settings')}</button></div>
    <div class="scroll-body"><main class="content"><header class="page-heading"><div><h1>${page === 'overview' ? '財務總覽' : pages[page][0]}</h1><p>${descriptions[page]}</p></div>
      ${page === 'overview' ? `<span class="date-pill">${today().replaceAll('-', ' / ')}</span>` : ''}</header>
    <div class="page-panels">${views[page]()}</div>
    <nav class="related" aria-label="帳務管理">${pageLinks(['banks', 'subscriptions', 'contacts', 'settings'])}</nav></main></div>
    <nav class="bottom-nav" aria-label="手機底部導覽">${pageLinks(['overview', 'cards', 'activity', 'shop', 'assistant'])}</nav></div>
    </div><p class="toast" role="status" ${notice[profile.id] ? '' : 'hidden'}>${escape(notice[profile.id])}</p><dialog id="dialog"></dialog>`;
  if (preserveScroll) root.querySelector('.scroll-body').scrollTop = previousScroll;
  if (opened) showModal();
  else if (focus?.id === 'account-switcher') root.querySelector('#account-switcher')?.focus();
  else if (focusData?.action) {
    const buttons = root.querySelectorAll<HTMLButtonElement>('button[data-action]');
    [...buttons].find(item => item.dataset.action === focusData.action && item.dataset.key === focusData.key && item.getClientRects().length)?.focus({ preventScroll: true });
  }
}

const option = (value: string, label: string) => `<option value="${escape(value)}">${escape(label)}</option>`;
const input = (label: string, name: string, settings = 'required maxlength="120"') => `<label>${label}<input name="${name}" ${settings}></label>`;
const select = (label: string, name: string, options: string) => `<label>${label}<select name="${name}" required>${options}</select></label>`;
const accountOptions = () => profile.accounts.map(bank => option(bank.id, `${bank.name} · ${money(bank.balance)}`)).join('');
const fileInput = (required: boolean) => input(required ? '交易 JSON 檔' : '銀行明細 JSON（選填）', 'statement', `type="file" accept=".json,application/json" ${required ? 'required' : ''}`);
const fileHelp = '<p class="form-note">歷史明細會加入交易紀錄，餘額沿用帳單上已結算的金額。<a download="money-mate-transactions.json" href="./transaction-template.json">下載 JSON 範本</a></p>';
const amountInput = (label: string, name: string, minimum = 1) => input(label, name, `type="number" inputmode="numeric" min="${minimum}" max="9007199254740991" step="1" required`);

function modalContent(type: Modal, key: string) {
  const item = analysis.predictedItems.find(item => item.key === key);
  switch (type) {
    case 'connect': return ['Connect Bank Account', `<p class="form-note">以本機帳本連結銀行帳戶，可手動登錄餘額或一併匯入明細。此工作區沒有銀行即時同步。</p>
      ${input('銀行名稱', 'institution')}${input('帳戶名稱', 'name')}${amountInput('目前已結算餘額（TWD）', 'balance', -9007199254740991)}
      ${fileInput(false)}${fileHelp}`, '連結帳戶'];
    case 'import': return ['Import Financial Data', `${select('交易歸屬', 'bankId', option('', '不指定銀行帳戶') + accountOptions()).replace(' required', '')}
      ${fileInput(true)}${fileHelp}`, '匯入交易'];
    case 'card': return ['Add Card', `${input('卡片名稱', 'name')}${select('卡片組織', 'network', ['Visa', 'Mastercard', 'JCB'].map(network => option(network, network)).join(''))}
      ${input('卡號後四碼', 'lastFour', 'required inputmode="numeric" maxlength="4" pattern="[0-9]{4}"')}
      ${amountInput('信用額度（TWD）', 'limit')}${input('期初已用額度（TWD）', 'used', 'type="number" inputmode="numeric" min="0" step="1" value="0" required')}`, '儲存卡片'];
    case 'transaction': return ['Add Transaction', `${select('交易類型', 'kind', option('expense', '支出') + option('income', '收入'))}
      ${input('交易對象', 'merchant')}${input('類別', 'category', 'required maxlength="80" placeholder="例如餐飲"')}
      ${input('商品名稱（選填）', 'product', 'maxlength="120"')}${amountInput('交易金額（TWD）', 'amount')}
      ${input('交易日期', 'date', `type="date" max="${today()}" value="${today()}" required`)}
      ${select('付款或入帳來源', 'source', option('', '僅記錄交易') + profile.accounts.map(bank => option('bank:' + bank.id, bank.name)).join('') + profile.cards.map(card => option('card:' + card.id, card.name)).join('')).replace(' required', '')}`, '儲存交易'];
    case 'quote': return ['新增通路報價', `<p class="form-note">${escape(item?.name)}</p>${input('通路名稱', 'merchant')}${amountInput('價格（TWD）', 'price')}${input('運費（TWD）', 'shipping', 'type="number" min="0" step="1" value="0" required')}`, '儲存報價'];
    case 'buy': return ['確認採購', item && profile.accounts.length ? `<p class="form-note">${escape(item.name)} · 採購會記入本機帳本。</p>
      ${select('通路報價', 'quoteId', item.quotes.map(quote => option(quote.id, `${quote.merchant} · ${money(quoteTotal(quote))}`)).join(''))}
      ${select('付款帳戶', 'bankId', accountOptions())}
      <div class="purchase-total" data-purchase-total></div>` : '<p class="form-note">請先連結銀行帳戶，再執行採購。</p>', item && profile.accounts.length ? '確認付款' : ''];
    case 'reset': return ['重置帳號', `<p>要將 <strong>${profile.user.name}</strong> 還原到初始狀態嗎？此帳號的操作紀錄會被清除。</p>`, '確認重置'];
    case 'transfer': return ['新增轉帳紀錄', profile.accounts.length ? `<p class="form-note">本機帳本 · ${escape(profile.contacts.find(contact => contact.id === key)?.name)}</p>${select('付款帳戶', 'bankId', accountOptions())}${amountInput('金額（TWD）', 'amount')}` : '<p class="form-note">請先連結銀行帳戶，再記錄轉帳。</p>', profile.accounts.length ? '確認轉帳' : ''];
  }
}

function purchaseSummary() {
  const item = analysis.predictedItems.find(item => item.key === opened?.key);
  const picker = root.querySelector<HTMLSelectElement>('#dialog [name=quoteId]');
  const panel = root.querySelector('[data-purchase-total]');
  const quote = item?.quotes.find(quote => quote.id === picker?.value);
  if (!panel || !quote) return;
  const total = quoteTotal(quote);
  panel.innerHTML = `<dl><div><dt>商品價格</dt><dd>${money(quote.price)}</dd></div><div><dt>運費</dt><dd>${money(quote.shipping)}</dd></div>
    <div><dt>對比歷史均價可省</dt><dd class="saved">${money(savings(item.referencePrice, total))}</dd></div><div><dt>扣款合計</dt><dd data-testid="purchase-total">${money(total)}</dd></div></dl>`;
}

let modalTrigger: HTMLElement;
function showModal() {
  const dialog = root.querySelector<HTMLDialogElement>('#dialog');
  const [title, content, submit] = modalContent(opened.type, opened.key);
  dialog.setAttribute('aria-labelledby', 'modal-title');
  dialog.innerHTML = `<form id="modal-form"><header class="modal-header"><h2 id="modal-title">${title}</h2><button type="button" class="icon-button" aria-label="關閉" data-action="close">${icon('x')}</button></header>
    <div class="modal-content">${content}<p class="form-error" role="alert" hidden></p></div>
    <footer class="modal-footer">${button('close', '取消')}${submit ? `<button type="submit" class="btn ${opened.type === 'reset' ? 'danger' : 'primary'}">${submit}</button>` : ''}</footer></form>`;
  dialog.addEventListener('cancel', event => { event.preventDefault(); closeModal(); });
  purchaseSummary();
  dialog.showModal();
}

function closeModal() {
  opened = undefined;
  root.querySelector<HTMLDialogElement>('#dialog')?.close();
  if (modalTrigger?.isConnected) modalTrigger.focus();
}

function succeeded(message: string) {
  notice[context.currentAccountId] = message;
  paint();
}

const modalActions = new Set(['connect', 'import', 'card', 'transaction', 'quote', 'buy', 'reset', 'transfer']);
root.addEventListener('click', event => {
  const trigger = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
  if (!trigger) return;
  const { action, key } = trigger.dataset;
  const id = profile.id;
  if (modalActions.has(action)) {
    opened = { type: action as Modal, id, key };
    modalTrigger = trigger;
    showModal();
    return;
  }
  switch (action) {
    case 'close': closeModal(); break;
    case 'page':
      if (Object.hasOwn(pages, key)) {
        page = key as Page;
        notice[id] = '';
        paint(false);
        window.scrollTo(0, 0);
      }
      break;
    case 'device':
      if (key === 'mobile' || key === 'desktop') {
        context.switchDevice(key);
        paint();
        window.scrollTo(0, 0);
      }
      break;
    case 'filter': filters[id] = key; paint(); break;
    case 'ask': context.sendQuestion(id, key); paint(); break;
    case 'subscription': context.toggleSubscription(id, key); succeeded('已更新訂閱追蹤。'); break;
  }
});

root.addEventListener('change', event => {
  const target = event.target as HTMLSelectElement;
  if (target.id === 'account-switcher') {
    closeModal();
    context.switchAccount(target.value as AccountId);
    paint();
  }
  if (target.name === 'quoteId') purchaseSummary();
});

async function readStatement(input: FormDataEntryValue) {
  if (!(input instanceof File) || !input.size) return [];
  if (input.size > 5_000_000) throw Error('交易明細上限為 5 MB。');
  let rows;
  try { rows = JSON.parse((await input.text()).replace(/^\uFEFF/, '')); }
  catch { throw Error('無法讀取 JSON，請確認檔案格式。'); }
  if (!Array.isArray(rows) || !rows.length || rows.length > 5000) throw Error('明細需要是含 1 至 5,000 筆交易的 JSON 陣列。');
  return rows;
}

root.addEventListener('submit', async event => {
  const form = event.target as HTMLFormElement;
  if (!['modal-form', 'chat-form'].includes(form.id)) return;
  event.preventDefault();
  const data = new FormData(form);
  const str = (name: string) => String(data.get(name) ?? '');
  const num = (name: string) => Number(data.get(name));
  if (form.id === 'chat-form') {
    context.sendQuestion(profile.id, str('question'));
    paint();
    root.querySelector<HTMLInputElement>('#chat-form input')?.focus({ preventScroll: true });
    return;
  }
  const modal = opened;
  if (!modal) return;
  const submit = form.querySelector<HTMLButtonElement>('button[type=submit]');
  const error = form.querySelector<HTMLElement>('.form-error');
  submit.disabled = true;
  error.hidden = true;
  try {
    let rows: unknown[] = [];
    if (modal.type === 'connect' || modal.type === 'import') rows = await readStatement(data.get('statement'));
    if (opened !== modal) return;
    let message = '';
    switch (modal.type) {
      case 'connect':
        context.connectBank(modal.id, { name: str('name'), institution: str('institution'), balance: num('balance') }, rows);
        message = '銀行帳戶已加入。';
        break;
      case 'import':
        context.importTransactions(modal.id, rows, str('bankId') || undefined);
        message = `已匯入 ${rows.length} 筆交易。`;
        break;
      case 'card':
        context.addCard(modal.id, { name: str('name'), lastFour: str('lastFour'), network: str('network'), limit: num('limit'), openingUsed: num('used') });
        message = '信用卡已加入。';
        break;
      case 'transaction': {
        const [source, sourceId] = str('source').split(':');
        context.addTransaction(modal.id, { kind: str('kind') as Transaction['kind'], merchant: str('merchant'), category: str('category'),
          product: str('product'), amount: num('amount'), date: str('date'), bankId: source === 'bank' ? sourceId : undefined, cardId: source === 'card' ? sourceId : undefined });
        message = '交易已儲存。';
        break;
      }
      case 'quote': context.addQuote(modal.id, modal.key, str('merchant'), num('price'), num('shipping')); message = '通路報價已加入。'; break;
      case 'buy': context.purchase(modal.id, modal.key, str('quoteId'), str('bankId')); message = '採購完成，餘額與交易已更新。'; break;
      case 'transfer': context.transfer(modal.id, str('bankId'), modal.key, num('amount')); message = '已記錄轉帳。'; break;
      case 'reset': context.reset(modal.id); filters[modal.id] = 'all'; page = 'overview'; message = '目前帳號已重置。'; break;
    }
    closeModal();
    succeeded(message);
  } catch (exception) {
    error.textContent = exception.message || '無法儲存。';
    error.hidden = false;
  } finally {
    submit.disabled = false;
  }
});

window.addEventListener('storage', event => {
  if (event.key !== STORAGE.profiles || event.storageArea !== localStorage) return;
  if (opened) closeModal();
  context.reloadProfiles();
  paint();
});

paint(false);
