import { useQuery } from '@tanstack/react-query'
import {
  getUserInfo,
  getUserStatData,
  getUserStatDetailTotal,
  getWeeklyStatDetail,
} from '../../api/user'

export function useMyFilePage() {
  const statQuery = useQuery({
    queryKey: ['user', 'stat'],
    queryFn: getUserStatData,
  })
  const weekQuery = useQuery({
    queryKey: ['user', 'stat-week'],
    queryFn: getWeeklyStatDetail,
  })
  const totalQuery = useQuery({
    queryKey: ['user', 'stat-total'],
    queryFn: getUserStatDetailTotal,
  })
  const userQuery = useQuery({
    queryKey: ['user', 'info'],
    queryFn: getUserInfo,
  })
  return { statQuery, weekQuery, totalQuery, userQuery }
}
