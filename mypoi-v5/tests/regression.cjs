const {spawnSync} = require('node:child_process');
const path = require('node:path');
const release = require('../engine-latest.json');

const bundle = process.argv[2] || release.engine;
if (!/^pnr-engine-\d+\.\d+\.\d+\.js$/.test(bundle)) {
  throw Error('Supply a versioned engine bundle, such as pnr-engine-1.0.3.js.');
}
console.log('Running MyPOI regression checks against ' + bundle);
for (const args of [['--test', 'verify.cjs'], ['--test', 'officer-lookup.cjs'], ['latest-edge.cjs']]) {
  const script = args.pop();
  const result = spawnSync(process.execPath, [...args, path.join(__dirname, script)], {
    env: {...process.env, MYPOI_TEST_BUNDLE: bundle},
    stdio: 'inherit'
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
