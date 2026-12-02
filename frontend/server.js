const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { URL } = require('node:url');
const { Jieba } = require('@node-rs/jieba');
const { dict } = require('@node-rs/jieba/dict');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost/search';
const BACKEND_ASK_URL = process.env.BACKEND_ASK_URL || deriveBackendUrl('/api/ask');
const BACKEND_AGENT_URL = process.env.BACKEND_AGENT_URL || deriveBackendUrl('/api/agent/ask');
const BACKEND_TIMEOUT_MS = Number(process.env.BACKEND_TIMEOUT_MS || 60000);
const ASK_TIMEOUT_MS = Number(process.env.ASK_TIMEOUT_MS || 120000);
const MAX_ASK_BODY_BYTES = 8192;
const PUBLIC_DIR = path.join(__dirname, 'public');

const jieba = Jieba.withDict(dict);

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function deriveBackendUrl(pathname) {
  try {
    return new URL(pathname, BACKEND_URL).toString();
  } catch {
    return `http://localhost${pathname}`;
  }
}

function sendJson(response, statusCode, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(body);
}

function segmentQuery(query) {
  return [...new Set(
    jieba.cutForSearch(query, true)
      .map((token) => token.trim())
      .filter((token) => token.length > 0),
  )];
}

async function searchBackend(query) {
  const target = new URL(BACKEND_URL);
  target.searchParams.set('query', query);

  const response = await fetch(target, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
  });
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`后端返回 HTTP ${response.status}: ${text.slice(0, 300)}`);
  }

  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error('后端响应不是合法 JSON');
  }

  if (!Array.isArray(payload)) {
    throw new Error('后端响应格式错误：期望数组');
  }
  return payload;
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_ASK_BODY_BYTES) {
      const error = new Error('请求体不能超过 8 KB');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    const error = new Error('请求体不能为空');
    error.statusCode = 400;
    throw error;
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('请求体不是合法 JSON');
    error.statusCode = 400;
    throw error;
  }
}

async function postBackendJson(targetUrl, payload) {
  const response = await fetch(targetUrl, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(ASK_TIMEOUT_MS),
  });
  const text = await response.text();

  let body;
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`后端响应不是合法 JSON（HTTP ${response.status}）`);
  }
  return { response, body };
}

async function handleAsk(request, response, targetUrl) {
  let payload;
  try {
    payload = await readJsonBody(request);
  } catch (error) {
    sendJson(response, error.statusCode || 400, { message: error.message });
    return;
  }

  const question = payload && typeof payload === 'object' && typeof payload.question === 'string'
    ? payload.question.trim()
    : '';
  if (!question) {
    sendJson(response, 400, { message: '请输入问题' });
    return;
  }
  if (question.length > 200) {
    sendJson(response, 400, { message: '问题不能超过 200 个字符' });
    return;
  }

  const startedAt = Date.now();
  try {
    const { response: upstream, body } = await postBackendJson(targetUrl, { question });
    if (!upstream.ok) {
      console.error(`[ask] ${question.slice(0, 40)}: 后端 HTTP ${upstream.status}`);
      sendJson(response, upstream.status >= 500 ? 502 : upstream.status, {
        message: body.message || body.error || `问答服务返回 HTTP ${upstream.status}`,
      });
      return;
    }
    console.log(`[ask] ${question.slice(0, 40)}: ${Date.now() - startedAt}ms`);
    sendJson(response, 200, body);
  } catch (error) {
    console.error(`[ask] ${question.slice(0, 40)}: ${error.message}`);
    sendJson(response, 502, {
      message: error.name === 'TimeoutError'
        ? '问答服务响应超时'
        : `问答失败：${error.message}`,
    });
  }
}

async function handleSearch(requestUrl, response) {
  const query = (requestUrl.searchParams.get('query') || '').trim();
  if (!query) {
    sendJson(response, 400, { message: '请输入查询关键词' });
    return;
  }
  if (query.length > 200) {
    sendJson(response, 400, { message: '查询关键词不能超过 200 个字符' });
    return;
  }

  const startedAt = Date.now();
  try {
    const results = await searchBackend(query);
    const tokens = segmentQuery(query);
    sendJson(response, 200, {
      query,
      tokens,
      total: results.length,
      elapsedMs: Date.now() - startedAt,
      results,
    });
  } catch (error) {
    console.error(`[search] ${query}: ${error.message}`);
    sendJson(response, 502, {
      message: error.name === 'TimeoutError'
        ? '后端请求超时'
        : `搜索失败：${error.message}`,
    });
  }
}

async function serveStatic(requestUrl, response) {
  if (requestUrl.pathname === '/favicon.ico') {
    response.writeHead(204);
    response.end();
    return;
  }

  let relativePath;
  try {
    relativePath = decodeURIComponent(requestUrl.pathname);
  } catch {
    response.writeHead(400);
    response.end('Bad Request');
    return;
  }

  if (relativePath === '/') {
    relativePath = '/index.html';
  }

  const filePath = path.resolve(PUBLIC_DIR, `.${relativePath}`);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    response.writeHead(403);
    response.end('Forbidden');
    return;
  }

  try {
    const content = await fs.readFile(filePath);
    response.writeHead(200, {
      'Content-Type': CONTENT_TYPES[path.extname(filePath).toLowerCase()]
        || 'application/octet-stream',
      'Content-Length': content.length,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(content);
  } catch (error) {
    if (error.code === 'ENOENT') {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not Found');
      return;
    }
    console.error(`[static] ${requestUrl.pathname}: ${error.message}`);
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Internal Server Error');
  }
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(
    request.url,
    `http://${request.headers.host || `${HOST}:${PORT}`}`,
  );

  try {
    const askTarget = requestUrl.pathname === '/api/ask'
      ? BACKEND_ASK_URL
      : requestUrl.pathname === '/api/agent/ask' ? BACKEND_AGENT_URL : null;

    if (askTarget) {
      if (request.method !== 'POST') {
        response.writeHead(405, { Allow: 'POST' });
        response.end('Method Not Allowed');
        return;
      }
      await handleAsk(request, response, askTarget);
      return;
    }

    if (request.method !== 'GET') {
      response.writeHead(405, { Allow: 'GET' });
      response.end('Method Not Allowed');
      return;
    }

    if (requestUrl.pathname === '/api/search') {
      await handleSearch(requestUrl, response);
      return;
    }

    if (requestUrl.pathname === '/api/health') {
      sendJson(response, 200, {
        status: 'ok',
        port: PORT,
        backend: BACKEND_URL,
        askBackend: BACKEND_ASK_URL,
        agentBackend: BACKEND_AGENT_URL,
        jieba: 'node-rs',
      });
      return;
    }

    await serveStatic(requestUrl, response);
  } catch (error) {
    console.error(`[request] ${request.method} ${request.url}: ${error.stack}`);
    if (!response.headersSent) {
      sendJson(response, 500, { message: '服务内部错误' });
    } else {
      response.end();
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Frontend server: http://${HOST}:${PORT}`);
  console.log(`Backend URL: ${BACKEND_URL}`);
});

process.on('SIGINT', () => {
  server.close(() => process.exit(0));
});
