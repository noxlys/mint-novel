import { useQuery } from '@tanstack/react-query'
import { getStoryBooks } from '../../api/story'

export function useHomeStoryPage() {
  const storyQuery = useQuery({
    queryKey: ['story', 'books'],
    queryFn: getStoryBooks,
  })
  return { storyQuery }
}
