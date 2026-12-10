import { listActiveAgents } from '../services/agentService.js'

export async function listAgents(_request, response) {
  const agents = await listActiveAgents()
  return response.json({ status: 'success', agents })
}
