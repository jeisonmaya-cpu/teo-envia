/* Teo Envía — lectura de datos del oficio a partir del texto OCR.
   Funciones puras: se pueden probar fuera del navegador. */
(function (global) {
  'use strict';

  var CAJA = /(El presente|presente documento|dependencia|generadora|manera electr|ning[uú]n|momento por|Gesti[oó]n Documental|Constancia|entregado por)/i;
  var LETRAS = /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ .]/g;
  var DOMINIOS = 'gmail|hotmail|outlook|yahoo|live|icloud|msn';

  function limpiarNombre(s) {
    s = String(s || '');
    var m = s.search(CAJA);
    if (m > 0) s = s.slice(0, m);
    s = s.replace(LETRAS, ' ').replace(/\s+/g, ' ').trim();
    // quitar "(a)" suelto y palabras de una letra al final
    s = s.replace(/^\(?a\)?\s+/i, '').replace(/\s+[a-záéíóú]$/i, '');
    return s.toUpperCase();
  }

  function esOficio(texto) {
    var f = String(texto || '').replace(/\s+/g, ' ');
    return /se[ñn]or|c[eé]dula|correo|e-?mail/i.test(f) &&
      /derecho de petici|respuesta a|asunto/i.test(f) &&
      !/DESEMBARGO DE PRODUCTOS|Resoluci[oó]n de Mandamiento|POR MEDIO DE LA CUAL|CONSIDERANDO/i.test(f);
  }

  function esFirma(texto) {
    return /Proyect[oó]\s*:?|Revis[oó]\s*:/i.test(String(texto || ''));
  }

  // Si falta la @ (o quedó una letra pegada antes del dominio) se reconstruye con los dominios conocidos
  function arrobaPerdida(c, notas) {
    var p0 = c.replace(new RegExp('[(\\[{][a-z0-9]{0,2}(?=(' + DOMINIOS + ')\\.)'), '@');
    if (p0 !== c) { notas.push('La @ no se leyó bien; revise el correo'); c = p0; }
    if (c.indexOf('@') < 0) {
      var m = c.match(new RegExp('^([a-z0-9._\\-+]{2,}?)[qo0©®]?(' + DOMINIOS + ')\\.(com|es|co)'));
      if (m) { notas.push('La @ no se leyó bien; revise el correo'); return m[1] + '@' + m[2] + '.' + m[3]; }
      return c;
    }
    var k = c.match(new RegExp('^([^@]+)@[a-z0-9]{1,2}(' + DOMINIOS + ')\\.(.*)$'));
    if (k) { notas.push('Se quitó una letra sobrante antes del dominio'); return k[1] + '@' + k[2] + '.' + k[3]; }
    return c;
  }

  function corregirCorreo(c, notas) {
    var o = c;
    c = c.replace(/\s+/g, '').replace(/^[^a-z0-9]+/i, '').replace(/[.,;:)\]]+$/, '').toLowerCase();
    c = arrobaPerdida(c, notas);
    c = c.replace(/@(gmial|gamil|gmal|gmai)\./, function () { notas.push('Se corrigió el dominio (gmail)'); return '@gmail.'; });
    c = c.replace(/@(hotmial|hotmal|hotmai|hotamil)\./, function () { notas.push('Se corrigió el dominio (hotmail)'); return '@hotmail.'; });
    var dm = c.match(new RegExp('@(' + DOMINIOS + ')\\.(co|comx|con|comm|cm|c0m|corn)$'));
    if (dm) { c = c.replace(/\.(co|comx|con|comm|cm|c0m|corn)$/, '.com'); notas.push('Se corrigió el final del correo (.' + dm[2] + ' → .com)'); }
    if (/\.com\.$/.test(o.trim())) notas.push('El correo terminaba en punto');
    return c;
  }

  function validarCorreo(c) {
    return /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i.test(c);
  }

  function extraerCorreos(lines, flat, notas) {
    var cand = '';
    for (var i = 0; i < lines.length; i++) {
      var m = lines[i].match(/(e-?mail|correo(?:\s*electr[oó]nico)?)\s*[:;.]?\s*(.*)$/i);
      if (m) {
        cand = m[2];
        var k = cand.search(CAJA); if (k >= 0) cand = cand.slice(0, k);
        if (!/[a-z0-9]{3,}/i.test(cand) && lines[i + 1]) { cand = lines[i + 1]; k = cand.search(CAJA); if (k >= 0) cand = cand.slice(0, k); }
        break;
      }
    }
    if (!cand) {
      var any = flat.match(/[A-Za-z0-9._\-+]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/);
      if (any && !/bello\.gov\.co$/i.test(any[0])) cand = any[0];
    }
    if (!cand) return [];
    var partes = cand.split(/[,;]|\s+y\s+/i);
    var out = [];
    partes.forEach(function (p) {
      p = p.trim(); if (!p) return;
      var c = corregirCorreo(p, notas);
      if (c && c.length > 3 && out.indexOf(c) < 0) out.push(c);
    });
    return out;
  }

  function extraer(texto) {
    texto = String(texto || '');
    var lines = texto.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var flat = texto.replace(/\s+/g, ' ');
    var notas = [];

    // Nombre
    var nombre = '';
    for (var i = 0; i < lines.length; i++) {
      var m = lines[i].match(/^se[ñn]or(?:es|\s*\(\s*a\s*\)|\(es\)|a)?\s*[.:,]?\s*(.*)$/i);
      if (m) {
        var resto = limpiarNombre(m[1]);
        if (resto.replace(/[^A-ZÁÉÍÓÚÑ]/g, '').length >= 6) nombre = resto;
        else nombre = limpiarNombre(lines[i + 1] || '');
        break;
      }
    }

    // Cédula
    var cedula = '';
    var mc = flat.match(/(?:C\s?\.?\s?C\s?\.?|C[EÉ]DULA|N\.?\s?I\.?\s?T\.?)\s*(?:de\s+ciudadan[ií]a)?\s*(?:No\.?|Nro\.?|N[°º]\.?)?\s*[:.;]?\s*(\d[\d.,\s]{4,16}\d)/i);
    if (mc) { cedula = mc[1].replace(/\D/g, ''); if (cedula.length > 11) cedula = cedula.slice(0, 11); }

    // Correos
    var correos = extraerCorreos(lines, flat, notas);

    // Radicado(s) de entrada: se buscan después de "Asunto"
    var rads = [];
    var ia = flat.search(/Asunto/i);
    var zona = ia >= 0 ? flat.slice(ia, ia + 450) : flat;
    var re = /\b(20\d{9,10})\b/g, r;
    while ((r = re.exec(zona))) { if (!/^20\d\d22/.test(r[1]) && rads.indexOf(r[1]) < 0) rads.push(r[1]); }
    if (!rads.length) { while ((r = re.exec(flat))) { if (!/^20\d\d22/.test(r[1]) && rads.indexOf(r[1]) < 0) { rads.push(r[1]); break; } } }

    return { nombre: nombre, cedula: cedula, correo: correos.join(', '), radicado: rads.join(' y '), notas: notas };
  }

  /* Limpieza del resultado del OCR de la línea del correo (solo caracteres de correo). */
  var FIXDOM = { amail: 'gmail', grnall: 'gmail', grnail: 'gmail', cmail: 'gmail', qmail: 'gmail', gmall: 'gmail', gmai: 'gmail', email: 'gmail', smail: 'gmail',
    hotmall: 'hotmail', hotrnail: 'hotmail', hotmai: 'hotmail', notmail: 'hotmail', outiook: 'outlook', outlock: 'outlook', yah00: 'yahoo' };
  var CONOCIDOS = ['gmail', 'hotmail', 'outlook', 'yahoo', 'live', 'icloud', 'msn'];
  function limpiarLineaCorreo(r) {
    r = String(r || '').replace(/\s+/g, '').toLowerCase().replace(/^[^a-z0-9]+/, '');
    r = arrobaPerdida(r, []);
    var m = r.match(/^([a-z0-9._%+\-]+)@([a-z0-9\-]+)\.?([a-z.]*)/);
    if (!m) return r.replace(/[^a-z0-9@._\-]/g, '');
    var loc = m[1], dom = FIXDOM[m[2]] || m[2], rest = m[3];
    if (CONOCIDOS.indexOf(dom) >= 0) {
      var tld = (/^es(?![a-z])/.test(rest) && dom !== 'gmail') ? 'es' : 'com';
      return loc + '@' + dom + '.' + tld;
    }
    var mm = rest.match(/^((?:[a-z0-9\-]+\.)*?(?:com|co|org|net|edu|gov|es))(\.co)?/);
    return loc + '@' + dom + '.' + (mm ? mm[0] : rest.replace(/\.+$/, ''));
  }

  /* Distancia de edición (para comparar con correos ya confirmados). */
  function distancia(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length; if (Math.abs(m - n) > 3) return 99;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur = [i];
      for (j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }

  /* Análisis por posición de palabras (salida de Tesseract: líneas con cajas).
     lineas: [{t:'texto', b:[x0,y0,x1,y1], w:[{t, b:[...]}]}]; W, H: tamaño de la imagen. */
  function analizarPosiciones(lineas, W, H) {
    var res = { cajaX: null, nombre: '', rectCorreo: null, rectNombre: null };
    var cajaX = null, selloX = null;
    lineas.forEach(function (l) {
      if (l.b[1] > H * 0.45 || /^1070/.test(l.t)) return;
      l.w.forEach(function (w) {
        var t = w.t.replace(/[^\wáéíóúñÁÉÍÓÚÑ]/gi, '');
        if (l.b[1] > H * 0.08 && /^(Constancia|presente|dependencia|generadora|ning[uú]n|momento|entregado)$/i.test(t) && w.b[0] > W * 0.38)
          cajaX = cajaX === null ? w.b[0] : Math.min(cajaX, w.b[0]);
        if (/^(Derechos|Peticion|Petición|Despachados|Despachada|Radicado|Quejas|Reclamos|Comunicaciones|Acciones|Enero|Febrero|Marzo|Abril|Mayo|Junio|Julio|Agosto|Septiembre|Octubre|Noviembre|Diciembre)$/.test(t) && w.b[0] > W * 0.42)
          selloX = selloX === null ? w.b[0] : Math.min(selloX, w.b[0]);
      });
    });
    res.cajaX = cajaX;
    var limite = W * 0.88;
    if (cajaX !== null) limite = Math.min(limite, cajaX - 8);
    if (selloX !== null) limite = Math.min(limite, selloX - 8);
    var gapMax = W * 0.035;
    // palabras de la izquierda, seguidas (sin saltos grandes), sin pasar el límite
    function seguidas(ws, desde) {
      var out = [];
      for (var i = desde; i < ws.length; i++) {
        var w = ws[i];
        if (w.b[0] >= limite) break;
        if (out.length && w.b[0] - out[out.length - 1].b[2] > gapMax) break;
        if (/^[—–\-|]+$/.test(w.t)) break;
        out.push(w);
      }
      return out;
    }
    var cand = lineas.filter(function (l) { return l.b[1] < H * 0.5 && l.w.length; });
    var centro = function (l) { return (l.b[1] + l.b[3]) / 2; };
    var senor = null;
    cand.slice().sort(function (a, b) { return a.b[1] - b.b[1]; }).some(function (l) {
      var ws = l.w.slice().sort(function (a, b) { return a.b[0] - b.b[0]; });
      for (var i = 0; i < ws.length; i++) { if (/^se[ñn]or/i.test(ws[i].t) && ws[i].b[0] < W * 0.4) { senor = { l: l, ws: ws, i: i }; return true; } }
      return false;
    });
    if (senor) {
      var ws0 = senor.ws, i0 = senor.i + 1;
      while (i0 < ws0.length && /^\(?a?\)?[:.]?$/i.test(ws0[i0].t)) i0++;
      var mismo = seguidas(ws0, i0);
      var t0 = limpiarNombre(mismo.map(function (w) { return w.t; }).join(' '));
      if (t0.replace(/[^A-ZÁÉÍÓÚÑ]/g, '').length >= 6 && mismo.length) {
        res.nombre = t0; res.rectNombre = [mismo[0].b[0], senor.l.b[1], mismo[mismo.length - 1].b[2], senor.l.b[3]];
      } else {
        var sb = senor.ws[senor.i].b, alto = sb[3] - sb[1];
        var abajo = cand.filter(function (l) { return l !== senor.l && centro(l) > sb[1] + alto * 0.3 && centro(l) < sb[3] + alto * 3.2; })
          .sort(function (a, b) { return centro(a) - centro(b); });
        for (var k = 0; k < abajo.length; k++) {
          var ws = abajo[k].w.slice().sort(function (a, b) { return a.b[0] - b.b[0]; });
          if (!ws.length || ws[0].b[0] > sb[0] + W * 0.08) continue;
          if (/^(c[eé]dula|c\.?c|correo|e-?mail|nit)/i.test(ws[0].t)) break;
          var sq = seguidas(ws, 0);
          var t2 = limpiarNombre(sq.map(function (w) { return w.t; }).join(' '));
          if (t2.replace(/[^A-ZÁÉÍÓÚÑ]/g, '').length >= 4) {
            res.nombre = t2; res.rectNombre = [sq[0].b[0], Math.min.apply(null, sq.map(function (w) { return w.b[1]; })), sq[sq.length - 1].b[2], Math.max.apply(null, sq.map(function (w) { return w.b[3]; }))];
            break;
          }
        }
      }
    }
    if (!res.rectNombre) {
      // Respaldo: la línea justo encima de "CÉDULA"/"C.C." (cuando el sello o el código de barras tapan el nombre)
      cand.some(function (l) {
        var w0 = l.w.slice().sort(function (a, b) { return a.b[0] - b.b[0]; })[0];
        if (w0 && /^(c[eé]dula|c\.?c\.?:?$|c\.c|nit)/i.test(w0.t) && w0.b[0] < W * 0.4) {
          var h = w0.b[3] - w0.b[1];
          res.rectNombre = [w0.b[0] - 4, Math.max(0, w0.b[1] - h * 1.45), limite, w0.b[1] - 1];
          return true;
        }
        return false;
      });
    }
    cand.some(function (l) {
      var lw = l.w.slice().sort(function (a, b) { return a.b[0] - b.b[0]; });
      for (var q = 0; q < lw.length; q++) {
        if (/^(e-?mail|correo|email)/i.test(lw[q].t) && lw[q].b[0] < W * 0.5) {
          var lb = lw[q].b, x0 = lb[2] + 3;
          if (lw[q + 1] && /^electr/i.test(lw[q + 1].t)) x0 = lw[q + 1].b[2] + 3;
          var x1 = Math.max(x0 + 120, limite - 4);
          var hgt = lb[3] - lb[1];
          res.rectCorreo = [x0, Math.max(0, lb[1] - Math.round(hgt * 0.6)), Math.min(W, x1), Math.min(H, lb[3] + Math.round(hgt * 0.9))];
          return true;
        }
      }
      return false;
    });
    return res;
  }

  global.TeoExtraer = { extraer: extraer, esOficio: esOficio, esFirma: esFirma, validarCorreo: validarCorreo,
    limpiarLineaCorreo: limpiarLineaCorreo, distancia: distancia, analizarPosiciones: analizarPosiciones, limpiarNombre: limpiarNombre };
  if (typeof module !== 'undefined') module.exports = global.TeoExtraer;
})(typeof window !== 'undefined' ? window : globalThis);
