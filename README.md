# 五色衣橱 · 五行穿搭衣柜

一个手机端优先的「五行穿搭衣柜」H5 应用：拍照或从相册上传衣物，自动识别品类、主色、辅色、五行属性、厚薄与适合温度；用户核对修改后存入个人衣柜；系统再根据日期五行、城市天气与现有衣物生成每日穿搭方案（贵人色主搭配 / 次吉色稳妥搭配 / 现有衣柜替代方案）。

- 在线体验（GitHub Pages 静态演示版）：<https://singi2016cn.github.io/wuxingchuandaiyigui/>
- 仓库：<https://github.com/singi2016cn/wuxingchuandaiyigui>

> 说明：GitHub Pages 只能托管静态页面，线上演示版启用了**浏览器端演示模式**（内置示例衣柜、五行规则与穿搭算法，数据保存在浏览器 `localStorage`，识别在浏览器内完成）。完整的服务端版本使用 Express + SQLite，可本地运行或自建部署。

---

## 功能特性

- **拍照 / 相册录入**：支持拍照、相册多选、拖拽上传、一次多张、客户端压缩、单张重新识别，识别失败可跳过自动识别、完全手动填写。
- **识别与确认识别结果**：识别品类、部位、主色、辅色、五行、材质、厚薄、温度范围；确认页可人工修改全部字段，并显示识别来源与把握度。
- **越用越准的修正学习**：保存时记录人工修改（`recognition_corrections`）；当最终五行与默认「颜色 → 五行」映射不一致时，学习为个人规则（`learned_rules`），下次识别同色衣物自动沿用。
- **衣柜管理**：按五行、部位、品类、颜色、季节、温度、状态筛选，名称搜索，编辑、删除、标记已穿；顶部展示上衣/下装/外套/内搭/鞋包数量与金木水火土分布。
- **每日穿搭**：根据日期五行 + 城市天气 + 衣柜自动生成三套方案，展示单品图、五行配色分、温度适配分、综合得分与推荐理由。
- **缺失部位与颜色提示**：提示缺少的部位（上衣、下装、外套、内搭、鞋、包、配饰），缺少贵人色上衣或次吉色下装时给出颜色提示，并优先用现有衣物生成替代方案，不接购买推荐。
- **日期五行管理**：内置 14 天官方日期表，管理员可手动新增、覆盖、恢复官方数据；表外日期用 12 日循环规则推算兜底（标注「规则推算」）。
- **天气**：接入 Open-Meteo 自动获取（内置 40+ 常见城市坐标），也可手动填写并覆盖；天气 API 不可用时提示手动填写。
- **移动端优先 + 全尺寸自适应**：手机端底部导航「今日穿搭 / 衣柜 / 拍照 / 我的」；平板（≥768px）自动加宽并多列；PC（≥1100px）切换为左侧悬浮导航栏、今日穿搭/识别确认/衣服详情/我的双栏布局，弹层改为居中对话框；大屏（≥1536px 宽 1440px、≥1920px 宽 1680px、≥2400px 宽 2040px、≥2800px 宽 2320px）逐级放大内容区与字号、衣柜网格扩展到 6/8/9 列、搭配单品图放大铺满，1920px 起识别确认与编辑表单改为双列卡片。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | React 19、React Router 7、Vite 8、TypeScript 5、lucide-react，自研 CSS 设计系统（无 UI 框架、无外部字体） |
| 后端 | Node.js（ESM）、Express 5、内置 `node:sqlite`、multer、sharp、lunar-javascript、cors |
| 测试 | Node.js 内置测试运行器（`node --test`） |
| 部署 | GitHub Actions + GitHub Pages |

## 快速开始

环境要求：Node.js 24+（推荐；`node:sqlite` 需要 Node 22.13+）、npm。

```bash
npm install

# 开发模式：后端 3001 + Vite 5173（/api 与 /uploads 代理到 3001）
npm run dev

# 生产模式：先构建前端，再由 3001 端口同时托管页面与 API
npm run build
npm start

# 运行自动化测试（19 项）
npm test
```

首次启动会在 `data/app.db` 初始化数据库，并自动载入 14 件示例衣柜、官方日期表与五行规则；上传图片保存在 `data/uploads/`，头像/照片等均不出本机。

