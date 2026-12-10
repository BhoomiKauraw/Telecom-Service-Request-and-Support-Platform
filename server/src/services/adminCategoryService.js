import { prisma } from '../config/prisma.js'
import { createHttpError } from '../utils/auth.js'

function pagination(page, pageSize, total) {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }
}

function mapCategoryConflict(error) {
  if (error?.code === 'P2002') {
    throw createHttpError(409, 'A category with this name already exists')
  }
  throw error
}

export async function listAdminCategories(filters) {
  const where = {
    ...(filters.isActive === undefined ? {} : { isActive: filters.isActive }),
    ...(filters.search
      ? { name: { contains: filters.search, mode: 'insensitive' } }
      : {}),
  }
  const skip = (filters.page - 1) * filters.pageSize
  const [total, categories] = await prisma.$transaction([
    prisma.category.count({ where }),
    prisma.category.findMany({
      where,
      skip,
      take: filters.pageSize,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        description: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { tickets: true } },
      },
    }),
  ])
  return {
    categories: categories.map(({ _count, ...category }) => ({
      ...category,
      ticketCount: _count.tickets,
    })),
    pagination: pagination(filters.page, filters.pageSize, total),
  }
}

export async function createAdminCategory(input) {
  try {
    return await prisma.category.create({
      data: input,
      select: {
        id: true,
        name: true,
        description: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    })
  } catch (error) {
    mapCategoryConflict(error)
  }
}

export async function updateAdminCategory(categoryId, input) {
  const current = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { id: true },
  })
  if (!current) throw createHttpError(404, 'Category not found')

  try {
    return await prisma.category.update({
      where: { id: categoryId },
      data: input,
      select: {
        id: true,
        name: true,
        description: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    })
  } catch (error) {
    mapCategoryConflict(error)
  }
}
