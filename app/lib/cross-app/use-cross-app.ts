'use client'

import { skipToken, useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'

import { uploadRef } from '@/contracts/cross-app'
import { fetchCrossAppLinks, fetchUploadSource } from '@/lib/cross-app/client'

const FIVE_MINUTES = 5 * 60 * 1000

export function useCrossAppLinks() {
  return useQuery({
    queryKey: ['web', 'cross-app', 'links'] as const,
    queryFn: fetchCrossAppLinks,
    staleTime: FIVE_MINUTES,
  })
}

export function useUploadSource() {
  const ref = uploadRef(useSearchParams())
  const query = useQuery({
    queryKey: ['web', 'cross-app', 'upload', ref] as const,
    queryFn: ref ? () => fetchUploadSource(ref) : skipToken,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  return { ref, query }
}
