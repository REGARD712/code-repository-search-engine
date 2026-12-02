# 代码仓库搜索引擎

基于 Gitee 仓库 README 的代码仓库搜索引擎，提供「关键词 + 语义」混合检索和基于检索结果的 RAG 问答：

- 结巴分词 + 倒排索引，负责关键词词频召回；
- text2vec-base-chinese + FAISS，负责语义相似度召回；
- 两路 ID 取交集，最终按 AI 语义结果顺序返回仓库；
- Spring AI + 阿里云百炼 `qwen-plus`，基于召回的 README 生成带 `[n]` 引用的答案，资料不足时直接拒答；
- 同一套仓库检索工具通过 MCP Server 暴露给外部 MCP Client。

## 功能

- 按用户名同步 Gitee 用户仓库，用户没有仓库时回退到组织仓库；
- 自动翻页获取 Gitee 全量仓库，过滤私有仓库；
- 获取仓库 README，并批量写入 MySQL `repository` 表；
- 基于 Jieba `SEARCH` 模式构建倒排索引，分词后过滤中英文停用词；
- 查询时执行倒排召回与语义召回的交集检索；
- 提供 `GET /search` HTTP 接口，返回完整仓库数据；
- 提供 `POST /api/ask` 经典 RAG 问答，返回答案与结构化引用；
- 提供 `POST /api/ask/stream` SSE 流式问答；
- 提供 `POST /api/agent/ask` Agent 问答，模型可自主调用检索工具；
- 通过 MCP Server 暴露 `searchRepos` 检索工具；
- 支持控制台与滚动文件运行日志，记录 HTTP 请求和混合检索耗时；
- 提供运行在 3000 端口的前端服务，Hero 内支持「搜索仓库 / AI 问答」双模式；
- 提供图文仓库卡片、关键词搜索、分页、README 高亮和响应式布局；
- 提供 RAG 评测脚本，统计 Recall@5、引用准确率、拒答正确率和延迟；
- 包含产品需求文档、架构说明、RAG 实现文档、后端说明和 Python 向量服务说明。

## 软件架构

```text
                         ┌──────────────────────────┐
                         │         前端服务         │
                         │  127.0.0.1:3000          │
                         └───────┬──────────┬───────┘
                    GET /search  │          │ POST /api/ask
                                 │          │ POST /api/agent/ask
                                 ▼          ▼
┌─────────────────────────────────────────────────────────────────┐
│                   Spring Boot 3.5.8 / Java 17                   │
│                                                                 │
│  SearchController                    AskController              │
│        │                                  │                     │
│        ▼                                  ▼                     │
│  RepositoryIndexService            RepoRagService               │
│   ├── Jieba 分词 → 倒排召回         ├── RepoSearchClient          │
│   └── Python 语义服务 → 语义召回    ├── top1 < 阈值 → 直接拒答   │
│        │                            ├── MySQL 补全 README        │
│        ▼                            └── DashScope qwen-plus      │
│  两路 ID 取交集，按语义顺序返回              │                   │
│        │                                    ▼                   │
│        └────────────→ MySQL repository ←────┘                   │
│                                                                 │
│  RepoTools（searchRepos）──→ Agent 问答 / MCP Server            │
└──────────────────────────────┬──────────────────────────────────┘
                               │ HTTP
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                 Python 3.14 语义向量服务（8080）                │
│   text2vec-base-chinese → 768 维向量 → FAISS / numpy 余弦       │
└─────────────────────────────────────────────────────────────────┘
```

RAG 生成调用阿里云百炼 DashScope；MCP Client 通过 stdio 连接时需设置 `MCP_STDIO_ENABLED=true`。

## 目录结构

