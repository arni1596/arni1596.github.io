import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v0.29.3/full/pyodide.mjs';

async function initialize() {
  const runtime = await loadPyodide();
  await runtime.loadPackage('python-dateutil');
  runtime.FS.mkdir('orchestration');
  const sources = ['orchestration/rules.py', 'orchestration/policy.py', 'demo.py'];
  await Promise.all(sources.map(async name => {
    const response = await fetch(new URL('./' + name, import.meta.url));
    if (!response.ok) throw new Error('Could not load scheduling sources');
    runtime.FS.writeFile(name, await response.text());
  }));
  runtime.runPython('from demo import schedule');
  return runtime;
}

const ready = initialize();
self.onmessage = async ({ data }) => {
  try {
    const runtime = await ready;
    const args = runtime.toPy([data.duration, data.notice, data.calendar, data.day]);
    try {
      runtime.globals.set('demo_args', args);
      const json = runtime.runPython('import json\njson.dumps(schedule(*demo_args))');
      self.postMessage({ id: data.id, result: JSON.parse(json) });
    } finally {
      runtime.globals.delete('demo_args');
      args.destroy();
    }
  } catch {
    self.postMessage({ id: data.id, error: 'The scheduling engine could not complete this run.' });
  }
};
