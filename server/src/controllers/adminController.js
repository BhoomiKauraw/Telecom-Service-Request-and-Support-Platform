import { createHttpError } from '../utils/auth.js'
import {
  createAdminAgent,
  getAdminAgent,
  listAdminAgents,
  setAdminAgentStatus,
} from '../services/adminAgentService.js'
import {
  createAdminCategory,
  listAdminCategories,
  updateAdminCategory,
} from '../services/adminCategoryService.js'
import { getAdminAnalytics } from '../services/adminAnalyticsService.js'
import { makeCsv, getAgentPerformanceReport, getTicketReport } from '../services/adminReportService.js'
import {
  getSlaOverview,
  getSlaReport,
  listSlaPolicies,
  updateSlaPolicy,
} from '../services/adminSlaService.js'
import {
  getAdminUser,
  listAdminUsers,
  setAdminUserStatus,
} from '../services/adminUserService.js'
import {
  adminAgentDetailQuerySchema,
  adminAgentsQuerySchema,
  adminCategoryQuerySchema,
  adminDateRangeQuerySchema,
  adminIdParamsSchema,
  adminUsersQuerySchema,
  categoryCreateSchema,
  categoryUpdateSchema,
  createAgentSchema,
  slaPolicyUpdateSchema,
  slaPriorityParamsSchema,
  userStatusSchema,
} from '../validators/adminValidator.js'

function parse(schema, value) {
  const result = schema.safeParse(value)
  if (!result.success) {
    const error = createHttpError(400, 'Request validation failed')
    error.validationErrors = result.error.issues.map(({ path, message }) => ({ path, message }))
    throw error
  }
  return result.data
}

function parseId(request) {
  return parse(adminIdParamsSchema, request.params).id
}

export async function listUsersController(request, response) {
  const filters = parse(adminUsersQuerySchema, request.query)
  return response.json({ status: 'success', ...(await listAdminUsers(filters)) })
}

export async function getUserController(request, response) {
  const id = parseId(request)
  const filters = parse(adminUsersQuerySchema.pick({ page: true, pageSize: true }), request.query)
  return response.json({ status: 'success', ...(await getAdminUser(id, filters)) })
}

export async function setUserStatusController(request, response) {
  const id = parseId(request)
  const { isActive } = parse(userStatusSchema, request.body)
  const user = await setAdminUserStatus(id, request.user, isActive)
  return response.json({ status: 'success', user })
}

export async function listAgentsController(request, response) {
  const filters = parse(adminAgentsQuerySchema, request.query)
  return response.json({ status: 'success', ...(await listAdminAgents(filters)) })
}

export async function getAgentController(request, response) {
  const id = parseId(request)
  const filters = parse(adminAgentDetailQuerySchema, request.query)
  return response.json({ status: 'success', ...(await getAdminAgent(id, filters)) })
}

export async function createAgentController(request, response) {
  const input = parse(createAgentSchema, request.body)
  const agent = await createAdminAgent(input)
  return response.status(201).json({ status: 'success', agent })
}

export async function setAgentStatusController(request, response) {
  const id = parseId(request)
  const { isActive } = parse(userStatusSchema, request.body)
  const agent = await setAdminAgentStatus(id, isActive)
  return response.json({ status: 'success', agent })
}

export async function listCategoriesAdminController(request, response) {
  const filters = parse(adminCategoryQuerySchema, request.query)
  return response.json({ status: 'success', ...(await listAdminCategories(filters)) })
}

export async function createCategoryController(request, response) {
  const input = parse(categoryCreateSchema, request.body)
  const category = await createAdminCategory(input)
  return response.status(201).json({ status: 'success', category })
}

export async function updateCategoryController(request, response) {
  const id = parseId(request)
  const input = parse(categoryUpdateSchema, request.body)
  const category = await updateAdminCategory(id, input)
  return response.json({ status: 'success', category })
}

export async function listSlaPoliciesController(_request, response) {
  const policies = await listSlaPolicies()
  return response.json({ status: 'success', policies })
}

export async function updateSlaPolicyController(request, response) {
  const { priority } = parse(slaPriorityParamsSchema, request.params)
  const input = parse(slaPolicyUpdateSchema, request.body)
  const policy = await updateSlaPolicy(priority, input)
  return response.json({ status: 'success', policy })
}

export async function slaOverviewController(_request, response) {
  const overview = await getSlaOverview()
  return response.json({ status: 'success', ...overview })
}

export async function analyticsController(request, response) {
  const filters = parse(adminDateRangeQuerySchema, request.query)
  const analytics = await getAdminAnalytics(filters)
  return response.json({ status: 'success', ...analytics })
}

function sendCsv(response, filename, report) {
  const csv = makeCsv(report.headers, report.rows)
  response
    .type('text/csv')
    .set('Content-Disposition', `attachment; filename="${filename}"`)
    .set('Cache-Control', 'no-store')
    .send(csv)
}

export async function ticketReportController(request, response) {
  const filters = parse(adminDateRangeQuerySchema, request.query)
  sendCsv(response, 'ticket-report.csv', await getTicketReport(filters))
}

export async function agentPerformanceReportController(request, response) {
  const filters = parse(adminDateRangeQuerySchema, request.query)
  sendCsv(response, 'agent-performance.csv', await getAgentPerformanceReport(filters))
}

export async function slaReportController(request, response) {
  const filters = parse(adminDateRangeQuerySchema, request.query)
  const report = await getSlaReport(filters)
  const headers = [
    'ticketNumber',
    'subject',
    'status',
    'priority',
    'createdAt',
    'firstResponseDueAt',
    'firstResponseAt',
    'responseMinutes',
    'responseBreached',
    'resolutionDueAt',
    'resolutionAt',
    'resolutionMinutes',
    'resolutionBreached',
  ]
  const rows = report.rows.map((row) => [
    row.ticket.ticketNumber,
    row.ticket.subject,
    row.ticket.status,
    row.priority,
    row.ticket.createdAt.toISOString(),
    row.firstResponseDueAt.toISOString(),
    row.firstResponseAt?.toISOString() || '',
    row.responseMinutes === null ? '' : Math.round(row.responseMinutes * 100) / 100,
    row.responseBreached,
    row.resolutionDueAt.toISOString(),
    row.resolutionAt?.toISOString() || '',
    row.resolutionMinutes === null ? '' : Math.round(row.resolutionMinutes * 100) / 100,
    row.resolutionBreached,
  ])
  sendCsv(response, 'sla-compliance.csv', { headers, rows })
}
