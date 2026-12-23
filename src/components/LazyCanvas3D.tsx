import { lazy, Suspense } from 'react'
import type { ComponentProps } from 'react'

// Three.js is more than half of the code of the app, so it loads when the first 3D frame appears
const Canvas3D = lazy(() => import('./Canvas3D'))

export default function LazyCanvas3D(props: ComponentProps<typeof Canvas3D>) {
  return (
    <Suspense fallback={<LoadingText />}>
      <Canvas3D {...props} />
    </Suspense>
  )
}

function LoadingText() {
  return (
    <div role="status" className="w-full h-full flex items-center justify-center text-sm text-text-secondary">
      Loading 3D view...
    </div>
  )
}
