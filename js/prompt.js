/* AgentUI Forge — concise AI prompt export */
(function () {
  'use strict';

  const TYPE_LABELS = {
    page: '页面', frame: '容器', section: '区块', card: '卡片', grid: '网格',
    scroll: '滚动区', custom: '自定义容器', list: '列表', divider: '分隔线',
    heading: '标题', text: '文本', paragraph: '段落', quote: '引用', button: '按钮',
    link: '链接', image: '图片', icon: '图标', avatar: '头像', badge: '徽标', tag: '标签',
    code: '代码块', input: '输入框', textarea: '多行输入', select: '下拉选择',
    checkbox: '复选框', radio: '单选组', switch: '开关', slider: '滑块', date: '日期选择',
    upload: '文件上传', search: '搜索框', table: '表格', listitem: '列表项', tabs: '标签页',
    breadcrumb: '面包屑', pagination: '分页', stat: '统计数值', progress: '进度条',
    chart: '图表', steps: '步骤条', accordion: '折叠面板', dialog: '对话框',
    drawer: '抽屉', toast: '提示条', empty: '空状态', loading: '加载中', skeleton: '骨架屏'
  };

  const INPUT_TYPE_LABELS = {
    text: '单行文本', email: '邮箱', password: '密码', number: '数字', tel: '电话', url: '网址'
  };
  const CHART_TYPE_LABELS = { bar: '柱状图', line: '折线图', area: '面积图' };
  const ICON_LABELS = {
    star: '星标', search: '搜索', settings: '设置', user: '用户', home: '首页',
    bell: '通知', heart: '收藏', plus: '新增', check: '完成', arrow: '箭头'
  };

  const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  const listFrom = (value) => String(value == null ? '' : value)
    .split(/[\n,，]/)
    .map((s) => clean(s))
    .filter(Boolean);

  function typeLabel(node) {
    if (!node) return '未知';
    if (node.type === 'frame') {
      return (node.props && node.props.direction === 'row') ? '横向容器' : '容器';
    }
    if (node.type === 'grid') return '网格';
    return TYPE_LABELS[node.type] || node.type;
  }

  function isContainer(node) {
    const containers = new Set(['page', 'frame', 'section', 'card', 'grid', 'scroll', 'custom', 'list', 'dialog', 'drawer']);
    return !!(node && containers.has(node.type));
  }

  function getTemplate(project, id) {
    return (project.templates || []).find((t) => t.id === id);
  }

  function instanceTemplateName(project, node) {
    const tpl = getTemplate(project, node.props && node.props.templateId);
    return tpl ? tpl.name : '未知模板';
  }

  /** Depth-first discovery of templates used by the pages (and their deps). */
  function collectUsedTemplates(project) {
    const templates = project.templates || [];
    const byId = new Map(templates.map((t) => [t.id, t]));
    const needed = new Set();
    const queue = [];

    function scanNode(node) {
      if (!node) return;
      if (node.type === 'instance') {
        const id = node.props && node.props.templateId;
        if (id && !needed.has(id) && byId.has(id)) {
          needed.add(id);
          queue.push(byId.get(id));
        }
      }
      (node.children || []).forEach(scanNode);
    }

    (project.screens || []).forEach((screen) => scanNode(screen.root));
    while (queue.length) {
      const tpl = queue.shift();
      scanNode(tpl.root);
    }
    // Keep discovery order; avoid orphaned templates.
    return templates.filter((t) => needed.has(t.id));
  }

  function countTemplateUsage(project, templateId) {
    let count = 0;
    const visit = (node) => {
      if (!node) return;
      if (node.type === 'instance' && node.props && node.props.templateId === templateId) count += 1;
      (node.children || []).forEach(visit);
    };
    (project.screens || []).forEach((s) => visit(s.root));
    (project.templates || []).forEach((t) => visit(t.root));
    return count;
  }

  function primaryAndAttrs(node) {
    const p = node.props || {};
    let primary = '';
    const attrs = [];

    switch (node.type) {
      case 'heading':
        primary = clean(p.content);
        if (p.level) attrs.push(String(p.level).toUpperCase());
        break;
      case 'text':
      case 'paragraph':
      case 'quote':
      case 'button':
      case 'link':
      case 'badge':
      case 'tag':
        primary = clean(p.content);
        break;
      case 'divider':
        if (clean(p.label)) attrs.push('说明：' + clean(p.label));
        break;
      case 'image':
        if (clean(p.alt)) attrs.push('替代文本：' + clean(p.alt));
        break;
      case 'icon':
        attrs.push('图标：' + (ICON_LABELS[p.iconName] || clean(p.iconName) || '未指定'));
        if (clean(p.label)) attrs.push('说明：' + clean(p.label));
        break;
      case 'avatar':
        primary = clean(p.name);
        if (clean(p.role)) attrs.push('身份：' + clean(p.role));
        break;
      case 'code':
        primary = clean(p.content);
        if (clean(p.language)) attrs.push('语言：' + clean(p.language));
        break;
      case 'input': {
        if (clean(p.label)) attrs.push('标签：' + clean(p.label));
        if (clean(p.placeholder)) attrs.push('占位：' + clean(p.placeholder));
        if (p.inputType && p.inputType !== 'text') attrs.push('类型：' + (INPUT_TYPE_LABELS[p.inputType] || p.inputType));
        break;
      }
      case 'textarea':
        if (clean(p.label)) attrs.push('标签：' + clean(p.label));
        if (clean(p.placeholder)) attrs.push('占位：' + clean(p.placeholder));
        break;
      case 'select': {
        if (clean(p.label)) attrs.push('标签：' + clean(p.label));
        if (clean(p.placeholder)) attrs.push('占位：' + clean(p.placeholder));
        const options = listFrom(p.options);
        if (options.length) attrs.push('选项：' + options.join(' / '));
        break;
      }
      case 'checkbox':
      case 'switch':
        primary = clean(p.label);
        break;
      case 'radio': {
        if (clean(p.label)) attrs.push('分组：' + clean(p.label));
        const options = listFrom(p.options);
        if (options.length) attrs.push('选项：' + options.join(' / '));
        break;
      }
      case 'slider':
        if (clean(p.label)) attrs.push('标签：' + clean(p.label));
        if (p.value !== '' && p.value != null) attrs.push('值：' + p.value);
        break;
      case 'date':
        if (clean(p.label)) attrs.push('标签：' + clean(p.label));
        if (clean(p.placeholder)) attrs.push('占位：' + clean(p.placeholder));
        break;
      case 'upload':
        if (clean(p.label)) attrs.push('标签：' + clean(p.label));
        if (clean(p.hint)) attrs.push('说明：' + clean(p.hint));
        break;
      case 'search':
        if (clean(p.placeholder)) attrs.push('占位：' + clean(p.placeholder));
        break;
      case 'table': {
        const columns = listFrom(p.columns);
        if (columns.length) attrs.push('列：' + columns.join(' / '));
        if (p.rows) attrs.push('行数：' + p.rows);
        break;
      }
      case 'listitem':
        primary = clean(p.title);
        if (clean(p.subtitle)) attrs.push('说明：' + clean(p.subtitle));
        if (clean(p.trailing)) attrs.push('右侧：' + clean(p.trailing));
        break;
      case 'tabs': {
        const items = listFrom(p.items);
        if (items.length) attrs.push('标签：' + items.join(' / '));
        break;
      }
      case 'breadcrumb': {
        const items = listFrom(p.items);
        if (items.length) attrs.push('路径：' + items.join(' / '));
        break;
      }
      case 'pagination':
        attrs.push('页数：' + (p.pages || 1), '当前：' + (p.current || 1));
        break;
      case 'stat': {
        primary = [clean(p.label), clean(p.value)].filter(Boolean).join(' ');
        if (clean(p.trend)) attrs.push('趋势：' + clean(p.trend));
        break;
      }
      case 'progress': {
        primary = clean(p.label);
        attrs.push('进度：' + (p.percent != null ? p.percent : 0) + '%');
        break;
      }
      case 'chart':
        primary = clean(p.title);
        attrs.push('类型：' + (CHART_TYPE_LABELS[p.chartType] || '柱状图'));
        break;
      case 'steps': {
        const items = listFrom(p.items);
        if (items.length) attrs.push('步骤：' + items.join(' / '));
        if (p.current) attrs.push('当前：第 ' + p.current + ' 步');
        break;
      }
      case 'accordion':
        primary = clean(p.title);
        if (clean(p.content)) attrs.push('展开内容：' + clean(p.content));
        break;
      case 'dialog':
      case 'drawer':
        primary = clean(p.title);
        break;
      case 'toast':
        primary = clean(p.message);
        break;
      case 'empty':
        primary = clean(p.title);
        if (clean(p.hint)) attrs.push(clean(p.hint));
        break;
      case 'loading':
        primary = clean(p.text);
        break;
      case 'skeleton':
        if (p.rows) attrs.push(p.rows + ' 行');
        break;
      case 'grid':
        if (p.columns) attrs.push(p.columns + ' 列');
        break;
      default:
        break;
    }
    return { primary, attrs };
  }

  function nodeLine(project, node, depth) {
    const indent = '  '.repeat(depth);
    let type = typeLabel(node);
    let label = '';
    let description = clean(node.description);

    if (node.type === 'instance') {
      const tplName = instanceTemplateName(project, node);
      const instanceName = clean(node.name);
      let line = `${indent}- ⟪${tplName}⟫`;
      if (instanceName && instanceName !== tplName) line += `「${instanceName}」`;
      if (description) line += ` — ${description}`;
      return line;
    }

    if (node.type === 'frame') {
      type = (node.props && node.props.direction === 'row') ? '横向容器' : '容器';
    }
    const name = clean(node.name);
    if (name && name !== type && name !== TYPE_LABELS[node.type]) {
      label = `「${name}」`;
    }
    const { primary, attrs } = primaryAndAttrs(node);
    let line = `${indent}- ${type}${label}`;
    if (primary) line += `：${primary}`;
    if (attrs.length) line += `（${attrs.join('；')}）`;
    if (description) line += ` — ${description}`;
    return line;
  }

  function renderNode(project, node, depth, lines, options = {}) {
    if (!node) return;
    if (node.type !== 'page' || !options.skipPageRoot) {
      lines.push(nodeLine(project, node, depth));
    }
    const childDepth = (node.type === 'page' && options.skipPageRoot) ? depth : depth + 1;
    const children = node.children || [];
    if (!children.length && node.type === 'page') {
      lines.push(`${'  '.repeat(childDepth)}- （空页面）`);
      return;
    }
    children.forEach((child) => renderNode(project, child, childDepth, lines, options));
  }

  function buildTemplateSection(project, usedTemplates) {
    if (!usedTemplates.length) return [];
    const lines = [];
    lines.push('## 复用模板（被引用时只定义一次）');
    usedTemplates.forEach((tpl) => {
      lines.push(`### ⟪${clean(tpl.name) || '未命名模板'}⟫`);
      if (clean(tpl.description)) lines.push(`说明：${clean(tpl.description)}`);
      const root = tpl.root || {};
      // Root type is the template itself; start children at depth 0 without a duplicate title.
      if (root.type === 'instance') {
        lines.push(`- ⟪${instanceTemplateName(project, root)}⟫`);
      } else {
        const { attrs } = primaryAndAttrs(root);
        let rootLine = `- ${typeLabel(root)}`;
        if (attrs.length) rootLine += `（${attrs.join('；')}）`;
        lines.push(rootLine);
        (root.children || []).forEach((child) => renderNode(project, child, 1, lines));
      }
      lines.push('');
    });
    while (lines[lines.length - 1] === '') lines.pop();
    return lines;
  }

  function buildPrompt(project) {
    if (!project) return '';
    const name = clean(project.name) || '未命名项目';
    const lines = [];
    const usedTemplates = collectUsedTemplates(project);

    lines.push(`# ${name} · UI 结构`);
    lines.push('');
    lines.push('实现以下静态 UI 框架，只还原结构、文案与交互意图，不做视觉设计。');
    if (clean(project.description)) lines.push(`项目说明：${clean(project.description)}`);
    if (usedTemplates.length) {
      lines.push('图例：⟪名称⟫ = 复用模板实例；每个模板只需实现一次，定义见末尾。');
    }
    lines.push('');
    lines.push('## 页面');

    (project.screens || []).forEach((screen) => {
      const path = clean(screen.path);
      lines.push(`### ${clean(screen.name) || '未命名页面'}${path ? ` \`${path}\`` : ''}`);
      const pageDesc = clean(screen.description);
      if (pageDesc) lines.push(`页面说明：${pageDesc}`);
      const pageNode = screen.root || {};
      const { attrs } = primaryAndAttrs(pageNode);
      let rootLine = '- 页面';
      if (!clean(screen.name) || clean(screen.name) !== '首页') rootLine += `「${clean(screen.name) || ''}」`;
      if (attrs.length) rootLine += `（${attrs.join('；')}）`;
      lines.push(rootLine);
      const children = pageNode.children || [];
      if (!children.length) {
        lines.push('  - （空）');
      } else {
        children.forEach((child) => renderNode(project, child, 1, lines));
      }
      lines.push('');
    });

    while (lines[lines.length - 1] === '') lines.pop();
    const templateLines = buildTemplateSection(project, usedTemplates);
    if (templateLines.length) {
      lines.push('');
      templateLines.forEach((line) => lines.push(line));
    }
    return lines.join('\n').trim() + '\n';
  }

  function analyzeProject(project) {
    const used = collectUsedTemplates(project);
    let pageNodes = 0;
    (project.screens || []).forEach((screen) => {
      (function walk(node) {
        if (!node) return;
        pageNodes += 1;
        (node.children || []).forEach(walk);
      })(screen.root);
    });
    let templateNodes = 0;
    used.forEach((tpl) => {
      (function walk(node) {
        if (!node) return;
        templateNodes += 1;
        (node.children || []).forEach(walk);
      })(tpl.root);
    });
    const prompt = buildPrompt(project);
    return {
      usedTemplates: used,
      pageCount: (project.screens || []).length,
      templateCount: used.length,
      pageNodes,
      templateNodes,
      prompt,
      chars: prompt.length
    };
  }

  window.VibePrompt = {
    buildPrompt,
    analyzeProject,
    collectUsedTemplates,
    countTemplateUsage,
    typeLabel,
    clean
  };
})();
