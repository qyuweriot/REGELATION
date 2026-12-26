// Node 24 resolves an explicit directory argument as a module.
if (process.argv[1]?.replace(/\/$/,'').endsWith('/test')) {
  await import('./engine.test.js')
  await import('./timeline.test.js')
  await import('./game.test.js')
  await import('./storage-turn.test.js')
}