```text
code-repository-search-engine/
├── backend/                  Spring Boot 后端
│   ├── src/main/java/com/codeseek/
│   │   ├── controller/       GET /search
│   │   ├── gitee/            Gitee API 客户端
│   │   ├── repository/       仓库实体、Mapper、同步服务
│   │   ├── index/            倒排索引构建、分词、文件存储、混合检索
│   │   ├── semantic/         Python 语义检索客户端
│   │   └── rag/              RAG 问答、Agent 工具、MCP Server 配置
│   ├── src/main/resources/
│   │   ├── application.yml
│   │   ├── mapper/           MyBatis XML
│   │   ├── db/schema.sql     MySQL 建表脚本
│   │   ├── db/repository.sql 1000 条种子数据
│   │   └── log/              logback 配置
│   └── README.md             后端详细文档
├── python/                   文档向量预计算与语义检索服务
│   ├── build_repository_vectors.py
│   ├── serve_repository_vectors.py
│   ├── query_repository_vectors.py
│   └── README.md
├── frontend/                 搜索 + 问答前端服务（3000 端口）
├── eval/                     RAG 评测脚本与样本
├── docs/                     架构、RAG 实现和面试文档
├── prd/                      产品需求文档
├── ui/                       静态 HTML/CSS 原型
├── README.en.md              English README
└── README.md
```

## 环境要求

| 组件 | 版本/说明 |
|---|---|
| JDK | 17 |
| Spring Boot | 3.5.8 |
| Spring AI | 1.1.2；Spring AI Alibaba 1.1.2.0 |
| Maven | 3.8.1（使用项目自带 Wrapper） |
| MySQL | 8.x，数据库 `search_engine` |
| Python | 3.14.0，当前环境 `C:\JAVA\Python314\python.exe` |
| Node.js | 24.x，用于 frontend 服务 |
| npm | 11.x，安装 `@node-rs/jieba` |
| 向量模型 | 本地 `text2vec-base-chinese`，输出 768 维向量 |
| 生成模型 | 阿里云百炼 `qwen-plus`，`DASHSCOPE_API_KEY` 必须非空，否则应用无法启动 |
| 向量索引 | FAISS `IndexFlatIP`，不可用时退化为 numpy 余弦检索 |

Python 依赖：

```powershell
cd python
python -m pip install -r requirements.txt
python -m pip install -r requirements-optional.txt   # 可选：faiss-cpu 等加速依赖
```

## 数据库

先执行 [schema.sql](backend/src/main/resources/db/schema.sql) 创建数据库和 `repository` 表。

[repository.sql](backend/src/main/resources/db/repository.sql) 包含 1000 条种子数据，会先 `DROP TABLE` 再重建，适合本地快速验证：

```powershell
cmd /c "mysql -u root -p search_engine < backend\src\main\resources\db\repository.sql"
```

数据库账号密码通过环境变量提供，不写入代码：

```powershell
$env:MYSQL_USERNAME = "root"
$env:MYSQL_PASSWORD = "你的 MySQL root 密码"
```

如果需要重建仓库数据，可调用 `RepositorySyncService.syncRepositories(username)`，或通过原有测试和调试入口触发同步。

## 构建与启动

### 1. 构建 Python 向量索引

```powershell
cd python
$env:PYTHONNOUSERSITE = "1"
$env:MYSQL_PASSWORD = "你的 MySQL root 密码"
C:\JAVA\Python314\python.exe build_repository_vectors.py
```

默认输出到 `C:\JAVA\search_engine`：

```text
repository_ids.npy
repository_vectors.npy
repository_faiss.index
repository_index_meta.json
```

### 2. 启动 Python 语义服务

```powershell
cd python
$env:PYTHONNOUSERSITE = "1"
$env:MYSQL_PASSWORD = "你的 MySQL root 密码"
C:\JAVA\Python314\python.exe serve_repository_vectors.py --host 127.0.0.1 --port 8080
```

语义服务接口：

```text
GET http://127.0.0.1:8080/search?q=大模型&topK=10
GET http://127.0.0.1:8080/health
```

### 3. 构建并启动 Java 服务

```powershell
cd backend
$env:MYSQL_USERNAME = "root"
$env:MYSQL_PASSWORD = "你的 MySQL root 密码"
$env:DASHSCOPE_API_KEY = "你的百炼 API Key"

.\mvnw.cmd -DskipTests package
& "$env:JAVA_HOME\bin\java.exe" -jar target\code-repository-search-engine-0.0.1-SNAPSHOT.jar
```

