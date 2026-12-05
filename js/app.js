/* AgentUI Forge — application */
(function () {
  'use strict';

  const C = window.VibeCatalog;
  const P = window.VibePrompt;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const STORAGE_KEY = 'agentuiforge.project.v1';
  const MAX_HISTORY = 70;
  const VIEWPORTS = {
    desktop: { width: 960, label: '桌面' },
    tablet: { width: 720, label: '平板' },
    mobile: { width: 390, label: '手机' }
  };
  const CONTAINER_TYPES = new Set(['page', 'frame', 'section', 'card', 'grid', 'scroll', 'custom', 'list', 'dialog', 'drawer']);
  const ICON_MAP = {
    star: 'spark', search: 'search', settings: 'settings', user: 'avatar',
    home: 'page', bell: 'toast', heart: 'spark', plus: 'plus', check: 'check', arrow: 'arrow-up'
  };

  const state = {
    project: null,
    activeDoc: { kind: 'screen', id: null },
    lastScreenId: null,
    selectedId: null,
    libTab: 'elements',
    search: '',
    inspectorTab: 'settings',
    viewport: 'desktop',
    zoom: 1,
    fit: true,
    history: [],
    future: [],
    collapsed: new Set(),
    editDraft: null,
    drag: null,
    drop: null,
    absoluteDrag: null,
    modal: null,
    initialized: false
  };

  /* ------------------------------------------------------------
     Utilities
     ------------------------------------------------------------ */
  const escapeHtml = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const escapeAttr = escapeHtml;
  const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const toNumber = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const listValues = (value) => String(value == null ? '' : value)
    .split(/[\n,，]/).map((item) => item.trim()).filter(Boolean);
  const debounce = (fn, delay) => {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  };
  const deepClone = (value) => JSON.parse(JSON.stringify(value));
  const typeDef = (node) => C.TYPE_DEFS[node && node.type] || C.TYPE_DEFS.custom;
  const isContainerNode = (node) => !!(node && (node.type === 'instance' ? false : CONTAINER_TYPES.has(node.type)));
  const symbolId = (name) => {
    const id = 'i-' + name;
    return `<svg class="icon"><use href="#${id}"></use></svg>`;
  };
  const formatType = (node) => {
    if (!node) return '';
    if (node.type === 'instance') return '复用模板';
    return P.typeLabel(node);
  };

  function findNode(root, id, parent = null) {
    if (!root) return null;
    if (root.id === id) return { node: root, parent, index: parent ? parent.children.indexOf(root) : -1 };
    for (let i = 0; i < (root.children || []).length; i += 1) {
      const found = findNode(root.children[i], id, root);
      if (found) return found;
    }
    return null;
  }

  function containsNode(root, id) {
    if (!root) return false;
    if (root.id === id) return true;
    return (root.children || []).some((child) => containsNode(child, id));
  }

  function getActiveDoc() {
    if (!state.project) return null;
    if (state.activeDoc.kind === 'template') {
      return state.project.templates.find((t) => t.id === state.activeDoc.id) || null;
    }
    return state.project.screens.find((s) => s.id === state.activeDoc.id) || state.project.screens[0] || null;
  }

  function getActiveRoot() {
    const doc = getActiveDoc();
    if (!doc) return null;
    return doc.root;
  }

  function getSelectedNode() {
    const root = getActiveRoot();
    if (!root || !state.selectedId) return null;
    const found = findNode(root, state.selectedId);
    return found ? found.node : null;
  }

  function getSelectedLocation() {
    const root = getActiveRoot();
    if (!root || !state.selectedId) return null;
    return findNode(root, state.selectedId);
  }

  function getActiveTemplate() {
    return state.activeDoc.kind === 'template'
      ? state.project.templates.find((t) => t.id === state.activeDoc.id) || null
      : null;
  }

  function getScreen() {
    return state.project.screens.find((s) => s.id === state.activeDoc.id) || state.project.screens[0] || null;
  }

  function viewportWidth() {
    return (VIEWPORTS[state.viewport] || VIEWPORTS.desktop).width;
  }

  function defaultAbsoluteRect(index, width) {
    const w = Math.min(380, Math.max(220, width - 64));
    return {
      x: 32 + (index % 3) * 18,
      y: 32 + index * 160,
      w
    };
  }

  function nextAbsolutePosition(parent) {
    const width = viewportWidth();
    let y = 32;
    (parent.children || []).forEach((child) => {
      const props = child.props || {};
      const currentY = Number.isFinite(Number(props.y)) ? Number(props.y) : null;
      const el = getNodeElement(child.id);
      let height = 110;
      if (el) {
        const rect = el.getBoundingClientRect();
        height = rect.height / (state.zoom || 1);
      }
      if (currentY != null) y = Math.max(y, currentY + height + 16);
    });
    return {
      x: 32,
      y: Math.round(y),
      w: Math.min(380, Math.max(220, width - 64))
    };
  }

  function getAbsoluteRect(node, index, width) {
    const p = node.props || {};
    const fallback = defaultAbsoluteRect(index, width);
    return {
      x: Number.isFinite(Number(p.x)) ? Number(p.x) : fallback.x,
      y: Number.isFinite(Number(p.y)) ? Number(p.y) : fallback.y,
      w: Number.isFinite(Number(p.w)) && Number(p.w) > 0 ? Number(p.w) : fallback.w
    };
  }

  function ensureAbsolutePositions(screen) {
    if (!screen || screen.layoutMode !== 'absolute') return;
    let cursorY = 32;
    (screen.root.children || []).forEach((child, index) => {
      const fallback = defaultAbsoluteRect(index, viewportWidth());
      child.props = child.props || {};
      const hasX = Number.isFinite(Number(child.props.x));
      const hasY = Number.isFinite(Number(child.props.y));
      if (!hasX) child.props.x = fallback.x;
      if (!hasY) child.props.y = cursorY;
      if (!Number.isFinite(Number(child.props.w)) || Number(child.props.w) <= 0) child.props.w = fallback.w;
      const el = getNodeElement(child.id);
      let height = 110;
      if (el) {
        const rect = el.getBoundingClientRect();
        height = rect.height / (state.zoom || 1);
      }
      cursorY = Math.max(cursorY, Number(child.props.y) + height + 16);
    });
  }

  function prepareAbsoluteChild(node, parent) {
    const screen = getScreen();
    const root = getActiveRoot();
    if (!screen || screen.layoutMode !== 'absolute' || !root || parent.id !== root.id) return;
    const rect = nextAbsolutePosition(parent);
    node.props = node.props || {};
    node.props.x = rect.x;
    node.props.y = rect.y;
    node.props.w = rect.w;
  }

  function isAbsoluteChild(node) {
    const screen = getScreen();
    const root = getActiveRoot();
    if (state.activeDoc.kind !== 'screen' || !screen || screen.layoutMode !== 'absolute' || !root) return false;
    const loc = findNode(root, node && node.id);
    return !!(loc && loc.parent && loc.parent.id === root.id);
  }

  function getTemplateName(templateId) {
    return (state.project.templates.find((t) => t.id === templateId) || {}).name || '未知模板';
  }

  function findTemplateByNodeList(id) {
    return state.project.templates.find((t) => t.id === id) || null;
  }

  function nodeDisplayName(node) {
    if (!node) return '';
    if (node.type === 'instance') {
      const custom = clean(node.name);
      const tpl = getTemplateName(node.props && node.props.templateId);
      return custom && custom !== tpl ? custom : tpl;
    }
    return clean(node.name) || typeDef(node).label;
  }

  function uniqueTemplateName(base) {
    const safe = clean(base) || '未命名模板';
    let name = safe;
    let i = 2;
    while (state.project.templates.some((t) => t.name === name)) {
      name = `${safe} ${i}`;
      i += 1;
    }
    return name;
  }

  function uniqueScreenName(base) {
    const safe = clean(base) || '新页面';
    let name = safe;
    let i = 2;
    while (state.project.screens.some((s) => s.name === name)) {
      name = `${safe} ${i}`;
      i += 1;
    }
    return name;
  }

  function uniquePath(base) {
    let path = base || '/page';
    let i = 2;
    while (state.project.screens.some((s) => s.path === path)) {
      path = `${base || '/page'}-${i}`;
      i += 1;
    }
    return path;
  }

  /* ------------------------------------------------------------
     Persistence & history
     ------------------------------------------------------------ */
  const saveSoon = debounce(() => persistNow(), 280);

  function setSaveState(kind) {
    const el = $('#saveState');
    if (!el) return;
    el.classList.remove('saving', 'saved');
    if (kind === 'saving') {
      el.classList.add('saving');
      el.innerHTML = '<i></i>保存中…';
    } else if (kind === 'error') {
      el.innerHTML = '<i></i>暂未保存';
    } else {
      el.classList.add('saved');
      el.innerHTML = '<i></i>已自动保存';
    }
  }

  function persistNow() {
    try {
      const payload = {
        schema: 2,
        project: state.project,
        activeDoc: state.activeDoc,
        viewport: state.viewport,
        savedAt: Date.now()
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
    }
  }

  function markDirty() {
    setSaveState('saving');
    saveSoon();
    updateHistoryButtons();
  }

  function snapshot() {
    return {
      project: deepClone(state.project),
      activeDoc: Object.assign({}, state.activeDoc),
      selectedId: state.selectedId
    };
  }

  function recordHistory() {
    state.history.push(snapshot());
    if (state.history.length > MAX_HISTORY) state.history.shift();
    state.future = [];
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    const undo = $('#undoBtn');
    const redo = $('#redoBtn');
    if (undo) undo.disabled = !state.history.length;
    if (redo) redo.disabled = !state.future.length;
  }

  function undo() {
    finalizeEditDraft();
    if (!state.history.length) return;
    state.future.push(snapshot());
    const target = state.history.pop();
    restoreSnapshot(target);
    updateHistoryButtons();
    saveSoon();
  }

  function redo() {
    finalizeEditDraft();
    if (!state.future.length) return;
    state.history.push(snapshot());
    const target = state.future.pop();
    restoreSnapshot(target);
    updateHistoryButtons();
    saveSoon();
  }

  function restoreSnapshot(target) {
    state.project = deepClone(target.project);
    let doc = null;
    if (target.activeDoc && target.activeDoc.kind === 'template') {
      doc = state.project.templates.find((t) => t.id === target.activeDoc.id);
    }
    if (!doc) {
      const screen = state.project.screens.find((s) => s.id === (target.activeDoc || {}).id) || state.project.screens[0];
      state.activeDoc = { kind: 'screen', id: screen.id };
      state.lastScreenId = screen.id;
    } else {
      state.activeDoc = { kind: 'template', id: doc.id };
    }
    const root = getActiveRoot();
    if (target.selectedId && root && findNode(root, target.selectedId)) {
      state.selectedId = target.selectedId;
    } else {
      state.selectedId = root ? root.id : null;
    }
    state.inspectorTab = 'settings';
    renderAll();
  }

  /* ------------------------------------------------------------
     Edit drafts (keeps text editing out of the undo stack until blur)
     ------------------------------------------------------------ */
  function beginEditDraft() {
    if (state.editDraft) return;
    state.editDraft = { snapshot: snapshot(), dirty: false };
  }

  function finalizeEditDraft() {
    const draft = state.editDraft;
    if (!draft) return;
    state.editDraft = null;
    if (!draft.dirty) return;
    const current = JSON.stringify(state.project);
    if (JSON.stringify(draft.snapshot.project) === current) return;
    state.history.push(draft.snapshot);
    if (state.history.length > MAX_HISTORY) state.history.shift();
    state.future = [];
    updateHistoryButtons();
    saveSoon();
  }

  /* ------------------------------------------------------------
     DOM templates
     ------------------------------------------------------------ */
  function iconMarkup(nodeType, extraClass = '') {
    if (nodeType === 'instance') return `<svg class="icon ${extraClass}"><use href="#i-component"></use></svg>`;
    const def = C.TYPE_DEFS[nodeType] || { icon: 'custom' };
    return `<svg class="icon ${extraClass}"><use href="#i-${def.icon || 'custom'}"></use></svg>`;
  }

  function renderLibrary() {
    const body = $('#paletteBody');
    if (!body) return;
    const query = state.search.trim().toLowerCase();
    const counts = {
      elements: C.PALETTE_GROUPS.reduce((sum, group) => sum + group.items.length, 0),
      templates: state.project.templates.length
    };
    $('#elementCount').textContent = counts.elements;
    $('#templateCount').textContent = counts.templates;
    $$('.library-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.libtab === state.libTab));
    $('#clearSearch').hidden = !state.search;
    $('#paletteFootText').textContent = state.libTab === 'templates'
      ? '拖拽模板，或单击插入实例'
      : '拖拽放置，或单击快速插入';

    if (state.libTab === 'templates') {
      renderTemplateLibrary(body, query);
      return;
    }

    const groups = C.PALETTE_GROUPS.map((group) => {
      const items = group.items.filter((item) => {
        if (!query) return true;
        return [item.label, item.hint, item.keywords, group.label, (C.TYPE_DEFS[item.type] || {}).label]
          .join(' ').toLowerCase().includes(query);
      });
      if (!items.length) return '';
      return `
        <details class="palette-group" open>
          <summary>${symbolId('chevron-right')}${escapeHtml(group.label)}<span class="group-count">${items.length}</span></summary>
          <div class="palette-items">
            ${items.map((item) => `
              <button class="palette-item" draggable="true" data-palette-id="${escapeAttr(item.id)}" title="${escapeAttr(item.hint || item.label)}">
                <span class="p-icon">${symbolId(item.icon)}</span>
                <span class="p-label">${escapeHtml(item.label)}</span>
                <span class="p-add">${symbolId('plus')}</span>
              </button>`).join('')}
          </div>
        </details>`;
    }).filter(Boolean).join('');

    body.innerHTML = groups || `
      <div class="library-empty">
        ${symbolId('search')}
        <p><strong>没有匹配的元素</strong>换个关键词试试，或切到「复用模板」。</p>
      </div>`;
  }

  function renderTemplateLibrary(body, query) {
    const templates = state.project.templates.filter((tpl) => {
      if (!query) return true;
      return [tpl.name, tpl.description].join(' ').toLowerCase().includes(query);
    });
    let html = `
      <div class="template-library-head">
        <span>${query ? '搜索结果' : '我的复用模板'}</span>
        <button class="new-template-btn" data-action="new-template">${symbolId('plus')}新建</button>
      </div>
      <div class="template-list">`;
    if (!templates.length) {
      html += `
        <div class="library-empty">
          ${symbolId('component')}
          <p><strong>${query ? '没有匹配的模板' : '还没有复用模板'}</strong>${query ? '换个关键词试试。' : '选中画布中的结构，点击「存为模板」，或新建一个空白模板。'}</p>
        </div>`;
    } else {
      templates.forEach((tpl) => {
        const usage = P.countTemplateUsage(state.project, tpl.id);
        html += `
          <div class="template-card ${usage ? 'used' : ''}" draggable="true" data-template-id="${escapeAttr(tpl.id)}" title="${escapeAttr(tpl.description || '拖拽插入模板实例')}">
            <div class="t-icon">${symbolId('component')}</div>
            <div class="t-body">
              <div class="t-name">${escapeHtml(tpl.name)}</div>
              <div class="t-desc">${escapeHtml(tpl.description || '未添加说明 · 拖拽到画布中使用')}</div>
            </div>
            <div class="t-actions">
              <button class="t-action" data-template-action="edit" data-id="${escapeAttr(tpl.id)}" title="编辑模板">${symbolId('edit')}</button>
              <button class="t-action" data-template-action="duplicate" data-id="${escapeAttr(tpl.id)}" title="复制模板">${symbolId('copy')}</button>
              <button class="t-action danger" data-template-action="delete" data-id="${escapeAttr(tpl.id)}" title="删除模板">${symbolId('trash')}</button>
            </div>
          </div>`;
      });
    }
    html += '</div>';
    body.innerHTML = html;
  }

  function renderDocTabs() {
    const wrap = $('#docTabs');
    if (!wrap) return;
    let html = '';
    state.project.screens.forEach((screen) => {
      const active = state.activeDoc.kind === 'screen' && state.activeDoc.id === screen.id;
      html += `
        <button class="doc-tab ${active ? 'active' : ''}" data-doc-kind="screen" data-doc-id="${escapeAttr(screen.id)}" title="${escapeAttr(screen.name + ' · ' + (screen.path || '/'))}">
          ${symbolId('page')}
          <span class="tab-name">${escapeHtml(screen.name)}</span>
          ${screen.layoutMode === 'absolute' ? '<span class="tab-type">ABS</span>' : ''}
        </button>`;
    });
    if (state.activeDoc.kind === 'template') {
      const tpl = getActiveTemplate();
      if (tpl) {
        html += `
          <button class="doc-tab template-tab active" data-doc-kind="template" data-doc-id="${escapeAttr(tpl.id)}" title="正在编辑复用模板">
            ${symbolId('component')}
            <span class="tab-name">${escapeHtml(tpl.name)}</span>
            <span class="tab-type">模板</span>
          </button>`;
      }
    }
    wrap.innerHTML = html;
    const activeTab = $('.doc-tab.active', wrap);
    if (activeTab && activeTab.scrollIntoView) {
      requestAnimationFrame(() => activeTab.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    }
    $$('.viewport-switch button').forEach((btn) => btn.classList.toggle('active', btn.dataset.viewport === state.viewport));
  }

  function updateTemplateBanner() {
    const banner = $('#templateBanner');
    const tpl = getActiveTemplate();
    if (!banner) return;
    if (!tpl) {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    $('#templateBannerName').textContent = `「${tpl.name}」`;
  }

  function updateNodeCount() {
    const root = getActiveRoot();
    const el = $('#nodeCount');
    if (!el) return;
    if (!root) {
      el.textContent = '0 个结构节点';
      return;
    }
    const count = C.collectNodeCount(root);
    el.textContent = `${count} 个结构节点`;
  }

  function updateDocumentTitle() {
    document.title = `${clean(state.project.name) || '未命名项目'} · AgentUI Forge`;
  }

  /* ------------------------------------------------------------
     Canvas rendering
     ------------------------------------------------------------ */
  function layoutStyle(node) {
    const props = node.props || {};
    const isGrid = node.type === 'grid';
    const direction = props.direction === 'row' ? 'row' : 'column';
    const gap = clamp(toNumber(props.gap, 0), 0, 80);
    const padding = clamp(toNumber(props.padding, 0), 0, 80);
    if (isGrid) {
      const columns = clamp(toNumber(props.columns, 2), 1, 6);
      return `display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));gap:${gap}px;padding:${padding}px;`;
    }
    return `display:flex;flex-direction:${direction};gap:${gap}px;padding:${padding}px;`;
  }

  function directionClass(node) {
    return (node.props && node.props.direction === 'row') ? 'direction-row' : 'direction-column';
  }

  function emptySlotMarkup() {
    return `<div class="wf-empty-slot">${symbolId('plus')}拖入组件</div>`;
  }

  function nodeLabelMarkup(node) {
    const label = formatType(node);
    const name = clean(node.name);
    const showName = name && name !== label;
    return `<span class="wf-hover-label">${escapeHtml(label)}${showName ? `<em>·</em><span class="label-name">${escapeHtml(name)}</span>` : ''}${node.description ? '<em>·</em><em>有描述</em>' : ''}</span>`;
  }

  function descDotMarkup(node) {
    if (!clean(node.description)) return '';
    return `<span class="wf-desc-dot" title="${escapeAttr('描述：' + clean(node.description))}">${symbolId('note')}</span>`;
  }

  function childrenMarkup(node, interactive, staticMode) {
    const children = node.children || [];
    if (!children.length) {
      if (interactive && !staticMode) return emptySlotMarkup();
      return '';
    }
    return children.map((child) => renderNodeMarkup(child, {
      interactive,
      staticMode,
      isRoot: false
    })).join('');
  }

  function renderContainer(node, interactive, staticMode) {
    const type = node.type;
    const children = childrenMarkup(node, interactive, staticMode);
    const hasChildren = (node.children || []).length > 0;

    if (type === 'list') {
      return `<div class="wf-list-surface">${children}${(interactive && !hasChildren) ? emptySlotMarkup() : ''}</div>`;
    }

    if (type === 'dialog' || type === 'drawer') {
      const title = clean(node.props && node.props.title) || (type === 'dialog' ? '对话框标题' : '抽屉标题');
      const head = type === 'dialog'
        ? `<div class="wf-dialog-head"><span class="wf-dialog-title">${escapeHtml(title)}</span>${symbolId('close')}</div>`
        : `<div class="wf-drawer-head"><span>${escapeHtml(title)}</span>${symbolId('close')}</div>`;
      return `
        <div class="wf-surface">
          ${head}
          <div class="${type === 'dialog' ? 'wf-dialog-body' : 'wf-drawer-body'}">
            <div class="wf-layout ${directionClass(node)}" style="${layoutStyle(node)}">${children}</div>
          </div>
        </div>`;
    }

    if (type === 'grid') {
      return `<div class="wf-surface" style="${layoutStyle(node)}">${children}</div>`;
    }

    return `
      <div class="wf-surface">
        <div class="wf-layout ${directionClass(node)}" style="${layoutStyle(node)}">${children}</div>
      </div>`;
  }

  function renderLeaf(node) {
    const props = node.props || {};
    const content = (key, fallback) => {
      const value = clean(props[key]);
      return value ? escapeHtml(value) : `<span class="wf-placeholder">${escapeHtml(fallback)}</span>`;
    };
    const optionalLabel = (key, fallback) => {
      const label = clean(props[key]);
      return label
        ? `<span class="wf-field-label">${escapeHtml(label)}</span>`
        : (fallback ? `<span class="wf-field-label wf-placeholder">${escapeHtml(fallback)}</span>` : '');
    };

    switch (node.type) {
      case 'heading': {
        const level = ['h1', 'h2', 'h3', 'h4'].includes(props.level) ? props.level : 'h2';
        const tag = level;
        return `<${tag} class="wf-heading ${level}">${content('content', '标题')}</${tag}>`;
      }
      case 'text':
        return `<div class="wf-text-value ${clean(props.content) ? '' : 'placeholder'}">${content('content', '文本内容')}</div>`;
      case 'paragraph':
        return `<p class="wf-paragraph ${clean(props.content) ? '' : 'placeholder'}">${content('content', '这里放置一段说明文字。')}</p>`;
      case 'quote':
        return `<div class="wf-quote-wire">${content('content', '引用或强调内容')}</div>`;
      case 'button':
        return `<span class="wf-button-wire">${content('content', '按钮')}</span>`;
      case 'link':
        return `<span class="wf-link-wire">${content('content', '链接文字')}${symbolId('arrow-up')}</span>`;
      case 'image': {
        const ratio = ['16:9', '4:3', '1:1', '3:4', 'auto'].includes(props.ratio) ? props.ratio : '16:9';
        const style = ratio === 'auto' ? '' : `aspect-ratio:${ratio.replace(':', '/')};`;
        return `<div class="wf-image-wire" style="${style}">${symbolId('image')}<span>${clean(props.alt) ? escapeHtml(clean(props.alt)) : '图片占位'}</span></div>`;
      }
      case 'icon': {
        const iconName = ICON_MAP[props.iconName] || 'custom';
        return `<div class="wf-icon-wire">${symbolId(iconName)}</div>`;
      }
      case 'avatar': {
        const name = clean(props.name);
        const initials = name ? name.slice(0, 2) : '用户';
        return `
          <div class="wf-avatar-wire">
            <span class="wf-avatar-circle">${escapeHtml(initials)}</span>
            ${(name || clean(props.role)) ? `<span class="wf-avatar-meta"><span class="wf-avatar-name">${escapeHtml(name || '未命名用户')}</span>${clean(props.role) ? `<span class="wf-avatar-role">${escapeHtml(clean(props.role))}</span>` : ''}</span>` : ''}
          </div>`;
      }
      case 'badge':
        return `<span class="wf-chip-wire badge">${clean(props.content) ? escapeHtml(clean(props.content)) : '徽标'}</span>`;
      case 'tag':
        return `<span class="wf-chip-wire">${clean(props.content) ? escapeHtml(clean(props.content)) : '标签'}</span>`;
      case 'code':
        return `<div class="wf-code-wire">${clean(props.language) ? `<div class="wf-code-lang">${escapeHtml(clean(props.language))}</div>` : ''}${clean(props.content) ? escapeHtml(props.content) : '// 代码片段'}</div>`;
      case 'input': {
        const type = props.inputType || 'text';
        const hint = clean(props.placeholder) || (type === 'password' ? '请输入密码' : '请输入内容');
        return `<div class="wf-field">${optionalLabel('label')}<div class="wf-input-box">${type === 'search' ? symbolId('search') : ''}<span>${escapeHtml(hint)}</span><span class="caret"></span></div></div>`;
      }
      case 'textarea':
        return `<div class="wf-field">${optionalLabel('label')}<div class="wf-input-box textarea"><span>${escapeHtml(clean(props.placeholder) || '请输入内容')}</span></div></div>`;
      case 'select': {
        const options = listValues(props.options);
        const display = clean(props.placeholder) || options[0] || '请选择';
        return `<div class="wf-field">${optionalLabel('label')}<div class="wf-input-box"><span>${escapeHtml(display)}</span>${symbolId('chevron-down')}</div></div>`;
      }
      case 'checkbox':
        return `<div class="wf-choice-row"><span class="wf-choice-box checked"></span><span>${clean(props.label) ? escapeHtml(clean(props.label)) : '复选项'}</span></div>`;
      case 'radio': {
        const options = listValues(props.options);
        return `<div class="wf-field">${optionalLabel('label')}<div class="wf-choice-list">${(options.length ? options : ['选项一', '选项二']).map((opt, i) => `<span class="wf-choice-row"><span class="wf-choice-box radio ${i === 0 ? 'checked' : ''}"></span>${escapeHtml(opt)}</span>`).join('')}</div></div>`;
      }
      case 'switch':
        return `<div class="wf-choice-row"><span class="wf-switch-wire"></span><span>${clean(props.label) ? escapeHtml(clean(props.label)) : '开关选项'}</span></div>`;
      case 'slider': {
        const val = clamp(toNumber(props.value, 45), 0, 100);
        return `<div class="wf-slider-wire">${clean(props.label) ? `<span class="wf-field-label">${escapeHtml(clean(props.label))}</span>` : ''}<div class="wf-slider-track" style="--val:${val}%"><span class="wf-slider-thumb"></span></div><div class="wf-slider-meta"><span>0</span><span>${val}</span><span>100</span></div></div>`;
      }
      case 'date':
        return `<div class="wf-field">${optionalLabel('label')}<div class="wf-input-box date">${symbolId('calendar')}<span>${escapeHtml(clean(props.placeholder) || '选择日期')}</span></div></div>`;
      case 'upload':
        return `<div class="wf-field">${optionalLabel('label')}<div class="wf-upload-box">${symbolId('upload')}<span>${clean(props.label) ? escapeHtml(clean(props.label)) : '点击或拖拽文件到这里'}</span>${clean(props.hint) ? `<span class="wf-upload-hint">${escapeHtml(clean(props.hint))}</span>` : ''}</div></div>`;
      case 'search':
        return `<div class="wf-field wf-search-wire"><div class="wf-input-box">${symbolId('search')}<span>${escapeHtml(clean(props.placeholder) || '搜索…')}</span></div></div>`;
      case 'divider': {
        const label = clean(props.label);
        return `<div class="wf-divider-wire"><span class="wf-divider-line"></span>${label ? `<span>${escapeHtml(label)}</span><span class="wf-divider-line"></span>` : ''}</div>`;
      }
      case 'table': {
        const columns = listValues(props.columns);
        const rows = clamp(toNumber(props.rows, 4), 1, 12);
        const cols = columns.length ? columns : ['名称', '状态', '更新时间'];
        let head = cols.map((col) => `<th>${escapeHtml(col)}</th>`).join('');
        let body = '';
        for (let r = 0; r < rows; r += 1) {
          body += `<tr>${cols.map((col, i) => `<td>${i === 0 ? `<span class="cell-line" style="width:${60 + ((r * 13) % 30)}%"></span>` : '<span class="cell-line"></span>'}</td>`).join('')}</tr>`;
        }
        return `<div class="wf-table-wrap"><table class="wf-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
      }
      case 'listitem':
        return `
          <div class="wf-listitem">
            <span class="wf-li-dot">${symbolId('listitem')}</span>
            <span class="wf-li-body">
              <span class="wf-li-title">${clean(props.title) ? escapeHtml(clean(props.title)) : '列表项标题'}</span>
              ${clean(props.subtitle) ? `<span class="wf-li-sub">${escapeHtml(clean(props.subtitle))}</span>` : ''}
            </span>
            <span class="wf-li-trail">${clean(props.trailing) ? escapeHtml(clean(props.trailing)) : ''}${symbolId('chevron-right')}</span>
          </div>`;
      case 'tabs': {
        const items = listValues(props.items);
        return `<div class="wf-tabs-wire">${(items.length ? items : ['概览', '详情', '设置']).map((item, i) => `<span class="wf-tab-item ${i === 0 ? 'active' : ''}">${escapeHtml(item)}</span>`).join('')}</div>`;
      }
      case 'breadcrumb': {
        const items = listValues(props.items);
        return `<div class="wf-breadcrumb-wire">${(items.length ? items : ['首页', '当前页面']).map((item, i, arr) => `<span class="crumb ${i === arr.length - 1 ? 'current' : ''}">${escapeHtml(item)}</span>${i < arr.length - 1 ? '<span class="sep">/</span>' : ''}`).join('')}</div>`;
      }
      case 'pagination': {
        const pages = clamp(toNumber(props.pages, 5), 1, 20);
        const current = clamp(toNumber(props.current, 1), 1, pages);
        let items = '';
        for (let i = 1; i <= Math.min(pages, 5); i += 1) {
          items += `<span class="wf-page-btn ${i === current ? 'active' : ''}">${i}</span>`;
        }
        if (pages > 5) items += `<span class="wf-page-btn">…</span>`;
        return `<div class="wf-pagination-wire"><span class="wf-page-btn">‹</span>${items}<span class="wf-page-btn">›</span></div>`;
      }
      case 'stat':
        return `
          <div class="wf-stat-wire">
            ${clean(props.label) ? `<span class="wf-stat-label">${escapeHtml(clean(props.label))}</span>` : ''}
            <span class="wf-stat-value ${clean(props.value) ? '' : 'wf-placeholder'}">${clean(props.value) ? escapeHtml(clean(props.value)) : '128'}</span>
            ${clean(props.trend) ? `<span class="wf-stat-trend">${symbolId('arrow-up')}${escapeHtml(clean(props.trend))}</span>` : ''}
          </div>`;
      case 'progress': {
        const val = clamp(toNumber(props.percent, 60), 0, 100);
        return `<div class="wf-progress-wire">${clean(props.label) ? `<div class="wf-progress-meta"><span>${escapeHtml(clean(props.label))}</span><b>${val}%</b></div>` : ''}<div class="wf-progress-track"><div class="wf-progress-fill" style="width:${val}%"></div></div></div>`;
      }
      case 'chart': {
        const chartType = ['bar', 'line', 'area'].includes(props.chartType) ? props.chartType : 'bar';
        const title = clean(props.title);
        let graph = '';
        if (chartType === 'bar') {
          const heights = [32, 52, 44, 67, 55, 76, 61];
          graph = `<div class="wf-chart-body">${heights.map((h, i) => `<span class="wf-chart-bar ${i === heights.length - 2 ? 'hi' : ''}" style="height:${h}%"></span>`).join('')}</div>`;
        } else {
          graph = `<div class="wf-chart-body"><div class="wf-chart-line"><svg viewBox="0 0 240 80" preserveAspectRatio="none"><path class="area" d="M0,64 L38,48 L76,53 L114,30 L152,41 L190,18 L240,28 L240,80 L0,80 Z"></path><path d="M0,64 L38,48 L76,53 L114,30 L152,41 L190,18 L240,28"></path><circle cx="114" cy="30" r="2.7"></circle><circle cx="190" cy="18" r="2.7"></circle></svg></div></div>`;
        }
        return `<div class="wf-chart-wire"><div class="wf-chart-head"><span class="wf-chart-title">${title ? escapeHtml(title) : '数据趋势'}</span><span class="wf-chart-type">${chartType === 'bar' ? 'BAR' : chartType === 'line' ? 'LINE' : 'AREA'}</span></div>${graph}</div>`;
      }
      case 'steps': {
        const items = listValues(props.items);
        const steps = items.length ? items : ['步骤一', '步骤二', '步骤三'];
        const current = clamp(toNumber(props.current, 1), 1, steps.length);
        return `<div class="wf-steps-wire">${steps.map((item, i) => `<span class="wf-step ${i + 1 < current ? 'done' : ''} ${i + 1 === current ? 'current' : ''}"><span class="wf-step-dot">${i + 1 < current ? '✓' : i + 1}</span><span class="wf-step-label">${escapeHtml(item)}</span></span>`).join('')}</div>`;
      }
      case 'accordion':
        return `<div class="wf-accordion-wire"><div class="wf-accordion-head"><span>${clean(props.title) ? escapeHtml(clean(props.title)) : '折叠面板标题'}</span>${symbolId('chevron-down')}</div>${clean(props.content) ? `<div class="wf-accordion-body">${escapeHtml(clean(props.content))}</div>` : ''}</div>`;
      case 'toast':
        return `<span class="wf-toast-wire"><span class="dot"></span>${clean(props.message) ? escapeHtml(clean(props.message)) : '操作成功'}</span>`;
      case 'empty':
        return `<div class="wf-empty-wire">${symbolId('empty')}<span class="wf-empty-title">${clean(props.title) ? escapeHtml(clean(props.title)) : '暂无内容'}</span>${clean(props.hint) ? `<span class="wf-empty-hint">${escapeHtml(clean(props.hint))}</span>` : ''}</div>`;
      case 'loading':
        return `<div class="wf-loading-wire"><span class="wf-spinner"></span><span>${clean(props.text) ? escapeHtml(clean(props.text)) : '加载中…'}</span></div>`;
      case 'skeleton':
        return `<div class="wf-skeleton-wire"><span class="wf-sk-line" style="width:44%"></span><span class="wf-sk-block"></span>${Array.from({ length: clamp(toNumber(props.rows, 3), 2, 8) }).map(() => '<span class="wf-sk-line"></span>').join('')}</div>`;
      case 'custom':
        return `<div class="wf-custom-wire">${symbolId('custom')}自定义结构</div>`;
      default:
        return `<div class="wf-custom-wire">${symbolId('custom')}${escapeHtml(typeDef(node).label || node.type)}</div>`;
    }
  }

  function missingTemplateMarkup() {
    return `<div class="wf-missing-instance">${symbolId('component')}模板已不存在</div>`;
  }

  function renderInstance(node, interactive, staticMode) {
    const tpl = state.project.templates.find((t) => t.id === (node.props && node.props.templateId));
    if (!tpl) {
      if (staticMode) return `<div class="wf-missing-instance">未知模板</div>`;
      return `<div class="wf-instance-body">${missingTemplateMarkup()}</div>`;
    }
    const body = renderNodeMarkup(tpl.root, { interactive: false, staticMode: true, isRoot: true });
    if (staticMode) return `<div class="wf-instance-body">${body}</div>`;
    return `
      <span class="wf-instance-tag">${symbolId('component')}${escapeHtml(tpl.name)}</span>
      <div class="wf-instance-body">${body}</div>`;
  }

  function renderNodeMarkup(node, options = {}) {
    if (!node) return '';
    const interactive = !!options.interactive;
    const staticMode = !!options.staticMode;
    const isRoot = !!options.isRoot;
    const absoluteChild = !!options.absoluteChild;
    const def = typeDef(node);
    const isContainer = isContainerNode(node);
    const isInstance = node.type === 'instance';
    const selected = interactive && node.id === state.selectedId;
    const classes = ['wf-node'];
    if (isContainer) classes.push('is-container', 'wf-container-node');
    if (!isContainer && !isInstance) classes.push('wf-leaf');
    if (isInstance) classes.push('wf-instance');
    classes.push('wf-type-' + node.type);
    if (!isContainer && !isInstance) classes.push('wf-' + node.type);
    if (isContainer) {
      if (['section', 'card', 'grid', 'scroll', 'custom'].includes(node.type)) classes.push('wf-' + node.type);
      if (node.type === 'frame') classes.push('wf-frame');
      if (node.type === 'dialog') classes.push('wf-dialog-node');
      if (node.type === 'drawer') classes.push('wf-drawer-node');
    }
    if (node.type === 'page') classes.push('wf-page-root');
    if (selected) classes.push('selected');
    if (staticMode) classes.push('wf-static-node');
    if (absoluteChild) classes.push('wf-absolute-child');
    if (!staticMode && node.name && clean(node.name) === '顶部栏') classes.push('wf-has-name');

    let wrapperStyle = '';
    if (absoluteChild) {
      const rect = getAbsoluteRect(node, options.absoluteIndex || 0, options.pageWidth || viewportWidth());
      wrapperStyle = ` style="position:absolute;left:${rect.x}px;top:${rect.y}px;width:${rect.w}px;"`;
    }

    let inner = '';
    if (isInstance) inner = renderInstance(node, interactive, staticMode);
    else if (node.type === 'page') {
      inner = `<div class="wf-page-inner" style="${layoutStyle(node)}">${childrenMarkup(node, interactive, staticMode)}</div>`;
    } else if (isContainer) inner = renderContainer(node, interactive, staticMode);
    else inner = renderLeaf(node);

    const chrome = interactive
      ? `${nodeLabelMarkup(node)}${descDotMarkup(node)}${absoluteChild ? `<span class="abs-move-handle" data-abs-handle title="拖动定位">${symbolId('grip')}</span>` : ''}`
      : '';
    const dataAttrs = interactive
      ? ` data-node-id="${escapeAttr(node.id)}" data-node-type="${escapeAttr(node.type)}" draggable="${(isRoot || absoluteChild) ? 'false' : 'true'}"`
      : '';
    return `<div class="${classes.join(' ')}"${wrapperStyle}${dataAttrs}>${inner}${chrome}</div>`;
  }

  function emptyCanvasMarkup() {
    const quick = [
      { type: 'section', label: '区块', icon: 'section' },
      { type: 'card', label: '卡片', icon: 'card' },
      { type: 'grid', label: '网格', icon: 'grid' },
      { type: 'heading', label: '标题', icon: 'heading' },
      { type: 'button', label: '按钮', icon: 'button' }
    ];
    return `
      <div class="canvas-empty">
        <div class="empty-graphic" aria-hidden="true">
          <div class="eg-card one">
            <div class="eg-head"><span class="eg-title"></span><span class="eg-dot"></span></div>
            <div class="eg-lines"><span class="eg-line" style="width:64%"></span><span class="eg-line w70"></span><span class="eg-line accent"></span></div>
          </div>
          <div class="eg-card two">
            <div class="eg-head"><span class="eg-title"></span><span class="eg-dot"></span></div>
            <div class="eg-lines"><span class="eg-line w70"></span><span class="eg-line"></span></div>
            <div class="eg-blocks"><span class="eg-block accent"></span><span class="eg-block"></span></div>
          </div>
          <div class="eg-connector">${symbolId('spark')}</div>
        </div>
        <h2>从一个清晰的结构开始</h2>
        <p>把左侧组件拖进来，或在下方快速插入。完成后一键导出给 AI 的结构提示词。</p>
        <div class="empty-quick">
          ${quick.map((item) => `<button class="quick-chip" data-quick-type="${item.type}">${symbolId(item.icon)}${item.label}</button>`).join('')}
        </div>
        <div class="empty-caption">也试试左侧 <strong style="color:#7e8a72;font-weight:600">复用模板</strong> · 拖入即用</div>
      </div>`;
  }

  function pageInnerMarkup(screen, options = {}) {
    const root = screen.root;
    const interactive = !!options.interactive;
    const staticMode = !interactive;
    const width = options.width || viewportWidth();
    const showEmpty = !!options.showEmpty && interactive;
    const children = root.children || [];
    if (screen.layoutMode === 'absolute') {
      const nodes = children.map((child, index) => renderNodeMarkup(child, {
        interactive,
        staticMode,
        absoluteChild: true,
        absoluteIndex: index,
        pageWidth: width
      })).join('');
      return `<div class="wf-page-inner absolute-layout" style="position:relative;display:block;padding:0;min-height:760px;">${showEmpty && !children.length ? emptyCanvasMarkup() : ''}${nodes}</div>`;
    }
    const nodes = children.length
      ? children.map((child) => renderNodeMarkup(child, { interactive, staticMode })).join('')
      : (showEmpty ? emptyCanvasMarkup() : '');
    return `<div class="wf-page-inner" style="${layoutStyle(root)}">${nodes}</div>`;
  }

  function renderCanvas() {
    const page = $('#canvasPage');
    const root = getActiveRoot();
    if (!page || !root) return;
    const viewport = VIEWPORTS[state.viewport] || VIEWPORTS.desktop;
    page.classList.remove('viewport-desktop', 'viewport-tablet', 'viewport-mobile');
    page.classList.add('viewport-' + state.viewport);
    page.dataset.viewport = state.viewport;

    let markup;
    if (state.activeDoc.kind === 'screen') {
      const screen = getScreen();
      markup = `<div class="wf-node wf-page-root" data-node-id="${escapeAttr(root.id)}" data-node-type="page" draggable="false">${pageInnerMarkup(screen, { interactive: true, width: viewport.width, showEmpty: true })}</div>`;
    } else {
      markup = renderNodeMarkup(root, { interactive: true, staticMode: false, isRoot: true });
    }
    page.innerHTML = markup;
    page.style.width = viewport.width + 'px';
    page.style.zoom = state.zoom;
    page.style.minHeight = state.viewport === 'mobile' ? '700px' : '580px';
    const shell = $('#pageShell');
    if (shell) shell.style.width = Math.round(viewport.width * state.zoom) + 'px';
    updateNodeCount();
    requestAnimationFrame(() => applyZoom());
  }

  function fitZoom() {
    const viewport = VIEWPORTS[state.viewport] || VIEWPORTS.desktop;
    const scroll = $('#canvasScroll');
    if (!scroll) return state.zoom;
    const available = Math.max(280, scroll.clientWidth - 76);
    return clamp(available / viewport.width, 0.4, 1);
  }

  function applyZoom() {
    if (!state.project) return;
    if (state.fit) state.zoom = fitZoom();
    const viewport = VIEWPORTS[state.viewport] || VIEWPORTS.desktop;
    const page = $('#canvasPage');
    const shell = $('#pageShell');
    if (page) {
      page.style.zoom = state.zoom;
      page.style.width = viewport.width + 'px';
    }
    if (shell) shell.style.width = Math.round(viewport.width * state.zoom) + 'px';
    const value = $('#zoomValue');
    if (value) value.textContent = Math.round(state.zoom * 100) + '%';
  }

  function setZoom(next, fit = false) {
    state.fit = fit;
    state.zoom = fit ? fitZoom() : clamp(next, 0.4, 1.5);
    applyZoom();
  }

  function updateViewportButtons() {
    $$('.viewport-switch button').forEach((btn) => btn.classList.toggle('active', btn.dataset.viewport === state.viewport));
  }

  /* ------------------------------------------------------------
     Inspector rendering
     ------------------------------------------------------------ */
  function renderInspector() {
    $$('.inspector-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.itab === state.inspectorTab));
    const body = $('#inspectorBody');
    if (!body) return;
    if (state.inspectorTab === 'outline') {
      body.innerHTML = renderOutline();
      return;
    }
    body.innerHTML = renderSettings();
  }

  function inspectorSection(title, content, icon, note) {
    if (!content) return '';
    return `
      <section class="inspector-section">
        <div class="section-heading">
          <h3>${icon ? symbolId(icon) : ''}${escapeHtml(title)}</h3>
          ${note ? `<span class="section-note">${escapeHtml(note)}</span>` : ''}
        </div>
        ${content}
      </section>`;
  }

  function fieldGroup(field, value) {
    const id = 'field_' + field.key;
    const common = `class="field-control" data-edit="prop:${escapeAttr(field.key)}" id="${id}"`;
    if (field.type === 'textarea') {
      return `<div class="field">
        <label for="${id}">${escapeHtml(field.label)}</label>
        <textarea ${common} rows="3" placeholder="${escapeAttr(field.placeholder || '')}" spellcheck="false">${escapeHtml(value == null ? '' : value)}</textarea>
      </div>`;
    }
    if (field.type === 'select') {
      return `<div class="field">
        <label for="${id}">${escapeHtml(field.label)}</label>
        <select ${common}>
          ${(field.options || []).map((option) => `<option value="${escapeAttr(option.value)}" ${String(option.value) === String(value) ? 'selected' : ''}>${escapeHtml(option.label)}</option>`).join('')}
        </select>
      </div>`;
    }
    if (field.type === 'number') {
      return `<div class="field">
        <label for="${id}">${escapeHtml(field.label)}</label>
        <input ${common} type="number" value="${escapeAttr(value == null ? '' : value)}" min="${field.min != null ? field.min : ''}" max="${field.max != null ? field.max : ''}" placeholder="${escapeAttr(field.placeholder || '')}">
      </div>`;
    }
    return `<div class="field">
      <label for="${id}">${escapeHtml(field.label)}</label>
      <input ${common} type="text" value="${escapeAttr(value == null ? '' : value)}" placeholder="${escapeAttr(field.placeholder || '')}" spellcheck="false">
    </div>`;
  }

  function descriptionField(value) {
    const text = String(value == null ? '' : value);
    return `<div class="field">
      <label>元素描述 <span class="label-hint">写入提示词</span></label>
      <div class="description-wrap">
        <textarea class="field-control" data-edit="node-desc" data-char-count="descCount" rows="3" maxlength="300" placeholder="描述它的作用、内容或交互，例如：主操作，提交后进入下一步">${escapeHtml(text)}</textarea>
        <span class="char-count" id="descCount">${text.length}/300</span>
      </div>
      <p class="field-help">${symbolId('note')}只写必要信息，AI 会把它当作功能/交互意图。</p>
    </div>`;
  }

  function layoutSection(node, options = {}) {
    if (!isContainerNode(node)) return '';
    const props = node.props || {};
    const canDirection = node.type !== 'grid' && node.type !== 'list' && node.type !== 'page';
    const gap = clamp(toNumber(props.gap, 12), 0, 80);
    const padding = clamp(toNumber(props.padding, 0), 0, 80);
    let content = '';
    if (canDirection) {
      const isRow = props.direction === 'row';
      content += `<div class="field">
        <label>排列方向</label>
        <div class="segmented-field">
          <button class="${!isRow ? 'active' : ''}" data-action="set-direction" data-value="column">${symbolId('column')}纵向</button>
          <button class="${isRow ? 'active' : ''}" data-action="set-direction" data-value="row">${symbolId('row')}横向</button>
        </div>
      </div>`;
    }
    if (node.type === 'grid') {
      content += `<div class="field">
        <label>列数</label>
        <input class="field-control" data-edit="layout:columns" type="number" min="1" max="6" value="${clamp(toNumber(props.columns, 2), 1, 6)}">
      </div>`;
    }
    content += `<div class="field">
      <label>间距 <span class="label-hint">仅影响画布</span></label>
      <div class="range-field">
        <input type="range" min="0" max="40" step="2" data-edit="layout:gap" value="${gap}">
        <span class="range-value">${gap}px</span>
      </div>
    </div>
    <div class="field">
      <label>内边距 <span class="label-hint">仅影响画布</span></label>
      <div class="range-field">
        <input type="range" min="0" max="40" step="2" data-edit="layout:padding" value="${padding}">
        <span class="range-value">${padding}px</span>
      </div>
    </div>`;
    return inspectorSection('布局结构', content, 'settings', '不导出样式');
  }

  function nodeActionsMarkup(node, location) {
    const root = getActiveRoot();
    const isRoot = root && node.id === root.id;
    const parent = location ? location.parent : null;
    const index = location ? location.index : 0;
    if (isRoot) return '';
    const siblings = parent ? parent.children : [];
    const prev = siblings[index - 1];
    const canIndent = prev && isContainerNode(prev);
    const canOutdent = parent && root && parent.id !== root.id;
    return inspectorSection('调整结构', `
      <div class="action-grid">
        <button class="action-tile" data-action="move-up" ${index <= 0 ? 'disabled' : ''}>${symbolId('arrow-up')}上移</button>
        <button class="action-tile" data-action="move-down" ${index >= siblings.length - 1 ? 'disabled' : ''}>${symbolId('arrow-down')}下移</button>
        <button class="action-tile" data-action="indent" ${canIndent ? '' : 'disabled'}>${symbolId('indent')}移入上级</button>
        <button class="action-tile" data-action="outdent" ${canOutdent ? '' : 'disabled'}>${symbolId('outdent')}移出层级</button>
        <button class="action-tile" data-action="duplicate">${symbolId('duplicate')}复制</button>
        <button class="action-tile danger" data-action="delete-node">${symbolId('trash')}删除</button>
      </div>`, 'layers');
  }

  function selectionHeader(node, extraActions = '') {
    const root = getActiveRoot();
    const isRoot = root && node.id === root.id;
    const label = formatType(node);
    const icon = node.type === 'instance' ? 'component' : (typeDef(node).icon || 'custom');
    let crumb = state.activeDoc.kind === 'template' ? `模板 · ${(getActiveTemplate() || {}).name || ''}` : (getScreen() || {}).name || '页面';
    if (!isRoot) {
      const loc = getSelectedLocation();
      if (loc && loc.parent) crumb += ' / ' + formatType(loc.parent);
    }
    return `
      <div class="selection-head">
        <div class="selection-type-row">
          <span class="type-badge ${state.activeDoc.kind === 'template' && isRoot ? 'template' : ''}">${symbolId(icon)}</span>
          <div style="min-width:0">
            <div class="type-label">${escapeHtml(label)}</div>
            <div class="type-crumb">${escapeHtml(crumb)}</div>
          </div>
          <div class="selection-head-actions">
            ${extraActions}
            ${!isRoot ? `<button class="head-action" data-action="duplicate" title="复制节点">${symbolId('duplicate')}</button><button class="head-action danger" data-action="delete-node" title="删除节点">${symbolId('trash')}</button>` : ''}
          </div>
        </div>
        <input class="selection-title-input" data-edit="node-name" value="${escapeAttr(node.name || '')}" placeholder="${escapeAttr('未命名 · ' + label)}" spellcheck="false">
      </div>`;
  }

  function renderPageSettings(screen, root) {
    const desc = String(screen.description || '');
    const absolute = screen.layoutMode === 'absolute';
    return `
      <div class="selection-head">
        <div class="selection-type-row">
          <span class="type-badge">${symbolId('page')}</span>
          <div style="min-width:0">
            <div class="type-label">页面设置</div>
            <div class="type-crumb">${state.project.screens.indexOf(screen) + 1} / ${state.project.screens.length} · ${C.collectNodeCount(root)} 个节点</div>
          </div>
        </div>
        <input class="selection-title-input" data-edit="screen-name" value="${escapeAttr(screen.name)}" placeholder="页面名称" spellcheck="false">
      </div>
      <section class="inspector-section">
        <div class="page-settings-intro">
          ${symbolId('page')}
          <p><strong>结构优先。</strong>把页面拆成清晰的区块与组件；提示词只保留层级、文案和描述，不包含视觉样式。</p>
        </div>
        <div class="field">
          <label for="pagePath">页面路径</label>
          <input class="field-control" id="pagePath" data-edit="screen-path" value="${escapeAttr(screen.path || '')}" placeholder="/" spellcheck="false">
        </div>
        <div class="field">
          <label>页面说明 <span class="label-hint">可选</span></label>
          <div class="description-wrap">
            <textarea class="field-control" data-edit="screen-desc" data-char-count="pageDescCount" rows="3" maxlength="300" placeholder="这个页面的目标或使用场景，例如：管理所有项目的主列表页">${escapeHtml(desc)}</textarea>
            <span class="char-count" id="pageDescCount">${desc.length}/300</span>
          </div>
        </div>
        <div class="field">
          <label>页面布局 <span class="label-hint">结构方式</span></label>
          <div class="segmented-field">
            <button class="${!absolute ? 'active' : ''}" data-action="set-page-layout" data-value="flow">${symbolId('column')}流式布局</button>
            <button class="${absolute ? 'active' : ''}" data-action="set-page-layout" data-value="absolute">${symbolId('layers')}绝对定位</button>
          </div>
          <p class="field-help">${symbolId('note')}${absolute ? '直接子元素可在画布上自由拖动。' : '元素按页面顺序自动排列。'}</p>
        </div>
      </section>
      ${absolute ? '' : layoutSection(root)}
      ${inspectorSection('页面操作', `
        <div class="action-grid">
          <button class="action-tile" data-action="add-page">${symbolId('plus')}新建页面</button>
          <button class="action-tile" data-action="duplicate-page">${symbolId('copy')}复制页面</button>
          <button class="action-tile full danger" data-action="delete-page" ${state.project.screens.length <= 1 ? 'disabled' : ''}>${symbolId('trash')}删除当前页面</button>
        </div>`, 'layers')}
    `;
  }

  function renderTemplateSettings(tpl) {
    const root = tpl.root;
    const usage = P.countTemplateUsage(state.project, tpl.id);
    const desc = String(tpl.description || '');
    const rootFields = (typeDef(root).fields || []).map((field) => fieldGroup(field, root.props ? root.props[field.key] : '')).join('');
    return `
      <div class="selection-head">
        <div class="selection-type-row">
          <span class="type-badge template">${symbolId('component')}</span>
          <div style="min-width:0">
            <div class="type-label">复用模板</div>
            <div class="type-crumb">正在编辑 · 被引用 ${usage} 次</div>
          </div>
          <div class="selection-head-actions">
            <button class="head-action" data-action="finish-template" title="完成编辑">${symbolId('check')}</button>
          </div>
        </div>
        <input class="selection-title-input" data-edit="template-name" value="${escapeAttr(tpl.name)}" placeholder="模板名称" spellcheck="false">
      </div>
      <section class="inspector-section">
        <div class="template-meta-card">
          <div class="template-meta-row"><span>同步状态</span><b>${usage ? '修改会同步到全部实例' : '尚未被引用'}</b></div>
          <div class="template-meta-row"><span>实例数量</span><span class="use-badge">${usage} 个</span></div>
        </div>
        <div class="field">
          <label>模板说明 <span class="label-hint">写入提示词</span></label>
          <div class="description-wrap">
            <textarea class="field-control" data-edit="template-desc" data-char-count="tplDescCount" rows="3" maxlength="300" placeholder="说明模板的用途与包含的结构">${escapeHtml(desc)}</textarea>
            <span class="char-count" id="tplDescCount">${desc.length}/300</span>
          </div>
        </div>
      </section>
      ${rootFields ? inspectorSection('模板内容', rootFields, 'note') : ''}
      ${layoutSection(root)}
      ${inspectorSection('模板操作', `
        <div class="action-grid">
          <button class="action-tile" data-action="finish-template">${symbolId('check')}完成编辑</button>
          <button class="action-tile" data-action="duplicate-template" data-id="${escapeAttr(tpl.id)}">${symbolId('copy')}复制模板</button>
          <button class="action-tile full danger" data-action="delete-template" data-id="${escapeAttr(tpl.id)}" style="grid-column:1/-1">${symbolId('trash')}删除模板</button>
        </div>`, 'component')}
    `;
  }

  function renderSettings() {
    const doc = getActiveDoc();
    const root = getActiveRoot();
    if (!doc || !root) return `<div class="inspector-empty">${symbolId('settings')}<p>没有可编辑的页面。</p></div>`;

    if (state.activeDoc.kind === 'template') {
      if (state.selectedId === root.id) return renderTemplateSettings(doc);
      const node = getSelectedNode();
      if (!node) return `<div class="inspector-empty">${symbolId('layers')}<p>在画布或层级中选择一个节点。</p></div>`;
      return renderNodeSettings(node);
    }

    if (!state.selectedId || state.selectedId === root.id) {
      return renderPageSettings(doc, root);
    }
    const node = getSelectedNode();
    if (!node) return renderPageSettings(doc, root);
    return renderNodeSettings(node);
  }

  function absolutePositionSection(node) {
    if (!isAbsoluteChild(node)) return '';
    const rect = getAbsoluteRect(node, 0, viewportWidth());
    return inspectorSection('位置与尺寸', `
      <div class="field-row">
        <div class="field"><label>X</label><input class="field-control" data-edit="absolute:x" type="number" min="0" value="${Math.round(rect.x)}"></div>
        <div class="field"><label>Y</label><input class="field-control" data-edit="absolute:y" type="number" min="0" value="${Math.round(rect.y)}"></div>
      </div>
      <div class="field" style="margin-top:9px">
        <label>宽度</label>
        <input class="field-control" data-edit="absolute:w" type="number" min="80" value="${Math.round(rect.w)}">
      </div>
      <p class="field-help">${symbolId('grip')}也可以直接拖动元素左上角的手柄自由定位。</p>`, 'layers', '绝对定位');
  }

  function renderNodeSettings(node) {
    const def = typeDef(node);
    const location = getSelectedLocation();
    const isInstance = node.type === 'instance';
    let content = '';
    if (!isInstance) {
      const fields = (def.fields || []).map((field) => fieldGroup(field, node.props ? node.props[field.key] : '')).join('');
      if (fields) content += inspectorSection('内容与属性', fields, 'note');
    }
    content += inspectorSection('描述', descriptionField(node.description), 'note');
    content += absolutePositionSection(node);
    if (!isInstance) content += layoutSection(node);
    if (isInstance) {
      const tpl = state.project.templates.find((t) => t.id === (node.props || {}).templateId);
      const usage = tpl ? P.countTemplateUsage(state.project, tpl.id) : 0;
      content += `
        <section class="inspector-section">
          <div class="section-heading"><h3>${symbolId('component')}模板实例</h3><span class="section-note">实时同步</span></div>
          <div class="instance-card">
            <div class="instance-card-head">${symbolId('component')}<strong>${escapeHtml(tpl ? tpl.name : '未知模板')}</strong></div>
            <p>${escapeHtml(tpl && tpl.description ? tpl.description : '这个实例引用了复用模板，修改模板会同步到所有实例。')}</p>
            <div class="instance-card-actions">
              <button class="instance-mini-btn" data-action="edit-template" data-id="${escapeAttr(tpl ? tpl.id : '')}">${symbolId('edit')}编辑模板</button>
              <button class="instance-mini-btn" data-action="detach-instance">${symbolId('unlink')}解除关联</button>
            </div>
          </div>
          <div class="template-meta-row" style="padding:0 2px"><span>被引用次数</span><b>${usage} 次</b></div>
        </section>`;
    } else if (location && location.parent) {
      content += inspectorSection('复用', `
        <div class="action-grid"><button class="action-tile full primary-action" data-action="save-as-template">${symbolId('component')}存为复用模板</button></div>
        <p class="field-help">${symbolId('note')}用模板复用重复结构；提示词中只定义一次，页面内以引用表示。</p>`, 'component');
    }
    content += nodeActionsMarkup(node, location);
    return `${selectionHeader(node)}${content}`;
  }

  function renderOutline() {
    const root = getActiveRoot();
    const doc = getActiveDoc();
    if (!root || !doc) return `<div class="inspector-empty">${symbolId('layers')}<p>暂无结构。</p></div>`;
    const isTemplate = state.activeDoc.kind === 'template';
    const title = isTemplate ? `模板 · ${doc.name}` : `页面 · ${doc.name}`;
    const rows = [];
    const renderRow = (node, depth, parent) => {
      const selected = node.id === state.selectedId;
      const hasChildren = (node.children || []).length > 0;
      const collapsed = state.collapsed.has(node.id);
      const def = typeDef(node);
      const icon = node.type === 'instance' ? 'component' : def.icon || 'custom';
      const name = nodeDisplayName(node);
      rows.push(`
        <button class="tree-row ${selected ? 'selected' : ''} ${node.type === 'instance' ? 'instance' : ''}" data-select-id="${escapeAttr(node.id)}" style="padding-left:${4 + depth * 14}px" title="${escapeAttr(formatType(node) + ' · ' + name)}">
          ${hasChildren ? `<span class="tree-toggle ${collapsed ? '' : 'expanded'}" data-tree-toggle="${escapeAttr(node.id)}">${symbolId('chevron-right')}</span>` : '<span class="tree-toggle"></span>'}
          ${symbolId(icon)}
          <span class="tree-label">${escapeHtml(name)}</span>
          <span class="tree-type">${escapeHtml(formatType(node))}</span>
          ${clean(node.description) ? '<span class="tree-note" title="有描述"></span>' : ''}
        </button>`);
      if (hasChildren && !collapsed) {
        (node.children || []).forEach((child) => renderRow(child, depth + 1, node));
      }
    };
    renderRow(root, 0, null);
    return `
      <div class="outline-wrap">
        <div class="outline-toolbar"><span class="doc-chip">${symbolId(isTemplate ? 'component' : 'page')}${escapeHtml(title)}</span><span>${C.collectNodeCount(root)} 节点</span></div>
        <div class="outline-tree">${rows.join('')}</div>
      </div>`;
  }

  /* ------------------------------------------------------------
     Full render
     ------------------------------------------------------------ */
  function renderAll() {
    if (!state.project) return;
    renderLibrary();
    renderDocTabs();
    updateTemplateBanner();
    renderCanvas();
    renderInspector();
    updateHistoryButtons();
    updateNodeCount();
    updateDocumentTitle();
    const titleInput = $('#projectTitle');
    if (titleInput && document.activeElement !== titleInput) titleInput.value = state.project.name;
    $$('.viewport-switch button').forEach((btn) => btn.classList.toggle('active', btn.dataset.viewport === state.viewport));
  }

  /* ------------------------------------------------------------
     State mutations
     ------------------------------------------------------------ */
  function mutateAndRender(mutator, options = {}) {
    finalizeEditDraft();
    recordHistory();
    mutator();
    if (options.selectedId !== undefined) state.selectedId = options.selectedId;
    markDirty();
    renderAll();
    if (options.toast) toast(options.toast);
  }

  function selectNode(id, options = {}) {
    if (!id) return;
    if (state.selectedId === id && !options.force) {
      if (options.openSettings && state.inspectorTab !== 'settings') {
        state.inspectorTab = 'settings';
        renderInspector();
      }
      return;
    }
    state.selectedId = id;
    if (options.openSettings) state.inspectorTab = 'settings';
    renderCanvas();
    renderInspector();
  }

  function setDirection(value) {
    const node = getSelectedNode();
    if (!node || !isContainerNode(node)) return;
    mutateAndRender(() => {
      node.props.direction = value === 'row' ? 'row' : 'column';
    });
  }

  function locateForAutoInsert() {
    const root = getActiveRoot();
    const selected = getSelectedNode();
    if (!selected) return { parent: root, index: (root.children || []).length };
    if (selected.id === root.id) return { parent: root, index: (root.children || []).length };
    if (isContainerNode(selected)) return { parent: selected, index: (selected.children || []).length };
    const loc = findNode(root, selected.id);
    if (!loc || !loc.parent) return { parent: root, index: (root.children || []).length };
    return { parent: loc.parent, index: loc.index + 1 };
  }

  function insertNodeAt(parent, index, node, options = {}) {
    if (!isContainerNode(parent)) {
      toast('只能把元素放入容器类节点中', 'error');
      return;
    }
    finalizeEditDraft();
    recordHistory();
    prepareAbsoluteChild(node, parent);
    parent.children = parent.children || [];
    const at = clamp(index == null ? parent.children.length : index, 0, parent.children.length);
    parent.children.splice(at, 0, node);
    state.selectedId = node.id;
    state.inspectorTab = 'settings';
    markDirty();
    renderAll();
    if (options.toast) toast(options.toast);
  }

  function insertPaletteItem(itemId) {
    const item = C.PALETTE_INDEX[itemId];
    if (!item) return;
    const node = C.createPaletteNode(item);
    if (!node) return;
    const target = locateForAutoInsert();
    insertNodeAt(target.parent, target.index, node);
  }

  function insertQuickType(type) {
    try {
      const node = C.createNode(type, { props: type === 'grid' ? { columns: 2 } : {} });
      const root = getActiveRoot();
      insertNodeAt(root, (root.children || []).length, node);
    } catch (err) {
      toast('无法插入这个元素', 'error');
    }
  }

  function templateDependsOn(templateId, targetId, seen = new Set()) {
    if (templateId === targetId) return true;
    if (seen.has(templateId)) return false;
    seen.add(templateId);
    const tpl = findTemplateByNodeList(templateId);
    if (!tpl) return false;
    let found = false;
    const walk = (node) => {
      if (found || !node) return;
      if (node.type === 'instance') {
        const id = node.props && node.props.templateId;
        if (id && templateDependsOn(id, targetId, seen)) {
          found = true;
          return;
        }
      }
      (node.children || []).forEach(walk);
    };
    walk(tpl.root);
    return found;
  }

  function canInsertTemplate(templateId) {
    if (state.activeDoc.kind !== 'template') return true;
    const activeTemplate = getActiveTemplate();
    if (!activeTemplate) return true;
    return !templateDependsOn(templateId, activeTemplate.id);
  }

  function insertTemplateInstance(templateId) {
    const tpl = state.project.templates.find((t) => t.id === templateId);
    if (!tpl) return;
    if (!canInsertTemplate(templateId)) {
      toast('不能把模板插入到它自身的依赖中', 'error');
      return;
    }
    const node = {
      id: C.uid('instance'),
      type: 'instance',
      name: '',
      description: '',
      props: { templateId },
      children: []
    };
    const target = locateForAutoInsert();
    insertNodeAt(target.parent, target.index, node, { toast: `已插入模板「${tpl.name}」` });
  }

  function duplicateSelected() {
    const loc = getSelectedLocation();
    const root = getActiveRoot();
    if (!loc || !root || loc.node.id === root.id) return;
    const copy = C.cloneNode(loc.node, true);
    copy.name = loc.node.name ? loc.node.name + ' 副本' : '';
    if (isAbsoluteChild(loc.node) && Number.isFinite(Number(copy.props.x)) && Number.isFinite(Number(copy.props.y))) {
      copy.props.x = Number(copy.props.x) + 24;
      copy.props.y = Number(copy.props.y) + 24;
    }
    insertNodeAt(loc.parent, loc.index + 1, copy);
  }

  function deleteSelected() {
    const loc = getSelectedLocation();
    const root = getActiveRoot();
    if (!loc || !root) return;
    if (loc.node.id === root.id) {
      toast('页面根节点不能删除', 'info');
      return;
    }
    if (state.activeDoc.kind === 'template' && loc.node.id === getActiveTemplate().root.id) return;
    finalizeEditDraft();
    recordHistory();
    loc.parent.children.splice(loc.index, 1);
    state.selectedId = loc.parent.id;
    markDirty();
    renderAll();
  }

  function moveSelected(delta) {
    const loc = getSelectedLocation();
    const root = getActiveRoot();
    if (!loc || !loc.parent || !root || loc.node.id === root.id) return;
    const siblings = loc.parent.children;
    const next = loc.index + delta;
    if (next < 0 || next >= siblings.length) return;
    mutateAndRender(() => {
      siblings.splice(loc.index, 1);
      siblings.splice(next, 0, loc.node);
    });
  }

  function indentSelected() {
    const loc = getSelectedLocation();
    const root = getActiveRoot();
    if (!loc || !loc.parent || !root || loc.node.id === root.id) return;
    const prev = loc.parent.children[loc.index - 1];
    if (!prev || !isContainerNode(prev)) {
      toast('前一个同级节点不是容器，无法移入', 'info');
      return;
    }
    mutateAndRender(() => {
      loc.parent.children.splice(loc.index, 1);
      prev.children = prev.children || [];
      prev.children.push(loc.node);
    });
  }

  function outdentSelected() {
    const loc = getSelectedLocation();
    const root = getActiveRoot();
    if (!loc || !loc.parent || !root || loc.node.id === root.id) return;
    const parentLoc = findNode(root, loc.parent.id);
    if (!parentLoc || !parentLoc.parent) return;
    mutateAndRender(() => {
      loc.parent.children.splice(loc.index, 1);
      parentLoc.parent.children.splice(parentLoc.index + 1, 0, loc.node);
    });
  }

  /* ------------------------------------------------------------
     Pages & templates
     ------------------------------------------------------------ */
  function addPage() {
    openNewPageModal();
  }

  function createPageWithOptions(name, path, layoutMode) {
    finalizeEditDraft();
    recordHistory();
    const screen = C.createScreen(uniqueScreenName(name), uniquePath(path || '/page'), layoutMode);
    ensureAbsolutePositions(screen);
    state.project.screens.push(screen);
    state.activeDoc = { kind: 'screen', id: screen.id };
    state.lastScreenId = screen.id;
    state.selectedId = screen.root.id;
    state.inspectorTab = 'settings';
    markDirty();
    renderAll();
    closeModal();
    toast(`已新建${layoutMode === 'absolute' ? '绝对定位' : '流式布局'}页面「${screen.name}」`);
  }

  function setPageLayoutMode(mode) {
    const screen = getScreen();
    if (!screen) return;
    const next = mode === 'absolute' ? 'absolute' : 'flow';
    if (screen.layoutMode === next) return;
    mutateAndRender(() => {
      screen.layoutMode = next;
      if (next === 'absolute') ensureAbsolutePositions(screen);
    });
  }

  function duplicatePage() {
    const screen = getScreen();
    if (!screen) return;
    finalizeEditDraft();
    recordHistory();
    const copy = {
      id: C.uid('screen'),
      name: uniqueScreenName(screen.name + ' 副本'),
      path: uniquePath((screen.path || '/') + '-copy'),
      description: screen.description || '',
      layoutMode: screen.layoutMode === 'absolute' ? 'absolute' : 'flow',
      root: C.cloneNode(screen.root, true)
    };
    const index = state.project.screens.indexOf(screen);
    state.project.screens.splice(index + 1, 0, copy);
    state.activeDoc = { kind: 'screen', id: copy.id };
    state.lastScreenId = copy.id;
    state.selectedId = copy.root.id;
    state.inspectorTab = 'settings';
    markDirty();
    renderAll();
    toast('页面已复制');
  }

  async function deletePage() {
    const screen = getScreen();
    if (!screen) return;
    if (state.project.screens.length <= 1) {
      toast('至少保留一个页面', 'info');
      return;
    }
    const ok = await showConfirm({
      title: '删除页面？',
      message: `「${screen.name}」及其中的全部结构都会被删除。`,
      detail: '可以通过撤销恢复，或从项目菜单备份后再继续。',
      confirmLabel: '删除页面',
      dangerous: true
    });
    if (!ok) return;
    finalizeEditDraft();
    recordHistory();
    const index = state.project.screens.indexOf(screen);
    state.project.screens.splice(index, 1);
    const next = state.project.screens[Math.max(0, index - 1)];
    state.activeDoc = { kind: 'screen', id: next.id };
    state.lastScreenId = next.id;
    state.selectedId = next.root.id;
    state.inspectorTab = 'settings';
    markDirty();
    renderAll();
    toast('页面已删除');
  }

  function switchDoc(kind, id) {
    if (kind === 'screen') {
      const screen = state.project.screens.find((s) => s.id === id);
      if (!screen) return;
      if (state.activeDoc.kind === 'screen' && state.activeDoc.id === screen.id) return;
      if (state.activeDoc.kind === 'screen') state.lastScreenId = state.activeDoc.id;
      state.activeDoc = { kind: 'screen', id };
      state.lastScreenId = id;
      state.selectedId = screen.root.id;
    } else {
      const tpl = state.project.templates.find((t) => t.id === id);
      if (!tpl) return;
      if (state.activeDoc.kind === 'screen') state.lastScreenId = state.activeDoc.id;
      finalizeEditDraft();
      state.activeDoc = { kind: 'template', id };
      state.selectedId = tpl.root.id;
    }
    state.inspectorTab = 'settings';
    markDirty();
    renderAll();
    requestAnimationFrame(() => applyZoom());
  }

  function exitTemplate() {
    const screen = state.project.screens.find((s) => s.id === state.lastScreenId) || state.project.screens[0];
    if (!screen) return;
    finalizeEditDraft();
    state.activeDoc = { kind: 'screen', id: screen.id };
    state.lastScreenId = screen.id;
    state.selectedId = screen.root.id;
    state.inspectorTab = 'settings';
    markDirty();
    renderAll();
  }

  function editTemplate(templateId) {
    const tpl = state.project.templates.find((t) => t.id === templateId);
    if (!tpl) {
      toast('模板不存在，可能已被删除', 'error');
      return;
    }
    switchDoc('template', templateId);
  }

  function saveSelectionAsTemplate() {
    const loc = getSelectedLocation();
    const root = getActiveRoot();
    if (!loc || !root || loc.node.id === root.id) {
      toast('请先选择一个画布内的结构区域', 'info');
      return;
    }
    if (loc.node.type === 'instance') {
      toast('模板实例已引用模板，请选择外层结构', 'info');
      return;
    }
    if (!isContainerNode(loc.node)) {
      toast('请选择容器、区块或卡片作为模板根节点', 'info');
      return;
    }
    openSaveTemplateModal(loc);
  }

  function createBlankTemplate() {
    openNewTemplateModal();
  }

  function detachInstance() {
    const node = getSelectedNode();
    if (!node || node.type !== 'instance') return;
    const tpl = state.project.templates.find((t) => t.id === (node.props || {}).templateId);
    if (!tpl) {
      toast('模板不存在，无法解除关联', 'error');
      return;
    }
    const loc = getSelectedLocation();
    if (!loc || !loc.parent) return;
    finalizeEditDraft();
    recordHistory();
    const copy = C.cloneNode(tpl.root, true);
    copy.name = clean(node.name) || copy.name || '';
    copy.description = clean(node.description) || copy.description || '';
    loc.parent.children.splice(loc.index, 1, copy);
    state.selectedId = copy.id;
    markDirty();
    renderAll();
    toast('已解除关联，成为独立结构');
  }

  function duplicateTemplate(templateId) {
    const tpl = state.project.templates.find((t) => t.id === templateId);
    if (!tpl) return;
    finalizeEditDraft();
    recordHistory();
    const copy = {
      id: C.uid('tpl'),
      name: uniqueTemplateName(tpl.name + ' 副本'),
      description: tpl.description || '',
      root: C.cloneNode(tpl.root, true)
    };
    state.project.templates.push(copy);
    markDirty();
    renderAll();
    toast(`已复制模板「${copy.name}」`);
  }

  async function deleteTemplate(templateId) {
    const tpl = state.project.templates.find((t) => t.id === templateId);
    if (!tpl) return;
    const usage = P.countTemplateUsage(state.project, tpl.id);
    if (usage > 0) {
      toast(`「${tpl.name}」仍被引用 ${usage} 次，请先解除关联`, 'error');
      return;
    }
    const ok = await showConfirm({
      title: '删除复用模板？',
      message: `「${tpl.name}」尚未被任何页面引用，可以安全删除。`,
      detail: '删除后可以通过撤销恢复。',
      confirmLabel: '删除模板',
      dangerous: true
    });
    if (!ok) return;
    finalizeEditDraft();
    recordHistory();
    state.project.templates = state.project.templates.filter((t) => t.id !== tpl.id);
    if (state.activeDoc.kind === 'template' && state.activeDoc.id === tpl.id) {
      const screen = state.project.screens[0];
      state.activeDoc = { kind: 'screen', id: screen.id };
      state.lastScreenId = screen.id;
      state.selectedId = screen.root.id;
    }
    markDirty();
    renderAll();
    toast('模板已删除');
  }

  function createTemplateFromSelection(name, description) {
    const loc = getSelectedLocation();
    if (!loc || !loc.parent) return;
    finalizeEditDraft();
    recordHistory();
    const template = {
      id: C.uid('tpl'),
      name: uniqueTemplateName(name),
      description: clean(description),
      root: C.cloneNode(loc.node, true)
    };
    template.root.name = '';
    state.project.templates.push(template);
    const instance = {
      id: C.uid('instance'),
      type: 'instance',
      name: '',
      description: '',
      props: { templateId: template.id },
      children: []
    };
    loc.parent.children.splice(loc.index, 1, instance);
    state.selectedId = instance.id;
    markDirty();
    renderAll();
    closeModal();
    toast(`已存为模板「${template.name}」`);
  }

  function addNewTemplate(name, description) {
    finalizeEditDraft();
    recordHistory();
    const tpl = {
      id: C.uid('tpl'),
      name: uniqueTemplateName(name),
      description: clean(description),
      root: C.createNode('frame', { props: { direction: 'column', gap: 10, padding: 14 } })
    };
    state.project.templates.push(tpl);
    if (state.activeDoc.kind === 'screen') state.lastScreenId = state.activeDoc.id;
    state.activeDoc = { kind: 'template', id: tpl.id };
    state.selectedId = tpl.root.id;
    state.inspectorTab = 'settings';
    markDirty();
    renderAll();
    closeModal();
    toast('空白模板已创建，开始搭建结构吧');
  }

  /* ------------------------------------------------------------
     Inline editing
     ------------------------------------------------------------ */
  function ensureEditDraft() {
    if (!state.editDraft) beginEditDraft();
    if (state.editDraft) state.editDraft.dirty = true;
  }

  function updateCharCount(target) {
    const key = target.dataset.charCount;
    if (!key) return;
    const el = document.getElementById(key);
    if (el) el.textContent = `${target.value.length}/${target.maxLength > 0 ? target.maxLength : 300}`;
  }

  function normalizeTemplateNameOnBlur() {
    const tpl = getActiveTemplate();
    if (!tpl) return;
    const base = clean(tpl.name) || '未命名模板';
    let name = base;
    let i = 2;
    const others = state.project.templates.filter((t) => t.id !== tpl.id);
    while (others.some((t) => t.name === name)) {
      name = `${base} ${i}`;
      i += 1;
    }
    if (name !== tpl.name) {
      tpl.name = name;
      markDirty();
      renderLibrary();
      renderDocTabs();
      updateTemplateBanner();
      renderInspector();
    }
  }

  function handleEditInput(target) {
    const key = target.dataset.edit;
    if (!key) return;
    ensureEditDraft();
    const value = target.value;
    const node = getSelectedNode();
    const doc = getActiveDoc();
    updateCharCount(target);

    if (key === 'node-name') {
      if (node) {
        node.name = value;
        renderCanvas();
      }
    } else if (key === 'node-desc') {
      if (node) {
        node.description = value;
        renderCanvas();
      }
    } else if (key.startsWith('prop:')) {
      if (node) {
        const prop = key.slice(5);
        node.props = node.props || {};
        node.props[prop] = target.type === 'number' ? toNumber(value, 0) : value;
        renderCanvas();
      }
    } else if (key.startsWith('layout:')) {
      if (node) {
        const prop = key.slice(7);
        node.props = node.props || {};
        if (prop === 'gap' || prop === 'padding' || prop === 'columns') {
          const min = prop === 'columns' ? 1 : 0;
          const max = prop === 'columns' ? 6 : 40;
          node.props[prop] = clamp(toNumber(value, prop === 'columns' ? 2 : 12), min, max);
          const rangeValue = target.parentElement && target.parentElement.querySelector('.range-value');
          if (rangeValue) rangeValue.textContent = `${node.props[prop]}px`;
        }
        renderCanvas();
      }
    } else if (key.startsWith('absolute:')) {
      if (node && isAbsoluteChild(node)) {
        const prop = key.slice(9);
        node.props = node.props || {};
        const min = prop === 'w' ? 80 : 0;
        node.props[prop] = Math.max(min, toNumber(value, 0));
        renderCanvas();
      }
    } else if (key === 'screen-name') {
      if (doc && state.activeDoc.kind === 'screen') {
        doc.name = value;
        renderDocTabs();
      }
    } else if (key === 'screen-path') {
      if (doc && state.activeDoc.kind === 'screen') doc.path = value;
    } else if (key === 'screen-desc') {
      if (doc && state.activeDoc.kind === 'screen') doc.description = value;
    } else if (key === 'template-name') {
      if (doc && state.activeDoc.kind === 'template') {
        doc.name = value;
        renderDocTabs();
        updateTemplateBanner();
        renderLibrary();
      }
    } else if (key === 'template-desc') {
      if (doc && state.activeDoc.kind === 'template') doc.description = value;
    }
    markDirty();
  }

  /* ------------------------------------------------------------
     Drag & drop
     ------------------------------------------------------------ */
  function showDragGhost(event, label, icon) {
    const ghost = $('#dragGhost');
    if (!ghost || !event.dataTransfer) return;
    ghost.innerHTML = `${symbolId(icon || 'grip')}<span>${escapeHtml(label || '移动结构')}</span>`;
    ghost.hidden = false;
    try {
      event.dataTransfer.setDragImage(ghost, 18, 16);
    } catch (err) { /* Safari fallback */ }
    requestAnimationFrame(() => { ghost.hidden = true; });
  }

  function onPaletteDragStart(event) {
    const itemEl = event.target.closest('[data-palette-id]');
    const templateEl = event.target.closest('[data-template-id]');
    if (!itemEl && !templateEl) return;
    if (!event.dataTransfer) return;
    if (itemEl) {
      const item = C.PALETTE_INDEX[itemEl.dataset.paletteId];
      if (!item) return;
      state.drag = { kind: 'new-element', itemId: item.id };
      itemEl.classList.add('dragging');
      showDragGhost(event, item.label, item.icon);
    } else {
      const tpl = state.project.templates.find((t) => t.id === templateEl.dataset.templateId);
      if (!tpl) return;
      state.drag = { kind: 'new-template', templateId: tpl.id };
      templateEl.classList.add('dragging');
      showDragGhost(event, tpl.name, 'component');
    }
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('text/plain', 'vibeuiforge');
    document.body.classList.add('is-dragging');
  }

  function onCanvasDragStart(event) {
    const nodeEl = event.target.closest('.wf-node[data-node-id]');
    if (!nodeEl) return;
    const root = getActiveRoot();
    const id = nodeEl.dataset.nodeId;
    if (!root || id === root.id) {
      event.preventDefault();
      return;
    }
    const loc = findNode(root, id);
    if (!loc || !loc.parent) {
      event.preventDefault();
      return;
    }
    const node = loc.node;
    state.drag = { kind: 'move', nodeId: id };
    nodeEl.classList.add('dragging-source');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', 'vibeuiforge');
      showDragGhost(event, nodeDisplayName(node), node.type === 'instance' ? 'component' : typeDef(node).icon);
    }
    document.body.classList.add('is-dragging');
    event.stopPropagation();
  }

  function getNodeElement(id) {
    const page = $('#canvasPage');
    if (!page) return null;
    return $$('.wf-node[data-node-id]', page).find((el) => el.dataset.nodeId === id) || null;
  }

  function clearDropMarkers() {
    $$('.drop-into, .drop-before, .drop-after').forEach((el) => {
      el.classList.remove('drop-into', 'drop-before', 'drop-after');
    });
    state.drop = null;
  }

  function validateDrop(targetId, mode) {
    const drag = state.drag;
    const root = getActiveRoot();
    if (!drag || !root) return false;
    const targetLoc = findNode(root, targetId);
    if (!targetLoc) return false;
    if (drag.kind === 'new-template') {
      if (!state.project.templates.some((t) => t.id === drag.templateId)) return false;
      if (!canInsertTemplate(drag.templateId)) return false;
    }
    if (mode === 'inside' && !isContainerNode(targetLoc.node)) return false;
    if (drag.kind === 'move') {
      const moved = findNode(root, drag.nodeId);
      if (!moved || !moved.parent) return false;
      if (targetId === drag.nodeId) return false;
      if (containsNode(moved.node, targetId)) return false;
      if (mode === 'inside') {
        if (!isContainerNode(targetLoc.node)) return false;
      } else {
        if (!targetLoc.parent) return false;
        if (targetLoc.parent.id === moved.node.id) return false;
        if (containsNode(moved.node, targetLoc.parent.id)) return false;
      }
    }
    return true;
  }

  function getDropCandidate(event) {
    const root = getActiveRoot();
    if (!root) return null;
    const rootEl = getNodeElement(root.id);
    let targetEl = event.target.closest ? event.target.closest('.wf-node[data-node-id]') : null;
    if (!targetEl) targetEl = rootEl;
    if (!targetEl) return null;
    const targetId = targetEl.dataset.nodeId;
    const targetLoc = findNode(root, targetId);
    if (!targetLoc) return null;
    let mode = 'inside';
    if (targetId !== root.id) {
      const rect = targetEl.getBoundingClientRect();
      const ratio = rect.height ? clamp((event.clientY - rect.top) / rect.height, 0, 1) : 0.5;
      if (isContainerNode(targetLoc.node) && ratio > 0.22 && ratio < 0.78) {
        mode = 'inside';
      } else {
        mode = ratio < 0.5 ? 'before' : 'after';
      }
    }
    if (!validateDrop(targetId, mode)) return null;
    return { targetEl, targetId, mode, targetLoc };
  }

  function applyDropMarker(candidate) {
    const current = state.drop;
    if (current && current.targetId === candidate.targetId && current.mode === candidate.mode) return;
    clearDropMarkers();
    const cls = candidate.mode === 'inside' ? 'drop-into' : candidate.mode === 'before' ? 'drop-before' : 'drop-after';
    candidate.targetEl.classList.add(cls);
    state.drop = { targetId: candidate.targetId, mode: candidate.mode };
  }

  function onCanvasDragOver(event) {
    if (!state.drag) return;
    const candidate = getDropCandidate(event);
    if (!candidate) {
      clearDropMarkers();
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = state.drag.kind === 'move' ? 'move' : 'copy';
    applyDropMarker(candidate);
  }

  function destinationFromDrop(drop) {
    const root = getActiveRoot();
    if (!drop || !root) return null;
    const targetLoc = findNode(root, drop.targetId);
    if (!targetLoc) return null;
    if (drop.mode === 'inside') {
      if (!isContainerNode(targetLoc.node)) return null;
      return { parent: targetLoc.node, index: (targetLoc.node.children || []).length };
    }
    if (!targetLoc.parent) return null;
    return { parent: targetLoc.parent, index: targetLoc.index + (drop.mode === 'after' ? 1 : 0) };
  }

  function onCanvasDrop(event) {
    if (!state.drag || !state.drop) return;
    event.preventDefault();
    event.stopPropagation();
    const drag = state.drag;
    const drop = state.drop;
    const destination = destinationFromDrop(drop);
    const root = getActiveRoot();
    clearDropMarkers();
    if (!destination || !root) {
      endDragCleanup();
      return;
    }

    finalizeEditDraft();
    recordHistory();

    if (drag.kind === 'new-element') {
      const item = C.PALETTE_INDEX[drag.itemId];
      const node = item ? C.createPaletteNode(item) : null;
      if (!node) {
        state.history.pop();
        updateHistoryButtons();
        endDragCleanup();
        return;
      }
      prepareAbsoluteChild(node, destination.parent);
      destination.parent.children.splice(clamp(destination.index, 0, destination.parent.children.length), 0, node);
      state.selectedId = node.id;
    } else if (drag.kind === 'new-template') {
      if (!canInsertTemplate(drag.templateId)) {
        state.history.pop();
        updateHistoryButtons();
        endDragCleanup();
        toast('不能把模板插入到它自身的依赖中', 'error');
        return;
      }
      const tpl = state.project.templates.find((t) => t.id === drag.templateId);
      const instance = {
        id: C.uid('instance'),
        type: 'instance',
        name: '',
        description: '',
        props: { templateId: drag.templateId },
        children: []
      };
      prepareAbsoluteChild(instance, destination.parent);
      destination.parent.children.splice(clamp(destination.index, 0, destination.parent.children.length), 0, instance);
      state.selectedId = instance.id;
      if (tpl) setTimeout(() => toast(`已插入模板「${tpl.name}」`), 40);
    } else if (drag.kind === 'move') {
      const loc = findNode(root, drag.nodeId);
      if (!loc || !loc.parent) {
        state.history.pop();
        updateHistoryButtons();
        endDragCleanup();
        return;
      }
      const oldParent = loc.parent;
      const oldIndex = loc.index;
      let index = destination.index;
      oldParent.children.splice(oldIndex, 1);
      if (destination.parent.id === oldParent.id && oldIndex < index) index -= 1;
      index = clamp(index, 0, destination.parent.children.length);
      destination.parent.children.splice(index, 0, loc.node);
      state.selectedId = loc.node.id;
    }

    state.inspectorTab = 'settings';
    markDirty();
    renderAll();
    endDragCleanup();
  }

  function endDragCleanup() {
    clearDropMarkers();
    $$('.dragging').forEach((el) => el.classList.remove('dragging'));
    $$('.dragging-source').forEach((el) => el.classList.remove('dragging-source'));
    document.body.classList.remove('is-dragging');
    const ghost = $('#dragGhost');
    if (ghost) ghost.hidden = true;
    state.drag = null;
  }

  /* ------------------------------------------------------------
     Absolute-positioned page dragging
     ------------------------------------------------------------ */
  function startAbsoluteDrag(event, handle) {
    const screen = getScreen();
    if (!screen || screen.layoutMode !== 'absolute') return;
    const nodeEl = handle.closest('.wf-node[data-node-id]');
    if (!nodeEl) return;
    const loc = getSelectedLocationById(nodeEl.dataset.nodeId);
    if (!loc || !loc.parent || loc.parent.id !== getActiveRoot().id) return;
    finalizeEditDraft();
    event.preventDefault();
    event.stopPropagation();
    const node = loc.node;
    const x0 = Number(node.props.x) || 0;
    const y0 = Number(node.props.y) || 0;
    state.absoluteDrag = {
      node,
      nodeEl,
      startX: event.clientX,
      startY: event.clientY,
      x0,
      y0,
      x: x0,
      y: y0,
      moved: false,
      snapshot: snapshot(),
      parent: nodeEl.parentElement
    };
    document.body.classList.add('is-moving-absolute');
    if (handle.setPointerCapture) {
      try { handle.setPointerCapture(event.pointerId); } catch (err) { /* noop */ }
    }
  }

  function getSelectedLocationById(id) {
    const root = getActiveRoot();
    return root ? findNode(root, id) : null;
  }

  function onAbsolutePointerMove(event) {
    const drag = state.absoluteDrag;
    if (!drag) return;
    event.preventDefault();
    const dx = (event.clientX - drag.startX) / (state.zoom || 1);
    const dy = (event.clientY - drag.startY) / (state.zoom || 1);
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
    if (!drag.moved) return;
    const parent = drag.parent;
    const maxX = Math.max(0, parent.clientWidth - drag.nodeEl.offsetWidth - 2);
    const maxY = Math.max(0, parent.clientHeight - 38);
    drag.x = Math.round(clamp(drag.x0 + dx, 0, maxX));
    drag.y = Math.round(clamp(drag.y0 + dy, 0, maxY));
    drag.nodeEl.style.left = drag.x + 'px';
    drag.nodeEl.style.top = drag.y + 'px';
  }

  function onAbsolutePointerUp() {
    const drag = state.absoluteDrag;
    if (!drag) return;
    state.absoluteDrag = null;
    document.body.classList.remove('is-moving-absolute');
    if (!drag.moved) {
      selectNode(drag.node.id, { openSettings: true });
      return;
    }
    drag.node.props.x = drag.x;
    drag.node.props.y = drag.y;
    state.history.push(drag.snapshot);
    if (state.history.length > MAX_HISTORY) state.history.shift();
    state.future = [];
    updateHistoryButtons();
    markDirty();
    renderAll();
  }

  /* ------------------------------------------------------------
     Toasts
     ------------------------------------------------------------ */
  function toast(message, type = 'success') {
    const root = $('#toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type === 'error' ? 'error' : type === 'info' ? 'info' : '');
    const icon = type === 'error' ? 'close' : type === 'info' ? 'note' : 'check';
    el.innerHTML = `<span class="toast-icon">${symbolId(icon)}</span><span>${escapeHtml(message)}</span>`;
    root.appendChild(el);
    while (root.children.length > 3) root.removeChild(root.firstElementChild);
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 220);
    }, 2600);
  }

  /* ------------------------------------------------------------
     Modal helpers
     ------------------------------------------------------------ */
  function openModal(config) {
    const root = $('#modalRoot');
    if (!root) return;
    if (state.modal && state.modal.onClose) {
      const old = state.modal.onClose;
      state.modal = null;
      try { old(); } catch (err) { /* noop */ }
    }
    root.hidden = false;
    const sizeClass = config.size === 'lg' ? 'modal-lg' : config.size === 'preview' ? 'modal-preview' : config.size === 'sm' ? 'modal-sm' : '';
    root.innerHTML = `
      <div class="modal-overlay">
        <div class="modal ${sizeClass}" role="dialog" aria-modal="true" aria-labelledby="modalTitle" tabindex="-1">
          <div class="modal-header">
            ${config.icon ? `<div class="modal-icon ${config.darkIcon ? 'dark' : ''}">${symbolId(config.icon)}</div>` : ''}
            <div class="modal-heading">
              ${config.eyebrow ? `<div class="modal-eyebrow">${escapeHtml(config.eyebrow)}</div>` : ''}
              <h2 id="modalTitle">${escapeHtml(config.title || '')}</h2>
              ${config.subtitle ? `<p>${config.subtitle}</p>` : ''}
            </div>
            <button class="modal-close" data-modal-close aria-label="关闭">${symbolId('close')}</button>
          </div>
          <div class="modal-body ${config.bodyClass || ''}">${config.body || ''}</div>
          ${config.footer ? `<div class="modal-footer">${config.footer}</div>` : ''}
        </div>
      </div>`;
    state.modal = { onClose: config.onClose || null };
    document.body.classList.add('modal-open');
    if (typeof config.onMount === 'function') config.onMount(root);
    requestAnimationFrame(() => {
      const focusEl = root.querySelector('[data-autofocus]') || root.querySelector('.modal');
      if (focusEl) focusEl.focus({ preventScroll: true });
    });
  }

  function closeModal() {
    if (!state.modal) {
      const root = $('#modalRoot');
      if (root) {
        root.hidden = true;
        root.innerHTML = '';
      }
      document.body.classList.remove('modal-open');
      return;
    }
    const onClose = state.modal.onClose;
    state.modal = null;
    const root = $('#modalRoot');
    if (root) {
      root.hidden = true;
      root.innerHTML = '';
    }
    document.body.classList.remove('modal-open');
    if (onClose) onClose();
  }

  function showConfirm(options) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        closeModal();
        resolve(value);
      };
      openModal({
        title: options.title || '确认操作',
        eyebrow: options.eyebrow || 'CONFIRM',
        icon: options.dangerous ? 'trash' : 'help',
        size: 'sm',
        body: `<div class="confirm-body"><p>${escapeHtml(options.message || '')}</p>${options.detail ? `<p>${escapeHtml(options.detail)}</p>` : ''}</div>`,
        footer: `<button class="btn btn-ghost" data-confirm-cancel>取消</button><div class="footer-spacer"></div><button class="btn ${options.dangerous ? 'btn-danger' : 'btn-solid'}" data-confirm-ok>${escapeHtml(options.confirmLabel || '确认')}</button>`,
        onMount: (root) => {
          root.querySelector('[data-confirm-cancel]').addEventListener('click', () => finish(false));
          root.querySelector('[data-confirm-ok]').addEventListener('click', () => finish(true));
        },
        onClose: () => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        }
      });
    });
  }

  /* ------------------------------------------------------------
     Export / preview modals
     ------------------------------------------------------------ */
  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) { /* fall through */ }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch (err) {
      return false;
    }
  }

  function downloadText(filename, text, mime = 'text/plain') {
    try {
      const blob = new Blob([text], { type: mime + ';charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return true;
    } catch (err) {
      toast('下载失败，请尝试复制', 'error');
      return false;
    }
  }

  function safeFilename(name, fallback = 'ui-prompt') {
    const base = clean(name).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').slice(0, 48);
    return base || fallback;
  }

  function downloadBlob(filename, blob) {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1800);
      return true;
    } catch (err) {
      return false;
    }
  }

  function collectAppCss() {
    let css = '';
    Array.from(document.styleSheets).forEach((sheet) => {
      try {
        Array.from(sheet.cssRules || []).forEach((rule) => { css += rule.cssText + '\n'; });
      } catch (err) { /* cross-origin sheet: skip */ }
    });
    return css;
  }

  function pageScreenshotMarkup(screen, width) {
    return pageInnerMarkup(screen, { interactive: false, width });
  }

  async function renderScreenToImage(screen, index, width) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-100000px;top:0;z-index:-1;pointer-events:none;';
    const page = document.createElement('div');
    page.className = 'page-frame preview-mode';
    page.style.width = width + 'px';
    page.style.zoom = '1';
    page.style.minHeight = '0';
    page.style.border = '0';
    page.style.boxShadow = 'none';
    page.style.borderRadius = '0';
    page.innerHTML = pageScreenshotMarkup(screen, width);
    host.appendChild(page);
    document.body.appendChild(host);
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const height = Math.max(600, Math.ceil(page.scrollHeight));
      const clone = page.cloneNode(true);
      clone.style.zoom = '1';
      clone.style.width = width + 'px';
      clone.style.height = height + 'px';
      clone.style.minHeight = height + 'px';
      clone.style.border = '0';
      clone.style.borderRadius = '0';
      clone.style.boxShadow = 'none';
      clone.style.overflow = 'hidden';
      clone.classList.add('preview-mode');

      const computedRoot = getComputedStyle(document.documentElement);
      let rootVars = '';
      for (let i = 0; i < computedRoot.length; i += 1) {
        const prop = computedRoot[i];
        if (prop.startsWith('--')) rootVars += `${prop}:${computedRoot.getPropertyValue(prop)};`;
      }
      const bodyStyle = getComputedStyle(document.body);
      const css = collectAppCss();
      const sprite = $('.svg-sprite');
      const wrapperStyle = `${rootVars}width:${width}px;height:${height}px;overflow:hidden;background:#ffffff;font-family:${bodyStyle.fontFamily};font-size:${bodyStyle.fontSize};color:${bodyStyle.color};`;
      const wrapper = `<div xmlns="http://www.w3.org/1999/xhtml" class="export-shot-root" style="${escapeAttr(wrapperStyle)}">${sprite ? sprite.outerHTML : ''}<style>${css}
        .export-shot-root .page-frame{width:${width}px !important;border:0 !important;border-radius:0 !important;box-shadow:none !important;zoom:1 !important;}
        .export-shot-root .wf-hover-label,.export-shot-root .wf-desc-dot,.export-shot-root .abs-move-handle,.export-shot-root .wf-empty-slot{display:none !important;}
      </style>${clone.outerHTML}</div>`;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><foreignObject x="0" y="0" width="100%" height="100%">${wrapper}</foreignObject></svg>`;
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      try {
        const img = new Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = url;
        });
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.drawImage(img, 0, 0, width, height);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
          return { data: new Uint8Array(await blob.arrayBuffer()), ext: 'png' };
        }
      } catch (err) {
        // Fall through to the vector image fallback.
      }
      return { data: new TextEncoder().encode(svg), ext: 'svg' };
    } catch (err) {
      console.warn('Page screenshot failed:', err);
      return { error: err && (err.message || String(err)) };
    } finally {
      host.remove();
    }
  }

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i += 1) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function createZip(files) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    const now = new Date();
    const dosTime = ((now.getHours() & 0x1F) << 11) | ((now.getMinutes() & 0x3F) << 5) | (Math.floor(now.getSeconds() / 2) & 0x1F);
    const dosDate = (((now.getFullYear() - 1980) & 0x7F) << 9) | (((now.getMonth() + 1) & 0x0F) << 5) | (now.getDate() & 0x1F);
    files.forEach((file) => {
      const nameBytes = encoder.encode(file.name);
      const data = file.data instanceof Uint8Array ? file.data : encoder.encode(String(file.data));
      const crc = crc32(data);
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      localParts.push(local, data);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);
      centralParts.push(central);
      offset += local.length + data.length;
    });
    const centralOffset = offset;
    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralOffset, true);
    ev.setUint16(20, 0, true);
    return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' });
  }

  function asciiSlug(name, fallback) {
    const slug = String(name || '').normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 32);
    return slug || fallback;
  }

  async function exportPageArchive() {
    toast('正在生成页面截图与结构包…', 'info');
    try {
      const prompt = P.buildPrompt(state.project);
      const encoder = new TextEncoder();
      const files = [];
      files.push({ name: 'prompt.md', data: encoder.encode(prompt) });
      files.push({ name: 'structure.json', data: encoder.encode(JSON.stringify(state.project, null, 2)) });
      const manifest = {
        project: clean(state.project.name),
        prompt: 'prompt.md',
        structure: 'structure.json',
        viewportWidth: viewportWidth(),
        pages: []
      };
      for (let i = 0; i < state.project.screens.length; i += 1) {
        const screen = state.project.screens[i];
        const image = await renderScreenToImage(screen, i, viewportWidth());
        const ext = image ? image.ext : 'svg';
        const base = `${String(i + 1).padStart(2, '0')}-${asciiSlug(screen.name, 'page')}`;
        const filename = `pages/${base}.${ext}`;
        if (image && image.data) {
          files.push({ name: filename, data: image.data });
        } else {
          files.push({ name: `pages/${base}.txt`, data: encoder.encode(`Screenshot failed for ${screen.name}: ${image && image.error ? image.error : 'unknown error'}`) });
        }
        manifest.pages.push({
          name: screen.name,
          path: screen.path,
          layout: screen.layoutMode === 'absolute' ? 'absolute' : 'flow',
          screenshot: image && image.data ? filename : null
        });
      }
      files.splice(1, 0, { name: 'manifest.json', data: encoder.encode(JSON.stringify(manifest, null, 2)) });
      const zip = createZip(files);
      const ok = downloadBlob(`${safeFilename(state.project.name, 'agentui')}-pages.zip`, zip);
      if (ok) toast('页面截图与结构包已导出');
      else toast('压缩包生成失败，请重试', 'error');
    } catch (err) {
      toast('压缩包导出失败：' + (err.message || '未知错误'), 'error');
    }
  }

  function openExportModal() {
    const analysis = P.analyzeProject(state.project);
    const prompt = analysis.prompt;
    const pills = [
      `<span class="stat-pill"><b>${analysis.pageCount}</b> 个页面</span>`,
      `<span class="stat-pill"><b>${analysis.templateCount}</b> 个复用模板</span>`,
      `<span class="stat-pill accent"><b>${analysis.chars}</b> 字符</span>`
    ].join('');
    openModal({
      title: '导出 AI 提示词',
      eyebrow: 'EXPORT · STRUCTURE ONLY',
      icon: 'export',
      subtitle: '只包含结构层级、必要文案和描述；不包含颜色、字号、间距等视觉样式。',
      size: 'lg',
      body: `
        <div class="export-summary">${pills}<span class="stat-pill">智能引用已开启</span></div>
        <div class="export-code-wrap">
          <div class="export-code-bar">
            <span class="traffic"><i></i><i></i><i></i></span>
            <span>${escapeHtml(safeFilename(state.project.name, 'ui-structure'))}.md</span>
            <span class="bar-spacer"></span>
            <button class="copy-mini" data-copy-prompt>${symbolId('copy')}复制</button>
          </div>
          <pre class="export-code">${escapeHtml(prompt)}</pre>
        </div>
        <div class="export-tips">${symbolId('spark')}复用模板仅在首次出现时定义一次；页面中相同结构以 ⟪模板名⟫ 引用，避免重复提示词。</div>`,
      footer: `<button class="btn btn-ghost" data-download-archive>${symbolId('folder')}页面压缩包</button><div class="footer-spacer"></div><button class="btn btn-ghost" data-modal-close>关闭</button><button class="btn btn-ghost" data-download-prompt>${symbolId('download')}下载 .md</button><button class="btn btn-accent" data-copy-prompt>${symbolId('copy')}复制提示词</button>`,
      onMount: (root) => {
        const copyButtons = $$('[data-copy-prompt]', root);
        const doCopy = async () => {
          const ok = await copyToClipboard(prompt);
          if (ok) {
            copyButtons.forEach((btn) => {
              const original = btn.innerHTML;
              btn.innerHTML = `${symbolId('check')}已复制`;
              setTimeout(() => { btn.innerHTML = original; }, 1800);
            });
            toast('提示词已复制');
          } else {
            toast('复制失败，请手动选择文本复制', 'error');
          }
        };
        copyButtons.forEach((btn) => btn.addEventListener('click', doCopy));
        const downloadBtn = root.querySelector('[data-download-prompt]');
        if (downloadBtn) {
          downloadBtn.addEventListener('click', () => {
            const ok = downloadText(`${safeFilename(state.project.name, 'ui-structure')}-ui-prompt.md`, prompt, 'text/markdown');
            if (ok) toast('提示词已下载');
          });
        }
        const archiveBtn = root.querySelector('[data-download-archive]');
        if (archiveBtn) {
          archiveBtn.addEventListener('click', async () => {
            if (archiveBtn.disabled) return;
            archiveBtn.disabled = true;
            const original = archiveBtn.innerHTML;
            archiveBtn.innerHTML = `${symbolId('loading')}生成中…`;
            try {
              await exportPageArchive();
            } finally {
              archiveBtn.disabled = false;
              archiveBtn.innerHTML = original;
            }
          });
        }
      }
    });
  }

  function buildPreviewMarkup() {
    const doc = getActiveDoc();
    const root = getActiveRoot();
    if (!doc || !root) return { html: '', width: 960, title: '预览' };
    if (state.activeDoc.kind === 'template') {
      const html = renderNodeMarkup(root, { interactive: false, staticMode: true, isRoot: true });
      return { html: `<div class="preview-mode">${html}</div>`, width: 900, title: `模板 · ${doc.name}` };
    }
    const width = (VIEWPORTS[state.viewport] || VIEWPORTS.desktop).width;
    const children = root.children || [];
    const inner = children.length
      ? pageInnerMarkup(doc, { interactive: false, width })
      : `<div class="preview-empty-page">${symbolId('page')}<span>空页面</span></div>`;
    return {
      html: `<div class="preview-mode">${inner}</div>`,
      width,
      title: `页面 · ${doc.name}`
    };
  }

  function openPreviewModal() {
    const preview = buildPreviewMarkup();
    const tpl = getActiveTemplate();
    openModal({
      title: preview.title,
      eyebrow: 'PREVIEW · STRUCTURE',
      icon: 'eye',
      subtitle: '无编辑器标注的纯净结构预览。',
      size: 'preview',
      body: `
        <div class="preview-modal-toolbar">
          <span class="preview-type">${state.activeDoc.kind === 'template' ? 'TEMPLATE' : 'PAGE'}</span>
          <span class="preview-dim">${preview.width}px 视口</span>
          <span class="bar-spacer"></span>
          <span class="preview-hint">${symbolId('eye')}仅结构预览</span>
        </div>
        <div class="preview-page-wrap">
          <div class="preview-page" style="width:${preview.width}px">${preview.html}</div>
        </div>`,
      footer: `<span class="footer-note">${symbolId('note')}预览不包含任何视觉设计</span><div class="footer-spacer"></div><button class="btn btn-ghost" data-modal-close>关闭</button><button class="btn btn-accent" data-preview-export>${symbolId('export')}导出提示词</button>`,
      onMount: (root) => {
        const btn = root.querySelector('[data-preview-export]');
        if (btn) btn.addEventListener('click', () => {
          closeModal();
          setTimeout(openExportModal, 50);
        });
      }
    });
  }

  function openShortcutsModal() {
    const groups = [
      {
        title: '编辑',
        rows: [
          ['撤销', ['Ctrl', 'Z']], ['重做', ['Ctrl', 'Shift', 'Z']],
          ['复制节点', ['Ctrl', 'D']], ['删除节点', ['Delete']], ['取消选择', ['Esc']]
        ]
      },
      {
        title: '快速操作',
        rows: [
          ['搜索组件', ['/']], ['上移节点', ['Alt', '↑']], ['下移节点', ['Alt', '↓']],
          ['保存', ['Ctrl', 'S']], ['导出提示词', ['Ctrl', 'E']]
        ]
      }
    ];
    const html = `<div class="shortcuts-grid">${groups.map((group) => `
      <div class="shortcut-group">
        <h4>${group.title}</h4>
        ${group.rows.map((row) => `<div class="shortcut-row"><span>${row[0]}</span><span class="shortcut-keys">${row[1].map((key) => `<kbd>${key}</kbd>`).join('')}</span></div>`).join('')}
      </div>`).join('')}</div>
      <div class="modal-callout" style="margin-top:20px">${symbolId('spark')}双击画布中的模板实例，可直接进入模板编辑；模板修改会同步到所有实例。</div>`;
    openModal({
      title: '快捷键与操作',
      eyebrow: 'SHORTCUTS',
      icon: 'keyboard',
      subtitle: '结构设计优先，减少多余的点击。',
      body: html,
      footer: `<div class="footer-spacer"></div><button class="btn btn-ghost" data-modal-close>知道了</button>`
    });
  }

  /* ------------------------------------------------------------
     New page modal
     ------------------------------------------------------------ */
  function openNewPageModal() {
    const number = state.project.screens.length + 1;
    const defaultName = uniqueScreenName(`页面 ${number}`);
    const defaultPath = uniquePath(`/page-${number}`);
    let mode = 'flow';
    openModal({
      title: '新建页面',
      eyebrow: 'NEW PAGE',
      icon: 'page',
      subtitle: '选择页面的结构方式。之后也可以在页面设置中切换。',
      body: `
        <div class="field-row" style="margin-bottom:14px">
          <div class="modal-field" style="margin-bottom:0">
            <label for="newPageName">页面名称</label>
            <input id="newPageName" class="field-control" value="${escapeAttr(defaultName)}" maxlength="40" data-autofocus>
          </div>
          <div class="modal-field" style="margin-bottom:0">
            <label for="newPagePath">页面路径</label>
            <input id="newPagePath" class="field-control" value="${escapeAttr(defaultPath)}" maxlength="80" spellcheck="false">
          </div>
        </div>
        <div class="modal-field">
          <label>布局方式</label>
          <div class="layout-mode-options">
            <button class="layout-mode-card active" data-page-layout="flow">
              <span class="lm-icon">${symbolId('column')}</span>
              <span class="lm-copy"><strong>流式布局</strong><em>元素按顺序排列，自动适应内容高度，适合常规页面。</em></span>
              <span class="lm-check">${symbolId('check')}</span>
            </button>
            <button class="layout-mode-card" data-page-layout="absolute">
              <span class="lm-icon">${symbolId('layers')}</span>
              <span class="lm-copy"><strong>绝对定位</strong><em>元素可在画布上自由拖动，适合自由排版和原型布局。</em></span>
              <span class="lm-check">${symbolId('check')}</span>
            </button>
          </div>
        </div>
        <div class="modal-callout">${symbolId('note')}流式页面默认使用纵向堆叠；绝对定位页面通过元素左上角的拖动手柄自由移动。</div>`,
      footer: `<button class="btn btn-ghost" data-modal-close>取消</button><div class="footer-spacer"></div><button class="btn btn-accent" data-create-page>${symbolId('plus')}创建页面</button>`,
      onMount: (root) => {
        root.querySelectorAll('[data-page-layout]').forEach((btn) => {
          btn.addEventListener('click', () => {
            mode = btn.dataset.pageLayout;
            root.querySelectorAll('[data-page-layout]').forEach((el) => el.classList.toggle('active', el === btn));
          });
        });
        const submit = () => {
          const nameInput = root.querySelector('#newPageName');
          const pathInput = root.querySelector('#newPagePath');
          let path = clean(pathInput.value) || '/';
          if (!path.startsWith('/')) path = '/' + path;
          createPageWithOptions(clean(nameInput.value) || defaultName, path, mode);
        };
        root.querySelector('[data-create-page]').addEventListener('click', submit);
        root.querySelectorAll('input').forEach((input) => input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') submit();
        }));
      }
    });
  }

  /* ------------------------------------------------------------
     Template modals
     ------------------------------------------------------------ */
  function openNewTemplateModal() {
    openModal({
      title: '新建复用模板',
      eyebrow: 'NEW TEMPLATE',
      icon: 'component',
      subtitle: '先创建空模板，再像页面一样搭建结构。所有实例会实时同步。',
      body: `
        <div class="modal-field">
          <label for="newTplName">模板名称</label>
          <input id="newTplName" class="field-control" value="新模板" maxlength="40" data-autofocus>
        </div>
        <div class="modal-field">
          <label for="newTplDesc">模板说明 <span class="optional">可选，会写入提示词</span></label>
          <textarea id="newTplDesc" class="field-control" rows="3" maxlength="300" placeholder="例如：数据概览卡片，包含指标、趋势和进度"></textarea>
        </div>
        <div class="modal-callout">${symbolId('note')}模板不会被导出，除非它已在页面中被引用；提示词中只定义被使用的模板一次。</div>`,
      footer: `<button class="btn btn-ghost" data-modal-close>取消</button><div class="footer-spacer"></div><button class="btn btn-accent" data-create-template>${symbolId('plus')}创建并编辑</button>`,
      onMount: (root) => {
        const submit = () => {
          const nameInput = root.querySelector('#newTplName');
          const descInput = root.querySelector('#newTplDesc');
          const name = clean(nameInput.value);
          if (!name) {
            nameInput.focus();
            toast('请填写模板名称', 'error');
            return;
          }
          addNewTemplate(name, descInput.value);
        };
        root.querySelector('[data-create-template]').addEventListener('click', submit);
        root.querySelector('#newTplName').addEventListener('keydown', (event) => {
          if (event.key === 'Enter') submit();
        });
      }
    });
  }

  function openSaveTemplateModal(location) {
    const node = location.node;
    const defaultName = clean(node.name) ? `${clean(node.name)} 模板` : `${typeDef(node).label}模板`;
    const defaultDesc = clean(node.description);
    openModal({
      title: '存为复用模板',
      eyebrow: 'SAVE AS COMPONENT',
      icon: 'component',
      subtitle: '选中区域会替换为一个模板实例，后续修改模板会同步到所有实例。',
      body: `
        <div class="modal-field">
          <label for="saveTplName">模板名称</label>
          <input id="saveTplName" class="field-control" value="${escapeAttr(defaultName)}" maxlength="40" data-autofocus>
        </div>
        <div class="modal-field">
          <label for="saveTplDesc">模板说明 <span class="optional">可选，会写入提示词</span></label>
          <textarea id="saveTplDesc" class="field-control" rows="3" maxlength="300" placeholder="描述模板的用途、包含的结构或交互">${escapeHtml(defaultDesc)}</textarea>
        </div>
        <div class="modal-callout">${symbolId('note')}创建后，页面中的这段结构会以 ⟪模板名⟫ 引用；提示词只定义模板一次，避免重复。</div>`,
      footer: `<button class="btn btn-ghost" data-modal-close>取消</button><div class="footer-spacer"></div><button class="btn btn-accent" data-save-template>${symbolId('component')}创建模板</button>`,
      onMount: (root) => {
        const submit = () => {
          const nameInput = root.querySelector('#saveTplName');
          const descInput = root.querySelector('#saveTplDesc');
          const name = clean(nameInput.value);
          if (!name) {
            nameInput.focus();
            toast('请填写模板名称', 'error');
            return;
          }
          createTemplateFromSelection(name, descInput.value);
        };
        root.querySelector('[data-save-template]').addEventListener('click', submit);
        root.querySelector('#saveTplName').addEventListener('keydown', (event) => {
          if (event.key === 'Enter') submit();
        });
      }
    });
  }

  /* ------------------------------------------------------------
     Import / export / project maintenance
     ------------------------------------------------------------ */
  function exportProjectJSON() {
    const payload = {
      app: 'AgentUI Forge',
      schema: 2,
      exportedAt: new Date().toISOString(),
      project: state.project
    };
    const ok = downloadText(`${safeFilename(state.project.name, 'agentui-project')}.agentui.json`, JSON.stringify(payload, null, 2), 'application/json');
    if (ok) toast('项目 JSON 已备份');
  }

  function normalizeImportedNode(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.type === 'instance') {
      return {
        id: String(raw.id || C.uid('instance')),
        type: 'instance',
        name: String(raw.name || ''),
        description: String(raw.description || ''),
        props: { templateId: String((raw.props || {}).templateId || '') },
        children: []
      };
    }
    const type = C.TYPE_DEFS[raw.type] ? raw.type : 'custom';
    const node = C.createNode(type);
    node.id = String(raw.id || C.uid(type));
    node.name = String(raw.name || '');
    node.description = String(raw.description || '');
    const sourceProps = raw.props && typeof raw.props === 'object' ? raw.props : {};
    Object.keys(sourceProps).forEach((key) => {
      const value = sourceProps[key];
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        node.props[key] = value;
      }
    });
    node.children = isContainerNode(node) && Array.isArray(raw.children)
      ? raw.children.map(normalizeImportedNode).filter(Boolean)
      : [];
    return node;
  }

  function normalizeImportedProject(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('项目格式不正确');
    if (!Array.isArray(raw.screens) || !raw.screens.length) throw new Error('项目中没有页面');
    const project = {
      schema: 2,
      id: String(raw.id || C.uid('project')),
      name: String(raw.name || '导入项目'),
      description: String(raw.description || ''),
      screens: [],
      templates: []
    };
    raw.screens.forEach((screen, index) => {
      if (!screen || typeof screen !== 'object') return;
      let root = normalizeImportedNode(screen.root);
      if (!root) root = C.createNode('page');
      if (root.type !== 'page') {
        const page = C.createNode('page');
        page.children = [root];
        root = page;
      }
      project.screens.push({
        id: String(screen.id || C.uid('screen')),
        name: String(screen.name || `页面 ${index + 1}`),
        path: String(screen.path || '/'),
        description: String(screen.description || ''),
        layoutMode: screen.layoutMode === 'absolute' ? 'absolute' : 'flow',
        root
      });
    });
    if (!project.screens.length) throw new Error('没有可导入的页面');
    const usedNames = new Set();
    (raw.templates || []).forEach((tpl) => {
      if (!tpl || typeof tpl !== 'object') return;
      let root = normalizeImportedNode(tpl.root);
      if (!root) return;
      if (root.type === 'page') {
        root.type = 'frame';
        root.props = Object.assign(C.buildDefaultProps('frame'), root.props);
      }
      let name = String(tpl.name || '未命名模板');
      let i = 2;
      while (usedNames.has(name)) {
        name = `${tpl.name || '未命名模板'} ${i}`;
        i += 1;
      }
      usedNames.add(name);
      project.templates.push({
        id: String(tpl.id || C.uid('tpl')),
        name,
        description: String(tpl.description || ''),
        root
      });
    });
    return project;
  }

  async function importProjectFile(file) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const candidate = normalizeImportedProject(parsed.project || parsed);
      const ok = await showConfirm({
        title: '导入项目？',
        message: '当前项目会被导入的项目替换，画布和历史记录会重置。',
        detail: '导入前可先在项目菜单备份当前项目 JSON。',
        confirmLabel: '导入并覆盖',
        dangerous: true
      });
      if (!ok) return;
      state.project = candidate;
      state.history = [];
      state.future = [];
      state.collapsed = new Set();
      state.activeDoc = { kind: 'screen', id: candidate.screens[0].id };
      state.lastScreenId = candidate.screens[0].id;
      state.selectedId = candidate.screens[0].root.id;
      state.inspectorTab = 'settings';
      markDirty();
      renderAll();
      persistNow();
      toast('项目已导入');
    } catch (err) {
      toast('导入失败：' + (err.message || '文件格式不正确'), 'error');
    }
  }

  async function restoreDefaultTemplates() {
    const seeds = C.builtinTemplates();
    const existingNames = new Set(state.project.templates.map((t) => t.name));
    const missing = seeds.filter((tpl) => !existingNames.has(tpl.name));
    if (!missing.length) {
      toast('默认模板已全部存在', 'info');
      return;
    }
    const ok = await showConfirm({
      title: '恢复默认模板？',
      message: `将添加 ${missing.length} 个缺失的默认模板，不会覆盖现有同名模板。`,
      confirmLabel: '恢复模板'
    });
    if (!ok) return;
    finalizeEditDraft();
    recordHistory();
    state.project.templates.push(...missing);
    markDirty();
    renderAll();
    toast(`已恢复 ${missing.length} 个默认模板`);
  }

  async function resetProject() {
    const ok = await showConfirm({
      title: '清空当前项目？',
      message: '所有页面、复用模板和本地草稿都会被清除，并重新开始一个空白项目。',
      detail: '这个操作无法通过画布撤销。建议先导出项目 JSON 备份。',
      confirmLabel: '清空并重新开始',
      dangerous: true
    });
    if (!ok) return;
    state.project = C.createInitialProject();
    state.history = [];
    state.future = [];
    state.collapsed = new Set();
    state.activeDoc = { kind: 'screen', id: state.project.screens[0].id };
    state.lastScreenId = state.activeDoc.id;
    state.selectedId = state.project.screens[0].root.id;
    state.inspectorTab = 'settings';
    state.viewport = 'desktop';
    state.fit = true;
    markDirty();
    renderAll();
    persistNow();
    toast('已开始新项目');
  }

  /* ------------------------------------------------------------
     Events
     ------------------------------------------------------------ */
  function bindEvents() {
    /* Top bar */
    $('#undoBtn').addEventListener('click', undo);
    $('#redoBtn').addEventListener('click', redo);
    $('#exportBtn').addEventListener('click', openExportModal);
    $('#previewBtn').addEventListener('click', openPreviewModal);
    $('#helpBtn').addEventListener('click', openShortcutsModal);

    const projectTitle = $('#projectTitle');
    projectTitle.value = state.project.name;
    projectTitle.addEventListener('focus', beginEditDraft);
    projectTitle.addEventListener('input', () => {
      ensureEditDraft();
      state.project.name = projectTitle.value;
      updateDocumentTitle();
      markDirty();
    });
    projectTitle.addEventListener('blur', finalizeEditDraft);
    projectTitle.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') projectTitle.blur();
    });

    const menuBtn = $('#projectMenuBtn');
    const menu = $('#projectMenu');
    menuBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      menu.hidden = !menu.hidden;
    });
    document.addEventListener('click', (event) => {
      if (!menu.hidden && !event.target.closest('.topbar-menu-wrap')) menu.hidden = true;
    });
    menu.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-menu]');
      if (!btn) return;
      menu.hidden = true;
      const action = btn.dataset.menu;
      if (action === 'import') $('#projectFileInput').click();
      else if (action === 'export-archive') await exportPageArchive();
      else if (action === 'export-json') exportProjectJSON();
      else if (action === 'restore-templates') await restoreDefaultTemplates();
      else if (action === 'shortcuts') openShortcutsModal();
      else if (action === 'reset') await resetProject();
    });
    $('#projectFileInput').addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (!file) return;
      await importProjectFile(file);
    });

    /* Library */
    $$('.library-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.libTab = tab.dataset.libtab;
        renderLibrary();
      });
    });
    const searchInput = $('#paletteSearch');
    searchInput.addEventListener('input', () => {
      state.search = searchInput.value;
      renderLibrary();
    });
    $('#clearSearch').addEventListener('click', () => {
      searchInput.value = '';
      state.search = '';
      renderLibrary();
      searchInput.focus();
    });
    const paletteBody = $('#paletteBody');
    paletteBody.addEventListener('click', (event) => {
      const action = event.target.closest('[data-template-action]');
      if (action) {
        event.stopPropagation();
        const id = action.dataset.id;
        const kind = action.dataset.templateAction;
        if (kind === 'edit') editTemplate(id);
        else if (kind === 'duplicate') duplicateTemplate(id);
        else if (kind === 'delete') deleteTemplate(id);
        return;
      }
      if (event.target.closest('[data-action="new-template"]')) {
        openNewTemplateModal();
        return;
      }
      const tplEl = event.target.closest('[data-template-id]');
      if (tplEl) {
        insertTemplateInstance(tplEl.dataset.templateId);
        return;
      }
      const itemEl = event.target.closest('[data-palette-id]');
      if (itemEl) insertPaletteItem(itemEl.dataset.paletteId);
    });
    paletteBody.addEventListener('dragstart', onPaletteDragStart);
    paletteBody.addEventListener('dragend', endDragCleanup);

    /* Stage navigation */
    $('#docTabs').addEventListener('click', (event) => {
      const tab = event.target.closest('[data-doc-id]');
      if (!tab) return;
      switchDoc(tab.dataset.docKind, tab.dataset.docId);
    });
    $('#addPageBtn').addEventListener('click', addPage);
    $('#exitTemplateBtn').addEventListener('click', exitTemplate);
    $('#viewportSwitch').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-viewport]');
      if (!btn) return;
      state.viewport = btn.dataset.viewport;
      state.fit = true;
      updateViewportButtons();
      renderCanvas();
      requestAnimationFrame(() => applyZoom());
      saveSoon();
    });
    $('#zoomOut').addEventListener('click', () => {
      setZoom(state.zoom - 0.1, false);
    });
    $('#zoomIn').addEventListener('click', () => {
      setZoom(state.zoom + 0.1, false);
    });
    $('#zoomValue').addEventListener('click', () => {
      setZoom(1, true);
      toast('已适应画布宽度', 'info');
    });

    /* Canvas */
    const page = $('#canvasPage');
    page.addEventListener('click', (event) => {
      const quick = event.target.closest('[data-quick-type]');
      if (quick) {
        insertQuickType(quick.dataset.quickType);
        return;
      }
      const nodeEl = event.target.closest('[data-node-id]');
      if (!nodeEl) return;
      selectNode(nodeEl.dataset.nodeId, { openSettings: true });
    });
    page.addEventListener('dblclick', (event) => {
      const nodeEl = event.target.closest('.wf-node[data-node-id]');
      if (!nodeEl) return;
      const root = getActiveRoot();
      const loc = findNode(root, nodeEl.dataset.nodeId);
      if (!loc) return;
      if (loc.node.type === 'instance') {
        const templateId = loc.node.props && loc.node.props.templateId;
        if (templateId) editTemplate(templateId);
      }
    });
    page.addEventListener('dragstart', onCanvasDragStart);
    page.addEventListener('dragover', onCanvasDragOver);
    page.addEventListener('drop', onCanvasDrop);
    page.addEventListener('dragleave', (event) => {
      if (!page.contains(event.relatedTarget)) clearDropMarkers();
    });
    page.addEventListener('pointerdown', (event) => {
      const handle = event.target.closest('[data-abs-handle]');
      if (handle) startAbsoluteDrag(event, handle);
    });
    document.addEventListener('pointermove', onAbsolutePointerMove, { passive: false });
    document.addEventListener('pointerup', onAbsolutePointerUp);
    document.addEventListener('dragend', endDragCleanup);
    document.addEventListener('drop', () => {
      if (state.drag) endDragCleanup();
    });

    /* Inspector */
    $$('.inspector-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.inspectorTab = tab.dataset.itab;
        renderInspector();
      });
    });
    const inspectorBody = $('#inspectorBody');
    inspectorBody.addEventListener('click', (event) => {
      const toggle = event.target.closest('[data-tree-toggle]');
      if (toggle) {
        event.stopPropagation();
        const id = toggle.dataset.treeToggle;
        if (state.collapsed.has(id)) state.collapsed.delete(id);
        else state.collapsed.add(id);
        renderInspector();
        return;
      }
      const treeRow = event.target.closest('[data-select-id]');
      if (treeRow) {
        selectNode(treeRow.dataset.selectId);
        return;
      }
      const actionBtn = event.target.closest('[data-action]');
      if (!actionBtn) return;
      handleAction(actionBtn.dataset.action, actionBtn.dataset, actionBtn);
    });
    inspectorBody.addEventListener('input', (event) => {
      if (event.target.matches('[data-edit]')) handleEditInput(event.target);
    });
    inspectorBody.addEventListener('focusin', (event) => {
      if (event.target.matches('[data-edit]')) beginEditDraft();
    });
    inspectorBody.addEventListener('focusout', (event) => {
      if (!event.target.matches('[data-edit]')) return;
      finalizeEditDraft();
      if (event.target.dataset.edit === 'template-name') normalizeTemplateNameOnBlur();
    });

    /* Modal generic */
    $('#modalRoot').addEventListener('click', (event) => {
      if (event.target.classList.contains('modal-overlay')) {
        closeModal();
        return;
      }
      if (event.target.closest('[data-modal-close]')) closeModal();
    });

    /* Keyboard */
    document.addEventListener('keydown', onKeyDown);

    /* Fit canvas on resize */
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => {
        if (state.fit) applyZoom();
      });
      ro.observe($('#canvasScroll'));
    } else {
      window.addEventListener('resize', () => { if (state.fit) applyZoom(); });
    }

    window.addEventListener('beforeunload', persistNow);
  }

  function handleAction(action, data, button) {
    if (!action) return;
    switch (action) {
      case 'set-direction':
        setDirection(data.value);
        break;
      case 'move-up':
        moveSelected(-1);
        break;
      case 'move-down':
        moveSelected(1);
        break;
      case 'indent':
        indentSelected();
        break;
      case 'outdent':
        outdentSelected();
        break;
      case 'duplicate':
        duplicateSelected();
        break;
      case 'delete-node':
        deleteSelected();
        break;
      case 'save-as-template':
        saveSelectionAsTemplate();
        break;
      case 'edit-template': {
        const id = data.id || (getSelectedNode() && getSelectedNode().props && getSelectedNode().props.templateId);
        if (id) editTemplate(id);
        break;
      }
      case 'detach-instance':
        detachInstance();
        break;
      case 'finish-template':
        exitTemplate();
        break;
      case 'duplicate-template':
        duplicateTemplate(data.id || (getActiveTemplate() || {}).id);
        break;
      case 'delete-template':
        deleteTemplate(data.id || (getActiveTemplate() || {}).id);
        break;
      case 'add-page':
        addPage();
        break;
      case 'set-page-layout':
        setPageLayoutMode(data.value);
        break;
      case 'duplicate-page':
        duplicatePage();
        break;
      case 'delete-page':
        deletePage();
        break;
      case 'new-template':
        openNewTemplateModal();
        break;
      default:
        break;
    }
  }

  function isEditableTarget(target) {
    if (!target) return false;
    const tag = (target.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
  }

  function onKeyDown(event) {
    if (!$('#modalRoot').hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeModal();
      }
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    const editable = isEditableTarget(event.target);

    if (mod && event.key.toLowerCase() === 's') {
      event.preventDefault();
      finalizeEditDraft();
      persistNow();
      toast('已保存到本地', 'info');
      return;
    }
    if (event.key === '/' && !editable) {
      event.preventDefault();
      $('#paletteSearch').focus();
      return;
    }
    if (event.key === '?' && !editable) {
      event.preventDefault();
      openShortcutsModal();
      return;
    }
    if (!editable) {
      if (mod && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
        return;
      }
      if (mod && (event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey))) {
        event.preventDefault();
        redo();
        return;
      }
      if (mod && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        duplicateSelected();
        return;
      }
      if (mod && event.key.toLowerCase() === 'e') {
        event.preventDefault();
        openExportModal();
        return;
      }
      if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        moveSelected(event.key === 'ArrowUp' ? -1 : 1);
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        const selected = getSelectedNode();
        const root = getActiveRoot();
        if (selected && root && selected.id !== root.id) {
          event.preventDefault();
          deleteSelected();
        }
        return;
      }
      if (event.key === 'Escape') {
        const root = getActiveRoot();
        if (root) {
          selectNode(root.id, { openSettings: true });
        }
      }
    }
  }

  /* ------------------------------------------------------------
     Initialization
     ------------------------------------------------------------ */
  function loadInitialProject() {
    let saved = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (err) {
      saved = null;
    }
    let project;
    try {
      if (saved && saved.project) project = normalizeImportedProject(saved.project);
      else project = C.createInitialProject();
    } catch (err) {
      project = C.createInitialProject();
    }
    state.project = project;
    const screen = project.screens[0];
    state.activeDoc = { kind: 'screen', id: screen.id };
    state.lastScreenId = screen.id;
    state.selectedId = screen.root.id;
    state.inspectorTab = 'settings';
    state.viewport = saved && VIEWPORTS[saved.viewport] ? saved.viewport : 'desktop';
    state.fit = true;
    state.zoom = fitZoom();
  }

  function init() {
    if (state.initialized) return;
    state.initialized = true;
    loadInitialProject();
    bindEvents();
    $('#projectTitle').value = state.project.name;
    renderAll();
    requestAnimationFrame(() => {
      applyZoom();
      updateViewportButtons();
    });
    if (!localStorage.getItem(STORAGE_KEY)) persistNow();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
