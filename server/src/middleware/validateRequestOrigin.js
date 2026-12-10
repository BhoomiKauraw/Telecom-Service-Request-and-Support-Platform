import { env } from '../config/env.js'
import { createHttpError } from '../utils/auth.js'

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS'])

export function validateRequestOrigin(request, _response, next) {
  if (safeMethods.has(request.method)) return next()

  const origin = request.get('origin')
  const fetchSite = request.get('sec-fetch-site')

  if ((origin && origin !== env.clientUrl) || fetchSite === 'cross-site') {
    return next(createHttpError(403, 'Request origin is not allowed'))
  }

  return next()
}