`DASHSCOPE_API_KEY` 必须是非空值，否则 Spring AI DashScope 自动配置会阻止应用启动。只做搜索联调时可以填任意占位值，但 RAG 问答调用会因鉴权失败返回错误。

服务端接口默认端口：

```text
http://127.0.0.1:80
```

Windows 下监听 80 端口可能需要管理员权限。

## 搜索接口

### 请求

```http
GET /search
Content-Type: application/json

{
  "query": "大模型"
}
```

也支持查询参数：

```text
GET /search?query=大模型
```

### 响应

```json
[
  {
    "id": 10000025,
    "fullName": "rae-gard712/large-model",
    "htmlUrl": "https://gitee.com/rae-gard712/large-model.git",
    "readme": "# largeModel\n...",
    "repositoryId": 50953942
  }
]
```

响应说明：

- 返回 `Repository` 数组，单次最多 1000 条；
- 倒排索引和语义索引取交集；
- 返回顺序遵循 AI 语义检索结果；
- 查询为空或无交集结果时返回 `[]`；
- Python 语义服务不可用时，Java 会降级为倒排索引结果。

## RAG 问答接口

后端提供三种问答方式，均依赖 Python 语义服务和有效的 `DASHSCOPE_API_KEY`。

### 经典 RAG

```http
POST /api/ask
Content-Type: application/json

{"question":"有没有适合新手的 Python 学习项目？"}
```

响应：

```json
{
  "answered": true,
  "answer": "推荐 Python-100-Days [1] ...",
  "sources": [
    {
      "index": 1,
      "repoId": 10000026,
      "fullName": "guo_zhenyuBrice/Python-100-Days",
      "url": "https://gitee.com/guo_zhenyuBrice/Python-100-Days.git",
      "stars": null,
      "lang": null,
      "score": 0.598
    }
  ],
  "reason": null
}
```

- `rag.top-k` 默认 5；
- 先用 top1 分数与 `rag.min-score` 比较，低于阈值直接拒答，不调用模型；
- 命中后把 README 截断到 `rag.readme-max-chars`，按 `[1]...[n]` 编号注入上下文；
- `sources` 与正文中的 `[n]` 一一对应；
- Python 服务或 MySQL README 补全失败时自动降级，不会让问答接口返回 500。

拒答响应：

```json
{"answered":false,"answer":null,"sources":[],"reason":"没有找到足够相关的仓库"}
```

### SSE 流式

```http
POST /api/ask/stream
Content-Type: application/json

{"question":"..."}
```

返回 `text/event-stream`，只输出答案文本，不包含结构化 `sources`；检索不足时只输出一行拒答原因。

### Agent 问答

```http
POST /api/agent/ask
Content-Type: application/json

{"question":"帮我找几个适合练手的 Spring Boot 项目，并说明原因"}
```

响应：

```json
{"answer":"..."}
```

模型可自主调用 `searchRepos` 工具并调整关键词多次检索。该接口不经过 `rag.min-score` 阈值，是否回答由模型决定。

### MCP Server

`RepoTools.searchRepos` 同时注册为 MCP 工具。默认关闭 stdio，避免影响 Web 服务；需要挂载到 Claude Desktop 等客户端时：

```powershell
$env:MCP_STDIO_ENABLED = "true"
```

随后按 MCP Client 的要求以 stdio 方式启动后端进程。工具名为 `searchRepos`，参数为 `query` 和可选的 `topK`（1-10，默认 5）。

## RAG 配置

```yaml
spring:
  ai:
    dashscope:
      api-key: ${DASHSCOPE_API_KEY:}
      chat:
        options:
          model: ${DASHSCOPE_CHAT_MODEL:qwen-plus}
          temperature: 0.2
    mcp:
      server:
        stdio: ${MCP_STDIO_ENABLED:false}
        name: code-repo-search-mcp
        version: 1.0.0

rag:
  top-k: ${RAG_TOP_K:5}
  min-score: ${RAG_MIN_SCORE:0.45}
  readme-max-chars: ${RAG_README_MAX_CHARS:1200}
  python-search-url: ${RAG_PYTHON_SEARCH_URL:http://127.0.0.1:8080}
```

