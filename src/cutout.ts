import { images } from './geometry'

let worker: Worker | null = null
let queue: Promise<unknown> = Promise.resolve()

// Returns a new image key. Jobs run one at a time on a worker that stays warm.
export function removeBackground(key: string, tolerance: number): Promise<string> {
  const job = queue.then(async () => {
    const bitmap = await createImageBitmap(images.get(key)!)
    worker ??= new Worker(new URL('./cutout.worker.ts', import.meta.url), { type: 'module' })
    const url = await new Promise<string>((done, fail) => {
      worker!.onmessage = (e) => (e.data.url ? done(e.data.url) : fail(new Error('Cutout failed')))
      worker!.onerror = () => { worker = null; fail(new Error('Cutout failed')) }
      worker!.postMessage({ bitmap, tolerance }, [bitmap])
    })
    const result = new Image()
    result.src = url
    await result.decode()
    const next = crypto.randomUUID()
    images.set(next, result)
    return next
  })
  queue = job.catch(() => {})
  return job
}
