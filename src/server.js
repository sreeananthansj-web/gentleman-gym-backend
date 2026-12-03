import { createApp } from './app.js'
import { loadEnv } from './config/env.js'
import { createLogger } from './utils/logger.js'

const env = loadEnv()
const logger = createLogger(env.logLevel)
const app = createApp({ env, logger })

const server = app.listen(env.port, '0.0.0.0', () => {
  logger.info('Gentleman Gym API server listening', {
    host: '0.0.0.0',
    port: env.port,
    nodeEnv: env.nodeEnv,
  })
})

function shutdown(signal) {
  logger.info('Shutdown signal received', { signal })
  server.close((err) => {
    if (err) {
      logger.error('Error during HTTP server shutdown', { errorMessage: err.message })
      process.exit(1)
    }
    process.exit(0)
  })
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