- `rag.top-k`：单次检索返回的仓库数，内部限幅 1-20；
- `rag.min-score`：拒答阈值，默认 `0.45` 是按当前索引实测调优的结果，换数据集后应重新评测；
- `rag.readme-max-chars`：单篇 README 注入上下文的最大字符数；
- `rag.python-search-url`：RAG 检索复用的 Python 语义服务地址，默认与语义检索地址一致。

## RAG 评测

评测集包含 20 条问题，其中 17 条标注相关仓库，3 条验证拒答。脚本逐条调用 `/api/ask`，统计：

- `Recall@5`：返回 sources 覆盖人工标注相关仓库的比例；
- 引用准确率：答案中每个 `[n]` 指向的仓库是否在标注集合内；
- 拒答正确率：无答案样本是否正确拒答；
- P50 / P95 端到端延迟。

```powershell
cd eval
python -m pip install requests
$env:ASK_API = "http://127.0.0.1:80/api/ask"
python evaluate.py
```

后端不在 80 端口时修改 `ASK_API` 即可。当前评测标签是按仓库名人工推断的，指标主要用于比较阈值和版本，不是严格的 golden benchmark。详细实测记录见 [RAG 实现文档](docs/rag-qa-implementation.md)。

## 混合检索配置

[application.yml](backend/src/main/resources/application.yml)：

```yaml
server:
  port: 80

repository:
  index:
    path: ${REPOSITORY_INDEX_PATH:./data/repository-index.bin}
  semantic-search:
    base-url: ${SEMANTIC_SEARCH_BASE_URL:http://127.0.0.1:8080}
```

Python 服务地址可以通过环境变量覆盖：

```powershell
$env:SEMANTIC_SEARCH_BASE_URL = "http://127.0.0.1:8080"
```

## 运行日志

后端使用 Logback 同时输出控制台和滚动文件日志，默认位置：

```text
backend/logs/backend.log
```

滚动策略：

- 单文件最大 50MB；
- 按天和文件大小切分；
- 历史文件保留 30 天；
- 日志总量上限 2GB；
- 历史文件使用 `.log.gz` 压缩。

日志目录可通过环境变量覆盖：

```powershell
$env:LOG_PATH = "C:\JAVA\logs\code-repository-search-engine"
```

记录内容包括：

- HTTP 方法、路径、查询参数、响应状态、耗时和客户端 IP；
- 搜索关键词、倒排候选数、语义候选数、交集返回数量和搜索耗时；
- RAG 召回数量、topScore、拒答原因和生成耗时；
- Python 语义服务调用耗时、失败原因和降级日志；
- 倒排索引加载、重建和服务启动信息。

请求日志不会记录请求体，避免 README 文本进入日志。`logs/` 已加入 `.gitignore`，不会提交到仓库。

## 前端服务

[frontend](frontend/README.md) 是运行在 3000 端口的 Node 服务，采用深色 Hero 设计：

- Hero 内通过「搜索仓库 / AI 问答」切换模式，两种模式共用同一个大输入框；
- 搜索模式：结果分页、结果总数、Jieba 分词标签和 README 关键词红色高亮；
- 问答模式：标准问答返回带 `[n]` 引用的答案和可点击来源，深度检索由模型自主调用工具；
- 标准问答使用 `/api/ask` 完整响应 + 前端打字机效果，不使用 SSE；
- 模式与输入草稿分别保留，URL 在 `?query=...` 与 `?mode=ask` 之间切换。

![前端预览](frontend/preview.png)

```powershell
cd frontend
npm install
$env:BACKEND_URL = "http://127.0.0.1:80/search"
npm start
```

打开：

```text
http://localhost:3000
```

默认从后端读取：

```text
http://localhost/search?query=...
```

前端服务使用 `@node-rs/jieba` 对查询词分词，并通过同源代理访问 Java 后端，避免浏览器跨域问题：

