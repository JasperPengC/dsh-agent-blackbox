/** Shared finite vocabulary for local summaries and portable evidence. */
const TOOLS = new Set([
  'bash', 'shell', 'sh', 'terminal', 'exec_command', 'write_stdin', 'apply_patch',
  'read', 'read_file', 'write', 'write_file', 'edit', 'edit_file', 'multiedit',
  'glob', 'grep', 'search', 'list', 'ls', 'list_files', 'find_files',
  'webfetch', 'websearch', 'web_fetch', 'web_search', 'view_image', 'open_image',
  'task', 'taskoutput', 'taskstop', 'taskcreate', 'taskget', 'tasklist', 'taskupdate',
  'todowrite', 'todoread', 'notebookedit', 'notebookread', 'bashoutput', 'killshell',
  'askuserquestion', 'enterplanmode', 'exitplanmode', 'skill', 'toolsearch',
  'listmcpresources', 'readmcpresource', 'list_mcp_resources', 'read_mcp_resource',
  'list_mcp_resource_templates', 'request_user_input', 'update_plan',
  'spawn_agent', 'send_input', 'wait', 'close_agent', 'parallel',
])

const PROVIDERS = new Set([
  'openai', 'anthropic', 'deepseek', 'google', 'vertex', 'azure', 'bedrock',
  'openrouter', 'opencode', 'opencode-go', 'ollama', 'lmstudio', 'vllm',
  'groq', 'cerebras', 'together', 'fireworks', 'mistral', 'cohere', 'xai',
  'moonshot', 'minimax', 'qwen', 'dashscope', 'zai', 'zhipu', 'volcengine',
  'siliconflow', 'perplexity', 'huggingface', 'github-copilot', 'copilot',
])

const PROVIDER_ALIASES = new Map([
  ['azure-openai', 'azure'], ['azure_openai', 'azure'],
  ['google-vertex', 'vertex'], ['google_vertex', 'vertex'], ['vertexai', 'vertex'],
  ['google-generative-ai', 'google'], ['gemini', 'google'],
  ['amazon-bedrock', 'bedrock'], ['aws-bedrock', 'bedrock'],
  ['opencode_go', 'opencode-go'], ['open-code', 'opencode'],
  ['x-ai', 'xai'], ['z.ai', 'zai'], ['z-ai', 'zai'],
  ['together-ai', 'together'], ['fireworks-ai', 'fireworks'],
  ['lm-studio', 'lmstudio'], ['hugging-face', 'huggingface'],
])

const FAILURE_CODES = new Set([
  'RATE_LIMIT', 'RATE_LIMITED', 'RATE_LIMIT_EXCEEDED', 'TOO_MANY_REQUESTS',
  'INSUFFICIENT_QUOTA', 'QUOTA_EXCEEDED', 'RESOURCE_EXHAUSTED',
  'OVERLOADED', 'OVERLOADED_ERROR', 'SERVER_OVERLOADED', 'E_BUSY',
  'TIMEOUT', 'REQUEST_TIMEOUT', 'GATEWAY_TIMEOUT', 'API_TIMEOUT_ERROR',
  'NETWORK_ERROR', 'CONNECTION_ERROR', 'API_CONNECTION_ERROR',
  'AUTHENTICATION_ERROR', 'AUTHORIZATION_ERROR', 'UNAUTHORIZED', 'FORBIDDEN',
  'INVALID_API_KEY', 'PERMISSION_DENIED', 'PERMISSION_ERROR', 'E_DENIED',
  'INVALID_REQUEST', 'INVALID_REQUEST_ERROR', 'BAD_REQUEST', 'BAD_REQUEST_ERROR',
  'INVALID_ARGUMENT', 'INVALID_VALUE', 'UNSUPPORTED_VALUE',
  'CONTEXT_LENGTH_EXCEEDED', 'MAX_TOKENS_EXCEEDED', 'MODEL_NOT_FOUND',
  'NOT_FOUND', 'NOT_FOUND_ERROR', 'UNPROCESSABLE_ENTITY', 'CONFLICT',
  'SERVER_ERROR', 'INTERNAL_ERROR', 'INTERNAL_SERVER_ERROR', 'API_ERROR',
  'SERVICE_UNAVAILABLE', 'UNAVAILABLE', 'ABORTED', 'CANCELLED', 'CANCELED',
  'CONTENT_FILTER', 'CONTENT_FILTERED', 'CONTENT_POLICY_VIOLATION',
  'EACCES', 'EPERM', 'ENOENT', 'EEXIST', 'EBUSY', 'EPIPE', 'ENOSPC', 'EIO',
  'ECONNRESET', 'ECONNREFUSED', 'ECONNABORTED', 'ENOTFOUND', 'EAI_AGAIN',
  'ETIMEDOUT', 'ERR_CANCELED', 'ERR_ABORTED', 'ERR_NETWORK',
])

function textOf(value, uppercase = false) {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (!text) return undefined
  if (text.length > 64) return 'other'
  return uppercase ? text.toUpperCase() : text.toLowerCase()
}

export function normalizedTool(value) {
  const text = textOf(value)
  if (text === undefined) return undefined
  if (TOOLS.has(text)) return text
  for (const namespace of ['functions.', 'multi_tool_use.']) {
    if (text.startsWith(namespace) && TOOLS.has(text.slice(namespace.length))) return text.slice(namespace.length)
  }
  if (text === 'web.run') return 'web_search'
  return 'other'
}

export function normalizedProvider(value) {
  const text = textOf(value)
  if (text === undefined) return undefined
  const canonical = PROVIDER_ALIASES.get(text) ?? text
  return PROVIDERS.has(canonical) ? canonical : 'other'
}

export function normalizedFailureCode(value) {
  const text = textOf(value, true)
  if (text === undefined) return undefined
  // HTTP codes are a finite public vocabulary too.
  return FAILURE_CODES.has(text) || /^[1-5][0-9]{2}$/.test(text) ? text : 'other'
}

export function normalizedFailureStatus(value) {
  if (typeof value !== 'number') return undefined
  return Number.isSafeInteger(value) && value >= 100 && value <= 599 ? value : 'other'
}
