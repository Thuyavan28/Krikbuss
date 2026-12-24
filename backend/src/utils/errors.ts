export function fail(status: number, message: string): never {
  throw Object.assign(Error(message), { status })
}
