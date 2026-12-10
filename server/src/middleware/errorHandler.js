export function errorHandler(error, _request, response, _next) {
  const statusCode = error.statusCode || error.status || 500

  response.status(statusCode).json({
    status: 'error',
    message: statusCode === 500 ? 'An unexpected error occurred' : error.message,
    ...(error.validationErrors ? { errors: error.validationErrors } : {}),
  })
}