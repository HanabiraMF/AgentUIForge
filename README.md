# AgentUI Forge

> 让你的 AI 听懂你的设计。

![AgentUI Forge 界面](preview.png)

一个结构优先的 UI 设计器。**拖拽搭骨架、给元素写一句说明、一键导出精简提示词**，让 AI 在动手写界面前准确理解你的页面结构和功能意图。

不做视觉稿。只传递结构、文案与交互意图。

## 现在就能用

直接打开 `index.html`，或在本地启动：

```bash
npm start
# http://127.0.0.1:4173
```

`index.html` 已把 CSS、JavaScript 和图标全部内联，是一个零外部资源、零第三方依赖的单文件应用，可直接部署到 GitHub Pages。修改源码后运行 `npm run build` 重新生成。

## 核心能力

- **拖拽搭建结构**：49 个常用页面元素，覆盖布局、内容、表单、数据展示、导航与反馈状态。支持拖入、同级排序、嵌套、点击快速插入。
- **流式 / 绝对定位页面**：新建页面时选择布局方式。流式布局自动纵向排列；绝对定位页面可通过元素左上角手柄自由拖动，并精确设置 X / Y / 宽度。
- **直观属性设置**：排列方向、间距、列数、字段文案、占位提示、选项、数值等内容。所有属性都可实时在画布上看到。
- **元素描述**：每个节点都可以写一句功能/交互说明，会随结构写入提示词。
- **可复用控件模板**：选中一段结构即可「存为模板」；也可以新建空白模板。模板会被所有实例实时同步。
- **英文提示词智能引用**：提示词只含结构、内容和描述，不包含任何设计指导或视觉样式。只定义**被使用到的模板一次**；页面里用 `[[Template Name]]` 引用。
- **页面信息压缩包**：一次导出所有页面截图（PNG）+ `prompt.md` + `structure.json` + `manifest.json`，方便 AI 直接读取对应页面的结构。
- **页面与工程**：多页面、页面路径与说明、页面复制/删除、撤销/重做、本地自动保存、项目 JSON 导入/导出、纯净结构预览。
- **快速操作**：快捷键、层级树、画布缩放、桌面/平板/手机视口切换。

## 提示词长什么样

```md
# Project Name

## Pages

### Home `/`
- Page
  - Section "Overview"
    - Grid [cols=2]
      - [[Metric Card]]
      - [[Metric Card]]
  - Button: New Project — Primary action; opens the project list.

## Reusable Components

### [[Metric Card]] — Metric card used in the overview.
- Card
  - Text: Monthly visits
  - Heading: 12,480 [level=H2] — Primary metric
```

## 使用方式

1. 从左侧拖入容器与元素，或使用空页面的快捷插入。
2. 选中节点，在右侧设置文案、属性和「元素描述」。
3. 重复结构选中后点击「存为复用模板」，后续从「复用模板」标签拖入实例。
4. 双击模板实例进入模板编辑，修改会同步到所有实例。
5. 点击右上角「导出提示词」，复制后发给 AI。

提示词只描述**要做什么结构**。颜色、字号、圆角、阴影等视觉决策留给具体实现。

## 快捷操作

| 操作 | 快捷键 |
| --- | --- |
| 撤销 / 重做 | `Ctrl+Z` / `Ctrl+Shift+Z` |
| 复制节点 | `Ctrl+D` |
| 删除节点 | `Delete` |
| 上移 / 下移 | `Alt+↑` / `Alt+↓` |
| 搜索组件 | `/` |
| 保存到本地 | `Ctrl+S` |
| 导出提示词 | `Ctrl+E` |

## 项目结构

```text
index.html                构建产物：完全内联、可直接部署的单文件应用
src/index.template.html   HTML 源码模板
styles.css                界面与线框渲染样式
js/catalog.js             元素目录、节点工厂、默认复用模板
js/prompt.js              英文结构提示词生成与模板引用分析
js/app.js                 画布、交互、历史、页面截图、ZIP 导出、持久化
build.mjs                 将 CSS / JS / favicon 内联进 index.html
server.mjs                零依赖本地静态服务器
```

数据默认保存在浏览器 `localStorage`，不会上传。换设备前可以在项目菜单中导出/导入项目 JSON。

## License

Apache-2.0
