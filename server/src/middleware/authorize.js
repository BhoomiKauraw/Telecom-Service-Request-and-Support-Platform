export function authorize(...allowedRoles) {
  return function authorizeRequest(request, response, next) {
    if (!request.user) {
      return response.status(401).json({
        status: 'error',
        message: 'Authentication required',
      })
    }

    if (!allowedRoles.includes(request.user.role)) {
      return response.status(403).json({
        status: 'error',
        message: 'You do not have permission to access this resource',
      })
    }

    return next()
  }
}