'use strict';
// Drive listing, read-only. Mounting, unmounting and power-off change the real system, so they are not run here.
const assert = require('node:assert/strict');

module.exports = [
  {
    name: 'drives: the sidebar places list starts with Home, pointing at the scratch home folder',
    run: async (c) => {
      const places = await c.js(`return await api.places();`);
      assert.equal(places.home, c.home);
      assert.equal(places.places[0].name, 'Home');
      assert.equal(places.places[0].path, c.home);
      assert.ok(Array.isArray(places.drives), 'drives must be a list, even when empty');
    },
  },
];
