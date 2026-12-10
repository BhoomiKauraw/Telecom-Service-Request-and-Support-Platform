import { listActiveCategories } from '../services/categoryService.js'

export async function listCategories(_request, response) {
  const categories = await listActiveCategories()
  return response.json({ status: 'success', categories })
}
