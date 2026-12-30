import { trials, evaluateGroup } from './experiments.js'
self.onmessage = ({ data: job }) => {
  const progress = (n, history) => postMessage({ n, history })
  if (job.type === 'batch') {
    postMessage({ done: trials(job.pair, job.count, job.seed, job.roll, progress) })
  } else {
    postMessage({ request: job.request, scores: evaluateGroup(job) })
  }
}
