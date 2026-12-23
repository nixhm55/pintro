export interface LiquidGLRendererInternal {
  canvas?: HTMLCanvasElement | null
  _backendFailed?: boolean
  hasTexture?: boolean
  _hasRenderedTexturedFrame?: boolean
  _renderSignature?: unknown
  render?: () => void
  captureSnapshot?: () => Promise<boolean>
}

export interface LiquidGLLens {
  el: HTMLElement
  renderer: LiquidGLRendererInternal | null
  _shadowEl?: HTMLElement | null
  destroy: () => void
  setTint: (tint: string) => void
  updateMetrics: () => void
}

export interface LiquidGLOptions {
  engine?: 'auto' | 'webgpu' | 'webgl2' | 'webgl'
  target?: string | HTMLElement
  snapshot?: string | HTMLElement
  anchor?: string | HTMLElement
  resolution?: number
  zIndex?: number
  content?: boolean
  refraction?: number
  aberration?: number
  bevelDepth?: number
  bevelWidth?: number
  frost?: number
  magnify?: number
  shadow?: boolean
  specular?: boolean
  interaction?: 'fluid' | 'none'
  interactionStrength?: number
  interactionRadius?: number
  interactionViscosity?: number
  reveal?: 'none' | 'fade'
  manualReveal?: boolean
  tint?: string
  on?: {
    init?: (instance: LiquidGLLens) => void
  }
}

export type LiquidGLFunction = (
  options?: LiquidGLOptions,
) => LiquidGLLens | LiquidGLLens[] | null

declare const liquidGL: LiquidGLFunction
export default liquidGL
