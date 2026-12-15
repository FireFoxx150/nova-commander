'use strict';
// Values placed into page code: JSON, with the characters that could end a script or break a string escaped.
const lit = (v) => JSON.stringify(v).replace(/[<>/\u2028\u2029]/g, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));

module.exports = { lit };
