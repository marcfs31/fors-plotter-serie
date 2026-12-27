import type { ForsApi } from '../../shared/api'

declare global {
  interface Window {
    fors: ForsApi
  }
}
