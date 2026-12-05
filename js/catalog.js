/* AgentUI Forge — element catalog, node factories, built-in templates */
(function () {
  'use strict';

  const uid = (prefix = 'n') => {
    if (window.crypto && crypto.randomUUID) return prefix + '_' + crypto.randomUUID().slice(0, 8);
    return prefix + '_' + Math.random().toString(36).slice(2, 10);
  };

  const optionPairs = (pairs) => pairs.map(([value, label]) => ({ value, label }));

  /**
   * A type describes a structural node. Fields describe editable, semantic
   * properties. Purely visual properties are never exported.
   */
  const TYPE_DEFS = {
    page: {
      label: '页面', icon: 'page', container: true, rootOnly: true,
      fields: [], defaultLayout: { direction: 'column', gap: 16, padding: 26 }
    },
    frame: {
      label: '容器', icon: 'column', container: true,
      fields: [], defaultLayout: { direction: 'column', gap: 12, padding: 0 }
    },
    section: {
      label: '区块', icon: 'section', container: true,
      fields: [], defaultLayout: { direction: 'column', gap: 12, padding: 16 }
    },
    card: {
      label: '卡片', icon: 'card', container: true,
      fields: [], defaultLayout: { direction: 'column', gap: 10, padding: 14 }
    },
    grid: {
      label: '网格', icon: 'grid', container: true,
      fields: [
        { key: 'columns', label: '列数', type: 'number', default: 2, min: 1, max: 6 }
      ],
      defaultLayout: { direction: 'row', gap: 12, padding: 0 }
    },
    scroll: {
      label: '滚动区', icon: 'scroll', container: true,
      fields: [], defaultLayout: { direction: 'column', gap: 10, padding: 12 }
    },
    custom: {
      label: '自定义容器', icon: 'custom', container: true,
      fields: [], defaultLayout: { direction: 'column', gap: 10, padding: 14 }
    },
    list: {
      label: '列表', icon: 'list', container: true, special: 'list',
      fields: [], defaultLayout: { direction: 'column', gap: 0, padding: 0 }
    },
    divider: {
      label: '分隔线', icon: 'divider',
      fields: [{ key: 'label', label: '说明文字', type: 'text', default: '', placeholder: '可选' }]
    },
    heading: {
      label: '标题', icon: 'heading',
      fields: [
        { key: 'content', label: '标题文字', type: 'textarea', default: '', placeholder: '输入标题文字' },
        { key: 'level', label: '层级', type: 'select', default: 'h2', options: optionPairs([['h1', 'H1 · 页面主标题'], ['h2', 'H2 · 区块标题'], ['h3', 'H3 · 小标题'], ['h4', 'H4 · 辅助标题']]) }
      ]
    },
    text: {
      label: '文本', icon: 'text',
      fields: [{ key: 'content', label: '文字内容', type: 'textarea', default: '', placeholder: '输入文字内容' }]
    },
    paragraph: {
      label: '段落', icon: 'paragraph',
      fields: [{ key: 'content', label: '段落内容', type: 'textarea', default: '', placeholder: '输入说明或描述文字' }]
    },
    quote: {
      label: '引用', icon: 'quote', iconFallback: 'text',
      fields: [{ key: 'content', label: '引用内容', type: 'textarea', default: '', placeholder: '输入引用内容' }]
    },
    button: {
      label: '按钮', icon: 'button',
      fields: [{ key: 'content', label: '按钮文字', type: 'text', default: '', placeholder: '例如：开始创建' }]
    },
    link: {
      label: '链接', icon: 'link',
      fields: [{ key: 'content', label: '链接文字', type: 'text', default: '', placeholder: '例如：查看详情' }]
    },
    image: {
      label: '图片', icon: 'image',
      fields: [
        { key: 'alt', label: '替代文本', type: 'text', default: '', placeholder: '描述图片内容' },
        { key: 'ratio', label: '画幅', type: 'select', default: '16:9', options: optionPairs([['16:9', '16:9'], ['4:3', '4:3'], ['1:1', '1:1'], ['3:4', '3:4'], ['auto', '自适应']]) }
      ]
    },
    icon: {
      label: '图标', icon: 'icon',
      fields: [
        { key: 'iconName', label: '图标语义', type: 'select', default: 'star', options: optionPairs([['star', '星标'], ['search', '搜索'], ['settings', '设置'], ['user', '用户'], ['home', '首页'], ['bell', '通知'], ['heart', '收藏'], ['plus', '新增'], ['check', '完成'], ['arrow', '箭头']]) },
        { key: 'label', label: '图标说明', type: 'text', default: '', placeholder: '可选' }
      ]
    },
    avatar: {
      label: '头像', icon: 'avatar',
      fields: [
        { key: 'name', label: '姓名 / 名称', type: 'text', default: '', placeholder: '例如：张三' },
        { key: 'role', label: '辅助身份', type: 'text', default: '', placeholder: '可选' }
      ]
    },
    badge: {
      label: '徽标', icon: 'badge',
      fields: [{ key: 'content', label: '徽标文字', type: 'text', default: '', placeholder: '例如：新' }]
    },
    tag: {
      label: '标签', icon: 'tag',
      fields: [{ key: 'content', label: '标签文字', type: 'text', default: '', placeholder: '例如：进行中' }]
    },
    code: {
      label: '代码块', icon: 'code',
      fields: [
        { key: 'language', label: '语言', type: 'text', default: 'js', placeholder: 'js' },
        { key: 'content', label: '代码内容', type: 'textarea', default: '', placeholder: '输入代码片段' }
      ]
    },
    input: {
      label: '输入框', icon: 'input',
      fields: [
        { key: 'label', label: '字段标签', type: 'text', default: '', placeholder: '例如：邮箱' },
        { key: 'placeholder', label: '占位提示', type: 'text', default: '', placeholder: '例如：请输入邮箱' },
        { key: 'inputType', label: '输入类型', type: 'select', default: 'text', options: optionPairs([['text', '单行文本'], ['email', '邮箱'], ['password', '密码'], ['number', '数字'], ['tel', '电话'], ['url', '网址']]) }
      ]
    },
    textarea: {
      label: '多行输入', icon: 'textarea',
      fields: [
        { key: 'label', label: '字段标签', type: 'text', default: '', placeholder: '例如：备注' },
        { key: 'placeholder', label: '占位提示', type: 'text', default: '', placeholder: '请输入内容' },
        { key: 'rows', label: '可见行数', type: 'number', default: 3, min: 2, max: 8 }
      ]
    },
    select: {
      label: '下拉选择', icon: 'select',
      fields: [
        { key: 'label', label: '字段标签', type: 'text', default: '', placeholder: '例如：状态' },
        { key: 'placeholder', label: '占位提示', type: 'text', default: '', placeholder: '请选择' },
        { key: 'options', label: '选项（每行一个）', type: 'textarea', default: '选项一\n选项二\n选项三', placeholder: '选项一\n选项二' }
      ]
    },
    checkbox: {
      label: '复选框', icon: 'checkbox',
      fields: [{ key: 'label', label: '选项文字', type: 'text', default: '', placeholder: '例如：记住登录状态' }]
    },
    radio: {
      label: '单选组', icon: 'radio',
      fields: [
        { key: 'label', label: '分组标签', type: 'text', default: '', placeholder: '可选' },
        { key: 'options', label: '选项（每行一个）', type: 'textarea', default: '选项一\n选项二', placeholder: '选项一\n选项二' }
      ]
    },
    switch: {
      label: '开关', icon: 'switch',
      fields: [{ key: 'label', label: '开关标签', type: 'text', default: '', placeholder: '例如：接收通知' }]
    },
    slider: {
      label: '滑块', icon: 'slider',
      fields: [
        { key: 'label', label: '滑块标签', type: 'text', default: '', placeholder: '可选' },
        { key: 'value', label: '当前值', type: 'number', default: 45, min: 0, max: 100 }
      ]
    },
    date: {
      label: '日期选择', icon: 'calendar',
      fields: [
        { key: 'label', label: '字段标签', type: 'text', default: '', placeholder: '例如：开始日期' },
        { key: 'placeholder', label: '占位提示', type: 'text', default: '', placeholder: '选择日期' }
      ]
    },
    upload: {
      label: '文件上传', icon: 'upload',
      fields: [
        { key: 'label', label: '字段标签', type: 'text', default: '', placeholder: '例如：上传附件' },
        { key: 'hint', label: '辅助说明', type: 'text', default: '', placeholder: '格式与大小限制' }
      ]
    },
    search: {
      label: '搜索框', icon: 'search',
      fields: [{ key: 'placeholder', label: '占位提示', type: 'text', default: '', placeholder: '搜索内容' }]
    },
    table: {
      label: '表格', icon: 'table',
      fields: [
        { key: 'columns', label: '列名（逗号分隔）', type: 'text', default: '名称, 状态, 更新时间', placeholder: '名称, 状态' },
        { key: 'rows', label: '示例行数', type: 'number', default: 4, min: 1, max: 20 }
      ]
    },
    listitem: {
      label: '列表项', icon: 'listitem',
      fields: [
        { key: 'title', label: '主标题', type: 'text', default: '', placeholder: '列表项标题' },
        { key: 'subtitle', label: '辅助说明', type: 'text', default: '', placeholder: '可选' },
        { key: 'trailing', label: '右侧内容', type: 'text', default: '', placeholder: '可选' }
      ]
    },
    tabs: {
      label: '标签页', icon: 'tabs',
      fields: [{ key: 'items', label: '标签（每行一个）', type: 'textarea', default: '概览\n详情\n设置', placeholder: '概览\n详情' }]
    },
    breadcrumb: {
      label: '面包屑', icon: 'breadcrumb',
      fields: [{ key: 'items', label: '路径（每行一级）', type: 'textarea', default: '首页\n当前页面', placeholder: '首页\n列表\n详情' }]
    },
    pagination: {
      label: '分页', icon: 'pagination',
      fields: [
        { key: 'pages', label: '页数', type: 'number', default: 5, min: 1, max: 20 },
        { key: 'current', label: '当前页', type: 'number', default: 1, min: 1, max: 20 }
      ]
    },
    stat: {
      label: '统计数值', icon: 'stat',
      fields: [
        { key: 'label', label: '指标名称', type: 'text', default: '', placeholder: '例如：本月访问' },
        { key: 'value', label: '数值', type: 'text', default: '', placeholder: '例如：12,480' },
        { key: 'trend', label: '趋势说明', type: 'text', default: '', placeholder: '例如：较上月 +12%' }
      ]
    },
    progress: {
      label: '进度条', icon: 'progress',
      fields: [
        { key: 'label', label: '进度标签', type: 'text', default: '', placeholder: '例如：任务完成度' },
        { key: 'percent', label: '百分比', type: 'number', default: 60, min: 0, max: 100 }
      ]
    },
    chart: {
      label: '图表', icon: 'chart',
      fields: [
        { key: 'title', label: '图表标题', type: 'text', default: '', placeholder: '例如：访问趋势' },
        { key: 'chartType', label: '图表类型', type: 'select', default: 'bar', options: optionPairs([['bar', '柱状图'], ['line', '折线图'], ['area', '面积图']]) }
      ]
    },
    steps: {
      label: '步骤条', icon: 'steps',
      fields: [
        { key: 'items', label: '步骤（每行一个）', type: 'textarea', default: '填写信息\n确认信息\n完成', placeholder: '步骤一\n步骤二' },
        { key: 'current', label: '当前步骤', type: 'number', default: 2, min: 1, max: 10 }
      ]
    },
    accordion: {
      label: '折叠面板', icon: 'accordion',
      fields: [
        { key: 'title', label: '面板标题', type: 'text', default: '', placeholder: '例如：更多设置' },
        { key: 'content', label: '展开内容', type: 'textarea', default: '', placeholder: '这里放置展开后的内容' }
      ]
    },
    dialog: {
      label: '对话框', icon: 'dialog', container: true,
      fields: [{ key: 'title', label: '对话框标题', type: 'text', default: '', placeholder: '例如：确认操作' }],
      defaultLayout: { direction: 'column', gap: 10, padding: 0 }
    },
    drawer: {
      label: '抽屉', icon: 'drawer', container: true,
      fields: [{ key: 'title', label: '抽屉标题', type: 'text', default: '', placeholder: '例如：筛选条件' }],
      defaultLayout: { direction: 'column', gap: 10, padding: 0 }
    },
    toast: {
      label: '提示条', icon: 'toast',
      fields: [{ key: 'message', label: '提示内容', type: 'text', default: '', placeholder: '例如：保存成功' }]
    },
    empty: {
      label: '空状态', icon: 'empty',
      fields: [
        { key: 'title', label: '状态标题', type: 'text', default: '', placeholder: '例如：暂无内容' },
        { key: 'hint', label: '引导说明', type: 'text', default: '', placeholder: '说明或操作提示' }
      ]
    },
    loading: {
      label: '加载中', icon: 'loading',
      fields: [{ key: 'text', label: '加载文字', type: 'text', default: '', placeholder: '加载中…' }]
    },
    skeleton: {
      label: '骨架屏', icon: 'skeleton',
      fields: [{ key: 'rows', label: '占位行数', type: 'number', default: 3, min: 2, max: 8 }]
    }
  };

  // Alias used by the renderer for icons that don't exist in the sprite.
  TYPE_DEFS.quote.icon = 'text';

  const PALETTE_GROUPS = [
    {
      id: 'layout', label: '布局', items: [
        { id: 'frame-v', type: 'frame', label: '纵向容器', icon: 'column', hint: '从上到下排列内容', props: { direction: 'column' }, keywords: '布局 列 column stack' },
        { id: 'frame-h', type: 'frame', label: '横向容器', icon: 'row', hint: '左右并排排列内容', props: { direction: 'row' }, keywords: '布局 行 row 横排' },
        { id: 'section', type: 'section', label: '区块', icon: 'section', hint: '用于划分页面内容', keywords: '分组 区域 区块' },
        { id: 'card', type: 'card', label: '卡片', icon: 'card', hint: '承载一组相关内容', keywords: '容器 卡片 panel' },
        { id: 'grid', type: 'grid', label: '网格', icon: 'grid', hint: '等宽多列布局', keywords: '栅格 列 grid' },
        { id: 'scroll', type: 'scroll', label: '滚动区', icon: 'scroll', hint: '可独立滚动的区域', keywords: '滚动 scroll' },
        { id: 'divider', type: 'divider', label: '分隔线', icon: 'divider', hint: '分隔内容层级', keywords: '分割 横线 hr' }
      ]
    },
    {
      id: 'content', label: '内容', items: [
        { id: 'heading', type: 'heading', label: '标题', icon: 'heading', hint: '页面或区块标题', keywords: '标题 heading title' },
        { id: 'text', type: 'text', label: '文本', icon: 'text', hint: '单行或短文本', keywords: '文本 字 label' },
        { id: 'paragraph', type: 'paragraph', label: '段落', icon: 'paragraph', hint: '说明与描述文字', keywords: '段落 描述 text' },
        { id: 'button', type: 'button', label: '按钮', icon: 'button', hint: '触发一个操作', keywords: '按钮 操作 button' },
        { id: 'link', type: 'link', label: '链接', icon: 'link', hint: '跳转到其他位置', keywords: '链接 a link' },
        { id: 'image', type: 'image', label: '图片', icon: 'image', hint: '图片占位与说明', keywords: '图片 配图 image' },
        { id: 'icon', type: 'icon', label: '图标', icon: 'icon', hint: '语义化图标占位', keywords: '图标 icon' },
        { id: 'avatar', type: 'avatar', label: '头像', icon: 'avatar', hint: '用户或实体头像', keywords: '头像 用户 avatar' },
        { id: 'tag', type: 'tag', label: '标签', icon: 'tag', hint: '轻量分类标记', keywords: '标签 tag' },
        { id: 'badge', type: 'badge', label: '徽标', icon: 'badge', hint: '状态或数量提示', keywords: '徽标 状态 badge' },
        { id: 'code', type: 'code', label: '代码块', icon: 'code', hint: '展示代码片段', keywords: '代码 code' },
        { id: 'quote', type: 'quote', label: '引用', icon: 'text', hint: '引用或强调内容', keywords: '引用 quote' }
      ]
    },
    {
      id: 'form', label: '表单', items: [
        { id: 'input', type: 'input', label: '输入框', icon: 'input', hint: '收集短文本输入', keywords: '表单 输入 input' },
        { id: 'textarea', type: 'textarea', label: '多行输入', icon: 'textarea', hint: '收集长文本输入', keywords: '文本域 多行 textarea' },
        { id: 'select', type: 'select', label: '下拉选择', icon: 'select', hint: '从选项中选择一项', keywords: '下拉 选择 select' },
        { id: 'checkbox', type: 'checkbox', label: '复选框', icon: 'checkbox', hint: '可多选或确认', keywords: '勾选 checkbox' },
        { id: 'radio', type: 'radio', label: '单选组', icon: 'radio', hint: '多个选项选其一', keywords: '单选 radio' },
        { id: 'switch', type: 'switch', label: '开关', icon: 'switch', hint: '开启或关闭状态', keywords: '开关 切换 switch' },
        { id: 'slider', type: 'slider', label: '滑块', icon: 'slider', hint: '在数值区间选择', keywords: '滑块 范围 slider' },
        { id: 'date', type: 'date', label: '日期选择', icon: 'calendar', hint: '选择日期或时间', keywords: '日期 时间 date' },
        { id: 'upload', type: 'upload', label: '文件上传', icon: 'upload', hint: '上传文件或图片', keywords: '上传 文件 upload' },
        { id: 'search', type: 'search', label: '搜索框', icon: 'search', hint: '搜索与查找内容', keywords: '搜索 查找 search' }
      ]
    },
    {
      id: 'display', label: '数据展示', items: [
        { id: 'table', type: 'table', label: '表格', icon: 'table', hint: '结构化数据列表', keywords: '表格 数据 table' },
        { id: 'list', type: 'list', label: '列表', icon: 'list', hint: '一组同类型条目', keywords: '列表 list' },
        { id: 'listitem', type: 'listitem', label: '列表项', icon: 'listitem', hint: '列表中的一行', keywords: '列表项 item' },
        { id: 'stat', type: 'stat', label: '统计数值', icon: 'stat', hint: '突出关键指标', keywords: '指标 数据 统计 stat' },
        { id: 'progress', type: 'progress', label: '进度条', icon: 'progress', hint: '表达完成进度', keywords: '进度 progress' },
        { id: 'chart', type: 'chart', label: '图表', icon: 'chart', hint: '数据可视化占位', keywords: '图表 数据 chart' },
        { id: 'steps', type: 'steps', label: '步骤条', icon: 'steps', hint: '展示流程进度', keywords: '步骤 流程 steps' },
        { id: 'accordion', type: 'accordion', label: '折叠面板', icon: 'accordion', hint: '收纳次要内容', keywords: '折叠 展开 accordion' }
      ]
    },
    {
      id: 'navigation', label: '导航', items: [
        { id: 'topbar', type: 'frame', label: '顶部栏', icon: 'tabs', hint: '页面顶部操作区', name: '顶部栏', props: { direction: 'row', gap: 16, padding: 14 }, keywords: '导航 顶部 header topbar' },
        { id: 'sidebar', type: 'frame', label: '侧边栏', icon: 'drawer', hint: '页面侧边导航区', name: '侧边栏', props: { direction: 'column', gap: 8, padding: 16 }, keywords: '侧栏 导航 sidebar' },
        { id: 'tabs', type: 'tabs', label: '标签页', icon: 'tabs', hint: '在多个视图间切换', keywords: '标签 tabs' },
        { id: 'breadcrumb', type: 'breadcrumb', label: '面包屑', icon: 'breadcrumb', hint: '展示当前位置路径', keywords: '面包屑 路径 breadcrumb' },
        { id: 'pagination', type: 'pagination', label: '分页', icon: 'pagination', hint: '翻页浏览数据', keywords: '分页 pagination' }
      ]
    },
    {
      id: 'feedback', label: '反馈与状态', items: [
        { id: 'dialog', type: 'dialog', label: '对话框', icon: 'dialog', hint: '需要聚焦处理的内容', keywords: '弹窗 对话框 modal dialog' },
        { id: 'drawer', type: 'drawer', label: '抽屉', icon: 'drawer', hint: '侧滑出的内容面板', keywords: '抽屉 面板 drawer' },
        { id: 'toast', type: 'toast', label: '提示条', icon: 'toast', hint: '短时操作反馈', keywords: '提示 toast message' },
        { id: 'empty', type: 'empty', label: '空状态', icon: 'empty', hint: '无数据时的引导', keywords: '空状态 empty' },
        { id: 'loading', type: 'loading', label: '加载中', icon: 'loading', hint: '等待或处理中状态', keywords: '加载 loading' },
        { id: 'skeleton', type: 'skeleton', label: '骨架屏', icon: 'skeleton', hint: '内容加载占位', keywords: '骨架 占位 skeleton' }
      ]
    },
    {
      id: 'advanced', label: '其他', items: [
        { id: 'custom', type: 'custom', label: '自定义容器', icon: 'custom', hint: '收纳尚未归类的结构', keywords: '自定义 容器 custom' }
      ]
    }
  ];

  const PALETTE_INDEX = {};
  PALETTE_GROUPS.forEach((group) => {
    group.items.forEach((item) => {
      PALETTE_INDEX[item.id] = Object.assign({}, item, { group: group.id, groupLabel: group.label });
    });
  });

  function cloneNode(node, newIds = true, map = new Map()) {
    if (!node || typeof node !== 'object') return node;
    if (map.has(node.id) && newIds) return map.get(node.id);
    const copy = {
      id: newIds ? uid(node.type || 'n') : node.id,
      type: node.type,
      name: node.name || '',
      description: node.description || '',
      props: JSON.parse(JSON.stringify(node.props || {})),
      children: []
    };
    if (newIds) map.set(node.id, copy);
    copy.children = (node.children || []).map((child) => cloneNode(child, newIds, map));
    return copy;
  }

  function buildDefaultProps(type) {
    const def = TYPE_DEFS[type] || {};
    const props = {};
    (def.fields || []).forEach((field) => {
      props[field.key] = field.default !== undefined ? field.default : '';
    });
    if (def.defaultLayout) {
      props.direction = def.defaultLayout.direction;
      props.gap = def.defaultLayout.gap;
      props.padding = def.defaultLayout.padding;
    }
    if (type === 'grid') props.columns = 2;
    return props;
  }

  /**
   * Create a node. Optional children and prop overrides.
   */
  function createNode(type, options = {}) {
    const def = TYPE_DEFS[type];
    if (!def) throw new Error('Unknown node type: ' + type);
    const props = Object.assign(buildDefaultProps(type), options.props || {});
    return {
      id: options.id || uid(type),
      type,
      name: options.name || '',
      description: options.description || '',
      props,
      children: (options.children || []).map((child) => cloneNode(child, true))
    };
  }

  function labelNode(type, name) {
    const def = TYPE_DEFS[type];
    return name || (def ? def.label : type);
  }

  /* ---------- richer starter subtrees for common components ---------- */
  function defaultListChildren() {
    return [
      createNode('listitem', { children: [], props: { title: '列表项标题', subtitle: '补充说明文字', trailing: '' } }),
      createNode('listitem', { children: [], props: { title: '列表项标题', subtitle: '补充说明文字', trailing: '' } }),
      createNode('listitem', { children: [], props: { title: '列表项标题', subtitle: '补充说明文字', trailing: '' } })
    ];
  }

  function defaultDialogChildren() {
    return [
      createNode('paragraph', { props: { content: '在这里放置对话框的主要说明内容。' } }),
      createNode('frame', {
        props: { direction: 'row', gap: 8, padding: 0 },
        children: [
          createNode('button', { props: { content: '取消' } }),
          createNode('button', { props: { content: '确认' } })
        ]
      })
    ];
  }

  function createPaletteNode(item) {
    if (!item) return null;
    const opts = {
      props: Object.assign({}, item.props || {}),
      name: item.name || ''
    };
    if (item.type === 'list') opts.children = defaultListChildren();
    if (item.type === 'dialog' || item.type === 'drawer') {
      opts.children = defaultDialogChildren();
      if (!opts.name) opts.name = '';
    }
    if (item.type === 'search' && !opts.props.placeholder) opts.props.placeholder = '搜索…';
    if (item.type === 'page') return null;
    return createNode(item.type, opts);
  }

  /* ---------- built-in reusable templates ---------- */
  function heading(text, level, name, description) {
    return createNode('heading', { name: name || '', description: description || '', props: { content: text, level: level || 'h2' } });
  }
  function text(content, name, description) {
    return createNode('text', { name: name || '', description: description || '', props: { content } });
  }
  function para(content, name) {
    return createNode('paragraph', { name: name || '', props: { content } });
  }
  function btn(content, name) {
    return createNode('button', { name: name || '', props: { content } });
  }
  function input(label, placeholder, inputType) {
    return createNode('input', { props: { label: label || '', placeholder: placeholder || '', inputType: inputType || 'text' } });
  }
  function link(content) {
    return createNode('link', { props: { content } });
  }
  function cardFrame(children, props) {
    return createNode('card', { props: props || {}, children });
  }

  function builtinTemplates() {
    const topnav = createNode('frame', {
      props: { direction: 'row', gap: 18, padding: 14 },
      children: [
        text('AgentUI', '品牌名称', '品牌或产品名称，点击回到首页'),
        createNode('frame', {
          name: '主导航',
          props: { direction: 'row', gap: 16, padding: 0 },
          children: [link('产品'), link('方案'), link('资源')]
        }),
        btn('登录', '登录按钮')
      ]
    });

    const sidebar = createNode('frame', {
      props: { direction: 'column', gap: 10, padding: 16 },
      children: [
        text('工作台', '工作台标识'),
        createNode('divider', { props: { label: '' } }),
        createNode('link', { props: { content: '概览' } }),
        createNode('link', { props: { content: '项目' } }),
        createNode('link', { props: { content: '成员' } }),
        createNode('link', { props: { content: '设置' } })
      ]
    });

    const statCard = cardFrame([
      text('本月营收', '指标标签'),
      createNode('stat', {
        props: { label: '', value: '¥ 128,400', trend: '较上月 +12.4%' }
      }),
      createNode('progress', { props: { label: '目标完成度', percent: 72 } })
    ], { direction: 'column', gap: 8, padding: 14 });

    const searchBar = createNode('frame', {
      props: { direction: 'row', gap: 8, padding: 10 },
      children: [
        createNode('search', { props: { placeholder: '搜索项目、成员或内容…' } }),
        createNode('select', {
          props: { label: '', placeholder: '全部状态', options: '全部状态\n进行中\n已完成' }
        }),
        btn('筛选')
      ]
    });

    const loginForm = cardFrame([
      heading('欢迎回来', 'h2', '登录标题'),
      para('登录以继续使用你的工作空间。'),
      input('邮箱', 'name@example.com', 'email'),
      input('密码', '请输入密码', 'password'),
      btn('登录'),
      createNode('link', { props: { content: '忘记密码？' } })
    ], { direction: 'column', gap: 13, padding: 24 });

    const toolbar = createNode('frame', {
      props: { direction: 'row', gap: 10, padding: 0 },
      children: [
        heading('项目列表', 'h2', '列表标题'),
        createNode('search', { props: { placeholder: '搜索项目…' } }),
        btn('新建项目')
      ]
    });

    const profile = createNode('frame', {
      props: { direction: 'row', gap: 10, padding: 12 },
      children: [
        createNode('avatar', { props: { name: '张三', role: '产品设计师' } }),
        createNode('frame', {
          props: { direction: 'column', gap: 3, padding: 0 },
          children: [text('张三', '姓名'), text('产品设计师', '职位')]
        }),
        createNode('tag', { props: { content: '管理员' } })
      ]
    });

    const emptyCard = cardFrame([
      createNode('empty', {
        props: { title: '还没有任何项目', hint: '创建第一个项目，开始组织你的工作。' }
      }),
      btn('新建项目')
    ], { direction: 'column', gap: 12, padding: 24 });

    function T(name, description, root) {
      return { id: uid('tpl'), name, description, root };
    }

    return [
      T('顶部导航', '全站顶部导航：左侧品牌、中部主菜单、右侧账户操作。', topnav),
      T('侧边导航', '纵向侧边菜单，包含品牌标识与主要导航项。', sidebar),
      T('数据卡片', '指标卡片：展示指标名称、核心数值、趋势和进度。', statCard),
      T('搜索筛选栏', '横向搜索与筛选区域：搜索框、状态下拉与筛选按钮。', searchBar),
      T('登录表单', '完整登录表单：标题、说明、邮箱、密码、提交与找回密码。', loginForm),
      T('列表工具栏', '列表页顶部工具栏：标题、搜索框与新建按钮。', toolbar),
      T('用户信息', '横向用户概要：头像、姓名/职位与角色标签。', profile),
      T('空状态卡片', '带引导说明与新建操作的空状态卡片。', emptyCard)
    ];
  }

  function createScreen(name, path, layoutMode) {
    const screen = {
      id: uid('screen'),
      name: name || '首页',
      path: path || '/',
      description: '',
      layoutMode: layoutMode === 'absolute' ? 'absolute' : 'flow',
      root: createNode('page', { props: { direction: 'column', gap: 16, padding: 26, columns: 1 } })
    };
    return screen;
  }

  function createInitialProject() {
    return {
      schema: 1,
      id: uid('project'),
      name: '未命名项目',
      description: '',
      screens: [createScreen('首页', '/')],
      templates: builtinTemplates()
    };
  }

  function collectNodeCount(root) {
    let n = 0;
    (function walk(node) {
      if (!node) return;
      n += 1;
      (node.children || []).forEach(walk);
    })(root);
    return n;
  }

  window.VibeCatalog = {
    uid,
    TYPE_DEFS,
    PALETTE_GROUPS,
    PALETTE_INDEX,
    createNode,
    createPaletteNode,
    createScreen,
    createInitialProject,
    builtinTemplates,
    cloneNode,
    buildDefaultProps,
    labelNode,
    collectNodeCount
  };
})();
