export function adminQuery(values) {
  return new URLSearchParams(
    Object.fromEntries(
      Object.entries(values).filter(([, value]) => value !== '' && value !== undefined),
    ),
  ).toString()
}

export function accountStatus(isActive) {
  return isActive ? 'Active' : 'Inactive'
}
