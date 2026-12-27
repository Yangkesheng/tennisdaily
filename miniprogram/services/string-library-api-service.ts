import { request } from './request'
import { TennisStringPage, TennisStringSelection } from '../models/tennis-string'
export const searchTennisStrings = (keyword: string, page = 1, brand = '', stringId = 0) => request<TennisStringPage>({
 url: '/api/string-library', data: { keyword, page, pageSize: 20, brand, ...(stringId ? { stringId } : {}) },
})
export const getTennisStringBrands = () => request<string[]>({ url: '/api/string-brands' })

export const getRecentTennisStrings = () => request<TennisStringSelection[]>({ url: '/api/string-library/recent' })
