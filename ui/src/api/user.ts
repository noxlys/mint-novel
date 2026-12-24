import { request } from './client'

export interface UserInfo {
  id: number
  userId: number
  nickname: string
  name: string
  wordLevel: string
  level: string
  avatar: string
}

interface RawUserInfo {
  id?: number
  userId?: number
  user_id?: number
  nickname?: string
  name?: string
  wordLevel?: string
  wordsLevel?: string
  word_level?: string
  avatar?: string
}

export function getUserInfo(): Promise<UserInfo> {
  return request<RawUserInfo>('get_user_info').then((raw) => {
    const data = raw ?? {}
    return {
      id: data.id ?? data.userId ?? data.user_id ?? 0,
      userId: data.userId ?? data.user_id ?? data.id ?? 0,
      nickname: data.nickname ?? data.name ?? '读者',
      name: data.name ?? data.nickname ?? '读者',
      wordLevel: data.wordLevel ?? data.wordsLevel ?? data.word_level ?? '',
      level: data.wordLevel ?? data.wordsLevel ?? data.word_level ?? '',
      avatar: data.avatar ?? '',
    }
  })
}

export function getSettings(): Promise<Record<string, unknown>[]> {
  return request<Record<string, unknown>[]>('get_settings').then((data) => data ?? [])
}
