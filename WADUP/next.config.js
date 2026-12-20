const { PHASE_PRODUCTION_BUILD } = require('next/constants');

module.exports = phase => {
  if (phase === PHASE_PRODUCTION_BUILD) {
    const manifest = require('node:fs').readFileSync(require('node:path').join(__dirname,'docs/feature-lock.json'),'utf8');
    const digest = require('node:crypto').createHash('sha256').update(manifest.replace(/\r\n/g,'\n')).digest('hex');
    if (digest !== '6dd992422acc540552e2e829331e1e6335fdf3a0154a1c4c38907a0211a4b63d') {
      throw new Error('WADUP feature lock changed. Check explicit owner approval in docs/feature-lock.md.');
    }
    require('node:child_process').execFileSync(process.execPath,['scripts/feature-lock.mjs'],{cwd:__dirname,stdio:'inherit'});
  }
  return {reactStrictMode:true};
};
