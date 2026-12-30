import { defineDestinations } from '@/lib/cross-app/links'

export const destinations = defineDestinations({
  'knowservice.center': { target: 'knowservice', segments: ['dashboard'], params: ['section'] },
  'knowbench.reading': { target: 'knowbench', segments: ['dashboard'], params: ['reading'] },
  'knowbench.delivery': { target: 'knowbench', segments: ['workbench'] },
  'knowbase.library': { target: 'knowbase', segments: ['library'] },
})

export type DestinationKey = keyof typeof destinations
