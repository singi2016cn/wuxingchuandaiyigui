const HEX_RE = /^#?([0-9a-f]{6})$/i;

export function normalizeHex(input, fallback = '#EFE7D7') {
  const m = HEX_RE.exec(String(input || '').trim());
  return m ? `#${m[1].toUpperCase()}` : fallback;
}

export function hexToRgb(hex) {
  const h = normalizeHex(hex).slice(1);
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

export function shade(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const target = amount < 0 ? 0 : 255;
  const p = Math.min(1, Math.abs(amount));
  const to = (v) => Math.round(v + (target - v) * p).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function buildPreviewUrl({ preview = 'tshirt', color = '#EFE7D7', accent = '#C9B79A' } = {}) {
  const c = normalizeHex(color).replace('#', '');
  const a = normalizeHex(accent).replace('#', '');
  return `/api/garment-preview?type=${encodeURIComponent(preview)}&color=${c}&accent=${a}`;
}

const GOLD = '#D6B57A';

function shapes(c) {
  const { main, hi, lo, dk, ac, acLo, line, stitch } = c;
  const strokeLine = `stroke="${line}" stroke-width="2.5"`;
  return {
    tshirt: `
      <path d="M196 150 C210 186 270 186 284 150 L344 168 L386 236 L340 276 L322 254 L324 476 Q240 492 156 476 L158 254 L140 276 L94 236 L136 168 Z" fill="${main}" ${strokeLine}/>
      <path d="M196 150 C210 190 270 190 284 150" fill="none" stroke="${lo}" stroke-width="12" stroke-linecap="round"/>
      <path d="M196 150 C210 186 270 186 284 150" fill="none" stroke="${ac}" stroke-width="5" stroke-linecap="round"/>
      <path d="M156 452 Q240 466 324 452" fill="none" stroke="${lo}" stroke-width="3" stroke-dasharray="7 6" opacity=".8"/>
      <rect x="272" y="260" width="40" height="46" rx="6" fill="${hi}" opacity=".55"/>
      <path d="M132 240 L156 258 M348 240 L324 258" stroke="${lo}" stroke-width="3" opacity=".65"/>
    `,
    shirt: `
      <path d="M198 148 C214 178 266 178 282 148 L342 164 L374 254 L402 452 L356 462 L322 274 L324 480 Q240 494 156 480 L158 274 L124 462 L78 452 L106 254 L138 164 Z" fill="${main}" ${strokeLine}/>
      <path d="M198 148 L232 168 L204 212 L186 172 Z" fill="${hi}" stroke="${line}" stroke-width="2"/>
      <path d="M282 148 L248 168 L276 212 L294 172 Z" fill="${hi}" stroke="${line}" stroke-width="2"/>
      <path d="M232 168 L240 480 M248 168 L240 480" fill="none" stroke="${lo}" stroke-width="2" opacity=".55"/>
      <circle cx="240" cy="214" r="4.5" fill="${dk}"/><circle cx="240" cy="268" r="4.5" fill="${dk}"/><circle cx="240" cy="322" r="4.5" fill="${dk}"/><circle cx="240" cy="376" r="4.5" fill="${dk}"/><circle cx="240" cy="430" r="4.5" fill="${dk}"/>
      <path d="M188 300 L244 300 L244 356 L196 356 Z" fill="${hi}" opacity=".45"/>
      <path d="M356 448 L398 440 M124 440 L82 448" stroke="${lo}" stroke-width="3" opacity=".7"/>
    `,
    sweater: `
      <path d="M194 154 C210 190 270 190 286 154 L346 170 L392 250 L380 430 L334 438 L322 286 L324 472 Q240 490 156 472 L158 286 L146 438 L100 430 L88 250 L134 170 Z" fill="${main}" ${strokeLine}/>
      <path d="M194 154 C210 192 270 192 286 154" fill="none" stroke="${lo}" stroke-width="16" stroke-linecap="round"/>
      <path d="M194 154 C210 190 270 190 286 154" fill="none" stroke="${hi}" stroke-width="5" stroke-linecap="round" opacity=".7"/>
      <rect x="156" y="448" width="168" height="34" rx="8" fill="${lo}" opacity=".65"/>
      <rect x="100" y="404" width="46" height="32" rx="8" fill="${lo}" opacity=".65"/>
      <rect x="334" y="404" width="46" height="32" rx="8" fill="${lo}" opacity=".65"/>
      <path d="M178 456 V476 M196 456 V476 M214 456 V476 M232 456 V476 M250 456 V476 M268 456 V476 M286 456 V476 M304 456 V476" stroke="${hi}" stroke-width="3" opacity=".65"/>
      <path d="M240 220 L264 276 L240 332 L216 276 Z" fill="none" stroke="${hi}" stroke-width="5" opacity=".65"/>
      <path d="M196 224 L214 280 L196 336 M284 224 L266 280 L284 336" fill="none" stroke="${hi}" stroke-width="4" opacity=".5"/>
      <path d="M180 212 L166 400 M300 212 L314 400" stroke="${lo}" stroke-width="3" opacity=".3"/>
    `,
    cardigan: `
      <path d="M194 150 C204 172 222 188 236 194 L236 482 Q196 480 156 470 L158 286 L146 438 L100 430 L88 250 L134 166 Z" fill="${main}" ${strokeLine}/>
      <path d="M286 150 C276 172 258 188 244 194 L244 482 Q284 480 324 470 L322 286 L334 438 L380 430 L392 250 L346 166 Z" fill="${main}" ${strokeLine}/>
      <path d="M236 194 L236 480 L222 478 L222 196 Z" fill="${ac}" opacity=".9"/>
      <path d="M244 194 L244 480 L258 478 L258 196 Z" fill="${ac}" opacity=".9"/>
      <path d="M194 150 C204 172 222 188 236 194 L218 206 C206 192 196 176 188 158 Z" fill="${lo}" opacity=".8"/>
      <path d="M286 150 C276 172 258 188 244 194 L262 206 C274 192 284 176 292 158 Z" fill="${lo}" opacity=".8"/>
      <rect x="156" y="446" width="72" height="34" rx="8" fill="${lo}" opacity=".6"/>
      <rect x="252" y="446" width="72" height="34" rx="8" fill="${lo}" opacity=".6"/>
      <circle cx="266" cy="236" r="6" fill="${dk}"/><circle cx="266" cy="288" r="6" fill="${dk}"/><circle cx="266" cy="340" r="6" fill="${dk}"/><circle cx="266" cy="392" r="6" fill="${dk}"/><circle cx="266" cy="444" r="6" fill="${dk}"/>
      <rect x="172" y="352" width="46" height="52" rx="6" fill="${hi}" opacity=".5"/>
      <rect x="262" y="352" width="46" height="52" rx="6" fill="${hi}" opacity=".5"/>
      <path d="M180 206 L164 404 M300 206 L316 404" stroke="${lo}" stroke-width="3" opacity=".3"/>
    `,
    hoodie: `
      <path d="M178 168 C162 92 318 92 302 168 C280 194 200 194 178 168 Z" fill="${lo}" ${strokeLine}/>
      <path d="M204 164 C202 118 278 118 276 164 C260 184 220 184 204 164 Z" fill="${dk}" opacity=".65"/>
      <path d="M194 158 C210 190 270 190 286 158 L346 172 L394 252 L380 432 L334 440 L322 288 L324 472 Q240 490 156 472 L158 288 L146 440 L100 432 L86 252 L134 172 Z" fill="${main}" ${strokeLine}/>
      <path d="M176 388 L304 388 L322 458 Q240 474 158 458 Z" fill="${hi}" opacity=".55" stroke="${lo}" stroke-width="2"/>
      <path d="M224 188 C220 214 220 240 226 262 M256 188 C260 214 260 240 254 262" fill="none" stroke="${ac}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="226" cy="266" r="5" fill="${ac}"/><circle cx="254" cy="266" r="5" fill="${ac}"/>
      <rect x="156" y="446" width="168" height="34" rx="8" fill="${lo}" opacity=".65"/>
      <path d="M178 456 V476 M196 456 V476 M214 456 V476 M232 456 V476 M250 456 V476 M268 456 V476 M286 456 V476 M304 456 V476" stroke="${hi}" stroke-width="3" opacity=".6"/>
    `,
    inner: `
      <path d="M198 160 L282 160 L328 180 L352 448 L320 454 L300 262 L304 476 Q240 490 176 476 L180 262 L160 454 L128 448 L152 180 Z" fill="${main}" ${strokeLine}/>
      <rect x="198" y="108" width="84" height="72" rx="26" fill="${main}" ${strokeLine}/>
      <path d="M212 122 V168 M228 116 V170 M244 114 V172 M260 116 V170 M274 124 V166" stroke="${lo}" stroke-width="4" opacity=".65"/>
      <rect x="198" y="160" width="84" height="16" rx="8" fill="${lo}" opacity=".6"/>
      <rect x="176" y="452" width="128" height="30" rx="8" fill="${lo}" opacity=".6"/>
      <path d="M222 200 V448 M258 200 V448" stroke="${lo}" stroke-width="2" opacity=".35"/>
      <path d="M160 448 L136 436 M320 448 L344 436" stroke="${lo}" stroke-width="3" opacity=".6"/>
      <circle cx="240" cy="310" r="5" fill="${ac}"/>
    `,
    camisole: `
      <path d="M190 170 C216 202 264 202 290 170 L306 456 Q240 476 174 456 Z" fill="${main}" ${strokeLine}/>
      <path d="M190 172 L196 130 L212 134 L208 182" fill="${main}" stroke="${line}" stroke-width="2.5"/>
      <path d="M290 172 L284 130 L268 134 L272 182" fill="${main}" stroke="${line}" stroke-width="2.5"/>
      <path d="M190 170 C216 202 264 202 290 170" fill="none" stroke="${ac}" stroke-width="4" opacity=".85"/>
      <path d="M188 436 Q240 452 292 436" fill="none" stroke="${lo}" stroke-width="3" stroke-dasharray="7 6" opacity=".8"/>
      <path d="M218 220 C214 290 210 360 206 430 M262 220 C266 290 270 360 274 430" fill="none" stroke="${hi}" stroke-width="4" opacity=".5"/>
      <path d="M210 174 L214 160 M270 174 L266 160" stroke="${ac}" stroke-width="4" stroke-linecap="round"/>
    `,
    coat: `
      <path d="M192 148 C210 178 270 178 288 148 L352 162 L396 250 L400 470 L360 478 L336 276 L338 522 Q240 540 142 522 L144 276 L120 478 L80 470 L84 250 L128 162 Z" fill="${main}" ${strokeLine}/>
      <path d="M192 148 L240 190 L212 252 L172 174 Z" fill="${hi}" stroke="${line}" stroke-width="2"/>
      <path d="M288 148 L240 190 L268 252 L308 174 Z" fill="${hi}" stroke="${line}" stroke-width="2"/>
      <path d="M192 148 C210 178 270 178 288 148 L240 196 Z" fill="${lo}" opacity=".8"/>
      <path d="M142 326 Q240 336 338 326 L338 350 Q240 360 142 350 Z" fill="${lo}" opacity=".85"/>
      <rect x="222" y="316" width="36" height="42" rx="6" fill="none" stroke="${ac}" stroke-width="5"/>
      <circle cx="212" cy="272" r="6" fill="${dk}"/><circle cx="268" cy="272" r="6" fill="${dk}"/>
      <circle cx="212" cy="388" r="6" fill="${dk}"/><circle cx="268" cy="388" r="6" fill="${dk}"/>
      <circle cx="212" cy="442" r="6" fill="${dk}"/><circle cx="268" cy="442" r="6" fill="${dk}"/>
      <path d="M166 456 L226 464 M314 456 L254 464" stroke="${lo}" stroke-width="4" opacity=".7"/>
      <path d="M138 196 L112 430 M342 196 L368 430" stroke="${lo}" stroke-width="3" opacity=".28"/>
    `,
    trench: `
      <path d="M190 150 C210 180 270 180 290 150 L354 164 L394 252 L400 460 L360 468 L334 274 L342 520 Q240 540 138 520 L146 274 L120 468 L80 460 L86 252 L126 164 Z" fill="${main}" ${strokeLine}/>
      <path d="M190 150 L240 196 L206 268 L170 176 Z" fill="${hi}" stroke="${line}" stroke-width="2"/>
      <path d="M290 150 L240 196 L274 268 L310 176 Z" fill="${hi}" stroke="${line}" stroke-width="2"/>
      <path d="M190 150 C210 180 270 180 290 150 L240 200 Z" fill="${lo}" opacity=".85"/>
      <path d="M140 320 Q240 332 340 320 L340 344 Q240 356 140 344 Z" fill="${lo}" opacity=".85"/>
      <rect x="222" y="310" width="36" height="44" rx="6" fill="none" stroke="${ac}" stroke-width="5"/>
      <path d="M192 344 L180 420 L190 468 M288 344 L300 420 L290 468" fill="none" stroke="${ac}" stroke-width="4" opacity=".9"/>
      <circle cx="214" cy="270" r="6" fill="${dk}"/><circle cx="266" cy="270" r="6" fill="${dk}"/>
      <circle cx="214" cy="386" r="6" fill="${dk}"/><circle cx="266" cy="386" r="6" fill="${dk}"/>
      <circle cx="214" cy="440" r="6" fill="${dk}"/><circle cx="266" cy="440" r="6" fill="${dk}"/>
      <path d="M164 464 L224 474 M316 464 L256 474" stroke="${lo}" stroke-width="4" opacity=".7"/>
    `,
    suit: `
      <path d="M190 150 C208 178 272 178 290 150 L354 160 L390 252 L398 446 L358 452 L334 270 L334 490 Q240 502 146 490 L146 270 L122 452 L82 446 L90 252 L126 160 Z" fill="${main}" ${strokeLine}/>
      <path d="M190 150 L240 228 L212 284 L172 174 Z" fill="${hi}" stroke="${line}" stroke-width="2"/>
      <path d="M290 150 L240 228 L268 284 L308 174 Z" fill="${hi}" stroke="${line}" stroke-width="2"/>
      <path d="M204 158 L240 228 L276 158 C258 180 222 180 204 158 Z" fill="${shade('#F7F2E8', 0)}" opacity=".92"/>
      <path d="M240 228 L240 492" stroke="${lo}" stroke-width="3" opacity=".65"/>
      <circle cx="240" cy="336" r="7" fill="${dk}"/><circle cx="240" cy="390" r="7" fill="${dk}"/>
      <rect x="166" y="418" width="52" height="18" rx="5" fill="${hi}" opacity=".65" stroke="${lo}" stroke-width="2"/>
      <rect x="262" y="418" width="52" height="18" rx="5" fill="${hi}" opacity=".65" stroke="${lo}" stroke-width="2"/>
      <path d="M176 330 L166 388 M304 330 L314 388" stroke="${lo}" stroke-width="3" opacity=".5"/>
    `,
    down: `
      <path d="M186 158 C204 190 276 190 294 158 L356 172 L400 256 L396 456 L350 464 L332 284 L336 478 Q240 500 144 478 L148 284 L130 464 L84 456 L80 256 L124 172 Z" fill="${main}" ${strokeLine}/>
      <path d="M196 158 C212 184 268 184 284 158 L268 136 L212 136 Z" fill="${lo}" opacity=".8"/>
      <path d="M148 236 Q240 250 332 236 M146 286 Q240 300 334 286 M146 336 Q240 350 334 336 M146 386 Q240 400 334 386 M146 436 Q240 450 334 436" fill="none" stroke="${lo}" stroke-width="4" opacity=".6"/>
      <path d="M106 238 Q118 246 142 250 M106 288 Q118 296 142 300 M104 338 Q116 346 142 350 M98 388 Q112 396 142 400 M112 432 Q126 438 144 440" fill="none" stroke="${lo}" stroke-width="4" opacity=".5"/>
      <path d="M338 238 Q362 246 378 252 M336 288 Q358 294 378 300 M336 338 Q358 344 378 350 M336 388 Q358 394 378 400 M334 432 Q354 438 370 440" fill="none" stroke="${lo}" stroke-width="4" opacity=".5"/>
      <path d="M240 186 V486" stroke="${lo}" stroke-width="5" stroke-linecap="round"/>
      <rect x="233" y="236" width="14" height="24" rx="4" fill="${ac}"/>
      <path d="M196 214 Q220 222 236 220 M284 214 Q260 222 244 220" fill="none" stroke="${hi}" stroke-width="5" opacity=".55"/>
    `,
    fuzzy: `
      <path d="M192 148 C210 178 270 178 288 148 L352 162 L396 250 L400 470 L360 478 L336 276 L338 522 Q240 540 142 522 L144 276 L120 478 L80 470 L84 250 L128 162 Z" fill="${main}" ${strokeLine}/>
      <path d="M192 148 L240 190 L212 252 L172 174 Z" fill="${hi}" stroke="${line}" stroke-width="2"/>
      <path d="M288 148 L240 190 L268 252 L308 174 Z" fill="${hi}" stroke="${line}" stroke-width="2"/>
      <path d="M192 148 C210 178 270 178 288 148 L240 196 Z" fill="${lo}" opacity=".8"/>
      <path d="M220 205 Q240 220 260 205 M200 260 Q240 280 280 260 M196 330 Q240 352 284 330 M190 400 Q240 424 290 400 M184 462 Q240 486 296 462" fill="none" stroke="${hi}" stroke-width="8" stroke-linecap="round" opacity=".45"/>
      <circle cx="240" cy="266" r="6" fill="${dk}"/><circle cx="240" cy="338" r="6" fill="${dk}"/><circle cx="240" cy="410" r="6" fill="${dk}"/>
      <path d="M142 326 Q240 338 338 326" stroke="${ac}" stroke-width="8" opacity=".75" fill="none"/>
    `,
    dress: `
      <path d="M194 154 C208 190 272 190 286 154 L328 174 L350 238 L314 254 L300 232 C304 268 314 292 330 322 C358 380 384 446 402 518 Q240 548 78 518 C96 446 122 380 150 322 C166 292 176 268 180 232 L166 254 L130 238 L152 174 Z" fill="${main}" ${strokeLine}/>
      <path d="M194 154 C208 194 272 194 286 154" fill="none" stroke="${lo}" stroke-width="12" stroke-linecap="round"/>
      <path d="M194 154 C208 190 272 190 286 154" fill="none" stroke="${ac}" stroke-width="4" stroke-linecap="round"/>
      <path d="M163 304 Q240 320 317 304 L319 326 Q240 342 161 326 Z" fill="${lo}" opacity=".85"/>
      <path d="M236 326 L210 512 M256 326 L288 510 M218 326 L150 508 M274 326 L338 508" fill="none" stroke="${lo}" stroke-width="3" opacity=".38"/>
      <path d="M190 308 L180 500 M300 308 L310 500" fill="none" stroke="${hi}" stroke-width="5" opacity=".42"/>
    `,
    skirt: `
      <path d="M168 158 L312 158 L318 196 L376 478 Q240 510 104 478 L162 196 Z" fill="${main}" ${strokeLine}/>
      <rect x="166" y="154" width="148" height="34" rx="8" fill="${lo}" opacity=".8"/>
      <path d="M184 196 L142 482 M220 196 L204 492 M260 196 L276 492 M296 196 L338 482" fill="none" stroke="${lo}" stroke-width="3" opacity=".36"/>
      <path d="M202 200 L170 480 M280 200 L312 480" fill="none" stroke="${hi}" stroke-width="5" opacity=".38"/>
      <path d="M240 156 V186" stroke="${dk}" stroke-width="4" opacity=".4"/>
    `,
    pants: pantsShape(c, { hemY: 512, request: 'normal' }),
    jeans: pantsShape(c, { hemY: 512, request: 'jeans' }),
    widepants: pantsShape(c, { hemY: 516, request: 'wide' }),
    leggings: pantsShape(c, { hemY: 508, request: 'leggings' }),
    sneaker: `
      <ellipse cx="240" cy="432" rx="168" ry="18" fill="#3B2E22" opacity=".08"/>
      <path d="M112 392 C106 354 132 332 166 324 C186 318 194 292 216 278 C236 266 256 268 266 288 L286 330 C318 338 352 346 374 372 L384 392 Z" fill="${main}" ${strokeLine}/>
      <path d="M266 288 C272 300 278 314 282 332 C296 344 316 354 336 360 C322 330 306 296 286 278 Z" fill="${hi}" opacity=".7"/>
      <path d="M112 392 L388 392 C400 392 402 428 386 432 L114 432 C92 430 92 398 112 392 Z" fill="#FBF8F2" stroke="${line}" stroke-width="2.5"/>
      <path d="M100 414 L398 414" stroke="${lo}" stroke-width="3" opacity=".45"/>
      <path d="M228 302 L274 318 M222 316 L282 334 M214 330 L288 350" stroke="${ac}" stroke-width="6" stroke-linecap="round"/>
      <path d="M156 352 C196 360 228 374 258 392" fill="none" stroke="${ac}" stroke-width="10" stroke-linecap="round" opacity=".9"/>
      <path d="M166 324 C176 336 184 352 186 368" fill="none" stroke="${lo}" stroke-width="4" opacity=".7"/>
      <circle cx="140" cy="398" r="7" fill="${lo}"/><circle cx="172" cy="398" r="7" fill="${lo}"/>
    `,
    boot: `
      <ellipse cx="252" cy="440" rx="160" ry="16" fill="#3B2E22" opacity=".08"/>
      <path d="M160 180 Q160 160 178 160 L242 160 Q257 160 259 177 L274 360 C300 356 330 362 360 376 C378 384 390 394 392 410 L392 430 L124 430 C118 400 130 386 150 378 Z" fill="${main}" ${strokeLine}/>
      <path d="M240 166 L256 164 L272 356 L256 358 Z" fill="${lo}" opacity=".65"/>
      <rect x="158" y="168" width="30" height="92" rx="12" fill="${ac}" opacity=".8"/>
      <path d="M300 380 C328 384 352 394 368 406" fill="none" stroke="${hi}" stroke-width="5" stroke-linecap="round" opacity=".6"/>
      <path d="M118 408 Q258 424 398 408 L398 434 Q258 448 118 434 Z" fill="${dk}"/>
      <path d="M126 430 L126 456 L194 456 L198 436 Z" fill="${dk}"/>
      <path d="M124 432 Q258 446 396 432" fill="none" stroke="${shade('#3A2E24', 0.1)}" stroke-width="4" opacity=".8"/>
    `,
    loafer: `
      <ellipse cx="248" cy="436" rx="164" ry="16" fill="#3B2E22" opacity=".08"/>
      <path d="M118 400 C122 378 142 364 164 354 C186 342 204 324 228 324 C258 324 278 354 316 364 C346 370 368 382 380 400 L382 412 L120 412 Z" fill="${main}" ${strokeLine}/>
      <path d="M204 340 C222 356 258 356 278 338 C268 362 236 370 210 356 Z" fill="${dk}" opacity=".55"/>
      <path d="M222 366 Q254 378 288 364" fill="none" stroke="${ac}" stroke-width="9" stroke-linecap="round"/>
      <circle cx="262" cy="372" r="7" fill="${GOLD}" stroke="${shade(GOLD, -0.25)}" stroke-width="2"/>
      <path d="M110 408 Q250 420 390 408 L390 426 Q250 444 110 426 Z" fill="${dk}"/>
      <path d="M126 428 L126 452 L188 452 L192 430 Z" fill="${dk}"/>
      <path d="M302 350 C332 356 354 370 368 386" fill="none" stroke="${hi}" stroke-width="5" stroke-linecap="round" opacity=".55"/>
    `,
    heel: `
      <ellipse cx="256" cy="444" rx="158" ry="14" fill="#3B2E22" opacity=".08"/>
      <path d="M126 400 C130 370 154 354 186 336 C212 320 224 296 248 296 C276 296 290 328 312 350 C340 366 368 380 384 398 L382 408 L126 408 Z" fill="${main}" ${strokeLine}/>
      <path d="M214 324 C230 338 262 340 282 326 C268 352 236 356 214 324 Z" fill="${dk}" opacity=".65"/>
      <path d="M124 404 Q254 418 386 402 L384 414 Q254 432 124 416 Z" fill="${dk}"/>
      <path d="M132 412 L154 412 L158 482 L146 482 Z" fill="${dk}"/>
      <path d="M300 372 C334 380 358 390 372 400" fill="none" stroke="${hi}" stroke-width="5" stroke-linecap="round" opacity=".6"/>
      <circle cx="296" cy="348" r="6" fill="${ac}" opacity=".9"/>
    `,
    handbag: `
      <ellipse cx="240" cy="486" rx="130" ry="16" fill="#3B2E22" opacity=".1"/>
      <path d="M196 258 C196 150 284 150 284 258" fill="none" stroke="${acLo}" stroke-width="14" stroke-linecap="round"/>
      <path d="M196 258 C196 150 284 150 284 258" fill="none" stroke="${ac}" stroke-width="7" stroke-linecap="round"/>
      <path d="M142 248 Q240 230 338 248 L354 456 Q240 482 126 456 Z" fill="${main}" ${strokeLine}/>
      <path d="M142 248 Q240 230 338 248 L340 306 Q240 332 140 306 Z" fill="${hi}" opacity=".55" stroke="${line}" stroke-width="2"/>
      <rect x="222" y="296" width="36" height="26" rx="8" fill="${GOLD}" stroke="${shade(GOLD, -0.25)}" stroke-width="2"/>
      <circle cx="240" cy="306" r="7" fill="${shade(GOLD, -0.35)}"/>
      <path d="M146 330 L140 450 M334 330 L340 450" stroke="${lo}" stroke-width="3" opacity=".4"/>
    `,
    crossbody: `
      <ellipse cx="240" cy="458" rx="134" ry="16" fill="#3B2E22" opacity=".1"/>
      <path d="M168 280 C96 130 384 130 312 280" fill="none" stroke="${acLo}" stroke-width="16" stroke-linecap="round"/>
      <path d="M168 280 C96 130 384 130 312 280" fill="none" stroke="${ac}" stroke-width="9" stroke-linecap="round" stroke-dasharray="1 0"/>
      <rect x="150" y="270" width="180" height="164" rx="22" fill="${main}" ${strokeLine}/>
      <path d="M150 292 Q240 264 330 292 L330 350 Q240 380 150 350 Z" fill="${hi}" opacity=".6" stroke="${line}" stroke-width="2"/>
      <rect x="222" y="346" width="36" height="28" rx="8" fill="${GOLD}" stroke="${shade(GOLD, -0.25)}" stroke-width="2"/>
      <circle cx="240" cy="357" r="7" fill="${shade(GOLD, -0.35)}"/>
      <circle cx="166" cy="288" r="10" fill="none" stroke="${GOLD}" stroke-width="5"/>
      <circle cx="314" cy="288" r="10" fill="none" stroke="${GOLD}" stroke-width="5"/>
      <path d="M182 402 Q240 416 298 402" fill="none" stroke="${lo}" stroke-width="3" opacity=".45"/>
    `,
    tote: `
      <ellipse cx="240" cy="492" rx="132" ry="16" fill="#3B2E22" opacity=".1"/>
      <path d="M180 240 C180 118 300 118 300 240" fill="none" stroke="${acLo}" stroke-width="14" stroke-linecap="round"/>
      <path d="M180 240 C180 118 300 118 300 240" fill="none" stroke="${ac}" stroke-width="7" stroke-linecap="round"/>
      <path d="M132 230 Q240 214 348 230 L360 466 Q240 492 120 466 Z" fill="${main}" ${strokeLine}/>
      <path d="M132 230 Q240 214 348 230 L350 256 Q240 242 130 256 Z" fill="${lo}" opacity=".55"/>
      <path d="M186 318 L186 468 M294 318 L294 468" stroke="${ac}" stroke-width="6" opacity=".65"/>
      <rect x="190" y="320" width="100" height="86" rx="12" fill="none" stroke="${ac}" stroke-width="5" opacity=".8"/>
      <path d="M140 284 L144 448 M340 284 L336 448" stroke="${hi}" stroke-width="4" opacity=".45"/>
    `,
    backpack: `
      <ellipse cx="240" cy="486" rx="126" ry="16" fill="#3B2E22" opacity=".1"/>
      <path d="M204 200 C204 132 276 132 276 200" fill="none" stroke="${ac}" stroke-width="12" stroke-linecap="round"/>
      <rect x="142" y="190" width="196" height="290" rx="58" fill="${main}" ${strokeLine}/>
      <path d="M142 260 Q240 226 338 260 L338 330 Q240 310 142 330 Z" fill="${hi}" opacity=".45"/>
      <rect x="180" y="330" width="120" height="106" rx="26" fill="${hi}" opacity=".5" stroke="${line}" stroke-width="2"/>
      <path d="M180 362 H300" stroke="${dk}" stroke-width="5"/>
      <rect x="224" y="354" width="32" height="18" rx="6" fill="${GOLD}"/>
      <path d="M168 212 Q160 320 168 456 M312 212 Q320 320 312 456" fill="none" stroke="${lo}" stroke-width="4" opacity=".45"/>
      <circle cx="240" cy="266" r="8" fill="${ac}"/>
    `,
    scarf: `
      <path d="M168 244 C142 154 198 112 242 112 C304 112 342 172 316 250 C302 292 254 310 236 284 C220 262 232 228 254 214" fill="none" stroke="${acLo}" stroke-width="54" stroke-linecap="round"/>
      <path d="M168 244 C142 154 198 112 242 112 C304 112 342 172 316 250 C302 292 254 310 236 284 C220 262 232 228 254 214" fill="none" stroke="${main}" stroke-width="42" stroke-linecap="round"/>
      <path d="M168 250 C160 330 140 410 122 486 L184 496 C196 410 210 330 214 268 Z" fill="${main}" ${strokeLine}/>
      <path d="M252 288 C250 372 248 440 250 508 L314 508 C306 436 302 362 300 280 Z" fill="${main}" ${strokeLine}/>
      <path d="M136 448 L190 458 M140 468 L188 478 M274 466 L312 466 M272 486 L310 486" stroke="${ac}" stroke-width="10" opacity=".85"/>
      <path d="M126 490 L122 518 M142 492 L140 520 M158 494 L156 522 M174 496 L174 522 M256 512 L256 538 M272 512 L272 538 M288 512 L288 538 M304 512 L304 538" stroke="${lo}" stroke-width="5" stroke-linecap="round"/>
      <path d="M190 160 Q240 136 288 162" fill="none" stroke="${hi}" stroke-width="5" opacity=".55"/>
    `,
    hat: `
      <ellipse cx="240" cy="420" rx="152" ry="22" fill="#3B2E22" opacity=".08"/>
      <ellipse cx="240" cy="352" rx="164" ry="56" fill="${lo}" ${strokeLine}/>
      <path d="M112 340 C112 196 178 140 240 140 C302 140 368 196 368 340 Z" fill="${main}" ${strokeLine}/>
      <path d="M120 330 Q240 356 360 330 L360 352 Q240 378 120 352 Z" fill="${ac}" opacity=".92"/>
      <path d="M212 144 Q240 132 268 144" fill="none" stroke="${lo}" stroke-width="7" stroke-linecap="round"/>
      <path d="M164 228 Q240 196 316 228" fill="none" stroke="${hi}" stroke-width="5" opacity=".5"/>
      <ellipse cx="240" cy="364" rx="158" ry="44" fill="none" stroke="${line}" stroke-width="2" opacity=".5"/>
    `,
    necklace: `
      <circle cx="240" cy="330" r="152" fill="#FBF7EF" opacity=".8"/>
      <circle cx="240" cy="330" r="152" fill="none" stroke="${line}" stroke-width="2"/>
      <path d="M158 198 C162 300 196 344 240 356 C284 344 318 300 322 198" fill="none" stroke="${shade(GOLD, -0.18)}" stroke-width="7" stroke-linecap="round"/>
      <path d="M158 198 C162 300 196 344 240 356 C284 344 318 300 322 198" fill="none" stroke="${GOLD}" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 10"/>
      <path d="M240 356 L268 392 L240 440 L212 392 Z" fill="${main}" stroke="${line}" stroke-width="2.5"/>
      <path d="M212 392 L268 392 M240 356 L240 440" stroke="${hi}" stroke-width="3" opacity=".65"/>
      <circle cx="174" cy="270" r="8" fill="${GOLD}" stroke="${shade(GOLD, -0.25)}" stroke-width="2"/>
      <circle cx="306" cy="270" r="8" fill="${GOLD}" stroke="${shade(GOLD, -0.25)}" stroke-width="2"/>
      <circle cx="240" cy="356" r="9" fill="none" stroke="${GOLD}" stroke-width="5"/>
    `,
    earring: `
      <circle cx="166" cy="330" r="112" fill="#FBF7EF" opacity=".6"/>
      <circle cx="314" cy="330" r="112" fill="#FBF7EF" opacity=".6"/>
      <path d="M166 230 L166 286 M314 230 L314 286" stroke="${shade(GOLD, -0.18)}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="166" cy="270" r="8" fill="${GOLD}" stroke="${shade(GOLD, -0.25)}" stroke-width="2"/>
      <circle cx="166" cy="322" r="44" fill="none" stroke="${main}" stroke-width="14"/>
      <circle cx="166" cy="322" r="44" fill="none" stroke="${hi}" stroke-width="4" opacity=".6"/>
      <path d="M314 282 L336 344 L314 396 L292 344 Z" fill="${main}" stroke="${line}" stroke-width="2.5"/>
      <path d="M292 344 L336 344 M314 282 L314 396" stroke="${hi}" stroke-width="3" opacity=".65"/>
      <circle cx="314" cy="270" r="8" fill="${GOLD}" stroke="${shade(GOLD, -0.25)}" stroke-width="2"/>
      <circle cx="314" cy="404" r="14" fill="${ac}" stroke="${line}" stroke-width="2"/>
    `,
    belt: `
      <ellipse cx="240" cy="444" rx="130" ry="16" fill="#3B2E22" opacity=".08"/>
      <ellipse cx="228" cy="330" rx="128" ry="106" fill="none" stroke="${lo}" stroke-width="40"/>
      <ellipse cx="228" cy="330" rx="128" ry="106" fill="none" stroke="${main}" stroke-width="32"/>
      <ellipse cx="228" cy="330" rx="92" ry="70" fill="none" stroke="${lo}" stroke-width="6" opacity=".6"/>
      <path d="M300 400 C334 420 372 420 398 398" fill="none" stroke="${main}" stroke-width="30" stroke-linecap="round"/>
      <path d="M338 412 L348 396 M358 414 L366 396" stroke="${lo}" stroke-width="4" opacity=".6"/>
      <rect x="344" y="376" width="66" height="64" rx="12" fill="none" stroke="${GOLD}" stroke-width="10"/>
      <path d="M364 408 H396" stroke="${GOLD}" stroke-width="7" stroke-linecap="round"/>
      <ellipse cx="228" cy="330" rx="128" ry="106" fill="none" stroke="${hi}" stroke-width="4" stroke-dasharray="18 20" opacity=".45"/>
    `,
  };
}

function pantsShape(c, { hemY, request }) {
  const { main, hi, lo, dk, line, ac } = c;
  const cfg = {
    normal: { hipL: 140, hipR: 340, hemL: 154, hemR: 326, innerL: 228, innerR: 252, crotchY: 292 },
    jeans: { hipL: 140, hipR: 340, hemL: 154, hemR: 326, innerL: 228, innerR: 252, crotchY: 292 },
    wide: { hipL: 134, hipR: 346, hemL: 112, hemR: 368, innerL: 228, innerR: 252, crotchY: 304 },
    leggings: { hipL: 152, hipR: 328, hemL: 180, hemR: 300, innerL: 232, innerR: 248, crotchY: 286 },
  }[request];
  const { hipL, hipR, hemL, hemR, innerL, innerR, crotchY } = cfg;
  const waistY = 150;
  const waistL = 164;
  const waistR = 316;
  const hipY = 246;
  const button = request === 'jeans';
  return `
    <path d="M${waistL} ${waistY} L${waistR} ${waistY} C${waistR + 12} 190 ${hipR} 212 ${hipR} ${hipY} L${hemR} ${hemY} L${innerR} ${hemY} L240 ${crotchY} L${innerL} ${hemY} L${hemL} ${hemY} L${hipL} ${hipY} C${hipL} 212 ${waistL - 12} 190 ${waistL} ${waistY} Z" fill="${main}" stroke="${line}" stroke-width="2.5"/>
    <rect x="${waistL}" y="${waistY}" width="${waistR - waistL}" height="30" rx="8" fill="${lo}" opacity=".65"/>
    <path d="M164 ${waistY + 8} H316" stroke="${hi}" stroke-width="3" opacity=".55"/>
    ${
      button
        ? `<path d="M240 182 C246 208 244 236 240 252" fill="none" stroke="${dk}" stroke-width="4" opacity=".65"/>
           <circle cx="240" cy="180" r="5" fill="${dk}" opacity=".8"/>
           <path d="M170 200 C186 224 198 240 196 270 M310 200 C294 224 282 240 284 270" fill="none" stroke="${hi}" stroke-width="4" stroke-dasharray="7 5" opacity=".8"/>
           <path d="M146 254 L154 ${hemY - 6} M334 254 L326 ${hemY - 6} M${innerL + 6} 310 L${innerL + 4} ${hemY - 6} M${innerR - 6} 310 L${innerR - 4} ${hemY - 6}" fill="none" stroke="${hi}" stroke-width="4" stroke-dasharray="8 6" opacity=".75"/>
           <rect x="180" y="160" width="10" height="26" rx="3" fill="${main}" stroke="${line}" stroke-width="2"/>
           <rect x="290" y="160" width="10" height="26" rx="3" fill="${main}" stroke="${line}" stroke-width="2"/>`
        : request === 'wide'
          ? `<path d="M206 260 L190 ${hemY - 10} M274 260 L290 ${hemY - 10}" fill="none" stroke="${hi}" stroke-width="5" opacity=".45"/>
             <path d="M184 262 C178 300 166 380 166 ${hemY - 6} M296 262 C302 300 314 380 314 ${hemY - 6}" fill="none" stroke="${lo}" stroke-width="3" opacity=".45"/>`
          : `<path d="M214 270 L206 ${hemY - 10} M266 270 L274 ${hemY - 10}" fill="none" stroke="${hi}" stroke-width="4" opacity=".5"/>
             <circle cx="240" cy="184" r="5" fill="${dk}" opacity=".55"/>`
    }
    ${request === 'leggings' ? `<path d="M156 300 C152 380 164 450 180 498 M324 300 C328 380 316 450 300 498" fill="none" stroke="${ac}" stroke-width="5" opacity=".7"/>` : ''}
    <path d="M170 ${hemY - 8} H${innerL + 8} M${innerR - 8} ${hemY - 8} H${hemR - 10}" stroke="${lo}" stroke-width="3" opacity=".5"/>
  `;
}

export function garmentSvg({ type = 'tshirt', color = '#EFE7D7', accent = '#C9B79A' } = {}) {
  const main = normalizeHex(color, '#EFE7D7');
  const accentHex = normalizeHex(accent, '#C9B79A');
  const lum = luminance(main);
  const palette = {
    main,
    hi: shade(main, lum > 0.72 ? 0.45 : 0.18),
    lo: shade(main, lum > 0.72 ? -0.13 : -0.16),
    dk: shade(main, lum > 0.72 ? -0.32 : -0.34),
    ac: accentHex,
    acLo: shade(accentHex, -0.22),
    line: 'rgba(42,34,26,.18)',
  };
  const all = shapes(palette);
  const key = Object.prototype.hasOwnProperty.call(all, type) ? type : 'tshirt';
  const body = all[key];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <radialGradient id="g" cx="78%" cy="12%" r="80%">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity=".82"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/>
      <stop offset="1" stop-color="#8B7355" stop-opacity=".1"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="10" stdDeviation="11" flood-color="#3B2E22" flood-opacity=".13"/>
    </filter>
  </defs>
  <rect width="480" height="600" fill="#F2ECE1"/>
  <rect width="480" height="600" fill="url(#g)"/>
  <circle cx="54" cy="552" r="156" fill="${shade(main, 0.6)}" opacity=".55"/>
  <path d="M0 520 Q240 480 480 530 L480 600 L0 600 Z" fill="url(#floor)"/>
  <circle cx="386" cy="96" r="72" fill="none" stroke="${shade(main, 0.25)}" stroke-width="1.5" opacity=".55"/>
  <circle cx="386" cy="96" r="52" fill="none" stroke="${shade(main, 0.25)}" stroke-width="1.5" opacity=".35"/>
  <g filter="url(#shadow)">${body}</g>
</svg>`;
}