| 前端路径 | 后端接口 |
| --- | --- |
| `GET /api/search` | `GET /search` |
| `POST /api/ask` | `POST /api/ask` |
| `POST /api/agent/ask` | `POST /api/agent/ask` |

问答代理默认从 `BACKEND_URL` 推导；后端端口不同（例如 18080）时：

```powershell
$env:BACKEND_URL = "http://127.0.0.1:18080/search"
npm start
```

也可以单独覆盖：

```powershell
$env:BACKEND_ASK_URL = "http://127.0.0.1:18080/api/ask"
$env:BACKEND_AGENT_URL = "http://127.0.0.1:18080/api/agent/ask"
```

启动顺序：Python 语义服务（8080）→ Java 后端（80）→ 前端（3000）。RAG 问答还需要有效的 `DASHSCOPE_API_KEY`。

### npm 缓存

`npm install` 默认使用：

```text
%LOCALAPPDATA%\npm-cache
```

本机当前为：

```text
C:\Users\27271\AppData\Local\npm-cache
```

`C:\JAVA\npm-cache` 只是安装依赖时临时指定的缓存目录，不属于项目，可以安全删除：

```powershell
Remove-Item "C:\JAVA\npm-cache" -Recurse -Force
```

删除缓存不会影响 `frontend/node_modules`；重新安装时 npm 会按当前配置重新生成缓存。

详细说明见 [frontend/README.md](frontend/README.md)。

## UI 原型

直接用浏览器打开：

```text
ui/index.html
```

包含首页、搜索结果页、图文仓库卡片、分页和响应式布局。详细说明见 [ui/README.md](ui/README.md)。

## 测试

```powershell
cd backend
$env:MYSQL_USERNAME = "root"
$env:MYSQL_PASSWORD = "你的 MySQL root 密码"
$env:DASHSCOPE_API_KEY = "test-key"
.\mvnw.cmd test
```

测试上下文也会加载 DashScope 自动配置，因此 `DASHSCOPE_API_KEY` 需要非空；只跑测试时可用 `test-key` 占位。

如果运行环境限制 JVM 自附加：

```powershell
.\mvnw.cmd test "-DargLine=-Djdk.attach.allowAttachSelf=true"
```

数据库测试使用真实 MySQL 并通过 `@Transactional` 回滚；Gitee 实际接口测试需要网络。

## 文档

- [PRD：代码仓库搜索引擎](prd/代码仓库搜索引擎-PRD-v1.0.md)
- [架构总览](docs/architecture-overview.md)
- [RAG 问答实现与实测](docs/rag-qa-implementation.md)
- [后端详细说明](backend/README.md)
- [Python 向量服务说明](python/README.md)
- [前端服务说明](frontend/README.md)
- [UI 原型说明](ui/README.md)
- [面试问答](docs/interview-qa.md)
- [面试讲解稿](docs/interview-walkthrough.md)

## 注意事项

- `MYSQL_PASSWORD`、`GITEE_ACCESS_TOKEN`、`DASHSCOPE_API_KEY` 等敏感信息通过环境变量提供，不要提交到仓库。
- `.idea/` 已加入 `.gitignore`，避免 IDE 运行配置中的本地密码被提交。
- Java 默认端口 80，Python 默认端口 8080，前端默认端口 3000，三个服务需要分别启动。
- 中英文停用词维护在 `C:\JAVA\search_engine\stopwords.txt`，修改后需要重启并重建倒排索引。
- 倒排索引文件 `backend/data/repository-index.bin` 属于运行时数据，不提交到仓库。
- 仓库向量和 FAISS 索引默认生成到 `C:\JAVA\search_engine`，属于本地离线产物。
- RAG 的 `rag.min-score` 与索引数据强相关，默认 `0.45` 只是当前索引的实测值；更换数据后应重新运行 `eval/evaluate.py` 调整。
- MCP stdio 默认关闭，避免影响 Web 服务；需要外部 MCP Client 接入时再设置 `MCP_STDIO_ENABLED=true`。
- 评测集标签是按仓库名人工推断的，指标适合横向比较，不应当作严格的黄金评测集。

## License

[MIT](LICENSE)
