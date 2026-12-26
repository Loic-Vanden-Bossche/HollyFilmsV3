import { createContext, useContext } from 'react'
import { useSystemReducedMotion } from '../motion/use-system-reduced-motion.ts'

export type PerformanceProfileView = {
  id: 'light' | 'cinema'
  depth: number
  label: string
  ambient: boolean
  shaders: boolean
  pointer: boolean
  trailers: boolean
  blur: number
  dpr: number
  overscan: number
}

export const defaultPerformanceProfile: PerformanceProfileView = {
  id: 'cinema',
  depth: 0.8,
  label: 'Cinéma',
  ambient: true,
  shaders: true,
  pointer: true,
  trailers: true,
  blur: 16,
  dpr: 0.85,
  overscan: 2,
}

export type PerformanceRuntimeValue = {
  profile: PerformanceProfileView
  panelOpen: boolean
}

export const PerformanceRuntimeContext = createContext<PerformanceRuntimeValue>(
  {
    profile: defaultPerformanceProfile,
    panelOpen: false,
  },
)

export function usePerformanceProfile(): PerformanceProfileView {
  return useContext(PerformanceRuntimeContext).profile
}

export function usePerformanceReducedMotion() {
  const preference = useSystemReducedMotion()
  const profile = usePerformanceProfile()
  return Boolean(preference) || !profile.ambient
}

export function usePerformancePanelOpen() {
  return useContext(PerformanceRuntimeContext).panelOpen
}
