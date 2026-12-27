/** A made-up environment sensor: slow drift, a duty cycle and occasional spikes. */
export function demoLine(t: number): string {
  const noise = (Math.random() - 0.5) * 0.6
  const temperature = 22 + 3 * Math.sin(t / 7) + 0.8 * Math.sin(t * 1.7) + noise * 0.4
  const humidity = 48 + 6 * Math.cos(t / 9) + noise
  const light = 30 + 22 * Math.max(0, Math.sin(t / 3)) + (Math.random() < 0.004 ? 25 : 0) + noise
  const fan = Math.sin(t / 5) > 0.2 ? 12 : 4
  return `Temperature:${temperature.toFixed(2)},Humidity:${humidity.toFixed(2)},Light:${light.toFixed(1)},Fan:${fan}`
}
