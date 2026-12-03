import rateLimit from 'express-rate-limit'

export function createRateLimiters() {
  const standardConfig = {
    standardHeaders: true,
    legacyHeaders: false,
  }

  const apiLimiter = rateLimit({
    ...standardConfig,
    windowMs: 15 * 60 * 1000,
    max: 300,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests from this IP. Please try again later.',
      },
    },
  })

  const authLimiter = rateLimit({
    ...standardConfig,
    windowMs: 15 * 60 * 1000,
    max: 25,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please wait a few minutes and try again.',
      },
    },
  })

  const enquiryLimiter = rateLimit({
    ...standardConfig,
    windowMs: 60 * 60 * 1000,
    max: 15,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many enquiry submissions. Please call the gym or try again later.',
      },
    },
  })

  return { apiLimiter, authLimiter, enquiryLimiter }
}
