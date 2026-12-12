const REDACTED = '[redacted]'

const SENSITIVE_KEYS = new Set([
  'access-token',
  'token',
  'sign',
  'appid',
  'authorization',
  'password',
])

const URL_PARAM_PATTERN = /([?&])(access-token|token|sign|appid|password)=[^&]*/g
const BARE_PARAM_PATTERN = /(access-token|token|sign|appid|password)=[^\s&]+/g

export function scrubText(text) {
  const source = String(text ?? '')
  return source
    .replace(URL_PARAM_PATTERN, '$1$2=[redacted]')
    .replace(BARE_PARAM_PATTERN, '$1=[redacted]')
}

export function redactValue(value) {
  if (Array.isArray(value)) return value.map(redactValue)
  if (value === null || !(value instanceof Object)) return value
  const output = {}
  for (const [key, item] of Object.entries(value)) {
    output[key] = SENSITIVE_KEYS.has(key) ? REDACTED : redactValue(item)
  }
  return output
}
