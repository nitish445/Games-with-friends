// Bundles the peer-to-peer layer (PeerJS + the shared room/game code) for static hosting.
require('esbuild').buildSync({
  entryPoints: ['client-net/index.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  outfile: 'public/js/p2p.bundle.js',
  logLevel: 'info',
});
