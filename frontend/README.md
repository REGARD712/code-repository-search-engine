# Code Repository Search Engine — Frontend

代码仓库搜索引擎前端，运行在 `3000` 端口，页面采用深色 Hero 设计：

- 深色渐变 Hero、搜索框和推荐关键词；
- Hero 内提供「搜索仓库 / AI 问答」双模式，共用同一个大输入框；
- AI 问答支持标准问答与深度检索（Agent）两种子模式；
- 标准问答返回带 `[n]` 引用的答案和可点击来源，前端使用打字机效果展示；
- 结果总数与 Jieba 分词标签；
- 仓库结果卡片：仓库名、地址和 README；
- README 命中关键词红色高亮，并自动滚动到第一处命中；
- 每页 10 条，51 条结果展示为 6 页；
- 移动端单列布局。

![前端预览](preview.png)

## 运行

环境要求：Node.js 24.x、npm 11.x。

```powershell
cd frontend
npm install
npm start
```

打开：

```text
http://localhost:3000
```

默认后端地址：

```text
http://localhost/search
```

如后端地址不同，通过环境变量覆盖：

```powershell
$env:BACKEND_URL = "http://127.0.0.1/search"
$env:PORT = "3000"
npm start
```

问答代理地址默认从 `BACKEND_URL` 推导：

- `/api/ask` → `BACKEND_ASK_URL`，默认把 `/search` 换成 `/api/ask`；
- `/api/agent/ask` → `BACKEND_AGENT_URL`，默认把 `/search` 换成 `/api/agent/ask`。

后端端口不同时（例如 18080）：

```powershell
$env:BACKEND_URL = "http://127.0.0.1:18080/search"
$env:PORT = "3000"
npm start
```

也可以单独指定：

```powershell
$env:BACKEND_ASK_URL = "http://127.0.0.1:18080/api/ask"
$env:BACKEND_AGENT_URL = "http://127.0.0.1:18080/api/agent/ask"
```

## npm 缓存

`npm install` 默认使用：

```text
%LOCALAPPDATA%\npm-cache
```

本机当前为：

```text
C:\Users\27271\AppData\Local\npm-cache
```

`C:\JAVA\npm-cache` 是安装时临时指定的缓存目录，不属于项目，可以删除：

```powershell
Remove-Item "C:\JAVA\npm-cache" -Recurse -Force
```

删除缓存不会影响已安装的 `node_modules`。

## 功能

- 输入查询词后请求后端 `GET /search?query=...`；
- 服务端使用 `@node-rs/jieba` 对查询词执行结巴搜索引擎模式分词；
- 前端展示 `fullName`、`htmlUrl` 和 `readme`；
- README 中命中查询分词的文本使用红色高亮；
- 展示结果总数；
- 固定每页 10 条，客户端分页；
- 例如 51 条结果会展示 6 页：前 5 页每页 10 条，最后一页 1 条；
- 支持 URL 参数直接打开搜索页：

```text
http://localhost:3000/?query=数据结构
```

### AI 问答

Hero 内通过「搜索仓库 / AI 问答」切换模式，两种模式共用同一个大输入框：

| 模式 | 调用接口 | 返回内容 |
| --- | --- | --- |
| 标准问答 | `POST /api/ask` | 答案 + `sources` 结构化引用 |
| 深度检索 | `POST /api/agent/ask` | 模型自主调用检索工具后的答案，无结构化引用 |

- 切换模式时分别保留搜索词和问题草稿，并只渲染当前模式的主内容；
- 标准模式会先检索、再判断相关度，资料不足时直接展示拒答原因；
- 答案正文中的 `[n]` 会按 `sources[n-1].url` 渲染为可点击引用；
- 前端用打字机效果展示答案，但请求本身仍是一次完整响应，不使用 SSE；
- 示例问题 chips 可一键填入并提问。

## 结构

```text
frontend/
├── server.js          Node HTTP 服务，静态资源与后端代理、Jieba 分词
├── public/
│   ├── index.html     页面结构
│   ├── styles.css     页面样式
│   └── app.js         请求、分页、高亮和交互
├── package.json
└── README.md
```

## 请求链路

```text
浏览器
  -> GET http://localhost:3000/api/search?query=数据结构
  -> Node 服务执行 Jieba 分词
  -> GET http://localhost/search?query=数据结构
  -> 返回结果和分词 tokens
  -> 浏览器分页渲染并高亮 README
```

```text
浏览器
  -> POST http://localhost:3000/api/ask
  -> Node 服务转发到 http://localhost/api/ask
  -> Java 后端检索 README 并调用大模型
  -> 返回 { answered, answer, sources, reason }
  -> 浏览器打字机展示答案并渲染引用

浏览器
  -> POST http://localhost:3000/api/agent/ask
  -> Node 服务转发到 http://localhost/api/agent/ask
  -> 模型自主调用 searchRepos 工具
  -> 返回 { answer }
```

浏览器不直接请求 Java 服务，因此不需要额外配置 CORS。

## 分页规则

页面每页固定 10 条：

```text
总条数 51
总页数 ceil(51 / 10) = 6
第 1-5 页：每页 10 条
第 6 页：1 条
```

分页在浏览器端完成，切换页码不会重复请求后端。
