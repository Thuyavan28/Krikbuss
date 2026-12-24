// API functions and persistent gateways must publish to the same Redis channel.
export const channel = process.env.VITEST ? 'krik.test' : 'krik.demo.v1'
