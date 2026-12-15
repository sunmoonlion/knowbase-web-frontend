import { defineDestinations } from '@/lib/cross-app/links'

export const destinations = defineDestinations({
  'knowservice.center': { target: 'knowservice', segments: ['dashboard'], params: ['section'] },
  'knowbase.library': { target: 'knowbase', segments: ['library'] },
})

export type DestinationKey = keyof typeof destinations
