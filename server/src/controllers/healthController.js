export function getHealth(_request, response) {
  response.json({
    status: 'ok',
    message: 'Telecom Support API is running',
    timestamp: new Date().toISOString(),
  })
}