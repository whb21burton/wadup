const { PHASE_PRODUCTION_BUILD } = require('next/constants');

module.exports = phase => {
  if (phase === PHASE_PRODUCTION_BUILD) {
    const manifest = require('node:fs').readFileSync(require('node:path').join(__dirname,'docs/feature-lock.json'),'utf8');
    const digest = require('node:crypto').createHash('sha256').update(manifest.replace(/\r\n/g,'\n')).digest('hex');
    if (digest !== '0c16faaf5537b59e59401d171457446ee03490c1277cbc16ff99ba0bc18738d7') {
      throw new Error('WADUP feature lock changed. Check explicit owner approval in docs/feature-lock.md.');
    }
    require('node:child_process').execFileSync(process.execPath,['scripts/feature-lock.mjs'],{cwd:__dirname,stdio:'inherit'});
  }
  return {reactStrictMode:true};
};
