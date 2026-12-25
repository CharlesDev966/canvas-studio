declare module 'imagetracerjs' {
  export interface Segment { type: 'L' | 'Q'; x1: number; y1: number; x2: number; y2: number; x3?: number; y3?: number }
  export interface TracePath { segments: Segment[]; holechildren: number[]; isholepath: boolean }
  export interface TraceData { layers: TracePath[][]; palette: { r: number; g: number; b: number; a: number }[]; width: number; height: number }
  const tracer: { imagedataToTracedata(data: ImageData, options: Record<string, unknown>): TraceData }
  export default tracer
}
