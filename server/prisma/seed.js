import { prisma } from '../src/config/prisma.js'

const categories = [
  {
    name: 'Network Connectivity',
    description: 'Problems connecting to the mobile or broadband network.',
  },
  { name: 'Call Drops', description: 'Dropped or interrupted voice calls.' },
  { name: 'Slow Internet', description: 'Slow or inconsistent internet speeds.' },
  { name: 'SIM Activation', description: 'SIM card activation and provisioning.' },
  { name: 'Billing Issues', description: 'Questions or problems with billing.' },
  { name: 'Other', description: 'Support requests that do not fit another category.' },
]

try {
  await prisma.category.createMany({
    data: categories,
    skipDuplicates: true,
  })
  console.log(`Seeded ${categories.length} default categories.`)
} finally {
  await prisma.$disconnect()
}