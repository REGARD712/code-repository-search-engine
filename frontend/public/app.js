const PAGE_SIZE = 10;

const SEARCH_PLACEHOLDER = '试试：数据结构、大模型、Spring…';
const STANDARD_PLACEHOLDER = '例如：有没有适合新手的 Python 学习项目？';
const AGENT_PLACEHOLDER = '例如：帮我找几个适合练手的 Spring Boot 项目，并说明原因';
const SEARCH_HERO_COPY = '输入一个主题或技术关键词，结合倒排索引与 AI 语义检索，从 README 中快速定位相关仓库。';
const ASK_HERO_COPY = '直接用自然语言提问，系统会检索仓库并基于 README 生成带引用的答案；资料不足时直接拒答。';

const elements = {
  form: document.querySelector('#search-form'),
  input: document.querySelector('#search-input'),
  submitLabel: document.querySelector('#submit-label'),
  heroCopy: document.querySelector('#hero-copy'),
  heroModeButtons: document.querySelectorAll('.hero-mode-button'),
  searchExtras: document.querySelector('#search-extras'),
  searchView: document.querySelector('#search-view'),
  askView: document.querySelector('#ask-view'),
  summary: document.querySelector('#summary'),
  totalCount: document.querySelector('#total-count'),
  summaryMeta: document.querySelector('#summary-meta'),
  tokenList: document.querySelector('#token-list'),
  loading: document.querySelector('#loading'),
  errorPanel: document.querySelector('#error-panel'),
  errorMessage: document.querySelector('#error-message'),
  retryButton: document.querySelector('#retry-button'),
  emptyPanel: document.querySelector('#empty-panel'),
  emptyTitle: document.querySelector('#empty-title'),
  emptyCopy: document.querySelector('#empty-copy'),
  results: document.querySelector('#results'),
  pagination: document.querySelector('#pagination'),
  pageSummary: document.querySelector('#page-summary'),
  pageNumbers: document.querySelector('#page-numbers'),
  prevPage: document.querySelector('#prev-page'),
  nextPage: document.querySelector('#next-page'),
  template: document.querySelector('#result-card-template'),
  askModeButtons: document.querySelectorAll('.ask-mode-button'),
  askModeHint: document.querySelector('#ask-mode-hint'),
  askChips: document.querySelectorAll('.ask-chip'),
  askEmpty: document.querySelector('#ask-empty'),
  askLoading: document.querySelector('#ask-loading'),
  askError: document.querySelector('#ask-error'),
  askErrorMessage: document.querySelector('#ask-error-message'),
  askRetry: document.querySelector('#ask-retry'),
  askRefusal: document.querySelector('#ask-refusal'),
  askRefusalReason: document.querySelector('#ask-refusal-reason'),
  askAnswer: document.querySelector('#ask-answer'),
  askAnswerMeta: document.querySelector('#ask-answer-meta'),
  askAnswerBody: document.querySelector('#ask-answer-body'),
  askSourcesSection: document.querySelector('#ask-sources-section'),
  askSources: document.querySelector('#ask-sources'),
  askSourceTemplate: document.querySelector('#ask-source-template'),
};

const appState = {
  mode: 'search',
  inputs: {
    search: '',
    ask: '',
  },
};

const state = {
  query: '',
  results: [],
  tokens: [],
  total: 0,
  elapsedMs: 0,
  page: 1,
  requestId: 0,
  controller: null,
};

const askState = {
  mode: 'standard',
  controller: null,
  requestId: 0,
  lastQuestion: '',
  typingFrame: 0,
  hasActivity: false,
};

const numberFormatter = new Intl.NumberFormat('zh-CN');

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;',
  }[character]));
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 先按原始文本切分，再对非匹配片段做 HTML 转义，
 * 避免高亮结果被 README 中的 HTML/Markdown 特殊字符破坏。
 */
function highlightReadme(text, tokens) {
  const value = typeof text === 'string' ? text : '';
  const validTokens = [...new Set(
    tokens
      .map((token) => String(token || '').trim())
      .filter((token) => token.length > 0),
  )].sort((left, right) => right.length - left.length);

  if (!validTokens.length || !value) {
    return escapeHtml(value);
  }

  const pattern = new RegExp(validTokens.map(escapeRegExp).join('|'), 'gi');
  let result = '';
  let lastIndex = 0;

  for (const match of value.matchAll(pattern)) {
    result += escapeHtml(value.slice(lastIndex, match.index));
    result += `<mark>${escapeHtml(match[0])}</mark>`;
    lastIndex = match.index + match[0].length;
  }
  result += escapeHtml(value.slice(lastIndex));
  return result;
}

