import { Router } from 'express'

export function createHealthRouter() {
  const router = Router()

  router.get('/', (_req, res) => {
    res.set('Cache-Control', 'no-store')
    res.status(200).json({
      status: 'ok',
      service: 'gentleman-gym-api',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    })
  })

  return router
}
