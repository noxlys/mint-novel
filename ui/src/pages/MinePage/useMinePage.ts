import { useQuery } from '@tanstack/react-query'
import { getUserInfo } from '../../api/user'

export function useMinePage() {
  const userQuery = useQuery({
    queryKey: ['user', 'info'],
    queryFn: getUserInfo,
  })
  return { userQuery }
}