function hideAllStates() {
  elements.loading.hidden = true;
  elements.errorPanel.hidden = true;
  elements.emptyPanel.hidden = true;
}

function showLoading() {
  hideAllStates();
  elements.summary.hidden = true;
  elements.results.hidden = true;
  elements.pagination.hidden = true;
  elements.loading.hidden = false;
}

function showIdle() {
  hideAllStates();
  elements.summary.hidden = true;
  elements.results.hidden = true;
  elements.pagination.hidden = true;
  elements.emptyTitle.textContent = '输入关键词开始搜索';
  elements.emptyCopy.textContent = '例如：数据结构、大模型、Spring 或权限管理。';
  elements.emptyPanel.hidden = false;
}

function showError(message) {
  hideAllStates();
  elements.summary.hidden = true;
  elements.results.hidden = true;
  elements.pagination.hidden = true;
  elements.errorMessage.textContent = message;
  elements.errorPanel.hidden = false;
}

function renderTokens() {
  elements.tokenList.replaceChildren();
  if (state.tokens.length === 0) {
    elements.tokenList.hidden = true;
    return;
  }

  elements.tokenList.hidden = false;
  const fragment = document.createDocumentFragment();
  state.tokens.forEach((token) => {
    const chip = document.createElement('span');
    chip.className = 'token';
    chip.textContent = token;
    fragment.appendChild(chip);
  });
  elements.tokenList.appendChild(fragment);
}

function renderSummary() {
  elements.summary.hidden = false;
  elements.totalCount.textContent = numberFormatter.format(state.total);
  const timeText = state.elapsedMs > 0 ? ` · 检索耗时 ${state.elapsedMs} ms` : '';
  elements.summaryMeta.textContent = `关键词「${state.query}」${timeText}`;
  renderTokens();
}

function renderResultCard(item, index) {
  const card = elements.template.content.firstElementChild.cloneNode(true);
  const name = card.querySelector('.repo-name');
  const url = card.querySelector('.repo-url');
  const id = card.querySelector('.repo-id');
  const readme = card.querySelector('.repo-readme');

  card.querySelector('.repo-index').textContent = String(index + 1).padStart(2, '0');

  const fullName = item.fullName || '未命名仓库';
  name.textContent = fullName;
  name.title = fullName;
  if (item.htmlUrl) {
    name.href = item.htmlUrl;
  } else {
    name.removeAttribute('href');
    name.removeAttribute('target');
  }

  if (item.htmlUrl) {
    url.textContent = item.htmlUrl;
    url.href = item.htmlUrl;
    url.title = item.htmlUrl;
  } else {
    url.textContent = '暂无仓库地址';
    url.removeAttribute('href');
    url.removeAttribute('target');
  }

  id.textContent = `#${item.id ?? '-'}`;
  id.title = `Database ID: ${item.id ?? '-'} · Gitee ID: ${item.repositoryId ?? '-'}`;

  const readmeText = typeof item.readme === 'string' ? item.readme : '';
  if (readmeText.trim()) {
    readme.innerHTML = highlightReadme(readmeText, state.tokens);
    readme.classList.remove('is-empty');

    // README 较长时，把阅读位置滚到第一个命中词，避免高亮内容藏在下方。
    const firstMark = readme.querySelector('mark');
    if (firstMark) {
      requestAnimationFrame(() => {
        readme.scrollTop = Math.max(0, firstMark.offsetTop - readme.offsetTop - 16);
      });
    }
  } else {
    readme.textContent = '该仓库暂无 README 内容。';
    readme.classList.add('is-empty');
  }

  return card;
}

