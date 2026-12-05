/* AgentUI Forge — concise structure-only AI prompt export */
(function () {
  'use strict';

  // Chinese labels are kept for the editor UI.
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

  // The exported prompt is English-only (except user-authored names/content/descriptions).
  const EN_TYPES = {
    page: 'Page', frame: 'Container', section: 'Section', card: 'Card', grid: 'Grid',
    scroll: 'Scroll Area', custom: 'Custom Container', list: 'List', divider: 'Divider',
    heading: 'Heading', text: 'Text', paragraph: 'Paragraph', quote: 'Quote', button: 'Button',
    link: 'Link', image: 'Image', icon: 'Icon', avatar: 'Avatar', badge: 'Badge', tag: 'Tag',
    code: 'Code', input: 'Input', textarea: 'Textarea', select: 'Select', checkbox: 'Checkbox',
    radio: 'Radio Group', switch: 'Switch', slider: 'Slider', date: 'Date Picker',
    upload: 'File Upload', search: 'Search', table: 'Table', listitem: 'List Item', tabs: 'Tabs',
    breadcrumb: 'Breadcrumb', pagination: 'Pagination', stat: 'Stat', progress: 'Progress',
    chart: 'Chart', steps: 'Steps', accordion: 'Accordion', dialog: 'Dialog', drawer: 'Drawer',
    toast: 'Toast', empty: 'Empty State', loading: 'Loading', skeleton: 'Skeleton'
  };

  const INPUT_TYPE_LABELS = {
    text: 'text', email: 'email', password: 'password', number: 'number', tel: 'tel', url: 'url'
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

  function enType(node) {
    if (!node) return 'Unknown';
    if (node.type === 'frame') {
      return (node.props && node.props.direction === 'row') ? 'Horizontal Container' : 'Container';
    }
    return EN_TYPES[node.type] || node.type;
  }

  function getTemplate(project, id) {
    return (project.templates || []).find((t) => t.id === id);
  }

  function instanceTemplateName(project, node) {
    const tpl = getTemplate(project, node.props && node.props.templateId);
    return tpl ? tpl.name : 'Unknown Template';
  }

  /** Depth-first discovery of templates used by pages and their dependencies. */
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
    const push = (key, value) => {
      const text = clean(value);
      if (text) attrs.push(`${key}=${text}`);
    };

    switch (node.type) {
      case 'heading':
        primary = clean(p.content);
        if (p.level) attrs.push('level=' + String(p.level).toUpperCase());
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
        push('label', p.label);
        break;
      case 'image':
        push('alt', p.alt);
        break;
      case 'icon':
        push('icon', p.iconName);
        push('label', p.label);
        break;
      case 'avatar':
        primary = clean(p.name);
        push('role', p.role);
        break;
      case 'code':
        primary = clean(p.content);
        push('language', p.language);
        break;
      case 'input':
        push('label', p.label);
        push('placeholder', p.placeholder);
        if (p.inputType && p.inputType !== 'text') {
          attrs.push('type=' + (INPUT_TYPE_LABELS[p.inputType] || p.inputType));
        }
        break;
      case 'textarea':
        push('label', p.label);
        push('placeholder', p.placeholder);
        break;
      case 'select': {
        push('label', p.label);
        push('placeholder', p.placeholder);
        const options = listFrom(p.options);
        if (options.length) attrs.push('options=' + options.join(' / '));
        break;
      }
      case 'checkbox':
      case 'switch':
        primary = clean(p.label);
        break;
      case 'radio': {
        push('label', p.label);
        const options = listFrom(p.options);
        if (options.length) attrs.push('options=' + options.join(' / '));
        break;
      }
      case 'slider':
        push('label', p.label);
        if (p.value !== '' && p.value != null) attrs.push('value=' + p.value);
        break;
      case 'date':
        push('label', p.label);
        push('placeholder', p.placeholder);
        break;
      case 'upload':
        push('label', p.label);
        push('hint', p.hint);
        break;
      case 'search':
        push('placeholder', p.placeholder);
        break;
      case 'table': {
        const columns = listFrom(p.columns);
        if (columns.length) attrs.push('columns=' + columns.join(' / '));
        if (p.rows) attrs.push('rows=' + p.rows);
        break;
      }
      case 'listitem':
        primary = clean(p.title);
        push('subtitle', p.subtitle);
        push('trailing', p.trailing);
        break;
      case 'tabs': {
        const items = listFrom(p.items);
        if (items.length) attrs.push('tabs=' + items.join(' / '));
        break;
      }
      case 'breadcrumb': {
        const items = listFrom(p.items);
        if (items.length) attrs.push('path=' + items.join(' / '));
        break;
      }
      case 'pagination':
        attrs.push('pages=' + (p.pages || 1));
        attrs.push('current=' + (p.current || 1));
        break;
      case 'stat': {
        primary = [clean(p.label), clean(p.value)].filter(Boolean).join(' ');
        push('trend', p.trend);
        break;
      }
      case 'progress': {
        primary = clean(p.label);
        attrs.push('percent=' + (p.percent != null ? p.percent : 0));
        break;
      }
      case 'chart':
        primary = clean(p.title);
        attrs.push('type=' + (p.chartType || 'bar'));
        break;
      case 'steps': {
        const items = listFrom(p.items);
        if (items.length) attrs.push('steps=' + items.join(' / '));
        if (p.current) attrs.push('current=' + p.current);
        break;
      }
      case 'accordion':
        primary = clean(p.title);
        push('content', p.content);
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
        push('hint', p.hint);
        break;
      case 'loading':
        primary = clean(p.text);
        break;
      case 'skeleton':
        if (p.rows) attrs.push('rows=' + p.rows);
        break;
      case 'grid':
        if (p.columns) attrs.push('cols=' + p.columns);
        break;
      default:
        break;
    }
    return { primary, attrs };
  }

  function nodeLine(project, node, depth) {
    const indent = '  '.repeat(depth);
    if (node.type === 'instance') {
      const tplName = instanceTemplateName(project, node);
      const instanceName = clean(node.name);
      let line = `${indent}- [[${tplName}]]`;
      if (instanceName && instanceName !== tplName) line += ` "${instanceName}"`;
      if (clean(node.description)) line += ` — ${clean(node.description)}`;
      return line;
    }

    const type = enType(node);
    const name = clean(node.name);
    const label = (name && name !== type && name !== TYPE_LABELS[node.type]) ? ` "${name}"` : '';
    const { primary, attrs } = primaryAndAttrs(node);
    let line = `${indent}- ${type}${label}`;
    if (primary) line += `: ${primary}`;
    if (attrs.length) line += ` [${attrs.join('; ')}]`;
    if (clean(node.description)) line += ` — ${clean(node.description)}`;
    return line;
  }

  function renderNode(project, node, depth, lines) {
    if (!node) return;
    lines.push(nodeLine(project, node, depth));
    (node.children || []).forEach((child) => renderNode(project, child, depth + 1, lines));
  }

  function buildTemplateSection(project, usedTemplates) {
    if (!usedTemplates.length) return [];
    const lines = ['## Reusable Components', ''];
    usedTemplates.forEach((tpl) => {
      const desc = clean(tpl.description);
      lines.push(`### [[${clean(tpl.name) || 'Untitled Component'}]]${desc ? ` — ${desc}` : ''}`);
      const root = tpl.root || {};
      if (root.type === 'instance') {
        lines.push(`- [[${instanceTemplateName(project, root)}]]`);
      } else {
        const { primary, attrs } = primaryAndAttrs(root);
        let rootLine = `- ${enType(root)}`;
        if (clean(root.name)) rootLine += ` "${clean(root.name)}"`;
        if (primary) rootLine += `: ${primary}`;
        if (attrs.length) rootLine += ` [${attrs.join('; ')}]`;
        if (clean(root.description)) rootLine += ` — ${clean(root.description)}`;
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
    const name = clean(project.name) || 'Untitled Project';
    const lines = [`# ${name}`];
    if (clean(project.description)) lines.push('', `Project description: ${clean(project.description)}`);
    lines.push('', '## Pages', '');

    const usedTemplates = collectUsedTemplates(project);
    (project.screens || []).forEach((screen) => {
      const path = clean(screen.path);
      const pageDesc = clean(screen.description);
      lines.push(`### ${clean(screen.name) || 'Untitled Page'}${path ? ` \`${path}\`` : ''}`);
      const attrs = screen.layoutMode === 'absolute' ? ' [absolute]' : '';
      lines.push(`- Page${attrs}${pageDesc ? ` — ${pageDesc}` : ''}`);
      const children = (screen.root && screen.root.children) || [];
      if (!children.length) {
        lines.push('  - (empty)');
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
