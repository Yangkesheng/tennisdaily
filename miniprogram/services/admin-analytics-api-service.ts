import { request } from './request'

export interface AdminAnalyticsDay {
  date: string
  newUsers: number
  newSessions: number
  newRackets: number
  newStringingRecords: number
  newShoes: number
  dailyActiveUsers: number | null
  activeUsers: number
  unregisteredOpeners: number
  cumulativeUsers: number
}

export interface AdminAnalyticsResult {
  startDate: string
  endDate: string
  timeZone: string
  generatedAt: string
  totalUsers: number
  usersAtStart: number
  usersAtEnd: number
  unregisteredOpeners: number
  days: AdminAnalyticsDay[]
}

export const getAdminAnalyticsFromApi = (startDate: string, endDate: string): Promise<AdminAnalyticsResult> => {
  return request<AdminAnalyticsResult>({
    url: `/api/admin/analytics/daily?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
  })
}
