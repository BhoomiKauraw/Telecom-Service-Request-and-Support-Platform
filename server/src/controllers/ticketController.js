import { createHttpError } from '../utils/auth.js'
import {
  addTicketComment,
  assignTicket,
  claimTicket,
  changeTicketStatus,
  createTicket,
  getTicketDetails,
  getTicketHistory,
  listTickets,
} from '../services/ticketService.js'
import {
  assignmentSchema,
  commentSchema,
  createTicketSchema,
  ticketIdSchema,
  ticketListQuerySchema,
  ticketStatusSchema,
} from '../validators/ticketValidator.js'

function parse(schema, value) {
  const result = schema.safeParse(value)
  if (!result.success) {
    const error = createHttpError(400, 'Request validation failed')
    error.validationErrors = result.error.issues.map(({ path, message }) => ({
      path,
      message,
    }))
    throw error
  }
  return result.data
}

function parseTicketId(request) {
  return parse(ticketIdSchema, request.params).id
}

export async function createTicketController(request, response) {
  const input = parse(createTicketSchema, request.body)
  const ticket = await createTicket(request.user, input)
  return response.status(201).json({ status: 'success', ticket })
}

export async function listTicketsController(request, response) {
  const filters = parse(ticketListQuerySchema, request.query)
  const result = await listTickets(request.user, filters)
  return response.json({ status: 'success', ...result })
}

export async function getTicketController(request, response) {
  const ticketId = parseTicketId(request)
  const ticket = await getTicketDetails(ticketId, request.user)
  return response.json({ status: 'success', ticket })
}

export async function assignTicketController(request, response) {
  const ticketId = parseTicketId(request)
  const { assignedAgentId } = parse(assignmentSchema, request.body)
  const ticket = await assignTicket(ticketId, request.user, assignedAgentId)
  return response.json({ status: 'success', ticket })
}

export async function claimTicketController(request, response) {
  const ticketId = parseTicketId(request)
  const ticket = await claimTicket(ticketId, request.user)
  return response.json({ status: 'success', ticket })
}

export async function changeTicketStatusController(request, response) {
  const ticketId = parseTicketId(request)
  const input = parse(ticketStatusSchema, request.body)
  const ticket = await changeTicketStatus(ticketId, request.user, input)
  return response.json({ status: 'success', ticket })
}

export async function addTicketCommentController(request, response) {
  const ticketId = parseTicketId(request)
  const input = parse(commentSchema, request.body)
  const comment = await addTicketComment(ticketId, request.user, input)
  return response.status(201).json({ status: 'success', comment })
}

export async function getTicketHistoryController(request, response) {
  const ticketId = parseTicketId(request)
  const history = await getTicketHistory(ticketId, request.user)
  return response.json({ status: 'success', history })
}
