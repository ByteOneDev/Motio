/// <reference lib="webworker" />
import { vectorize, type RasterImage, type VectorizeOptions } from './vectorize'

/** La vectorisation tourne hors du fil de l'interface : l'éditeur reste fluide pendant le calcul. */
const scope = self as unknown as DedicatedWorkerGlobalScope
scope.onmessage = (e: MessageEvent<{ id: number; image: RasterImage; options: Partial<VectorizeOptions> }>) => {
  const { id, image, options } = e.data
  try {
    scope.postMessage({ id, result: vectorize(image, options) })
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