function renderPagination(pageCount) {
  if (state.total <= PAGE_SIZE) {
    elements.pagination.hidden = true;
    return;
  }

  elements.pagination.hidden = false;
  elements.pageSummary.textContent = `第 ${state.page} / ${pageCount} 页`;
  elements.prevPage.disabled = state.page <= 1;
  elements.nextPage.disabled = state.page >= pageCount;

  const pageSet = new Set([1, pageCount, state.page - 1, state.page, state.page + 1]);
  const pages = pageCount <= 7
    ? Array.from({ length: pageCount }, (_, index) => index + 1)
    : [...pageSet]
      .filter((page) => page >= 1 && page <= pageCount)
      .sort((left, right) => left - right);

  const fragment = document.createDocumentFragment();
  let previousPage = 0;

  pages.forEach((page) => {
    if (previousPage && page - previousPage > 1) {
      const ellipsis = document.createElement('span');
      ellipsis.className = 'page-ellipsis';
      ellipsis.textContent = '…';
      fragment.appendChild(ellipsis);
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'page-number';
    button.textContent = String(page);
    button.dataset.page = String(page);
    button.setAttribute('aria-label', `第 ${page} 页`);
    if (page === state.page) {
      button.classList.add('is-current');
      button.setAttribute('aria-current', 'page');
    }
    fragment.appendChild(button);
    previousPage = page;
  });

  elements.pageNumbers.replaceChildren(fragment);
}

function renderResults() {
  const pageCount = Math.max(1, Math.ceil(state.total / PAGE_SIZE));
  state.page = Math.min(Math.max(state.page, 1), pageCount);

  hideAllStates();
  renderSummary();

  if (state.total === 0) {
    elements.results.hidden = true;
    elements.pagination.hidden = true;
    elements.emptyTitle.textContent = '没有找到相关仓库';
    elements.emptyCopy.textContent = `没有仓库同时命中「${state.query}」的关键词和语义结果，换个关键词试试。`;
    elements.emptyPanel.hidden = false;
    return;
  }

  const start = (state.page - 1) * PAGE_SIZE;
  const pageItems = state.results.slice(start, start + PAGE_SIZE);
  const fragment = document.createDocumentFragment();
  pageItems.forEach((item, index) => {
    fragment.appendChild(renderResultCard(item, start + index));
  });

  elements.results.replaceChildren(fragment);
  elements.results.hidden = false;
  renderPagination(pageCount);
}

function updateUrl(query) {
  const url = new URL(window.location.href);
  if (query) {
    url.searchParams.set('query', query);
  } else {
    url.searchParams.delete('query');
  }
  window.history.replaceState(null, '', url);
}

async function performSearch(rawQuery, options = {}) {
  const query = String(rawQuery || '').trim();
  if (!query) {
    state.query = '';
    state.results = [];
    state.total = 0;
    state.tokens = [];
    state.page = 1;
    if (options.updateUrl !== false) {
      updateUrl('');
    }
    showIdle();
    elements.input.focus();
    return;
  }

  if (state.controller) {
    state.controller.abort();
  }

  const controller = new AbortController();
  const requestId = ++state.requestId;
  state.controller = controller;
  state.query = query;
  state.page = 1;
  elements.input.value = query;

  if (options.updateUrl !== false) {
    updateUrl(query);
  }
  showLoading();

  try {
    const response = await fetch(`/api/search?query=${encodeURIComponent(query)}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(payload.message || `请求失败（HTTP ${response.status}）`);
    }
    if (requestId !== state.requestId) {
      return;
    }

    state.results = Array.isArray(payload.results) ? payload.results : [];
    state.tokens = Array.isArray(payload.tokens) ? payload.tokens : [];
    state.total = Number.isFinite(payload.total) ? payload.total : state.results.length;
    state.elapsedMs = Number.isFinite(payload.elapsedMs) ? payload.elapsedMs : 0;
    state.page = 1;
    renderResults();
  } catch (error) {
    if (error.name === 'AbortError' || requestId !== state.requestId) {
      return;
    }
    showError(error.message || '网络请求失败，请确认后端服务已启动。');
  }
}

function goToPage(page) {
  const pageCount = Math.max(1, Math.ceil(state.total / PAGE_SIZE));
  const nextPage = Math.min(Math.max(page, 1), pageCount);
  if (nextPage === state.page) {
    return;
  }
  state.page = nextPage;
  renderResults();
  elements.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- AI 问答 ---------- */

function updateUrlMode(mode) {
  const url = new URL(window.location.href);
  if (mode === 'ask') {
    url.searchParams.set('mode', 'ask');
    url.searchParams.delete('query');
  } else {
    url.searchParams.delete('mode');
    if (state.query) {
      url.searchParams.set('query', state.query);
    }
  }
  window.history.replaceState(null, '', url);
}

function setAppMode(mode) {
  const nextMode = mode === 'ask' ? 'ask' : 'search';
  appState.inputs[appState.mode] = elements.input.value;
  appState.mode = nextMode;

  elements.heroModeButtons.forEach((button) => {
    const active = button.dataset.appMode === nextMode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });

  const isAsk = nextMode === 'ask';
  elements.searchView.hidden = isAsk;
  elements.askView.hidden = !isAsk;
  elements.searchExtras.hidden = isAsk;
  elements.submitLabel.textContent = isAsk ? '提问' : '搜索';
  elements.heroCopy.textContent = isAsk ? ASK_HERO_COPY : SEARCH_HERO_COPY;
  elements.input.value = appState.inputs[nextMode] || '';
  elements.input.placeholder = isAsk
    ? (askState.mode === 'agent' ? AGENT_PLACEHOLDER : STANDARD_PLACEHOLDER)
    : SEARCH_PLACEHOLDER;

  if (isAsk && !askState.hasActivity) {
    showAskIdle();
  }

  updateUrlMode(nextMode);
  elements.input.focus();
}

function setAskMode(mode) {
  askState.mode = mode === 'agent' ? 'agent' : 'standard';
  elements.askModeButtons.forEach((button) => {
    const active = button.dataset.mode === askState.mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });

  if (askState.mode === 'agent') {
    elements.askModeHint.textContent = '深度检索：模型会自主调用检索工具，可能进行多次检索。';
  } else {
    elements.askModeHint.textContent = '标准问答：一次检索 + 一次生成，返回引用来源。';
  }

  if (appState.mode === 'ask') {
    elements.input.placeholder = askState.mode === 'agent' ? AGENT_PLACEHOLDER : STANDARD_PLACEHOLDER;
  }
}

function hideAskStates() {
  elements.askEmpty.hidden = true;
  elements.askLoading.hidden = true;
  elements.askError.hidden = true;
  elements.askRefusal.hidden = true;
}

function showAskIdle() {
  stopAskTyping();
  hideAskStates();
  elements.askAnswer.hidden = true;
  elements.askEmpty.hidden = false;
}

function stopAskTyping() {
  if (askState.typingFrame) {
    cancelAnimationFrame(askState.typingFrame);
    askState.typingFrame = 0;
  }
}

function showAskLoading() {
  stopAskTyping();
  hideAskStates();
  elements.askAnswer.hidden = true;
  elements.askLoading.hidden = false;
}

function showAskError(message) {
  stopAskTyping();
  hideAskStates();
  elements.askAnswer.hidden = true;
  elements.askErrorMessage.textContent = message;
  elements.askError.hidden = false;
}

function showAskRefusal(reason) {
  stopAskTyping();
  hideAskStates();
  elements.askAnswer.hidden = true;
  elements.askRefusalReason.textContent = reason;
  elements.askRefusal.hidden = false;
}

function formatAskAnswer(answer, sources) {
  const escaped = escapeHtml(answer);
  if (!sources.length) {
    return escaped;
  }
  return escaped.replace(/\[(\d+)\]/g, (match, numberText) => {
    const index = Number(numberText);
    if (!Number.isInteger(index) || index < 1 || index > sources.length) {
      return match;
    }
    const source = sources[index - 1];
    if (!source || !source.url) {
      return match;
    }
    return `<a class="citation" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">[${index}]</a>`;
  });
}

function renderAskSources(sources) {
  elements.askSources.replaceChildren();
  if (!sources.length) {
    return;
  }

  const fragment = document.createDocumentFragment();
  sources.forEach((source, position) => {
    const node = elements.askSourceTemplate.content.firstElementChild.cloneNode(true);
    const index = Number.isFinite(source.index) ? source.index : position + 1;
    node.querySelector('.ask-source-index').textContent = `[${index}]`;

    const name = node.querySelector('.ask-source-name');
    name.textContent = source.fullName || `仓库 #${source.repoId ?? '-'}`;
    name.title = name.textContent;

    const url = node.querySelector('.ask-source-url');
    url.textContent = source.url || '暂无仓库地址';

    if (source.url) {
      node.href = source.url;
      node.title = source.url;
    } else {
      node.removeAttribute('href');
      node.removeAttribute('target');
    }

    const score = node.querySelector('.ask-source-score');
    score.textContent = Number.isFinite(source.score) ? `相关度 ${source.score.toFixed(2)}` : '';

    fragment.appendChild(node);
  });
  elements.askSources.appendChild(fragment);
}

function typeAskAnswer(answer, sources, requestId) {
  const characters = Array.from(String(answer || ''));
  const chunkSize = Math.max(1, Math.ceil(characters.length / 90));
  let index = 0;

  function render() {
    if (requestId !== askState.requestId) {
      return;
    }
    index = Math.min(characters.length, index + chunkSize);
    elements.askAnswerBody.textContent = characters.slice(0, index).join('');
    if (index < characters.length) {
      askState.typingFrame = requestAnimationFrame(render);
    } else {
      elements.askAnswerBody.innerHTML = formatAskAnswer(String(answer || ''), sources);
      askState.typingFrame = 0;
    }
  }

  askState.typingFrame = requestAnimationFrame(render);
}

function showAskAnswer(answer, sources, modeLabel, elapsedMs) {
  hideAskStates();
  elements.askAnswer.hidden = false;

  const sourceText = sources.length > 0 ? `${sources.length} 个引用` : '无结构化引用';
  const timeText = Number.isFinite(elapsedMs) ? ` · ${elapsedMs} ms` : '';
  elements.askAnswerMeta.textContent = `${modeLabel} · ${sourceText}${timeText}`;
  elements.askSourcesSection.hidden = sources.length === 0;
  renderAskSources(sources);
  elements.askAnswerBody.textContent = '';
  typeAskAnswer(answer, sources, askState.requestId);
}

async function askQuestion(rawQuestion) {
  const question = String(rawQuestion || '').trim();
  if (!question) {
    elements.input.focus();
    return;
  }
  if (question.length > 200) {
    showAskError('问题不能超过 200 个字符');
    return;
  }

  if (askState.controller) {
    askState.controller.abort();
  }

  const controller = new AbortController();
  const requestId = ++askState.requestId;
  const mode = askState.mode;
  askState.controller = controller;
  askState.lastQuestion = question;
  askState.hasActivity = true;
  elements.input.value = question;
  appState.inputs.ask = question;
  showAskLoading();

  const startedAt = performance.now();
  const target = mode === 'agent' ? '/api/agent/ask' : '/api/ask';

  try {
    const response = await fetch(target, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({ question }),
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => ({}));

    if (requestId !== askState.requestId) {
      return;
    }
    if (!response.ok) {
      throw new Error(payload.message || payload.error || `请求失败（HTTP ${response.status}）`);
    }

    const elapsedMs = Math.round(performance.now() - startedAt);

    if (mode === 'agent') {
      const answer = typeof payload.answer === 'string' ? payload.answer : '';
      if (!answer.trim()) {
        showAskRefusal('模型没有返回内容，请换个问法再试。');
        return;
      }
      showAskAnswer(answer, [], '深度检索', elapsedMs);
      return;
    }

    if (!payload.answered) {
      showAskRefusal(payload.reason || '没有找到足够相关的仓库');
      return;
    }

    showAskAnswer(
      typeof payload.answer === 'string' ? payload.answer : '',
      Array.isArray(payload.sources) ? payload.sources : [],
      '标准问答',
      elapsedMs,
    );
  } catch (error) {
    if (error.name === 'AbortError' || requestId !== askState.requestId) {
      return;
    }
    showAskError(error.message || '网络请求失败，请确认后端服务已启动。');
  }
}

elements.heroModeButtons.forEach((button) => {
  button.addEventListener('click', () => setAppMode(button.dataset.appMode));
});

elements.askModeButtons.forEach((button) => {
  button.addEventListener('click', () => setAskMode(button.dataset.mode));
});

elements.askChips.forEach((button) => {
  button.addEventListener('click', () => {
    const question = button.dataset.question || '';
    elements.input.value = question;
    appState.inputs.ask = question;
    askQuestion(question);
  });
});

elements.askRetry.addEventListener('click', () => {
  askQuestion(askState.lastQuestion || elements.input.value);
});

setAskMode('standard');

const initialParams = new URLSearchParams(window.location.search);
const initialMode = initialParams.get('mode') === 'ask' ? 'ask' : 'search';
const initialQuery = initialParams.get('query') || '';

setAppMode(initialMode);

if (initialMode === 'search') {
  if (initialQuery.trim()) {
    elements.input.value = initialQuery;
    appState.inputs.search = initialQuery;
    performSearch(initialQuery);
  } else {
    showIdle();
  }
}

elements.form.addEventListener('submit', (event) => {
  event.preventDefault();

  if (appState.mode === 'ask') {
    const question = elements.input.value;
    appState.inputs.ask = question;
    askQuestion(question);
    return;
  }

  const query = elements.input.value;
  appState.inputs.search = query;
  performSearch(query);
});

elements.retryButton.addEventListener('click', () => {
  performSearch(state.query || elements.input.value, { updateUrl: false });
});

elements.prevPage.addEventListener('click', () => goToPage(state.page - 1));
elements.nextPage.addEventListener('click', () => goToPage(state.page + 1));

elements.pageNumbers.addEventListener('click', (event) => {
  const button = event.target.closest('[data-page]');
  if (button) {
    goToPage(Number(button.dataset.page));
  }
});

document.querySelectorAll('.quick-chip').forEach((button) => {
  button.addEventListener('click', () => {
    elements.input.value = button.dataset.query;
    appState.inputs.search = button.dataset.query;
    performSearch(button.dataset.query);
  });
});
