import dotenv from 'dotenv'

dotenv.config()

const configuredClientUrl = process.env.CLIENT_URL || 'http://localhost:5173'

export const env = {
  port: Number(process.env.PORT) || 5000,
  clientUrl: new URL(configuredClientUrl).origin,
  jwtSecret: process.env.JWT_SECRET?.trim(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  nodeEnv: process.env.NODE_ENV || 'development',
}