// Minimal QR Code encoder: byte mode, error correction level M, versions 1-13.
// That is exactly the envelope the EPC069-12 guideline allows for SEPA payment
// QR codes (max 331 bytes of payload), so nothing else is implemented.
(function (root) {
  'use strict';

  const MAX_VERSION = 13;
  // Level M tables, index = version - 1.
  const ECC_PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22];
  const NUM_BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9];
  const ALIGNMENT = [
    [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42],
    [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62],
  ];

  // Number of modules available for data + error correction in a version.
  function rawDataModules(ver) {
    let n = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const a = Math.floor(ver / 7) + 2;
      n -= (25 * a - 10) * a - 55;
      if (ver >= 7) n -= 36;
    }
    return n;
  }

  function dataCodewords(ver) {
    return Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ver - 1] * NUM_BLOCKS[ver - 1];
  }

  // ---- Reed-Solomon over GF(2^8) with polynomial 0x11D ----
  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }

  function rsDivisor(degree) {
    const result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let rootPow = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        result[j] = gfMul(result[j], rootPow);
        if (j + 1 < degree) result[j] ^= result[j + 1];
      }
      rootPow = gfMul(rootPow, 2);
    }
    return result;
  }

  function rsRemainder(data, divisor) {
    const result = divisor.map(() => 0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      divisor.forEach((coef, i) => { result[i] ^= gfMul(coef, factor); });
    }
    return result;
  }

  // ---- Data encoding ----
  function buildCodewords(bytes, ver) {
    const capacity = dataCodewords(ver);
    const bits = [];
    const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(0b0100, 4);                       // byte mode
    push(bytes.length, ver <= 9 ? 8 : 16); // character count
    for (const b of bytes) push(b, 8);
    push(0, Math.min(4, capacity * 8 - bits.length)); // terminator
    push(0, (8 - (bits.length % 8)) % 8);             // byte align
    for (let pad = 0xec; bits.length < capacity * 8; pad ^= 0xec ^ 0x11) push(pad, 8);

    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }

    // Split into blocks, add error correction, interleave.
    const numBlocks = NUM_BLOCKS[ver - 1];
    const eccLen = ECC_PER_BLOCK[ver - 1];
    const rawCodewords = Math.floor(rawDataModules(ver) / 8);
    const numShort = numBlocks - (rawCodewords % numBlocks);
    const shortLen = Math.floor(rawCodewords / numBlocks);
    const divisor = rsDivisor(eccLen);
    const blocks = [];
    for (let i = 0, k = 0; i < numBlocks; i++) {
      const len = shortLen - eccLen + (i < numShort ? 0 : 1);
      const dat = data.slice(k, k + len);
      k += len;
      const ecc = rsRemainder(dat, divisor);
      if (i < numShort) dat.push(0); // placeholder, skipped while interleaving
      blocks.push(dat.concat(ecc));
    }
    const out = [];
    for (let i = 0; i < blocks[0].length; i++) {
      blocks.forEach((block, j) => {
        if (i !== shortLen - eccLen || j >= numShort) out.push(block[i]);
      });
    }
    return out;
  }

  // ---- Matrix construction ----
  function buildMatrix(codewords, ver) {
    const size = ver * 4 + 17;
    const modules = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));
    const setFunc = (x, y, dark) => { modules[y][x] = dark; isFunc[y][x] = true; };

    // Timing patterns
    for (let i = 0; i < size; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }
    // Finder patterns with separators
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const x = cx + dx, y = cy + dy;
          if (x < 0 || x >= size || y < 0 || y >= size) continue;
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          setFunc(x, y, dist !== 2 && dist !== 4);
        }
      }
    }
    // Alignment patterns (skipping the three finder corners)
    const pos = ALIGNMENT[ver - 1];
    const last = pos.length - 1;
    for (let i = 0; i <= last; i++) {
      for (let j = 0; j <= last; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            setFunc(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
    }
    // Version information (versions 7+)
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const bits = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const dark = ((bits >>> i) & 1) !== 0;
        const a = size - 11 + (i % 3), b = Math.floor(i / 3);
        setFunc(a, b, dark);
        setFunc(b, a, dark);
      }
    }

    // Format information (level M = 0b00) for a given mask
    const drawFormat = (mask) => {
      const data = mask; // (0b00 << 3) | mask
      let rem = data;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const bits = ((data << 10) | rem) ^ 0x5412;
      const bit = (i) => ((bits >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) setFunc(8, i, bit(i));
      setFunc(8, 7, bit(6));
      setFunc(8, 8, bit(7));
      setFunc(7, 8, bit(8));
      for (let i = 9; i < 15; i++) setFunc(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) setFunc(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) setFunc(8, size - 15 + i, bit(i));
      setFunc(8, size - 8, true); // dark module
    };
    drawFormat(0); // reserves the format area before data placement

    // Zigzag data placement
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!isFunc[y][x] && i < codewords.length * 8) {
            modules[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0;
            i++;
          }
        }
      }
    }

    const MASKS = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x, y) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];
    const applyMask = (mask) => {
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (!isFunc[y][x] && MASKS[mask](x, y)) modules[y][x] = !modules[y][x];
        }
      }
    };

    // Penalty score as defined by the QR specification (rules N1-N4).
    const penalty = () => {
      let score = 0;
      const line = (get) => {
        // N1: runs of 5+ same-coloured modules; N3: finder-like 1:1:3:1:1 patterns
        let run = 1;
        for (let k = 1; k < size; k++) {
          if (get(k) === get(k - 1)) run++;
          else { if (run >= 5) score += run - 2; run = 1; }
        }
        if (run >= 5) score += run - 2;
        for (let k = 0; k + 10 < size; k++) {
          const p = [];
          for (let m = 0; m < 11; m++) p.push(get(k + m) ? 1 : 0);
          const s = p.join('');
          if (s === '10111010000' || s === '00001011101') score += 40;
        }
      };
      for (let y = 0; y < size; y++) line((k) => modules[y][k]);
      for (let x = 0; x < size; x++) line((k) => modules[k][x]);
      // N2: 2x2 blocks of one colour
      for (let y = 0; y < size - 1; y++) {
        for (let x = 0; x < size - 1; x++) {
          const c = modules[y][x];
          if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) score += 3;
        }
      }
      // N4: dark/light balance
      let dark = 0;
      for (const row of modules) for (const m of row) if (m) dark++;
      score += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
      return score;
    };

    let best = 0, bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      applyMask(mask);
      drawFormat(mask);
      const s = penalty();
      if (s < bestScore) { bestScore = s; best = mask; }
      applyMask(mask); // XOR again to undo
    }
    applyMask(best);
    drawFormat(best);
    return modules;
  }

  /**
   * Encode a string (as UTF-8) into a QR code.
   * Returns { size, version, modules } where modules[y][x] is true for dark.
   * Throws if the text does not fit in a version 13 / level M symbol.
   */
  function encode(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    for (let ver = 1; ver <= MAX_VERSION; ver++) {
      const headerBits = 4 + (ver <= 9 ? 8 : 16);
      if (headerBits + bytes.length * 8 <= dataCodewords(ver) * 8) {
        const modules = buildMatrix(buildCodewords(bytes, ver), ver);
        return { size: modules.length, version: ver, modules };
      }
    }
    throw new Error('Data too long for an EPC QR code');
  }

  root.QR = { encode };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.QR;
})(typeof globalThis !== 'undefined' ? globalThis : this);