### 环境变量

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `PORT` | 后端服务端口 | `3001` |
| `DATA_DIR` | SQLite 与上传文件目录 | `./data` |
| `VISION_API_BASE` | 可选：OpenAI 兼容视觉模型接口地址（如 `https://api.openai.com/v1`） | 空（不启用） |
| `VISION_API_KEY` | 可选：视觉模型 API Key | 空 |
| `VISION_MODEL` | 可选：视觉模型名称 | 空 |
| `VISION_TIMEOUT_MS` | 可选：视觉模型超时时间（毫秒） | `25000` |
| `VITE_DEMO` | 构建时设为 `1` 启用浏览器端演示模式（Pages 部署使用） | 空 |
| `VITE_BASE` | 构建时的静态资源基础路径（Pages 项目站点设为 `/<仓库名>/`） | `/` |

配置了 `VISION_API_BASE` / `VISION_API_KEY` / `VISION_MODEL` 后，识别会优先调用视觉模型判断品类、材质、厚薄、温度与颜色（五行仍由后台颜色规则表决定）；调用失败或未配置时回退到本地识别：**图片主色聚类分析（Lab 空间 k-means）+ 文件名品类/颜色/材质线索**。因此未配置视觉模型时，建议文件名包含品类与颜色线索（例如 `米白针织开衫.jpg`）；纯图片无法判断品类时会默认填「T恤 / 上衣」并提示手动修改。

## 目录结构

```
.
├── client/                  # 前端（React + Vite + TS）
│   ├── src/
│   │   ├── pages/           # 今日穿搭、拍照录入、识别确认、衣柜、衣服详情、我的、日期五行
│   │   ├── components/      # 表单、颜色选择、穿搭卡、天气弹层、底部导航等
│   │   ├── demo/            # 浏览器端演示模式（静态 Pages 用）：本地数据层、识别、天气、路由
│   │   ├── api.ts / context.tsx / utils.ts / types.ts / env.ts
│   │   └── index.css        # 整套设计系统样式
│   └── vite.config.ts
├── server/                  # 后端（Express + node:sqlite）
│   ├── index.js / app.js    # 启动入口与全部 API 路由
│   ├── lib/                 # 识别、图片分析、穿搭算法、日期五行、天气、SVG 插画等
│   ├── config/              # 可配置规则（颜色、每日规则、官方日期、品类、示例衣柜）
│   └── tests/               # 自动化测试（node --test）
├── .github/workflows/deploy-pages.yml   # 测试 + 构建 + 自动部署 GitHub Pages
├── data/                    # 运行时数据（SQLite 与上传图片，已忽略提交）
└── dist/                    # 构建产物（已忽略提交）
```

## 可配置规则（不写死在前端）

所有映射与规则均由后台配置提供，前端通过 `GET /api/config` 动态获取：

| 文件 | 内容 |
| --- | --- |
| `server/config/colors.json` | 五行主题色与全部颜色 → 五行映射（如米白/杏色归金，浅蓝/牛仔蓝归水，浅粉/淡紫/橙/红归火，咖/棕/卡其/驼归土，绿/青归木） |
| `server/config/daily-rules.json` | 每日五行颜色等级规则（best 贵人色 / secondary 次吉色 / peace 和平色 / consume 消耗色 / avoid 不宜色）与分数（100 / 80 / 50 / 20 / 0） |
| `server/config/element-dates.json` | 官方日期五行表（2026-12-21 ~ 2027-01-03，共 14 条） |
| `server/config/categories.json` | 品类分组、具体品类（含针织开衫）、部位映射、材质、厚薄、季节、标签与默认温度 |
| `server/config/demo-wardrobe.json` | 示例衣柜 14 件单品 |

日期五行优先级：**官方日期表 > 管理员手动维护 > 12 日循环推算兜底**；管理员可在「我的 → 日期五行管理」中新增、覆盖或恢复官方数据。

## 穿搭推荐算法

- **五行配色分**：按当日五行取各单品颜色等级分（贵人 100 / 次吉 80 / 和平 50 / 消耗 20 / 不宜 0）。
- **整套配色权重**：上衣 0.35、下装 0.25、外套 0.25、内搭 0.10、配饰 0.05；缺失外套时权重平分给上衣与下装（内搭、鞋包配饰缺失同理）。
- **温度适配分**：单品适温区间与当日最低/最高温差值 `gap`：`gap <= 0 → 100`，`<= 5 → 70`，`<= 11 → 40`，否则 `0`；整套用核心单品温度区间并集计算。
- **最终得分**：`五行配色分 × 0.7 + 温度适配分 × 0.3`。
- **三套方案**：
  1. 贵人色主搭配：贵人色上衣或外套 + 次吉/和平色下装 + 适合温度的外套 + 同色系鞋包；
  2. 次吉色稳妥搭配：次吉色单品主导，与方案一不重复；
  3. 现有衣柜替代方案：缺少理想颜色时用现有单品替代，并在理由中说明，不提示必须购买。
