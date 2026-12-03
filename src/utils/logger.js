const SENSITIVE_KEY_PATTERN =
  /pass(word)?|token|secret|authorization|cookie|api[-_]?key|service_role|jwt/i

export function redactObject(value, depth = 0) {
  if (value === null || value === undefined) return value
  if (depth > 4) return '[TRUNCATED]'
  if (typeof value === 'string') {
    if (/^Bearer\s+/i.test(value)) return 'Bearer [REDACTED]'
    return value
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactObject(item, depth + 1))
  }
  if (typeof value === 'object') {
    const out = {}
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]'
      } else {
        out[key] = redactObject(val, depth + 1)
      }
    }
    return out
  }
  return value
}

export function createLogger(level = 'info') {
  const levels = { error: 0, warn: 1, info: 2, debug: 3 }
  const threshold = levels[level] ?? levels.info

  function write(msgLevel, message, meta = undefined) {
    if ((levels[msgLevel] ?? levels.info) > threshold) return
    const entry = {
      ts: new Date().toISOString(),
      level: msgLevel,
      message,
      ...(meta ? { meta: redactObject(meta) } : {}),
    }
    const line = JSON.stringify(entry)
    if (msgLevel === 'error') console.error(line)
    else if (msgLevel === 'warn') console.warn(line)
    else console.log(line)
  }

  return {
    error: (message, meta) => write('error', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    info: (message, meta) => write('info', message, meta),
    debug: (message, meta) => write('debug', message, meta),
  }
}
