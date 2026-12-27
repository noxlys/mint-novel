import { useQuery } from '@tanstack/react-query'
import { getDailyList } from '../../api/book'

export function useDailyArticlePage() {
  const dailyQuery = useQuery({
    queryKey: ['daily', 'list'],
    queryFn: () => getDailyList({ page_size: 50 }),
  })
  return { dailyQuery }
}