- 低温天会排除温度分为 0 的单品（如 3—16℃ 不会推荐薄短袖 T 恤作为外层）；每套方案均包含搭配说明与缺件提示。

## 接口清单

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/health` | 健康检查 |
| `GET` | `/api/config` | 前端配置（颜色映射、规则、品类、部位、权重等） |
| `GET` | `/api/rules`、`PUT /api/rules/:id` | 每日五行颜色规则查询与维护 |
| `POST` | `/api/clothing/recognize` | 上传识别（`multipart/form-data`，字段 `image`；`?mode=manual` 跳过自动识别） |
| `GET` / `DELETE` | `/api/clothing/drafts/:id` | 获取 / 取消识别草稿 |
| `POST` | `/api/clothing/drafts/:id/re-recognize` | 单张重新识别 |
| `GET` | `/api/clothing`、`/api/clothing/stats` | 衣柜列表（支持 `element`、`body_part`、`category`、`sub_category`、`color`、`season`、`temp`、`thickness`、`status`、`q`）与统计 |
| `POST` / `GET` / `PUT` / `DELETE` | `/api/clothing`、`/api/clothing/:id` | 衣物新增、详情、修改、删除（`DELETE /api/clothing` 清空衣柜） |
| `GET` | `/api/outfit/daily?date=&city=` | 每日穿搭（日期五行、颜色规则、天气、三套方案、缺失提示） |
| `GET` | `/api/outfit/records` | 最近穿搭记录 |
| `GET` / `POST` | `/api/element-date` | 日期五行查询与新增/覆盖 |
| `PUT` / `DELETE` | `/api/element-date/:id` | 修改 / 恢复官方（或移除表外覆盖） |
| `GET` | `/api/weather?city=&date=` | 获取天气（手动 > 缓存 > Open-Meteo） |
| `PUT` / `DELETE` | `/api/weather/manual` | 手动填写 / 清除手动天气 |
| `GET` / `PUT` | `/api/profile` | 个人资料（昵称、城市）与统计 |
| `GET` | `/api/corrections` | 最近的人工修正记录 |
| `POST` | `/api/demo/load` | 载入示例衣柜 |
| `GET` | `/api/garment-preview` | 生成衣物扁平插画 SVG 占位图 |

## 测试

```bash
npm test
```

`server/tests/` 下共 19 项测试，覆盖 9 条验收标准（米白针织开衫识别、人工修改保存与学习、五行筛选、2026-12-28 水日规则、3℃ 不推荐过薄短袖、缺少绿色上衣提示与替代、日期五行手动覆盖/恢复/推算、每套搭配有推荐理由、无理想单品仍生成替代方案），以及温度评分档位、整套温度并集、空衣柜、天气手动覆盖、接口参数校验等。

## GitHub Pages 自动部署

工作流：[`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)

- 推送到 `main` 或在 Actions 页面手动 `Run workflow` 时触发。
- 流程：`npm ci` → `npm test` → `npm run build`（`VITE_DEMO=1`、`VITE_BASE=/<仓库名>/`，启用浏览器端演示模式）→ 上传 `dist` → 部署到 GitHub Pages。
- 构建时自动生成 `404.html`（复制 `index.html`）以支持 SPA 深链访问。
- 演示模式说明：`client/src/demo/` 在浏览器内实现了与后端一致的接口形状、日期五行、规则、示例衣柜、天气（直接请求 Open-Meteo，手动天气优先）和识别（canvas 颜色聚类 + 文件名线索）；识别图片压缩为约 560px 的 data URL 存入 `localStorage`（键 `wx_demo_state_v1`），清除浏览器站点数据即可重置演示。本地常规构建（不设置 `VITE_DEMO`）仍走 Express API。

## 已知限制

- 未配置视觉模型时，品类识别依赖文件名线索，纯图片无法识别具体品类（会给出默认值并提示人工修改）；主色由图片像素聚类给出，复杂花色可能需人工微调。
- 第一版未实现：电商购买/商品推荐、社交分享、身材识别、多用户体系、品牌识别、自动生成穿搭海报。
- 推算兜底仅用于官方日期表与手动维护之外的日期，正式使用请以官方日期表/手动维护为准。
