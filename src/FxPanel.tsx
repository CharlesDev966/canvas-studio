import { useFx, Fx, Mode } from './fx'

const modes: [Mode, string][] = [['off', 'Off'], ['halftone', 'Halftone dots'], ['bayer', 'Ordered Bayer'], ['floyd', 'Floyd-Steinberg']]

export default function FxPanel() {
  const fx = useFx()
  const slider = (key: 'dot' | 'angle' | 'pixel' | 'contrast', label: string, min: number, max: number, step: number, unit = '') => (
    <label className="block text-muted">{label}: {fx[key]}{unit}
      <input type="range" min={min} max={max} step={step} value={fx[key]} className="w-full"
        onChange={(e) => useFx.setState({ [key]: e.target.valueAsNumber } as Partial<Fx>)} />
    </label>
  )
  return (
    <section className="mt-4 space-y-2 border-t border-line pt-4">
      <h3 className="font-semibold">Surface & Print FX</h3>
      <div className="grid grid-cols-2 gap-1">
        {modes.map(([mode, label]) => (
          <button key={mode} aria-pressed={fx.mode === mode} onClick={() => useFx.setState({ mode })}
            className={`rounded-xl px-1 py-2 text-xs ${fx.mode === mode ? 'bg-accent text-white' : 'bg-bg'}`}>
            {label}
          </button>
        ))}
      </div>
      {fx.mode !== 'off' && <>
        {fx.mode === 'halftone'
          ? <>{slider('dot', 'Dot size', 3, 32, 1)}{slider('angle', 'Screen angle', 0, 90, 1, '°')}</>
          : slider('pixel', 'Pixel size', 1, 12, 1)}
        {slider('contrast', 'Contrast', 0.5, 3, 0.1)}
        <div className="flex items-center justify-between">
          {([['fg', 'Ink'], ['bg', 'Paper']] as const).map(([key, label]) => (
            <label key={key} className="flex items-center gap-1 text-muted">{label}
              <input type="color" value={fx[key]} className="h-8 w-8 cursor-pointer bg-transparent"
                onChange={(e) => useFx.setState({ [key]: e.target.value } as Partial<Fx>)} />
            </label>
          ))}
          <button className="text-accent" onClick={() => useFx.setState({ fg: fx.bg, bg: fx.fg })}>Swap</button>
        </div>
      </>}
    </section>
  )
}
