import { defaults, sources } from '../src/core'
import { collect } from '../src/sources'
await Promise.all(
  defaults.enabled.map(async (source) => {
    try {
      const jobs = await collect(source, defaults)
      console.log(sources[source], jobs.length, 'jobs', jobs.filter((j) => !!j.applyUrl).length, 'links')
    } catch (e) {
      console.log(source, String(e))
      process.exitCode = 1
    }
  }),
)
