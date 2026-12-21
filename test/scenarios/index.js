'use strict';
// Every scenario, in run order. Each one is { name, run(ctx) }; see test/harness.js for ctx.
module.exports = [
  ...require('./viewer'),
  ...require('./quicklook'),
  ...require('./terminal'),
  ...require('./automator'),
  ...require('./operations'),
  ...require('./archives'),
  ...require('./archive-test'),
  ...require('./archive-formats'),
  ...require('./symlinks'),
  ...require('./folder-compare'),
  ...require('./saved-searches'),
  ...require('./drives'),
  ...require('./batch-rename'),
  ...require('./search-regex'),
];
