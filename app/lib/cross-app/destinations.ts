import { defineDestinations } from '@/lib/cross-app/links'

export const destinations = defineDestinations({
  'knowservice.usage': {
    target: 'knowservice',
    segments: ['dashboard'],
    params: ['section', 'currency', 'usage_ref'],
  },
  'knowservice.center': { target: 'knowservice', segments: ['dashboard'], params: ['section'] },
  'knowbench.verification': {
    target: 'knowbench',
    segments: ['dashboard'],
    params: ['verification'],
  },
  'knowbench.materialUse': {
    target: 'knowbench',
    segments: ['dashboard'],
    params: ['material_use'],
  },
  'knowbench.reading': { target: 'knowbench', segments: ['dashboard'], params: ['reading'] },
  'knowbench.delivery': { target: 'knowbench', segments: ['workbench'] },
  'knowmart.knowledge': { target: 'knowmart', segments: ['knowledge'] },
  'knowmart.knowbots': { target: 'knowmart', segments: ['knowbots'], params: ['kind'] },
  'knowlab.frozen': { target: 'knowlab', segments: ['studio', ':method'], params: ['frozen'] },
  'knowlab.studio': { target: 'knowlab', segments: ['studio'], params: ['method_kind'] },
  'knowbase.library': { target: 'knowbase', segments: ['library'] },
})

export type DestinationKey = keyof typeof destinations
